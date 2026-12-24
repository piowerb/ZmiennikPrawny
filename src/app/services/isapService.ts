import { fixDates } from '../../shared/daty.js';
import { lawByAct, lawTopic } from '../../shared/ustawy.js';
import { LegalAct, LegalActCategory } from '../types/LegalAct';
import { naturalKeyword } from '../lib/keywords';
import { fold, searchTerms } from '../lib/text';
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
}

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
  return toList(await res.json());
}

/**
 * Akty, które dopiero wejdą w życie – także opublikowane dawno (długie vacatio legis).
 * Listę składa Worker, bo API Sejmu nie wyszukuje po zakresie dat wejścia w życie.
 */
export async function fetchUpcomingActs(): Promise<LegalAct[]> {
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

/** Aktualny tekst ustawy i dzień jej najbliższej zmiany. */
export async function fetchLawState(year: number, pos: number): Promise<LawState> {
  const id = `${year}/${pos}`;
  const known = lawStates.get(id);
  if (known) return known;
  const res = await fetch(own(`${API}/DU/${id}`));
  if (!res.ok) throw new Error(`API Sejmu: HTTP ${res.status}`);
  const a: ApiAct = await res.json();
  const today = todayPl();
  const dates = (a.references?.['Akty zmieniające'] ?? []).map(r => String(r.date ?? '').slice(0, 10)).filter(Boolean).sort();
  const next = dates.find(d => d > today);
  const text = a.texts?.find(t => t.type === 'U')?.fileName;
  const state: LawState = {
    pdf: text && `${API}/DU/${id}/text/U/${encodeURIComponent(text)}`,
    next: next ? { date: next, count: dates.filter(d => d === next).length } : undefined,
    last: dates.filter(d => d <= today).at(-1),
  };
  lawStates.set(id, state);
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
  const terms = searchTerms(query).map(t => t.replace(/[^\p{L}\p{N}\s.,()§/-]/gu, ' ').replace(/\s+/g, ' ').trim()).filter(t => t.length >= 2);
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
