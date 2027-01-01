import { addDates, fixDates } from '../../shared/daty.js';
import { lawByAct, lawTopic } from '../../shared/ustawy.js';
import { LegalAct, LegalActCategory } from '../types/LegalAct';
import { naturalKeyword } from '../lib/keywords';
import { fold, queryTerms } from '../lib/text';
import { issuingBody as organOf } from '../../shared/organ.js';
import { entryPlan, entryStages } from '../../shared/wejscie.js';
import { isConsolidated, isDead, newerText, statusText } from '../../shared/status.js';

const API = 'https://api.sejm.gov.pl/eli/acts';
const DAYS_BACK = 30;

/**
 * API Sejmu trzyma odpowiedzi w pamięci podręcznej razem z nagłówkiem CORS tego, kto zapytał pierwszy
 * (np. serwera bez Origin), i przeglądarka potrafi potem odrzucić gotową odpowiedź. Własny parametr
 * w adresie daje tej domenie osobną kopię.
 */
const own = (url: string) => `${url}${url.includes('?') ? '&' : '?'}zp=${encodeURIComponent(window.location.host)}`;
/** Ten sam Cloudflare Worker co wyjaśnienia AI (worker/zp-ai-worker.js). */
const WORKER_URL = 'https://ai.zmiennikprawny.pl';

// Pola zwracane przez /eli/acts/search (pełne dane aktu, w tym data wejścia w życie)
interface ApiAct {
  ELI: string;
  year: number;
  pos: number;
  title: string;
  type?: string;
  status?: string;
  promulgation?: string;
  announcementDate?: string;
  entryIntoForce?: string;
  /** Uwagi ISAP, m.in. o przepisach z innym terminem wejścia w życie */
  comments?: string;
  inForce?: string;
  releasedBy?: string[];
  keywords?: string[];
  references?: Record<string, { id: string; date?: string }[]>;
  texts?: { type: string; fileName: string }[];
  note?: string;
}

// Zdania pod ustawami są tylko w szybkiej liście, więc zostają też przy świeżej liście z API Sejmu
const notes = new Map<string, string>();

// Kategoria z pola `type` (np. "Rozporządzenie", "Obwieszczenie"), a nie z tytułu
const mapType = (type = '', title = ''): LegalActCategory => {
  const t = (type || title).toLowerCase();
  if (t.startsWith('ustawa')) return 'ustawa';
  if (t.startsWith('rozporządzenie')) return 'rozporzadzenie';
  if (t.startsWith('obwieszczenie') || t.startsWith('ogłoszenie')) return 'ogloszenie';
  return 'komunikat';
};

const warsawDay = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Warsaw' });
const todayPl = () => warsawDay.format(new Date());
const pad = (n: number, len: number) => String(n).padStart(len, '0');

const convert = (raw: ApiAct): LegalAct => {
  const a = fixDates(raw) as ApiAct;
  // promulgation = data ogłoszenia; announcementDate = data wydania aktu (tylko do sortowania starszych)
  const dateStr = a.promulgation || a.announcementDate || new Date().toISOString().slice(0, 10);
  const date = new Date(dateStr);
  const days = Math.max(0, Math.floor((Date.now() - date.getTime()) / 86400000));

  // Organ z tytułu aktu – releasedBy z API bywa błędne (src/shared/organ.js)
  const issuingBody = organOf(a) || 'Organ państwowy';

  // Ustawa z własną stroną historii zmian – także wtedy, gdy to jej tekst jednolity
  const [, by, bp] = a.references?.['Tekst jednolity dla aktu']?.[0]?.id.match(/^DU\/(\d+)\/(\d+)$/) ?? [];
  const law = lawByAct(a.year, a.pos) ?? lawByAct(Number(by), Number(bp));

  const tags = [...new Set((a.keywords || []).filter(Boolean).map(naturalKeyword))].slice(0, 5);

  return {
    id: a.ELI || `${a.year}-${a.pos}`,
    title: a.title,
    category: mapType(a.type, a.title),
    journalNumber: `Dz.U. ${a.year} poz. ${a.pos}`,
    year: a.year,
    position: a.pos,
    publicationDate: date.toISOString(),
    publicationKnown: !!a.promulgation,
    effectiveDate: a.entryIntoForce || undefined,
    entryPlan: entryPlan(a),
    entryNote: entryStages(a).note ?? undefined,
    issuingBody,
    summary: [a.type, statusText(a, todayPl())].filter(Boolean).join(' · ') || 'Akt prawny opublikowany w Dzienniku Ustaw RP.',
    tags: tags.length ? tags : ['ogólne'],
    pdfUrl: `https://isap.sejm.gov.pl/isap.nsf/download.xsp/WDU${a.year}${pad(a.pos, 7)}/O/D${a.year}${pad(a.pos, 4)}.pdf`,
    isNew: days <= 7,
    status: (isDead(a) ? statusText(a, todayPl()) : a.status) || undefined,
    dead: isDead(a),
    note: a.note || notes.get(a.ELI),
    law: law && { name: law.name, slug: law.slug, topic: lawTopic(law) },
    changes: (a.references?.['Akty zmienione'] ?? []).map(r => String(r.id).replace(/^DU\//, '')),
    newer: (newerText(a) as LegalAct['newer'] | null) ?? undefined,
  };
};

const toList = (data: { items?: ApiAct[] }): LegalAct[] =>
  (Array.isArray(data.items) ? data.items : [])
    .map(convert)
    .sort((a, b) => new Date(b.publicationDate).getTime() - new Date(a.publicationDate).getTime() || b.position - a.position);

/** Akty z ostatnich 30 dni prosto z API Sejmu. */
export async function fetchRecentLegalActs(): Promise<LegalAct[]> {
  const from = new Date(Date.now() - DAYS_BACK * 86400000).toISOString().slice(0, 10);
  const res = await fetch(own(`${API}/search?publisher=DU&pubDateFrom=${from}&limit=500`));
  if (!res.ok) throw new Error(`API Sejmu: HTTP ${res.status}`);
  return toList(await res.json());
}

/** Ta sama lista z pamięci CDN (api/nowe.js): szybka, ale może być sprzed kilku godzin. */
export async function fetchQuickList(): Promise<LegalAct[]> {
  const res = await fetch('/nowe.json');
  if (!res.ok) throw new Error(`Szybka lista: HTTP ${res.status}`);
  const data = await res.json();
  addDates(data.dates); // daty poprawione według tekstu aktu
  for (const a of (data.items ?? []) as ApiAct[]) if (a.note) notes.set(a.ELI, a.note);
  return toList(data);
}

/** Wszystkie akty, które dopiero wejdą w życie, także ogłoszone dawno (długie vacatio legis). Gdy Sejm nie odpowiada, bierzemy listę z Workera. */
export async function fetchUpcomingActs(): Promise<LegalAct[]> {
  try {
    const yesterday = new Date(Date.now() - 86400000).toLocaleDateString('sv-SE'); // API pomija podany dzień
    const res = await fetch(own(`${API}/search?publisher=DU&dateEffectFrom=${yesterday}&limit=500`), { signal: AbortSignal.timeout(15000) });
    const { items } = res.ok ? await res.json() : {};
    if (Array.isArray(items) && items.length) return items.map(convert);
  } catch (e) { console.warn('Kalendarz: API Sejmu nie odpowiada', e); }
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 15000);
  try {
    const res = await fetch(`${WORKER_URL}/upcoming`, { signal: ctrl.signal });
    if (!res.ok) throw new Error(`Worker: HTTP ${res.status}`);
    const data = await res.json();
    return (Array.isArray(data.acts) ? data.acts as ApiAct[] : []).map(convert);
  } finally {
    clearTimeout(timer);
  }
}

/** Przepisy, które wchodzą w życie w innym dniu niż reszta aktu: osobny wpis na każdy termin (api/_etapy.js). */
export async function fetchParts(): Promise<LegalAct[]> {
  const res = await fetch('/etapy.json');
  if (!res.ok) throw new Error(`Terminy części przepisów: HTTP ${res.status}`);
  const { items } = await res.json() as { items: (ApiAct & { parts: { date: string; what: string }[] })[] };
  return items.flatMap(({ parts, ...raw }) => {
    const act = convert(raw);
    return parts.map(p => ({ ...act, effectiveDate: p.date, part: { what: p.what, act } }));
  });
}

const pending = new Map<string, Promise<LegalAct>>();

/** Pojedynczy akt po adresie ELI, np. "DU/2026/1539". Równoczesne pytania o ten sam akt dzielą jedno pobranie. */
export function fetchActByEli(eli: string): Promise<LegalAct> {
  let job = pending.get(eli);
  if (!job) {
    job = fetch(own(`${API}/${eli}`)).then(async res => {
      if (!res.ok) throw new Error(`API Sejmu: HTTP ${res.status}`);
      return convert(await res.json());
    }).finally(() => pending.delete(eli));
    pending.set(eli, job);
  }
  return job;
}

export interface LawState { pdf?: string; next?: { date: string; count: number }; last?: string }
const lawStates = new Map<string, LawState>();

/** Aktualny tekst ustawy i dzień jej najbliższej zmiany, z terminami odczytanymi z przepisów (api/_terminy.js). */
export async function fetchLawState(slug: string): Promise<LawState> {
  const known = lawStates.get(slug);
  if (known) return known;
  const res = await fetch(`/ustawa/${slug}/stan.json`);
  if (!res.ok) throw new Error(`Stan ustawy: HTTP ${res.status}`);
  const state: LawState = await res.json();
  lawStates.set(slug, state);
  return state;
}

/** Sygnatura wpisana w wyszukiwarkę: „Dz.U. 2024 poz. 1061”, „2024 poz 1061”, „2024/1061”. */
export const parseSignature = (query: string): { year: number; pos: number } | null => {
  const m = query.match(/(?:^|\D)((?:19|20)\d{2})\s*(?:r\.?)?\s*(?:,\s*)?(?:poz\.?|\/)\s*(\d{1,5})\b/i);
  return m ? { year: Number(m[1]), pos: Number(m[2]) } : null;
};

/**
 * Obowiązujący tekst jednolity ustawy, której nazwę ktoś wpisał („VAT”, „kodeks pracy”). Wyniki są od najnowszych,
 * więc bez tego ustawa ginęłaby pod swoimi nowelizacjami.
 */
function mainAct(acts: LegalAct[], terms: string[]): LegalAct | undefined {
  const wanted = terms.map(fold);
  return acts
    .filter(a => isConsolidated(a) && !a.dead)
    .map(a => ({ a, name: fold(a.title.split(/jednolitego tekstu ustawy\s+/i)[1] ?? '').replace(/^z dnia .+? r\.\s*/, '').replace(/^[-–]\s*/, '') }))
    .filter(({ name }) => wanted.some(t => name.includes(t) && name.length <= t.length + 14))
    .sort((x, y) => x.name.length - y.name.length)[0]?.a;
}

/**
 * Wyszukiwanie w całym Dzienniku Ustaw (nie tylko w ostatnich 30 dniach) – po tytule albo sygnaturze.
 * API Sejmu zwraca najnowsze akty jako pierwsze.
 */
export async function searchAllActs(query: string, signal?: AbortSignal): Promise<{ acts: LegalAct[]; total: number }> {
  const sig = parseSignature(query);
  if (sig) {
    const res = await fetch(own(`${API}/DU/${sig.year}/${sig.pos}`), { signal });
    if (res.status === 404) return { acts: [], total: 0 };
    if (!res.ok) throw new Error(`API Sejmu: HTTP ${res.status}`);
    return { acts: [convert(await res.json())], total: 1 };
  }
  // Tylko litery, cyfry i zwykła interpunkcja – znaki typu < > API Sejmu odrzuca bez odpowiedzi
  const terms = queryTerms(query).map(t => t.replace(/[^\p{L}\p{N}\s.,()§/-]/gu, ' ').replace(/\s+/g, ' ').trim()).filter(t => t.length >= 2);
  if (!terms.length) return { acts: [], total: 0 };
  const results = await Promise.all(terms.map(async t => {
    const res = await fetch(own(`${API}/search?publisher=DU&title=${encodeURIComponent(t)}&limit=20`), { signal });
    if (res.status === 400 || res.status === 404) return { items: [] as ApiAct[], total: 0 };
    if (!res.ok) throw new Error(`API Sejmu: HTTP ${res.status}`);
    const data = await res.json();
    return { items: (Array.isArray(data.items) ? data.items : []) as ApiAct[], total: Number(data.totalCount) || 0 };
  }));
  const seen = new Set<string>();
  const acts = results.flatMap(r => r.items).map(convert).filter(a => !seen.has(a.id) && seen.add(a.id))
    .sort((a, b) => b.publicationDate.localeCompare(a.publicationDate) || b.position - a.position);
  const main = mainAct(acts, terms);
  return { acts: main ? [main, ...acts.filter(a => a !== main)] : acts, total: results.reduce((n, r) => n + r.total, 0) };
}
