// Wspólne funkcje stron publicznych (strony aktów, archiwum, RSS, widżet, kalendarz).
// Pliki w /api zaczynające się od „_” Vercel traktuje jako zwykły kod, a nie jako adresy.
// Dane: oficjalne API Sejmu RP (ELI). Bez ciasteczek, bez śledzenia.

import { createHash } from 'node:crypto';

export const SITE = 'https://app.zmiennikprawny.pl';
export const LANDING = 'https://zmiennikprawny.pl';
const SEJM = 'https://api.sejm.gov.pl/eli/acts';
export const WORKER = 'https://ai.zmiennikprawny.pl';
const TZ = 'Europe/Warsaw';

// ─── Pobieranie danych ──────────────────────────────────────────────────────

async function getJson(url, timeoutMs = 9000) {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(url, { signal: ctrl.signal, headers: { Accept: 'application/json' } });
    if (res.status === 404) return null;
    if (!res.ok) throw new Error(`HTTP ${res.status} ${url}`);
    return await res.json();
  } finally {
    clearTimeout(t);
  }
}

/** Jeden akt z pełnymi danymi (odniesienia, druki sejmowe) albo null, gdy nie istnieje. */
export const fetchAct = (year, pos, timeoutMs) => getJson(`${SEJM}/DU/${year}/${pos}`, timeoutMs);

/** Akty opublikowane od podanego dnia (pełne pola wyszukiwarki: wejście w życie, słowa kluczowe). */
export async function fetchRecent(days = 30) {
  const from = new Date(Date.now() - days * 864e5).toISOString().slice(0, 10);
  const items = [];
  // Najwyżej 3 strony po 500 (90 dni to zwykle ok. 450 aktów)
  for (let offset = 0; offset < 1500; offset += 500) {
    const data = await getJson(`${SEJM}/search?publisher=DU&pubDateFrom=${from}&limit=500${offset ? `&offset=${offset}` : ''}`);
    const page = Array.isArray(data?.items) ? data.items : [];
    items.push(...page);
    if (page.length < 500) break;
  }
  const seen = new Set();
  return sortActs(items.filter(a => a?.ELI && !seen.has(a.ELI) && seen.add(a.ELI)));
}

/** Akty, które wchodzą w życie danego dnia (RRRR-MM-DD). */
export async function fetchEffective(date) {
  const data = await getJson(`${SEJM}/search?publisher=DU&dateEffect=${date}&limit=500`);
  return sortActs((Array.isArray(data?.items) ? data.items : []).filter(a => a?.ELI && String(a.entryIntoForce || '').slice(0, 10) === date));
}

/** Akty ogłoszone między dwiema datami (włącznie) – pełne pola wyszukiwarki, strona po stronie. */
export async function fetchPublished(from, to) {
  const url = offset => `${SEJM}/search?publisher=DU&pubDateFrom=${from}&pubDateTo=${to}&limit=500${offset ? `&offset=${offset}` : ''}`;
  const first = await getJson(url(0), 12000);
  const items = Array.isArray(first?.items) ? [...first.items] : [];
  const total = Math.min(Number(first?.totalCount) || items.length, 5000);
  const rest = [];
  for (let offset = 500; offset < total; offset += 500) rest.push(getJson(url(offset), 12000));
  for (const page of await Promise.all(rest)) if (Array.isArray(page?.items)) items.push(...page.items);
  const seen = new Set();
  return sortActs(items.filter(a => a?.ELI && !seen.has(a.ELI) && seen.add(a.ELI)));
}

/** Akty, które dopiero wejdą w życie – lista składana przez Workera (także z długim vacatio legis). */
export async function fetchUpcoming() {
  const data = await getJson(`${WORKER}/upcoming`, 6000);
  return Array.isArray(data?.acts) ? data.acts : [];
}

/** Wszystkie akty z rocznika (lekka lista: tytuł, rodzaj, data ogłoszenia). */
export async function fetchYear(year) {
  const data = await getJson(`${SEJM}/DU/${year}`, 15000);
  return Array.isArray(data?.items) ? data.items : [];
}

/**
 * Wyjaśnienie AI tylko z pamięci Workera – strona nigdy nie zleca nowego (koszty, limity).
 * Starszy Worker nie zna trybu „tylko z pamięci”, więc najpierw sprawdzamy, czy go obsługuje.
 */
export async function fetchCachedSummary(eli) {
  try {
    const health = await getJson(`${WORKER}/health`, 3000);
    if (!health?.features?.includes('cached-only')) return null;
    const s = await getJson(`${WORKER}/summary?eli=${encodeURIComponent(eli)}&cached=1`, 4000);
    return s && s.czego ? s : null;
  } catch {
    return null;
  }
}

export const sortActs = list => [...list].sort((a, b) =>
  (b.promulgation || '').localeCompare(a.promulgation || '') || b.year - a.year || b.pos - a.pos);

// ─── Opis aktu (tak samo jak w aplikacji: src/app/services/isapService.ts) ──

export function category(type = '', title = '') {
  const t = (type || title).toLowerCase();
  if (t.startsWith('ustawa')) return { id: 'ustawa', label: 'Ustawa', cls: 'u' };
  if (t.startsWith('rozporządzenie')) return { id: 'rozporzadzenie', label: 'Rozporządzenie', cls: 'r' };
  if (t.startsWith('obwieszczenie') || t.startsWith('ogłoszenie')) return { id: 'obwieszczenie', label: 'Obwieszczenie', cls: 'o' };
  return { id: 'inne', label: type || 'Inny akt', cls: 'i' };
}

// Organ wydający: najpierw z tytułu aktu, releasedBy z API tylko zapasowo (src/shared/organ.js)
import { issuingBody } from '../src/shared/organ.js';
import { deadText, isConsolidated, isDead, isPartlyInForce, isPending, newerText } from '../src/shared/status.js';
import { entryPlan, entryStages, otherDates } from '../src/shared/wejscie.js';
export { deadText, entryPlan, entryStages, isConsolidated, isDead, isPartlyInForce, isPending, issuingBody, newerText };

const SWAP = {
  'energetyczna gospodarka': 'gospodarka energetyczna', 'finansowa gospodarka': 'gospodarka finansowa',
  'przeciwpożarowa ochrona': 'ochrona przeciwpożarowa', 'badawczo-rozwojowe jednostki': 'jednostki badawczo-rozwojowe',
  'dyplomatyczne przedstawicielstwa': 'przedstawicielstwa dyplomatyczne', 'emerytalne programy': 'programy emerytalne',
  'farmaceutyczne środki': 'środki farmaceutyczne', 'konsularne urzędy': 'urzędy konsularne', 'medyczne wyroby': 'wyroby medyczne',
  'rentgenowskie aparaty': 'aparaty rentgenowskie', 'socjalna działalność': 'działalność socjalna',
  'weterynaryjna służba': 'służba weterynaryjna', 'elektroniczne urządzenia': 'urządzenia elektroniczne',
};
function naturalKeyword(k) {
  k = String(k).trim();
  if (SWAP[k]) return SWAP[k];
  const m = k.match(/^(.+?) (prawo|postępowanie)( .+)?$/);
  return m ? `${m[2]} ${m[1]}${m[3] ?? ''}` : k;
}
export const topicsOf = a => [...new Set((a.keywords || []).filter(Boolean).map(naturalKeyword))];

/** Czy akt pasuje do tematu – jak wyszukiwarka aplikacji: tytuł, sygnatura, organ, słowa kluczowe. */
export function matchesTopic(a, topic) {
  const q = String(topic || '').trim().toLowerCase();
  if (!q) return true;
  const hay = [a.title, `dz.u. ${a.year} poz. ${a.pos}`, issuingBody(a) || '', ...(a.keywords || []), ...topicsOf(a)]
    .join(' | ').toLowerCase();
  return q.split(/\s*,\s*/).filter(Boolean).some(part => part.split(/\s+/).every(w => hay.includes(w)));
}

/** „podatek dochodowy od osób fizycznych” → „podatek-dochodowy-od-osob-fizycznych” (adresy stron tematów). */
const fold = s => String(s).toLowerCase().replace(/ł/g, 'l').normalize('NFD').replace(/[\u0300-\u036f]/g, '');
export const slugify = s => fold(s).replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 80);

/** Czy akt ma temat (słowo kluczowe ISAP) o podanym adresie. */
export const hasTopicSlug = (a, slug) => topicsOf(a).some(t => slugify(t) === slug);

/** Końcówka imiesłowu do rodzaju aktu: ustawa ogłoszona, rozporządzenie ogłoszone, wyrok ogłoszony. */
export const genderEnding = label => (/a$/i.test(label) ? 'a' : /e$/i.test(label) ? 'e' : 'y');

const pad = (n, len) => String(n).padStart(len, '0');
export const signature = a => `Dz.U. ${a.year} poz. ${a.pos}`;
export const actPath = a => `/akt/${a.year}/${a.pos}`;
export const actUrl = a => `${SITE}${actPath(a)}`;
export const appUrl = a => `${SITE}/#/DU/${a.year}/${a.pos}`;
export const pdfUrl = a => `https://isap.sejm.gov.pl/isap.nsf/download.xsp/WDU${a.year}${pad(a.pos, 7)}/O/D${a.year}${pad(a.pos, 4)}.pdf`;
export const isapUrl = a => `https://isap.sejm.gov.pl/isap.nsf/DocDetails.xsp?id=WDU${a.year}${pad(a.pos, 7)}`;

// ─── Daty (zawsze czas polski) ──────────────────────────────────────────────

export const todayPl = () => new Intl.DateTimeFormat('sv-SE', { timeZone: TZ }).format(new Date());
const asDate = iso => new Date(`${String(iso).slice(0, 10)}T12:00:00Z`);
export const fmtDate = iso => (iso ? new Intl.DateTimeFormat('pl-PL', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }).format(asDate(iso)) : '');
/** 20.11.2026 – jak w aplikacji. */
export const fmtNum = iso => (iso ? String(iso).slice(0, 10).split('-').reverse().join('.') : '');
export const fmtShort = iso => (iso ? new Intl.DateTimeFormat('pl-PL', { day: 'numeric', month: 'long', timeZone: 'UTC' }).format(asDate(iso)) : '');
export const daysBetween = (fromIso, toIso) => Math.round((asDate(toIso) - asDate(fromIso)) / 864e5);
export const dni = n => (n === 1 ? '1 dzień' : `${n} dni`);

// ─── Vacatio legis ─────────────────────────────────────────────────────────
// Art. 4 ust. 1 ustawy o ogłaszaniu aktów normatywnych: akt wchodzi w życie „po upływie 14 dni
// od dnia ogłoszenia”. Dnia ogłoszenia się nie liczy, więc akt ogłoszony 1 marca wchodzi w życie
// najwcześniej 16 marca – różnica dat wynosi wtedy 15 dni. To liczymy jako standardowy termin.
export const STANDARD_GAP = 15;

/** Dni kalendarzowe od ogłoszenia w Dzienniku Ustaw do wejścia w życie albo null, gdy brak dat. */
export function vacatioDays(a) {
  const pub = a?.promulgation;
  const eff = a?.entryIntoForce;
  return pub && eff ? daysBetween(pub, eff) : null;
}

/** „wchodzi w życie za 18 dni” / „obowiązuje od 1 stycznia 2027 r.” */
export function effectiveText(iso, today = todayPl()) {
  if (!iso) return null;
  const d = daysBetween(today, iso);
  if (d === 0) return 'wchodzi w życie dziś';
  if (d === 1) return 'wchodzi w życie jutro';
  if (d > 1) return `wchodzi w życie za ${dni(d)}`;
  return `obowiązuje od ${fmtDate(iso)} r.`;
}

export const MONTHS = ['styczeń', 'luty', 'marzec', 'kwiecień', 'maj', 'czerwiec', 'lipiec', 'sierpień', 'wrzesień', 'październik', 'listopad', 'grudzień'];
/** „w grudniu”, „w listopadzie” */
export const MONTHS_LOC = ['styczniu', 'lutym', 'marcu', 'kwietniu', 'maju', 'czerwcu', 'lipcu', 'sierpniu', 'wrześniu', 'październiku', 'listopadzie', 'grudniu'];
const MONTHS_GEN = ['stycznia', 'lutego', 'marca', 'kwietnia', 'maja', 'czerwca', 'lipca', 'sierpnia', 'września', 'października', 'listopada', 'grudnia'];

export function plural(n, one, few, many) {
  const d = n % 10, dd = n % 100;
  if (n === 1) return one;
  return d >= 2 && d <= 4 && (dd < 12 || dd > 14) ? few : many;
}

// ─── HTML ──────────────────────────────────────────────────────────────────

export const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const clip = (s, n) => (s.length > n ? `${s.slice(0, n - 1).replace(/\s+\S*$/, '')}…` : s);

/** Krótki tytuł do <title>: „Rozporządzenie Ministra Zdrowia w sprawie …” bez daty. */
export const shortTitle = t => String(t).replace(/\s+z dnia \d{1,2} \S+ \d{4} r\.\s*/, ' ').replace(/\s+/g, ' ').trim().replace(/([^.\s]{3,})\.$/, '$1');

const ICONS = {
  arrow: '<path d="M5 12h14M13 6l6 6-6 6"/>',
  back: '<path d="M19 12H5M11 6l-6 6 6 6"/>',
  pdf: '<path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"/><path d="M14 3v5h5M9 13h6M9 17h6"/>',
  ext: '<path d="M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5"/>',
  cal: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/>',
  app: '<rect x="6" y="2" width="12" height="20" rx="3"/><path d="M11 18h2"/>',
  bell: '<path d="M6 8a6 6 0 1 1 12 0c0 7 3 9 3 9H3s3-2 3-9M10 21a2 2 0 0 0 4 0"/>',
  rss: '<path d="M4 11a9 9 0 0 1 9 9M4 4a16 16 0 0 1 16 16"/><circle cx="5" cy="19" r="1"/>',
  spark: '<path d="M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8z"/>',
};
export const icon = name => `<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[name]}</svg>`;

const CSS = `
@font-face{font-family:"Hanken Grotesk";src:url(/fonts/hanken-grotesk.woff2) format("woff2");font-weight:400 700;font-display:swap}
:root{--green:#005130;--green-h:#003d24;--mint:#e6f4ed;--mint-h:#d3ecdf;--bg:#fff;--soft:#f9fafb;--ink:#111827;--ink2:#1f2937;--muted:#6b7280;--line:#e5e7eb;--chev:#d1d5db;
--ai-bg:#f4faf6;--ai-line:#cfe6da;--sans:"Hanken Grotesk",ui-sans-serif,system-ui,-apple-system,"Segoe UI",Roboto,"Helvetica Neue",Arial,sans-serif;color-scheme:light dark}
@media (prefers-color-scheme:dark){:root{--green:#6fd3a2;--green-h:#8fe0b8;--mint:#1d4631;--mint-h:#25573e;--bg:#151a18;--soft:#202825;--ink:#f0f3f1;--ink2:#d8dfda;--muted:#b4beb8;--line:#3a4640;--chev:#55635c;--ai-bg:#1b2621;--ai-line:#2f5140}}
*{box-sizing:border-box;margin:0;padding:0}
html{-webkit-text-size-adjust:100%;text-size-adjust:100%}
body{font-family:var(--sans);background:var(--bg);color:var(--ink);line-height:1.5;-webkit-font-smoothing:antialiased}
a{color:inherit}
.wrap{max-width:768px;margin:0 auto;padding:0 20px}
header{border-bottom:1px solid var(--line);padding-top:env(safe-area-inset-top)}
.nav{display:flex;align-items:center;justify-content:space-between;gap:8px;min-height:64px;padding:10px 16px;max-width:768px;margin:0 auto}
.navl{display:flex;align-items:center;gap:10px;min-width:0}
.back{display:flex;align-items:center;gap:6px;min-height:44px;padding-right:12px;margin-right:2px;border-right:1px solid var(--line);color:var(--green);font-weight:500;text-decoration:none;white-space:nowrap}
.brand{display:flex;align-items:center;gap:10px;text-decoration:none;font-weight:700;font-size:20px;letter-spacing:-.025em;min-width:0}
.brand span{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.brand img{width:40px;height:40px;border-radius:12px;flex:none;box-shadow:0 1px 2px rgba(0,0,0,.08)}
@media (max-width:480px){.brand{font-size:17px;gap:8px}.brand img{width:34px;height:34px}.back span{display:none}.back{padding-right:8px}.nav{padding:10px 12px}}
.nav-cta{display:inline-flex;align-items:center;gap:6px;min-height:40px;padding:0 15px;border-radius:999px;background:var(--green);color:#fff;text-decoration:none;font-weight:500;font-size:14px;white-space:nowrap}
.nav-cta:hover{background:var(--green-h)}
.nav-cta .sm{display:none}
@media (max-width:480px){.nav-cta .lg{display:none}.nav-cta .sm{display:inline}.nav-cta{padding:0 13px;min-height:38px}}
@media (max-width:359px){.brand span{display:none}}
@media (prefers-color-scheme:dark){.nav-cta{background:#1f7a52;color:#fff}.nav-cta:hover{background:#25905f}}
main{padding:20px 0 40px}
main .wrap>*+*{margin-top:20px}
main .wrap>h2+*{margin-top:0}
.crumbs{font-size:12.5px;color:var(--muted);display:flex;flex-wrap:wrap;gap:6px}
.crumbs a{text-decoration:none}.crumbs a:hover{color:var(--green);text-decoration:underline}
.pills{display:flex;flex-wrap:wrap;align-items:center;gap:6px}
.pill{font-size:12px;font-weight:500;padding:4px 10px;border-radius:999px;background:#f3f4f6;color:#374151;line-height:1.35}
.pill.u{background:#fef3c7;color:#92400e}.pill.r{background:#e0f2fe;color:#075985}.pill.o{background:#ede9fe;color:#5b21b6}.pill.n{background:var(--mint);color:var(--green)}.pill.x{background:#fee2e2;color:#991b1b}.pill.b{background:#dbeafe;color:#1e40af}
.pill.plain{background:none;color:var(--muted);padding-left:2px}
@media (prefers-color-scheme:dark){.pill{background:#1f2937;color:#d1d5db}.pill.u{background:rgba(120,53,15,.4);color:#fde68a}.pill.r{background:rgba(12,74,110,.4);color:#bae6fd}.pill.o{background:rgba(76,29,149,.4);color:#ddd6fe}.pill.x{background:rgba(127,29,29,.4);color:#fecaca}.pill.b{background:rgba(30,58,138,.4);color:#bfdbfe}.pill.plain{background:none}}
h1{font-size:24px;font-weight:700;line-height:1.375;color:var(--ink)}
h2{font-size:14px;font-weight:600;color:var(--muted);margin-bottom:8px}
.lead{color:var(--ink2)}
.etapy{list-style:none;margin-top:12px;border-top:1px solid var(--ink)}
.etapy li{padding:10px 0;border-bottom:1px solid var(--line);color:var(--ink2)}
.etapy b{color:var(--ink);font-weight:600}
.etapy small{font-size:inherit;color:var(--muted)}
.etapy span{display:block}
@media(min-width:560px){.etapy li{display:flex;gap:24px}.etapy .d{flex:0 0 250px}}
.facts{display:grid;grid-template-columns:1fr 1fr;gap:12px}
@media (max-width:640px){.facts{grid-template-columns:1fr}}
.fact{background:var(--soft);border-radius:12px;padding:16px}
.fact dt{font-size:12px;color:var(--muted);margin-bottom:4px}
.fact dd{font-weight:600;color:var(--ink)}
.fact dd small{display:block;font-weight:400;font-size:12px;color:var(--muted);margin-top:2px}
.fact dd a{color:var(--green);text-decoration:none}.fact dd a:hover{text-decoration:underline}
.tags{display:flex;flex-wrap:wrap;gap:8px}
.tag{display:inline-flex;align-items:center;min-height:36px;padding:0 12px;border-radius:999px;background:var(--mint);color:var(--green);font-size:14px;text-decoration:none}
.tag:hover{background:var(--mint-h)}
.ai{background:var(--ai-bg);border:1px solid var(--ai-line);border-radius:16px;padding:16px 18px}
.ai .ttl{display:flex;align-items:center;gap:8px;font-weight:600;color:var(--ink)}
.ai .ttl svg{color:var(--green)}
.ai h3{font-size:14px;font-weight:600;color:var(--muted);margin:14px 0 4px}
.ai p,.ai li{color:var(--ink2)}
.ai ul{padding-left:20px}.ai li{margin:4px 0}
.ai details{border-top:1px solid var(--ai-line);padding:9px 0}
.ai summary{cursor:pointer;font-weight:500;color:var(--ink)}
.ai details p{margin-top:6px}
.ai .note{font-size:12px;color:var(--muted);margin-top:12px}
.ai a{color:var(--green);font-weight:500}
.btns{display:grid;gap:8px}
.btns .row{display:grid;grid-template-columns:1fr 1fr;gap:8px}
.btns .row>:last-child:nth-child(odd){grid-column:1/-1}
@media (max-width:640px){.btns .row{grid-template-columns:1fr}}
.btn{display:flex;align-items:center;justify-content:center;gap:8px;min-height:44px;padding:0 16px;border-radius:12px;border:1px solid var(--line);text-decoration:none;font-weight:500;font-size:14px;color:var(--ink2);background:transparent;cursor:pointer;font-family:inherit}
.btn:hover{border-color:var(--green);color:var(--green)}
.btn.primary{min-height:48px;font-size:16px;background:var(--green);border-color:var(--green);color:#fff;box-shadow:0 1px 2px rgba(0,0,0,.06)}
.btn.primary:hover{background:var(--green-h);color:#fff}
@media (prefers-color-scheme:dark){.btn.primary{background:#1f7a52;border-color:#1f7a52}.btn.primary:hover{background:#25905f}}
.list{list-style:none;margin-left:-20px;margin-right:-20px}
.list li+li{border-top:1px solid var(--line)}
.list a{display:flex;align-items:flex-start;gap:12px;padding:16px 20px;text-decoration:none}
.list a:hover{background:var(--soft)}
.list .c{flex:1;min-width:0}
.list .c .pills{margin-bottom:6px}
.list .t{display:block;font-weight:600;line-height:1.375;color:var(--ink)}
.list .m{display:block;font-size:14px;color:var(--muted);margin-top:6px}
.list .m b{font-weight:500;color:var(--ink2)}
.list .m i{display:inline-block;width:4px;height:4px;border-radius:50%;background:var(--chev);vertical-align:middle;margin:0 8px 0 4px}
.list .d{display:block;font-size:14px;color:var(--ink2);margin-top:4px}
.list .chev{flex:none;color:var(--chev);margin-top:8px}
.day{position:sticky;top:0;z-index:2;margin:0 -20px;padding:8px 20px;font-size:12px;font-weight:600;letter-spacing:.04em;text-transform:uppercase;color:var(--muted);background:rgba(249,250,251,.95);border-top:1px solid var(--line);border-bottom:1px solid var(--line);-webkit-backdrop-filter:blur(8px);backdrop-filter:blur(8px)}
.day span{font-weight:400;text-transform:none;letter-spacing:0;margin-left:8px}
.day small{display:block;font-weight:400;text-transform:none;letter-spacing:0;font-size:12px;margin-top:2px}
@media (prefers-color-scheme:dark){.day{background:rgba(18,25,22,.95)}}
main .wrap>.day+.list,main .wrap>.list+.day{margin-top:0}
.months{display:flex;flex-wrap:wrap;gap:8px}
.months a{display:inline-flex;min-height:40px;align-items:center;padding:0 14px;border-radius:999px;text-decoration:none;font-size:14px;background:#f3f4f6;color:#374151}
.months a:hover{background:#e5e7eb}
.months a[aria-current]{background:var(--green);color:#fff}
@media (prefers-color-scheme:dark){.months a{background:#29322d;color:#d8dfda}.months a:hover{background:#333e38}.months a[aria-current]{background:#1f7a52}}
.tl{list-style:none;border-left:2px solid var(--line);margin-left:6px}
.tl li{position:relative;padding-left:16px}
.tl li+li{margin-top:12px}
.tl li::before{content:"";position:absolute;left:-7px;top:6px;width:12px;height:12px;border-radius:50%;border:2px solid #d1d5db;background:var(--bg);box-sizing:border-box}
.tl li.first::before{background:var(--green);border-color:var(--green)}
.tl .w{display:block;font-size:14px;color:var(--ink2)}
.tl li.first .w{font-weight:600;color:var(--ink)}
.tl .when{display:block;font-size:12px;color:var(--muted)}
.tl .when .where{font-weight:600;color:var(--ink2)}
.tl .hint{display:block;font-size:13px;line-height:1.45;color:var(--muted);margin-top:3px}
.tl .why summary{display:block;cursor:pointer;list-style:none;border-radius:6px}
.tl .why summary::-webkit-details-marker{display:none}
.tl .why summary:hover .w{color:var(--green)}
.tl .why .ico{display:inline-block;vertical-align:-2px;margin-left:6px;color:var(--green);opacity:.55;transition:opacity .15s}
.tl .why summary:hover .ico,.tl .why[open] .ico{opacity:1}
@media (prefers-color-scheme:dark){.tl li::before{border-color:#55635c}}
.box{background:var(--ai-bg);border:1px solid var(--ai-line);border-radius:16px;padding:14px 16px;font-size:14px;color:var(--ink2)}
.box a{color:var(--green);font-weight:500}
.note-s{font-size:12px;color:var(--muted)}
code,pre{font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:13px}
pre{background:var(--soft);border:1px solid var(--line);border-radius:12px;padding:12px 14px;overflow-x:auto;white-space:pre-wrap;word-break:break-all}
footer{border-top:1px solid var(--line);padding:22px 0 calc(30px + env(safe-area-inset-bottom));font-size:12px;color:var(--muted);text-align:center}
footer nav{display:flex;flex-wrap:wrap;justify-content:center;gap:0 10px;margin-top:6px;font-size:13px}
footer a{text-decoration:none;display:inline-flex;align-items:center;min-height:40px;padding:0 4px}footer p a{display:inline;padding:0;min-height:0}footer a:hover{color:var(--green)}
.list .m.url{word-break:break-all}
:focus-visible{outline:3px solid #7fc7a4;outline-offset:2px;border-radius:8px}
`;

// Cloudflare Web Analytics: ten sam token co w aplikacji (index.html), bez ciasteczek.
const BEACON = `<script type="module" src="https://static.cloudflareinsights.com/beacon.min.js" data-cf-beacon='{"token": "b5dc578e51b3411e81f23decb364fbd8"}'></script>`;

/** Cała strona: nagłówek jak na zmiennikprawny.pl, treść, stopka z zastrzeżeniem. */
export function page({ title, description, path, body, jsonLd = [], robots = 'index, follow', ogType = 'website', back = null, image = null, css = '' }) {
  const img = image || `${SITE}/og-image.png`;
  const url = `${SITE}${path}`;
  const ld = jsonLd.map(o => `<script type="application/ld+json">${JSON.stringify(o).replace(/</g, '\\u003c')}</script>`).join('\n');
  return `<!DOCTYPE html>
<html lang="pl">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>${esc(title)}</title>
<meta name="description" content="${esc(description)}">
<meta name="robots" content="${robots}">
<link rel="canonical" href="${esc(url)}">
<meta property="og:type" content="${ogType}">
<meta property="og:site_name" content="ZmiennikPrawny">
<meta property="og:locale" content="pl_PL">
<meta property="og:url" content="${esc(url)}">
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(description)}">
<meta property="og:image" content="${esc(img)}">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta property="og:image:alt" content="${esc(title)}">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:image" content="${esc(img)}">
<link rel="icon" href="/favicon.ico" sizes="any">
<link rel="icon" type="image/png" sizes="48x48" href="/favicon-48.png">
<link rel="apple-touch-icon" href="/apple-touch-icon.png">
<link rel="alternate" type="application/rss+xml" title="ZmiennikPrawny – nowe akty z Dziennika Ustaw" href="${SITE}/rss">
<meta name="theme-color" content="#005130">
<style>${CSS}${css}</style>
${ld}
</head>
<body>
<header><div class="nav">
<div class="navl">${back ? `<a class="back" href="${esc(back.href)}" aria-label="Wstecz: ${esc(back.label || 'lista')}">${icon('back')}<span>${esc(back.label || 'Wstecz')}</span></a>` : ''}
<a class="brand" href="${LANDING}/" title="Strona projektu zmiennikprawny.pl"><img src="/icon-192.png" alt="" width="40" height="40"><span>ZmiennikPrawny</span></a></div>
<a class="nav-cta" href="${SITE}/"><span class="lg">Otwórz aplikację</span><span class="sm">Aplikacja</span></a>
</div></header>
<main><div class="wrap">
${body}
</div></main>
<footer><div class="wrap" data-nosnippet>
<p>ZmiennikPrawny jest niezależną aplikacją, a nie serwisem Sejmu RP. Informacje na tej stronie nie są poradą prawną – moc prawną ma wyłącznie tekst w Dzienniku Ustaw. Dane: API Sejmu RP.</p>
<nav><a href="${LANDING}/">zmiennikprawny.pl</a>
<a href="/akty">Nowe akty</a>
<a href="/projekty">Projekty ustaw</a>
<a href="/egzamin">Egzamin na aplikację</a>
<a href="/kalendarz">Kalendarz</a>
<a href="/vacatio-legis">Vacatio legis</a>
<a href="/dla-stron">Widżet i RSS</a>
<a href="${LANDING}/prywatnosc">Prywatność</a>
<a href="${LANDING}/regulamin">Regulamin</a></nav>
</div></footer>
${BEACON}
</body>
</html>`;
}

export function notFound(res, message = 'Nie ma takiej strony') {
  const html = page({
    title: `${message} – ZmiennikPrawny`,
    description: message,
    path: '/akty',
    robots: 'noindex, follow',
    body: `<h1>${esc(message)}</h1><p class="lead">Sprawdź adres albo zobacz <a href="/akty">najnowsze akty z Dziennika Ustaw</a>.</p>`,
  });
  return send(res, 404, html, 'text/html', 300);
}

// Content-Security-Policy dla stron HTML: skrypty tylko z tej domeny i te wbudowane w stronę,
// które sami napisaliśmy (rozpoznawane po skrócie SHA-256). Wstrzyknięty obcy skrypt się nie uruchomi.
const INLINE_SCRIPT = /<script(?![^>]*\b(?:src=|type="application\/ld\+json"))[^>]*>([\s\S]*?)<\/script>/g;
function cspFor(html) {
  const hashes = [...String(html).matchAll(INLINE_SCRIPT)]
    .map(m => `'sha256-${createHash('sha256').update(m[1], 'utf8').digest('base64')}'`);
  return [
    "default-src 'self'",
    ["script-src 'self' https://static.cloudflareinsights.com", ...new Set(hashes)].join(' '),
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data:",
    "connect-src 'self' https://cloudflareinsights.com",
    "frame-src 'self'",
    "frame-ancestors 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "object-src 'none'",
  ].join('; ');
}

export function send(res, status, body, type, maxAge = 3600, extra = {}) {
  res.statusCode = status;
  res.setHeader('Content-Type', `${type}; charset=utf-8`);
  if (type === 'text/html' && !Object.keys(extra).some(k => k.toLowerCase() === 'content-security-policy')) {
    res.setHeader('Content-Security-Policy', cspFor(body));
  }
  // Pamięć Vercela: odpowiedź świeża przez maxAge, potem podawana dalej, gdy w tle pobiera się nowa.
  res.setHeader('Cache-Control', status < 400 || status === 404
    ? `public, max-age=300, s-maxage=${maxAge}, stale-while-revalidate=86400`
    : 'no-store');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  for (const [k, v] of Object.entries(extra)) res.setHeader(k, v);
  res.end(body);
}

export function serverError(res, e) {
  console.error(e);
  const html = page({
    title: 'Chwilowy problem z danymi – ZmiennikPrawny',
    description: 'API Sejmu chwilowo nie odpowiada.',
    path: '/akty',
    robots: 'noindex, follow',
    body: '<h1>API Sejmu chwilowo nie odpowiada</h1><p class="lead">Spróbuj ponownie za kilka minut albo otwórz <a href="/">aplikację</a>.</p>',
  });
  return send(res, 503, html, 'text/html', 0, { 'Retry-After': '300' });
}

/** Wiersz listy aktów (archiwum, najnowsze, powiązane). */
export function actItem(a, today = todayPl()) {
  const cat = category(a.type, a.title);
  const pub = a.promulgation;
  const isNew = pub && daysBetween(pub, today) <= 7;
  const eff = isDead(a) ? deadText(a) : a.entryIntoForce ? effectiveText(a.entryIntoForce, today) : null;
  const other = isDead(a) ? '' : otherDates(entryPlan(a), a.entryIntoForce, today, fmtNum);
  const topic = topicsOf(a)[0];
  return `<li><a href="${actPath(a)}"><span class="c"><span class="pills"><span class="pill ${cat.cls}">${esc(cat.label)}</span>${isNew ? '<span class="pill n">Nowy</span>' : ''}${topic ? `<span class="pill plain">${esc(topic)}</span>` : ''}</span><span class="t">${esc(a.title)}</span><span class="m"><b>${esc(signature(a))}</b>${eff ? `<i></i>${esc(eff)}` : ''}${other ? `<i></i>${esc(other)}` : ''}</span></span>${CHEV}</a></li>`;
}

/** Strzałka na końcu wiersza listy – jak w aplikacji. */
export const CHEV = '<svg class="chev" viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m9 18 6-6-6-6"/></svg>';
