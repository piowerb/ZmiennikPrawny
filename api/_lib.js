// Wspólne funkcje stron publicznych (strony aktów, archiwum, RSS, widżet, kalendarz).
// Pliki w /api zaczynające się od „_” Vercel traktuje jako zwykły kod, a nie jako adresy.
// Dane: oficjalne API Sejmu RP (ELI). Bez ciasteczek, bez śledzenia.

export const SITE = 'https://app.zmiennikprawny.pl';
export const LANDING = 'https://zmiennikprawny.pl';
export const SEJM = 'https://api.sejm.gov.pl/eli/acts';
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
export const fetchAct = (year, pos) => getJson(`${SEJM}/DU/${year}/${pos}`);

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

const LOWER_WORDS = new Set(['i', 'w', 'z', 'do', 'na', 'oraz', 'od', 'ds.', 'dla']);
export function prettifyBody(raw) {
  if (raw.trim().toUpperCase() === 'SEJM') return 'Sejm RP';
  return raw.replace(/^MIN\.\s*/i, 'MINISTER ').replace(/^PREZ\.\s*/i, 'PREZES ').replace(/\s+/g, ' ').trim()
    .toLowerCase().split(' ')
    .map((w, i) => (i > 0 && LOWER_WORDS.has(w) ? w : w.charAt(0).toUpperCase() + w.slice(1)))
    .join(' ');
}

function bodyFromTitle(title) {
  const t = title.toLowerCase();
  if (t.startsWith('ustawa')) return 'Sejm RP';
  if (t.includes('prezesa rady ministrów')) return 'Prezes Rady Ministrów';
  if (t.includes('rady ministrów')) return 'Rada Ministrów';
  if (t.includes('marszałka sejmu')) return 'Marszałek Sejmu';
  if (t.includes('prezydenta')) return 'Prezydent RP';
  const m = title.match(/Ministra (.+?) z dnia/);
  return m ? `Minister ${m[1].trim()}` : null;
}

export const issuingBody = a =>
  (a.releasedBy?.length ? a.releasedBy.map(prettifyBody).join(', ') : bodyFromTitle(a.title || '')) || null;

const SWAP = {
  'energetyczna gospodarka': 'gospodarka energetyczna', 'finansowa gospodarka': 'gospodarka finansowa',
  'przeciwpożarowa ochrona': 'ochrona przeciwpożarowa', 'badawczo-rozwojowe jednostki': 'jednostki badawczo-rozwojowe',
  'dyplomatyczne przedstawicielstwa': 'przedstawicielstwa dyplomatyczne', 'emerytalne programy': 'programy emerytalne',
  'farmaceutyczne środki': 'środki farmaceutyczne', 'konsularne urzędy': 'urzędy konsularne', 'medyczne wyroby': 'wyroby medyczne',
  'rentgenowskie aparaty': 'aparaty rentgenowskie', 'socjalna działalność': 'działalność socjalna',
  'weterynaryjna służba': 'służba weterynaryjna', 'elektroniczne urządzenia': 'urządzenia elektroniczne',
};
export function naturalKeyword(k) {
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
export const fold = s => String(s).toLowerCase().replace(/ł/g, 'l').normalize('NFD').replace(/[\u0300-\u036f]/g, '');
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
export const fmtShort = iso => (iso ? new Intl.DateTimeFormat('pl-PL', { day: 'numeric', month: 'long', timeZone: 'UTC' }).format(asDate(iso)) : '');
export const daysBetween = (fromIso, toIso) => Math.round((asDate(toIso) - asDate(fromIso)) / 864e5);
const dni = n => (n === 1 ? '1 dzień' : `${n} dni`);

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
export const MONTHS_GEN = ['stycznia', 'lutego', 'marca', 'kwietnia', 'maja', 'czerwca', 'lipca', 'sierpnia', 'września', 'października', 'listopada', 'grudnia'];

export function plural(n, one, few, many) {
  const d = n % 10, dd = n % 100;
  if (n === 1) return one;
  return d >= 2 && d <= 4 && (dd < 12 || dd > 14) ? few : many;
}

// ─── HTML ──────────────────────────────────────────────────────────────────

export const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const clip = (s, n) => (s.length > n ? `${s.slice(0, n - 1).replace(/\s+\S*$/, '')}…` : s);

/** Krótki tytuł do <title>: „Rozporządzenie Ministra Zdrowia w sprawie …” bez daty. */
export const shortTitle = t => String(t).replace(/\s+z dnia \d{1,2} \S+ \d{4} r\.\s*/, ' ').replace(/\s+/g, ' ').trim();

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
:root{--green:#005130;--green-h:#003d24;--mint:#e6f4ed;--paper:#fbfaf7;--white:#fff;--ink:#0f1a14;--muted:#5b6660;--line:#e4e2dc;
--serif:"Iowan Old Style","Charter","Palatino Linotype","Book Antiqua",Georgia,serif;--sans:system-ui,-apple-system,"Segoe UI",Roboto,"Helvetica Neue",Arial,sans-serif;color-scheme:light dark}
@media (prefers-color-scheme:dark){:root{--green:#6fd3a2;--green-h:#8fe0b8;--mint:#143323;--paper:#0e1311;--white:#151d19;--ink:#e8ece9;--muted:#9aa59f;--line:#26302b}}
*{box-sizing:border-box;margin:0;padding:0}
html{-webkit-text-size-adjust:100%;text-size-adjust:100%}
body{font-family:var(--sans);background:var(--paper);color:var(--ink);line-height:1.6;-webkit-font-smoothing:antialiased}
a{color:inherit}
.wrap{max-width:760px;margin:0 auto;padding:0 20px}
header{border-bottom:1px solid var(--line);background:var(--paper);padding-top:env(safe-area-inset-top)}
.nav{display:flex;align-items:center;justify-content:space-between;gap:12px;height:64px}
.brand{display:flex;align-items:center;gap:10px;text-decoration:none;font-weight:700;font-size:18px;letter-spacing:-.01em;min-width:0}
.brand img{width:34px;height:34px;border-radius:10px;flex:none}
.nav-cta{display:inline-flex;align-items:center;gap:6px;min-height:40px;padding:0 16px;border-radius:999px;background:var(--green);color:#fff;text-decoration:none;font-weight:600;font-size:14.5px;white-space:nowrap}
@media (prefers-color-scheme:dark){.nav-cta{color:#0e1311}}
main{padding:28px 0 56px}
.crumbs{font-size:13.5px;color:var(--muted);margin-bottom:18px;display:flex;flex-wrap:wrap;gap:6px}
.crumbs a{text-decoration:none}.crumbs a:hover{color:var(--green);text-decoration:underline}
.pills{display:flex;flex-wrap:wrap;gap:6px;margin-bottom:12px}
.pill{font-size:12.5px;font-weight:600;padding:3px 10px;border-radius:999px;background:#f3f4f6;color:#374151}
.pill.u{background:#fef3c7;color:#92400e}.pill.r{background:#e0f2fe;color:#075985}.pill.o{background:#ede9fe;color:#5b21b6}.pill.n{background:var(--mint);color:var(--green)}
@media (prefers-color-scheme:dark){.pill{background:#222c27;color:#c9d1cc}.pill.u{background:#3b2a0b;color:#fcd34d}.pill.r{background:#0b2a3b;color:#7dd3fc}.pill.o{background:#2a1f45;color:#c4b5fd}}
h1{font-family:var(--serif);font-weight:700;font-size:clamp(25px,4vw,34px);line-height:1.2;letter-spacing:-.01em;margin-bottom:14px}
h2{font-size:17px;font-weight:700;margin:30px 0 10px}
.lead{font-size:17px;color:var(--muted)}
.facts{display:grid;grid-template-columns:1fr 1fr;gap:10px;margin:22px 0 8px}
@media (max-width:520px){.facts{grid-template-columns:1fr;gap:8px}.fact{padding:10px 14px;display:flex;justify-content:space-between;align-items:baseline;gap:12px}.fact dd{text-align:right;font-size:15px}.fact dt{flex:none}}
.fact{background:var(--white);border:1px solid var(--line);border-radius:14px;padding:13px 15px}
.fact dt{font-size:12.5px;color:var(--muted)}
.fact dd{font-weight:650;font-size:15.5px}
.fact dd small{display:block;font-weight:500;color:var(--green);font-size:13.5px}
.tags{display:flex;flex-wrap:wrap;gap:8px}
.tag{display:inline-flex;align-items:center;min-height:34px;padding:0 13px;border-radius:999px;background:var(--mint);color:var(--green);font-size:14px;text-decoration:none}
.tag:hover{text-decoration:underline}
.ai{background:var(--white);border:1px solid var(--line);border-radius:16px;padding:18px 18px 16px;margin-top:6px}
.ai p,.ai li{font-size:15.5px}
.ai ul{padding-left:20px;margin:6px 0}
.ai li{margin:4px 0}
.ai h3{font-size:14.5px;margin:14px 0 4px}.ai h3:first-child{margin-top:0}
.ai details{border-top:1px solid var(--line);padding:9px 0}
.ai summary{cursor:pointer;font-weight:600;font-size:15px}
.ai .note{font-size:12.5px;color:var(--muted);margin-top:12px}
.btns{display:grid;grid-template-columns:1fr 1fr;gap:10px;margin-top:26px}
@media (max-width:560px){.btns{grid-template-columns:1fr}}
.btn{display:flex;align-items:center;justify-content:center;gap:8px;min-height:48px;padding:0 16px;border-radius:14px;border:1px solid var(--line);background:var(--white);text-decoration:none;font-weight:600;font-size:15px}
.btn:hover{border-color:var(--green);color:var(--green)}
.btn.primary{background:var(--green);border-color:var(--green);color:#fff}
@media (prefers-color-scheme:dark){.btn.primary{color:#0e1311}}
.btn.primary:hover{background:var(--green-h);color:#fff}
@media (prefers-color-scheme:dark){.btn.primary:hover{color:#0e1311}}
.list{list-style:none;border-top:1px solid var(--line)}
.list li{border-bottom:1px solid var(--line)}
.list a{display:block;padding:12px 2px;text-decoration:none}
.list a:hover .t{color:var(--green);text-decoration:underline}
.list .t{display:block;font-weight:600;font-size:15px;line-height:1.4}
.list .m{display:block;font-size:13px;color:var(--muted);margin-top:3px}
.day{font-size:12px;font-weight:700;letter-spacing:.05em;text-transform:uppercase;color:var(--muted);margin:26px 0 4px}
.months{display:flex;flex-wrap:wrap;gap:8px;margin-top:10px}
.months a{display:inline-flex;min-height:36px;align-items:center;padding:0 12px;border:1px solid var(--line);border-radius:999px;text-decoration:none;font-size:14px;background:var(--white)}
.months a:hover,.months a[aria-current]{border-color:var(--green);color:var(--green)}
.box{background:var(--mint);border-radius:16px;padding:16px 18px;margin-top:30px;font-size:15px}
.box a{color:var(--green);font-weight:600}
code,pre{font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:13px}
pre{background:var(--white);border:1px solid var(--line);border-radius:12px;padding:12px 14px;overflow-x:auto;white-space:pre-wrap;word-break:break-all}
footer{border-top:1px solid var(--line);padding:26px 0 calc(34px + env(safe-area-inset-bottom));font-size:13px;color:var(--muted);text-align:center}
footer nav{display:flex;flex-wrap:wrap;justify-content:center;gap:4px 16px;margin-top:10px}
footer a{text-decoration:none}footer a:hover{color:var(--green)}
:focus-visible{outline:3px solid #7fc7a4;outline-offset:2px;border-radius:8px}
`;

/** Cała strona: nagłówek jak na zmiennikprawny.pl, treść, stopka z zastrzeżeniem. */
export function page({ title, description, path, body, jsonLd = [], robots = 'index, follow', ogType = 'website' }) {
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
<meta property="og:image" content="${SITE}/og-image.png">
<meta name="twitter:card" content="summary_large_image">
<link rel="icon" href="/favicon.ico" sizes="any">
<link rel="apple-touch-icon" href="/apple-touch-icon.png">
<link rel="alternate" type="application/rss+xml" title="ZmiennikPrawny – nowe akty z Dziennika Ustaw" href="${SITE}/rss">
<meta name="theme-color" content="#005130">
<style>${CSS}</style>
${ld}
</head>
<body>
<header><div class="wrap nav">
<a class="brand" href="${LANDING}/"><img src="/icon-192.png" alt="" width="34" height="34"><span>ZmiennikPrawny</span></a>
<a class="nav-cta" href="${SITE}/">Otwórz aplikację</a>
</div></header>
<main><div class="wrap">
${body}
</div></main>
<footer><div class="wrap">
<p>ZmiennikPrawny jest niezależną aplikacją, a nie serwisem Sejmu RP. Informacje na tej stronie nie są poradą prawną – moc prawną ma wyłącznie tekst w Dzienniku Ustaw. Dane: API Sejmu RP.</p>
<nav><a href="${LANDING}/">zmiennikprawny.pl</a><a href="/akty">Nowe akty</a><a href="/projekty">Projekty ustaw</a><a href="/dla-stron">Widżet i RSS</a><a href="${LANDING}/prywatnosc">Prywatność</a><a href="${LANDING}/regulamin">Regulamin</a></nav>
</div></footer>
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

export function send(res, status, body, type, maxAge = 3600, extra = {}) {
  res.statusCode = status;
  res.setHeader('Content-Type', `${type}; charset=utf-8`);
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
  const eff = a.entryIntoForce ? effectiveText(a.entryIntoForce, today) : null;
  const meta = [cat.label, signature(a), eff].filter(Boolean).join(' · ');
  return `<li><a href="${actPath(a)}"><span class="t">${esc(a.title)}</span><span class="m">${esc(meta)}</span></a></li>`;
}
