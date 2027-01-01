// Wspólne funkcje stron publicznych (strony aktów, archiwum, RSS, widżet, kalendarz).
// Pliki w /api zaczynające się od „_” Vercel traktuje jako zwykły kod, a nie jako adresy.
// Dane: oficjalne API Sejmu RP (ELI). Bez ciasteczek, bez śledzenia.

import { createHash } from 'node:crypto';
import { actsDated, fixDates } from '../src/shared/daty.js';

/** Od tego roku każdy akt ma stałą publiczną stronę; starsze otwiera aplikacja. */
export const FIRST_YEAR = 2025;
export const SITE = 'https://app.zmiennikprawny.pl';
export const LANDING = 'https://zmiennikprawny.pl';
const SEJM = 'https://api.sejm.gov.pl/eli/acts';
export const WORKER = 'https://ai.zmiennikprawny.pl';
const TZ = 'Europe/Warsaw';

// ─── Pobieranie danych ──────────────────────────────────────────────────────

const wait = ms => new Promise(r => setTimeout(r, ms));
const SLOW = 3500;

/** API Sejmu przy większym ruchu odrzuca pojedyncze zapytania albo długo nie odpowiada.
 *  Druga próba rusza po odmowie albo gdy pierwsza trwa zbyt długo (wygrywa szybsza), trzecia po dwóch odmowach.
 *  Po przekroczeniu czasu z `signal` nie ponawiamy. */
export async function fetchRetry(url, options, slow = SLOW) {
  let done = false;
  const late = () => options?.signal?.aborted;
  const once = async () => {
    const res = await fetch(url, options);
    if (res.status === 429 || res.status >= 500) throw new Error(`HTTP ${res.status} ${url}`);
    done = true;
    return res;
  };
  const first = once();
  const refused = first.then(() => {}, () => late() || wait(400 + Math.random() * 500));
  const second = Promise.race([refused, wait(slow)]).then(() => (done || late() ? first : once()));
  try {
    return await Promise.any([first, second]);
  } catch (e) {
    if (late()) throw e;
    await wait(1200 + Math.random() * 800);
    return fetch(url, options);
  }
}

/** JSON spod adresu albo null, gdy go nie ma (404). */
export async function fetchJson(url, timeoutMs = 12000) {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetchRetry(url, { signal: ctrl.signal, headers: { Accept: 'application/json' } });
    if (res.status === 404) return null;
    if (!res.ok) throw new Error(`HTTP ${res.status} ${url}`);
    return await res.json();
  } finally {
    clearTimeout(t);
    ctrl.abort(); // wolniejsza z dwóch prób nie jest już potrzebna
  }
}

async function getJson(url, timeoutMs) {
  const data = await fetchJson(url, timeoutMs);
  return Array.isArray(data?.items) ? { ...data, items: data.items.map(a => fixDates(a)) } : data && fixDates(data);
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

/** Akty, których API nie znalazło, bo szuka po błędnej dacie z ISAP. */
const missingActs = async (elis, found) => (await Promise.all(elis.filter(eli => !found.some(a => a.ELI === eli)).map(eli => fetchAct(...eli.split('/').slice(1))))).filter(Boolean);

/** Akty, które wchodzą w życie danego dnia (RRRR-MM-DD). */
export async function fetchEffective(date) {
  const data = await getJson(`${SEJM}/search?publisher=DU&dateEffect=${date}&limit=500`);
  const found = (Array.isArray(data?.items) ? data.items : []).filter(a => a?.ELI && String(a.entryIntoForce || '').slice(0, 10) === date);
  return sortActs([...found, ...await missingActs(actsDated(1, date), found)]);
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
  const seen = new Set(), found = items.filter(a => a?.ELI && !seen.has(a.ELI) && seen.add(a.ELI) && !(a.isap?.promulgation && (a.promulgation < from || a.promulgation > to)));
  return sortActs([...found, ...await missingActs(actsDated(0, from, to), found)]);
}

/** Wszystkie akty, które dopiero wejdą w życie, także ogłoszone dawno. Gdy Sejm nie odpowiada, bierzemy listę z Workera. */
export async function fetchUpcoming() {
  try {
    const yesterday = new Date(Date.parse(`${todayPl()}T12:00:00Z`) - 864e5).toISOString().slice(0, 10); // API pomija podany dzień
    const { items } = await getJson(`${SEJM}/search?publisher=DU&dateEffectFrom=${yesterday}&limit=500`, 15000);
    if (items?.length) return items;
  } catch { /* niżej lista zapasowa */ }
  const data = await getJson(`${WORKER}/upcoming`, 6000);
  return Array.isArray(data?.acts) ? data.acts.map(a => fixDates(a)) : [];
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
let askedAt = 0, cachedOnly = false;
export async function fetchCachedSummary(eli) {
  try {
    if (!cachedOnly || Date.now() - askedAt > 600e3) {
      cachedOnly = !!(await getJson(`${WORKER}/health`, 3000))?.features?.includes('cached-only');
      askedAt = Date.now();
    }
    if (!cachedOnly) return null;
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
  if (t.startsWith('ustawa')) return { id: 'ustawa', label: 'Ustawa' };
  if (t.startsWith('rozporządzenie')) return { id: 'rozporzadzenie', label: 'Rozporządzenie' };
  if (t.startsWith('obwieszczenie') || t.startsWith('ogłoszenie')) return { id: 'obwieszczenie', label: 'Obwieszczenie' };
  return { id: 'inne', label: type || 'Inny akt' };
}

// Organ wydający: najpierw z tytułu aktu, releasedBy z API tylko zapasowo (src/shared/organ.js)
import { issuingBody } from '../src/shared/organ.js';
import { deadText, isConsolidated, isDead, isPartlyInForce, isPending, newerText } from '../src/shared/status.js';
import { lead, listTitle } from '../src/shared/tytul.js';
import { entryPlan, entryStages, onlyParts, otherDates } from '../src/shared/wejscie.js';
export { deadText, entryPlan, entryStages, isConsolidated, isDead, isPartlyInForce, isPending, issuingBody, listTitle, newerText };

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
/** Własny obrazek podglądu mają tylko świeże i nadchodzące akty. Rysowanie to najdroższa praca serwera, a roboty pobierały go do każdego aktu z archiwum. */
export const CARD_DAYS = 120;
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

const CSS = `
@font-face{font-family:"Hanken Grotesk";src:url(/fonts/hanken-grotesk.woff2) format("woff2");font-weight:400 700;font-display:swap}
:root{--green:#005130;--green-2:#003d24;--ink:#14211b;--muted:#55635b;--line:#dfe5e1;--soft:#f3f6f4;--mint:#e3f1ea;--red:#a3211a;--na-zieleni:#bcdacb;--ruch:.18s cubic-bezier(.2,.7,.2,1);color-scheme:light}
*{box-sizing:border-box;margin:0;padding:0;-webkit-tap-highlight-color:transparent}
html{-webkit-text-size-adjust:100%;text-size-adjust:100%;touch-action:pan-y;overscroll-behavior:none;overflow-x:clip}
body{font:17px/1.5 "Hanken Grotesk",system-ui,sans-serif;background:#fff;color:var(--ink);-webkit-font-smoothing:antialiased;overflow-x:clip}
@supports (font:-apple-system-body){body{font-family:-apple-system,"Hanken Grotesk",sans-serif}}
a{color:var(--green);text-decoration-thickness:1px;text-underline-offset:3px}
a:hover{text-decoration-thickness:2px}
:focus-visible{outline:3px solid var(--green);outline-offset:3px;border-radius:4px}
b{font-weight:600}
h1,h2{font-weight:600;text-wrap:balance}
ul,ol{list-style:none}
.wrap{max-width:1160px;margin:0 auto;padding-left:max(20px,env(safe-area-inset-left));padding-right:max(20px,env(safe-area-inset-right))}
.vh{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%);white-space:nowrap}

/* pasek z logo i wyszukiwarką zostaje na ekranie przy przewijaniu, tak samo jak w aplikacji */
html{scroll-padding-top:calc(64px + env(safe-area-inset-top))}
header{position:sticky;z-index:20;top:0;padding-top:env(safe-area-inset-top);background:rgba(255,255,255,.94);-webkit-backdrop-filter:blur(20px);backdrop-filter:blur(20px)}
header .wrap{display:flex;align-items:center;gap:12px;min-height:64px}
.brand{display:flex;flex:none;align-items:center;gap:12px;min-height:44px;color:var(--ink);font-size:19px;font-weight:600;letter-spacing:-.015em;text-decoration:none}
.brand img{display:block;width:44px;height:44px;border-radius:11px}
.brand:has(~.szukaj) span{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%)}
.menu{display:none;gap:28px;font-size:15px}
.menu a{display:flex;align-items:center;min-height:44px;border-bottom:2px solid transparent;color:var(--ink);text-decoration:none;white-space:nowrap}
.menu a:hover{color:var(--green)}
.menu a[aria-current]{border-color:var(--green);font-weight:600}
.szukaj{flex:1;min-width:0}
.szukaj::before{content:"";position:absolute;margin:14px 0 0 14px;width:20px;height:20px;background:url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='%2355635b' stroke-width='2' stroke-linecap='round'%3E%3Ccircle cx='11' cy='11' r='8'/%3E%3Cpath d='m21 21-4.3-4.3'/%3E%3C/svg%3E") center/contain no-repeat;pointer-events:none}
.szukaj input,.fact input,.fact select{width:100%;height:48px;padding:0 16px;border:1px solid #7b8a82;border-radius:10px;background:#fff;color:var(--ink);font:inherit;-webkit-appearance:none;appearance:none;transition:border-color var(--ruch),box-shadow var(--ruch)}
.szukaj input{padding-left:42px}
.szukaj input:hover,.fact input:hover,.fact select:hover{border-color:var(--ink)}
.szukaj input:focus,.fact input:focus,.fact select:focus{outline:none;border-color:var(--green);box-shadow:0 0 0 3px var(--mint)}
select{background:#fff url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='12' height='8' fill='none' stroke='%2355635b' stroke-width='2'%3E%3Cpath d='m1 1 5 5 5-5'/%3E%3C/svg%3E") no-repeat right 16px center!important}
input::placeholder{color:#69736d;opacity:1}

main{padding:24px 0 72px}
main .wrap>*+*,.cols>div>*+*{margin-top:20px}
h1{max-width:860px;font-size:34px;line-height:1.12;letter-spacing:-.026em}
@supports (font:-apple-system-body){h1{letter-spacing:-.018em}}
.cols h1{font-size:26px;line-height:1.18;letter-spacing:-.02em}
.cols h1.long{font-size:21px;line-height:1.28;letter-spacing:-.012em}
h2,.day{font-size:21px;line-height:1.25;letter-spacing:-.012em}
main .wrap>h2,main .wrap>section,.cols section{margin-top:48px}
h2+*{margin-top:12px}
.back{display:inline-flex;align-items:center;gap:8px;min-height:44px;text-decoration:none}
.back::before{content:"";width:9px;height:9px;border:solid;border-width:0 0 2px 2px;transform:rotate(45deg)}
.back:hover{text-decoration:underline}
main .wrap>.back+*{margin-top:8px}
.lead{max-width:760px;color:var(--muted)}
.box,.src,.meth{max-width:760px}
.small,.note-s,.box small{font-size:15px;line-height:1.45;color:var(--muted)}
.uwaga{padding:16px 20px;border-radius:10px;background:var(--soft)}

/* Zielona tablica zawsze mówi, od kiedy akt obowiązuje */
.tablica{padding:20px;border-radius:16px;background:var(--green);color:#fff}
.tablica strong{display:block;margin:4px 0 8px;font-size:clamp(32px,10.4vw,46px);font-weight:600;line-height:1.05;letter-spacing:-.035em}
.tablica i{font-style:normal;color:var(--na-zieleni)}
.tablica p+p,.tablica small{color:var(--na-zieleni)}
.tablica.szara{background:var(--soft);color:var(--ink)}
.etapy li{padding:12px 0;border-top:1px solid var(--line)}
.tablica .etapy{margin-top:20px}
.tablica .etapy li{border-color:rgba(255,255,255,.25)}
.tablica .etapy li:last-child{padding-bottom:0}
.etapy small{display:block;font-size:15px}
.etapy span{display:block}

/* Rozkład: dzień po lewej, akty po prawej; na telefonie dzień stoi nad listą */
main .wrap>.dzien{margin-top:36px}
.dzien .day{padding:8px 0 10px;scroll-margin-top:12px}
.day a{color:inherit;text-decoration:none}
.day a:hover{text-decoration:underline}
.day small{display:block;margin-top:4px;font-weight:400;font-size:15px;line-height:1.45;letter-spacing:0;color:var(--muted)}
.dzien .list{margin-top:0}
.list a{position:relative;display:block;margin:0 -16px;padding:14px 16px;border-radius:10px;color:inherit;line-height:1.42;text-decoration:none;transition:background var(--ruch)}
.list a::before{content:"";position:absolute;top:0;left:16px;right:16px;border-top:1px solid var(--line)}
.list a:hover{background:var(--soft)}
.list .t{display:block}
.list .t small{display:block;margin-top:2px;font-size:15px;line-height:1.45;color:var(--muted)}
.list .p,.list .m,.list .m small{font-size:15px;line-height:1.45;color:var(--muted)}
.list .m b{color:var(--ink)}
.list .k{display:none}
.list .p+.m:not(:empty)::before,.list .m+.p::before,.list .m small::before{content:", "}
.list .data{display:flex;flex-wrap:wrap}
.list .data .t{flex:0 0 100%;order:-1;margin-bottom:4px}
.list .t .tytul{display:-webkit-box;max-width:680px;overflow:hidden;-webkit-line-clamp:2;-webkit-box-orient:vertical}
.tj summary{min-height:52px;padding:8px 0;font-weight:400;font-size:15px;color:var(--muted)}
details.tj:last-of-type{border-bottom:0}
.list .data .m+.t+.p::before{content:",\\00a0"}

/* Przebieg prac: kreska łączy etapy, pełna kropka oznacza ostatni z nich */
.przebieg li{position:relative;padding:0 0 24px 28px}
.przebieg li:last-child{padding-bottom:0}
.przebieg span,.przebieg small{display:block}
.przebieg small{margin-top:2px;font-size:15px;line-height:1.45;color:var(--muted)}
.przebieg li::before{content:"";position:absolute;left:5px;top:9px;bottom:-9px;width:2px;background:var(--line)}
.przebieg li:last-child::before{content:none}
.przebieg li::after{content:"";box-sizing:border-box;position:absolute;left:0;top:6px;width:12px;height:12px;border:2px solid #93a69b;border-radius:50%;background:#fff}
.przebieg li:first-child::after{border-color:var(--green);background:var(--green)}
.zmiany{border-bottom:1px solid var(--line)}
.zmiany li{padding:12px 0;border-top:1px solid var(--line)}
.zmiany span{display:block}
.zmiany span+span{font-size:15px;color:var(--muted)}
details{border-top:1px solid var(--line)}
details:last-of-type{border-bottom:1px solid var(--line)}
summary{display:flex;align-items:center;justify-content:space-between;gap:16px;min-height:60px;padding:12px 0;font-weight:600;list-style:none;cursor:pointer}
summary::-webkit-details-marker{display:none}
summary::after{content:"";flex:none;width:9px;height:9px;margin:-5px 4px 0 0;border:solid var(--muted);border-width:0 2px 2px 0;transform:rotate(45deg);transition:transform var(--ruch)}
summary:hover{color:var(--green)}
[open]>summary::after{margin-top:5px;transform:rotate(225deg)}
details>p{margin:-4px 0 20px;padding-right:32px}

.fact{display:block;padding:12px 0;border-top:1px solid var(--line)}
dl.facts{border-bottom:1px solid var(--line)}
form.facts .fact{padding:8px 0;border:0}
.fact dt,.fact>span{display:block;font-size:15px;color:var(--muted)}
.fact>span{margin-bottom:4px}
.fact small{display:block;font-size:15px;line-height:1.45;color:var(--muted)}
.btns{display:flex;flex-wrap:wrap;gap:8px}
.box .btns{margin:12px 0 14px}
.btn{display:inline-flex;align-items:center;justify-content:center;min-height:48px;padding:0 20px;border:0;border-radius:10px;background:var(--soft);color:var(--green);font:inherit;font-weight:600;text-align:center;text-decoration:none;cursor:pointer;transition:background var(--ruch),transform var(--ruch)}
.btn:hover{background:var(--mint)}
.btn:active{transform:scale(.98)}
.btn.primary{background:var(--green);color:#fff}
.btn.primary:hover{background:var(--green-2)}
.months{display:flex;flex-wrap:wrap;gap:0 24px}
.months a{display:inline-flex;align-items:center;min-height:44px}
.months a[aria-current]{color:var(--ink);font-weight:600;text-decoration:none}
.etap{display:grid;grid-template-columns:repeat(4,1fr);gap:8px 4px;font-size:15px;color:var(--muted)}
.etap i{height:4px;border-radius:2px;background:var(--line)}
.etap .ok{background:var(--green)}
.etap .teraz{background:#68b08f}
.etap .weto{background:var(--red)}
.bar{display:block;height:4px;border-radius:2px;background:var(--line);overflow:hidden}
.bar i{display:block;height:100%;border-radius:2px;background:var(--green)}
code,pre{font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:14px}
pre{padding:16px 20px;border-radius:10px;background:var(--soft);white-space:pre-wrap;word-break:break-all}

footer{background:var(--soft);font-size:15px;line-height:1.45;color:var(--muted)}
footer .wrap{display:flex;flex-wrap:wrap;justify-content:space-between;gap:32px 64px;padding-top:48px;padding-bottom:calc(48px + env(safe-area-inset-bottom))}
footer p{max-width:520px}
footer p+p{margin-top:8px}
footer b{color:var(--ink)}
footer nav{display:flex;flex-wrap:wrap;gap:0 clamp(20px,8vw,64px)}
footer li a{display:inline-block;padding:4px 0;color:inherit;text-decoration:none}
footer li a:hover{color:var(--ink);text-decoration:underline}

/* dolny pasek jak w aplikacji; od 1000 px menu jest na górze */
.pasek{position:fixed;z-index:30;inset:auto 0 0;display:flex;justify-content:center;border-top:1px solid var(--line);padding-bottom:env(safe-area-inset-bottom);background:rgba(255,255,255,.94);-webkit-backdrop-filter:blur(20px);backdrop-filter:blur(20px)}
.pasek a{display:flex;flex:1;flex-direction:column;align-items:center;justify-content:center;gap:2px;max-width:110px;min-width:0;height:54px;color:var(--muted);font-size:12px;line-height:1.2;text-decoration:none}
.pasek a[aria-current]{color:var(--green);font-weight:600}
.pasek :focus-visible{outline-offset:-3px}
body{padding-bottom:calc(55px + env(safe-area-inset-bottom))}
@media (max-width:379px){.pasek a{font-size:11px;letter-spacing:-.01em}}
@media (max-width:639px){.btns .btn{flex:1 1 auto}}
@media (min-width:640px){
  .wrap{padding-left:24px;padding-right:24px}
  .cols h1{font-size:30px}
  .cols h1.long{font-size:24px}
  .tablica{padding:28px 32px}
  .tablica strong{font-size:56px}
  .etapy li{display:flex;gap:24px}
  .etapy .d{flex:0 0 190px}
  .zmiany li{display:flex;justify-content:space-between;gap:24px}
  .zmiany span+span{flex:none;max-width:200px;padding-top:2px;text-align:right}
  form.facts{display:grid;grid-template-columns:1fr 1fr;gap:0 24px;max-width:760px}
}
@media (min-width:1000px){
  header{border-bottom:1px solid var(--line)}
  header .wrap{gap:40px}
  .brand{font-size:20px}
  .brand img{width:40px;height:40px;border-radius:10px}
  .brand:has(~.szukaj) span{position:static;width:auto;height:auto;clip-path:none}
  .menu{display:flex}
  .pasek,.tel{display:none}
  body{padding-bottom:0}
  .szukaj{max-width:340px;margin-left:auto}
  main{padding:48px 0 104px}
  main:has(.back){padding-top:24px}
  h1{font-size:40px}
  .cols h1{font-size:34px}
  .cols h1.long{font-size:26px}
  .tablica strong{font-size:64px}
  main .wrap>.dzien{display:grid;grid-template-columns:200px minmax(0,1fr);gap:64px;margin-top:56px}
  .dzien .day{font-size:28px;line-height:1.2;letter-spacing:-.018em}
  .list a,.list .data{display:flex;flex-wrap:nowrap;gap:24px;padding:16px;line-height:1.5}
  .list .t,.list .data .t{flex:1;order:0;min-width:0;margin:0}
  .list .p{flex:0 0 118px;padding-top:1px}
  .list .m{flex:0 0 184px;text-align:right}
  .list .p+.m:not(:empty)::before,.list .m small::before,.list .data .m+.t+.p::before{content:none}
  .list .m small{display:block}
  .list .data .m{font-size:17px;line-height:1.5;text-align:left}
  .list .data .p{flex:0 0 150px;text-align:right}
  .list .data .k{display:block}
  .cols{display:flex;gap:64px;align-items:flex-start}
  .cols>div{flex:1;min-width:0}
  .cols>aside{flex:0 0 300px;margin-top:4px}
}
@media (max-width:999px){.cols>aside{margin-top:48px}}
@media (prefers-reduced-motion:reduce){*,*::before,*::after{animation:none!important;transition:none!important}}
`;

// iPhone nie zawsze słucha „touch-action”, więc gest powiększania blokujemy też w skrypcie
const NO_PINCH = "<script>document.addEventListener('gesturestart',function(e){e.preventDefault()})</script>";
// Adres e-mail składa dopiero przeglądarka, żeby nie zbierały go boty czytające sam kod strony
const MAIL = "<script>(function(){var e=['kontakt',['zmiennikprawny','pl'].join('.')].join('\\x40');document.querySelectorAll('.mail').forEach(function(m){var a=document.createElement('a');a.href='mai'+'lto:'+e;a.textContent=e;m.replaceWith(a)})})()</script>";

// Godzina ostatniego pobrania danych w stopce (/stan.json). Gdy się nie uda, zdanie zostaje bez godziny.
const STATE = "<script>fetch('/stan.json').then(function(r){return r.json()}).then(function(s){var d=new Date(s.updated),n=new Date();if(isNaN(d))return;var o=Math.round((new Date(n).setHours(0,0,0,0)-new Date(d).setHours(0,0,0,0))/864e5);document.getElementById('stan').textContent=', ostatnio pobrane '+(o===0?'dziś':o===1?'wczoraj':d.toLocaleDateString('pl-PL',{day:'numeric',month:'long'}))+' o\u00a0'+d.toLocaleTimeString('pl-PL',{hour:'2-digit',minute:'2-digit'})}).catch(function(){})</script>";

// To samo menu co w aplikacji (src/app/App.tsx): adres, nazwa, krótsza nazwa w dolnym pasku i ikona z zestawu Lucide
const MENU = [
  ['/akty', 'Nowe akty', 'Nowe', '<path d="M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7Z"/><path d="M14 2v4a2 2 0 0 0 2 2h4M10 9H8M16 13H8M16 17H8"/>'],
  ['/kalendarz', 'Kalendarz', 'Kalendarz', '<path d="M8 2v4M16 2v4M3 10h18M8 14h.01M12 14h.01M16 14h.01M8 18h.01M12 18h.01M16 18h.01"/><rect width="18" height="18" x="3" y="4" rx="2"/>'],
  ['/ustawy', 'Ustawy', 'Ustawy', '<path d="M12 7v14M3 18a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h5a4 4 0 0 1 4 4 4 4 0 0 1 4-4h5a1 1 0 0 1 1 1v13a1 1 0 0 1-1 1h-6a3 3 0 0 0-3 3 3 3 0 0 0-3-3z"/>'],
  ['/#/obserwowane', 'Tematy', 'Tematy', '<path d="M10.268 21a2 2 0 0 0 3.464 0M3.262 15.326A1 1 0 0 0 4 17h16a1 1 0 0 0 .74-1.673C19.41 13.956 18 12.499 18 8A6 6 0 0 0 6 8c0 4.499-1.411 5.956-2.738 7.326"/>'],
  ['/projekty', 'Projekty', 'Projekty', '<path d="M3 22h18M6 18v-7M10 18v-7M14 18v-7M18 18v-7M12 2l8 5H4z"/>'],
  ['/egzamin', 'Egzamin'], // bez ikony, czyli bez miejsca na dolnym pasku; na telefonie wejście jest w „Ustawach”
];
const inMenu = (href, path) => path.startsWith(href) || (href === '/akty' && path.startsWith('/akt/')) || (href === '/projekty' && path.startsWith('/projekt/')) || (href === '/ustawy' && path.startsWith('/ustawa/'));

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
<link rel="alternate" type="application/rss+xml" title="ZmiennikPrawny – nowe akty z Dziennika Ustaw" href="${SITE}/rss.xml">
<meta name="theme-color" content="#ffffff">
<style>${CSS}${css}</style>
${ld}
</head>
<body>
<nav class="pasek" aria-label="Menu">${MENU.filter(m => m[3]).map(([href, , short, icon]) => `<a href="${href}"${inMenu(href, path) ? ' aria-current="page"' : ''}><svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="${inMenu(href, path) ? 2.1 : 1.7}" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${icon}</svg>${short}</a>`).join('')}</nav>
<header><div class="wrap">
<a class="brand" href="${LANDING}/"><img src="/logo-144.webp" alt="" width="44" height="44"><span>ZmiennikPrawny</span></a>
<nav class="menu" aria-label="Menu">${MENU.map(([href, label]) => `<a href="${href}"${inMenu(href, path) ? ' aria-current="page"' : ''}>${label}</a>`).join('')}</nav>
${path.startsWith('/egzamin') ? '' : `<form class="szukaj" action="/" method="get" role="search"><label class="vh" for="q">Tytuł, temat albo numer aktu</label><input id="q" name="q" type="search" maxlength="120" autocomplete="off" enterkeyhint="search" placeholder="Tytuł, temat albo numer"></form>`}
</div></header>
<main><div class="wrap">
${back ? `<a class="back" href="${esc(back.href)}">${esc(back.label)}</a>` : ''}
${body}
</div></main>
<footer><div class="wrap" data-nosnippet>
<div><p><b>ZmiennikPrawny</b> to niezależny serwis, niezwiązany z Sejmem ani rządem. Dane o aktach pochodzą z API Sejmu<span id="stan"></span>.</p>
<p>Informacje nie są poradą prawną. Moc prawną ma wyłącznie tekst ogłoszony w Dzienniku Ustaw.</p></div>
<nav aria-label="Więcej"><ul>
<li><a href="${LANDING}/jak-powstal">Jak powstał</a></li>
<li><a href="/vacatio-legis">Vacatio legis</a></li>
<li><a href="/dla-stron">Widżet i RSS</a></li>
<li><a href="https://github.com/piowerb/ZmiennikPrawny" target="_blank" rel="noopener">GitHub</a></li>
</ul><ul>
<li><span class="mail">kontakt [at] zmiennikprawny.pl</span></li>
<li><a href="${LANDING}/prywatnosc">Prywatność</a></li>
<li><a href="${LANDING}/regulamin">Regulamin</a></li>
<li><a href="https://www.linkedin.com/company/zmiennikprawny-pl/" target="_blank" rel="noopener">LinkedIn</a></li>
</ul></nav>
</div></footer>
${NO_PINCH}
${MAIL}
${STATE}
${BEACON}
</body>
</html>`;
}

/** Strona 404: bez adresu kanonicznego i bez zaznaczonej pozycji w menu. Vite zapisuje ją też jako 404.html. */
export const notFoundPage = (message = 'Nie ma takiej strony') => page({
  title: `${message} – ZmiennikPrawny`,
  description: message,
  path: '/akty',
  robots: 'noindex, follow',
  body: `<h1>${esc(message)}</h1><p class="lead">Sprawdź adres albo zobacz <a href="/akty">najnowsze akty z Dziennika Ustaw</a>.</p>`,
}).replace(/<link rel="canonical"[^>]*>\n|<meta property="og:url"[^>]*>\n/g, '').replace(/ aria-current="page"/g, '');

export const notFound = (res, message) => send(res, 404, notFoundPage(message), 'text/html', 300);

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

const plTime = new Intl.DateTimeFormat('pl-PL', { timeZone: TZ, hour: 'numeric', minute: 'numeric', second: 'numeric', hourCycle: 'h23' });
/** Ile sekund zostało do północy w Polsce. */
export function toMidnight(now = new Date()) {
  const { hour, minute, second } = Object.fromEntries(plTime.formatToParts(now).map(p => [p.type, Number(p.value)]));
  return 86400 - hour * 3600 - minute * 60 - second;
}

/** Jak długo serwer Vercela trzyma odpowiedź: świeżą przez maxAge, potem podaje ją dalej, gdy w tle pobiera się nowa.
 *  Strony piszą „jutro” i „za 5 dni”, więc żadna nie przeżywa północy. Tylko gdy API Sejmu nie działa,
 *  zamiast błędu przez dobę zostaje ostatnia dobra wersja (pełna data jest na niej zawsze). */
export function cacheControl(type, maxAge, now) {
  const left = type === 'text/html' ? toMidnight(now) : Infinity;
  const fresh = Math.min(maxAge, left);
  return `public, max-age=${Math.min(300, left)}, s-maxage=${fresh}, stale-while-revalidate=${Math.min(86400, left - fresh)}, stale-if-error=86400`;
}

export function send(res, status, body, type, maxAge = 3600, extra = {}) {
  res.statusCode = status;
  res.setHeader('Content-Type', `${type}; charset=utf-8`);
  if (type === 'text/html' && !Object.keys(extra).some(k => k.toLowerCase() === 'content-security-policy')) {
    res.setHeader('Content-Security-Policy', cspFor(body));
  }
  res.setHeader('Cache-Control', status < 400 || status === 404 ? cacheControl(type, maxAge) : 'no-store');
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

/** Wiersz listy. Zwykły: numer, tytuł, dopisek. Z `date`: najpierw data wejścia w życie, potem tytuł i numer z rodzajem aktu.
 *  Na telefonie tytuł stoi na górze, a reszta w jednej linii pod nim. */
export const row = ({ href, number = '', title, about = '', kind = '', info = '', note = '', date = false }) => {
  const m = `<span class="m">${date && info ? `<b>${esc(info)}</b>` : esc(info)}${note ? `<small>${esc(note)}</small>` : ''}</span>`;
  const p = number ? `<span class="p">${esc(number)}${kind ? `<span class="k">${esc(kind)}</span>` : ''}</span>` : '';
  const t = `<span class="t">${about ? `${esc(lead(about))}<small class="tytul">${esc(title)}</small>` : esc(title)}</span>`;
  return `<li><a href="${esc(href)}"${date ? ' class="data"' : ''}>${date ? (info || note ? m : '') + t + p : (number ? t + p : t) + (info || note ? m : '')}</a></li>`;
};

/** Grupa listy: dzień (albo inny nagłówek) i akty obok niego. */
export const group = (heading, rows, id = '') =>
  `<section class="dzien"><h2 class="day"${id ? ` id="${esc(id)}"` : ''}>${heading}</h2><ul class="list">${rows.join('')}</ul></section>`;

/** „od 1 stycznia 2027”, „od jutra”, „już obowiązuje” */
export function inForceFrom(a, today = todayPl()) {
  if (isDead(a)) return deadText(a);
  if (!a.entryIntoForce) return ''; // roczna lista API nie podaje tej daty, więc jej brak nic nie znaczy
  const d = daysBetween(today, a.entryIntoForce);
  if (d === 0) return 'od dziś';
  if (d === 1) return 'od jutra';
  return d < 0 && d >= -60 ? 'już obowiązuje' : `od ${fmtDate(a.entryIntoForce)}`;
}

/** Wiersz listy aktów (archiwum, najnowsze, kalendarz); info zastępuje datę, gdy jest już w nagłówku. */
export function actItem(a, today = todayPl(), info = inForceFrom(a, today), about = '') {
  return row({
    href: actPath(a), number: `${a.year} poz. ${a.pos}`, title: listTitle(a.title), about, kind: category(a.type, a.title).label.toLowerCase(), info, date: true,
    note: isDead(a) ? '' : a.part ? onlyParts(a.part) : otherDates(entryPlan(a), a.entryIntoForce, today, fmtNum),
  });
}
