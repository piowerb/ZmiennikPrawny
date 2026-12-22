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
  if (t.startsWith('ustawa')) return { id: 'ustawa', label: 'Ustawa' };
  if (t.startsWith('rozporządzenie')) return { id: 'rozporzadzenie', label: 'Rozporządzenie' };
  if (t.startsWith('obwieszczenie') || t.startsWith('ogłoszenie')) return { id: 'obwieszczenie', label: 'Obwieszczenie' };
  return { id: 'inne', label: type || 'Inny akt' };
}

// Organ wydający: najpierw z tytułu aktu, releasedBy z API tylko zapasowo (src/shared/organ.js)
import { issuingBody } from '../src/shared/organ.js';
import { deadText, isConsolidated, isDead, isPartlyInForce, isPending, newerText } from '../src/shared/status.js';
import { listTitle } from '../src/shared/tytul.js';
import { entryPlan, entryStages, otherDates } from '../src/shared/wejscie.js';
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

const CSS = `
@font-face{font-family:"Hanken Grotesk";src:url(/fonts/hanken-grotesk.woff2) format("woff2");font-weight:400 700;font-display:swap}
:root{--green:#005130;--green-h:#003d24;--mint:#e6f4ed;--ink:#14211b;--muted:#4d5c54;--line:#dbe3de;--red:#a3211a;color-scheme:light}
*{box-sizing:border-box;margin:0;padding:0;-webkit-tap-highlight-color:transparent}
html{-webkit-text-size-adjust:100%;text-size-adjust:100%;touch-action:pan-y;overscroll-behavior:none;overflow-x:clip}
body{font:17px/1.5 "Hanken Grotesk",system-ui,-apple-system,"Segoe UI",Roboto,Arial,sans-serif;background:#fff;color:var(--ink);-webkit-font-smoothing:antialiased;overflow-x:clip}
a{color:var(--green);text-decoration-thickness:1px;text-underline-offset:3px}
a:hover{text-decoration-thickness:2px}
:focus-visible{outline:3px solid #7fc7a4;outline-offset:2px;border-radius:4px}
ul,ol{list-style:none}
.wrap{max-width:1128px;margin:0 auto;padding-left:max(18px,env(safe-area-inset-left));padding-right:max(18px,env(safe-area-inset-right))}
.vh{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%);white-space:nowrap}
header{padding-top:env(safe-area-inset-top)}
header .wrap{display:flex;flex-wrap:wrap;align-items:flex-end;justify-content:space-between}
.brand{display:flex;align-items:center;gap:10px;padding:10px 0;color:var(--ink);font-weight:700;font-size:19px;text-decoration:none}
.brand img{display:block;width:34px;height:34px;border-radius:9px}
.menu{display:flex;gap:26px}
.menu a{display:flex;align-items:center;min-height:48px;border-bottom:3px solid transparent;text-decoration:none;white-space:nowrap}
.menu a[aria-current]{border-color:var(--green);font-weight:700}
.band{background:var(--green)}
.band form{display:flex;gap:8px;padding-top:14px;padding-bottom:14px}
.band input{flex:1;min-width:0;height:52px;border:0;border-radius:8px;padding:0 16px;background:#fff;color:var(--ink);font:inherit;-webkit-appearance:none;appearance:none}
.band input::placeholder{color:#69716d;opacity:1}
.band button{border:0;border-radius:8px;padding:0 18px;background:#bfe3d0;color:#00331e;font:inherit;font-weight:700;cursor:pointer}
.band button:hover{background:#d6f0e3}
main{padding:14px 0 48px}
main .wrap>*+*,.cols>div>*+*{margin-top:20px}
h1{font-size:27px;font-weight:700;line-height:1.15;letter-spacing:-.02em}
h1.long{font-size:22px}
h2,.day{font-size:20px;font-weight:700;line-height:1.25;letter-spacing:-.01em;padding-bottom:9px;border-bottom:1px solid var(--ink)}
main .wrap>h2,main .wrap>section,.cols section{margin-top:34px}
h2+*{margin-top:12px}
.day{margin-top:32px;scroll-margin-top:12px}
.day a{color:inherit;text-decoration:none}.day a:hover{text-decoration:underline}
.day small{display:block;margin-top:2px;font-weight:400;font-size:15px;letter-spacing:0;color:var(--muted)}
main .wrap>.day+.list,h2+.list,h2+.etapy,h2+dl{margin-top:0}
.back{display:inline-flex;align-items:center;min-height:44px}
.back+*{margin-top:4px!important}
.lead{max-width:820px}
.stan{font-size:18px}
.uwaga{border-left:4px solid var(--green);padding-left:16px}
.small,.note-s,.box small{font-size:15px;line-height:1.45;color:var(--muted)}
.box{max-width:820px}
.list a{display:block;padding:11px 0;border-bottom:1px solid var(--line);color:inherit;text-decoration:none}
.list a:hover{background:#eef4f0}
.list .t,.list .m{display:block}
.list .t small{display:block;margin-top:2px;font-size:15px;line-height:1.45;color:var(--muted)}
.list .p,.list .k{display:none}
.list .m,.list .m small{font-size:15px;line-height:1.45;color:var(--muted)}
.list .m small::before{content:", "}
.etapy li,.zmiany li{padding:12px 0;border-bottom:1px solid var(--line)}
.etapy small{display:block;font-size:15px;color:var(--muted)}
.etapy span{display:block}
.zmiany{border-top:1px solid var(--line)}
.zmiany span{display:block}.zmiany span+span{color:var(--muted)}
details{border-bottom:1px solid var(--line)}
summary{list-style-position:outside;margin-left:20px;padding:12px 0;font-weight:600;cursor:pointer}
summary::marker{color:var(--green)}
details>p{margin:0 0 14px 20px}
.facts{border-top:1px solid var(--ink)}form.facts,form .fact{border:0}
.fact{display:block;padding:10px 0;border-bottom:1px solid var(--line)}
.fact dt,.fact>span{display:block;font-size:15px;color:var(--muted)}
.fact small{display:block;font-size:15px;color:var(--muted)}
.fact input,.fact select{width:100%;height:46px;padding:0 12px;border:1px solid #6f7f77;border-radius:8px;background:#fff;color:var(--ink);font:inherit}
.btns{display:flex;flex-wrap:wrap;gap:8px}
.btn{display:inline-flex;align-items:center;justify-content:center;min-height:46px;padding:0 18px;border:1px solid var(--green);border-radius:8px;background:#fff;color:var(--green);font:inherit;text-align:center;text-decoration:none;cursor:pointer}
.btn:hover{background:var(--mint)}
.btn.primary{background:var(--green);color:#fff;font-weight:700}
.btn.primary:hover{background:var(--green-h)}
.months{display:flex;flex-wrap:wrap;gap:2px 20px}
.months a{display:inline-flex;align-items:center;min-height:40px}
.months a[aria-current]{color:var(--ink);font-weight:700;text-decoration:none;border-bottom:3px solid var(--green)}
.etap{max-width:560px;display:grid;grid-template-columns:repeat(4,1fr);gap:6px 3px;font-size:15px;color:var(--muted)}
.etap i{height:5px;background:var(--line)}.etap .ok{background:var(--green)}.etap .teraz{background:#69b08d}.etap .weto{background:var(--red)}
code,pre{font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:14px}
pre{border:1px solid var(--line);border-radius:8px;padding:12px 14px;white-space:pre-wrap;word-break:break-all}
footer{border-top:1px solid var(--line);font-size:15px;line-height:1.45;color:var(--muted)}
footer .wrap{display:flex;flex-wrap:wrap;justify-content:space-between;gap:24px 64px;padding-top:28px;padding-bottom:calc(32px + env(safe-area-inset-bottom))}
footer p{max-width:520px}footer p+p{margin-top:8px}footer b{color:var(--ink)}
footer nav{display:flex;gap:56px}footer li+li{margin-top:4px}
footer li a{color:inherit;text-decoration:none}footer li a:hover{text-decoration:underline}
@media (max-width:767px){.menu{flex-basis:100%;gap:0;justify-content:space-between;order:3}.menu a{font-size:16px}}
@media (max-width:379px){.menu a{font-size:14px}}
@media (min-width:640px){
  .wrap{padding-left:24px;padding-right:24px}
  .brand{font-size:20px}.brand img{width:36px;height:36px}
  .band form{padding-top:20px;padding-bottom:20px}.band button{padding:0 28px}
  main{padding-top:24px}
  h1{font-size:34px}h1.long{font-size:26px}
  h2,.day{font-size:23px}
  .list a{display:flex;gap:24px;padding:13px 10px;margin:0 -10px}
  .list .p{display:block;flex:0 0 118px;color:var(--muted)}
  .list .t{flex:1;min-width:0}
  .list .m{flex:0 0 200px;text-align:right;font-size:17px;color:var(--ink)}
  .list .m .n{display:none}
  .list .m small{display:block}.list .m small::before{content:none}
  .etapy li{display:flex;gap:28px}.etapy .d{flex:0 0 190px}
  .zmiany li{display:flex;justify-content:space-between;gap:24px}.zmiany span+span{flex:none;max-width:200px;text-align:right}
  .cols .list .m{flex:0 1 auto;max-width:200px}
  form.facts{display:grid;grid-template-columns:1fr 1fr;gap:0 24px}
}
@media (min-width:768px){.list .k{display:block;flex:0 0 130px;color:var(--muted)}}
@media (min-width:1024px){.cols{display:flex;gap:72px;align-items:flex-start}.cols>div{flex:1;min-width:0}.cols>aside{flex:0 0 290px;margin-top:6px}}
@media (max-width:1023px){.cols>aside{margin-top:36px}}
`;

// iPhone nie zawsze słucha „touch-action”, więc gest powiększania blokujemy też w skrypcie
const NO_PINCH = "<script>document.addEventListener('gesturestart',function(e){e.preventDefault()})</script>";

const MENU = [['/akty', 'Nowe akty'], ['/kalendarz', 'Kalendarz'], ['/projekty', 'Projekty'], ['/egzamin', 'Egzamin']];
const inMenu = (href, path) => path.startsWith(href) || (href === '/akty' && path.startsWith('/akt/')) || (href === '/projekty' && path.startsWith('/projekt/'));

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
<header><div class="wrap">
<a class="brand" href="${LANDING}/"><img src="/icon-192.png" alt="" width="36" height="36">ZmiennikPrawny</a>
<nav class="menu" aria-label="Menu">${MENU.map(([href, label]) => `<a href="${href}"${inMenu(href, path) ? ' aria-current="page"' : ''}>${label}</a>`).join('')}</nav>
</div></header>
${path.startsWith('/egzamin') ? '' : `<div class="band"><form class="wrap" action="/" method="get" role="search"><label class="vh" for="q">Tytuł, temat albo numer aktu</label><input id="q" name="q" type="search" maxlength="120" autocomplete="off" placeholder="Tytuł, temat albo numer"><button type="submit">Szukaj</button></form></div>`}
<main><div class="wrap">
${back ? `<a class="back" href="${esc(back.href)}">${esc(back.label)}</a>` : ''}
${body}
</div></main>
<footer><div class="wrap" data-nosnippet>
<div><p><b>ZmiennikPrawny</b> to niezależny serwis, niezwiązany z Sejmem ani rządem. Dane o aktach pochodzą z API Sejmu.</p>
<p>Informacje nie są poradą prawną. Moc prawną ma wyłącznie tekst ogłoszony w Dzienniku Ustaw.</p></div>
<nav aria-label="Więcej"><ul>
<li><a href="${SITE}/">Aplikacja</a></li>
<li><a href="/vacatio-legis">Vacatio legis</a></li>
<li><a href="/dla-stron">Widżet i RSS</a></li>
</ul><ul>
<li><a href="${LANDING}/jak-powstal">O projekcie</a></li>
<li><a href="${LANDING}/prywatnosc">Prywatność</a></li>
<li><a href="${LANDING}/regulamin">Regulamin</a></li>
</ul></nav>
</div></footer>
${NO_PINCH}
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

/** Wiersz listy: numer, krótki tytuł, rodzaj, data. Na telefonie numer i data stoją pod tytułem. */
export const row = ({ href, number = '', title, kind = '', info = '', note = '' }) =>
  `<li><a href="${esc(href)}">${number ? `<span class="p">${esc(number)}</span>` : ''}<span class="t">${esc(title)}</span>${kind ? `<span class="k">${esc(kind)}</span>` : ''}<span class="m">${number ? `<span class="n">${esc(number)}${info ? ', ' : ''}</span>` : ''}${esc(info)}${note ? `<small>${esc(note)}</small>` : ''}</span></a></li>`;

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
export function actItem(a, today = todayPl(), info = inForceFrom(a, today)) {
  return row({
    href: actPath(a), number: `${a.year} poz. ${a.pos}`, title: listTitle(a.title), kind: category(a.type, a.title).label.toLowerCase(), info,
    note: isDead(a) ? '' : otherDates(entryPlan(a), a.entryIntoForce, today, fmtNum),
  });
}
