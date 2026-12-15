// Monitor vacatio legis – ile czasu mija od ogłoszenia aktu w Dzienniku Ustaw do jego wejścia w życie.
//   /vacatio-legis                    – ostatnie 12 miesięcy
//   /vacatio-legis/2026/11            – jeden miesiąc: lista aktów z krótszym terminem, organy
//   /vacatio-legis/dane.csv           – dane z 12 miesięcy (CSV dla Excela)
//   /vacatio-legis/2026/11/dane.csv   – dane z jednego miesiąca
//
// Liczymy tylko ustawy i rozporządzenia (obwieszczenia, umowy międzynarodowe i oświadczenia
// rządowe mają inne zasady). Zasada: art. 4 ust. 1 ustawy o ogłaszaniu aktów normatywnych –
// akt wchodzi w życie po upływie 14 dni od dnia ogłoszenia. Krótszy termin jest dopuszczalny
// w uzasadnionych przypadkach (art. 4 ust. 2), więc zestawienie pokazuje tylko, jak często się to zdarza.

import {
  LANDING, MONTHS, SITE, STANDARD_GAP, actPath, bodyFromTitle, category, dni, esc, fetchPublished, fmtNum, issuingBody,
  notFound, page, plural, send, serverError, signature, todayPl, vacatioDays,
} from './_lib.js';

const MIN_YEAR = 2000;
const MONTHS_LOC = ['styczniu', 'lutym', 'marcu', 'kwietniu', 'maju', 'czerwcu', 'lipcu', 'sierpniu', 'wrześniu', 'październiku', 'listopadzie', 'grudniu'];
const capital = s => s.charAt(0).toUpperCase() + s.slice(1);
const mm = m => String(m).padStart(2, '0');
const lastDay = (y, m) => new Date(Date.UTC(y, m, 0)).getUTCDate();
const pct = (part, whole) => (whole ? Math.round((part / whole) * 100) : 0);

export const BUCKETS = [
  { id: 'przed', label: 'Data wejścia w życie wcześniejsza niż ogłoszenie', short: true },
  { id: 'dzien', label: 'W dniu ogłoszenia', short: true },
  { id: 'nastepny', label: 'Następnego dnia', short: true },
  { id: 'krotko', label: `Od 2 do ${STANDARD_GAP - 1} dni`, short: true },
  { id: 'standard', label: 'Po upływie 14 dni lub później', short: false },
];

export function bucketOf(days) {
  if (days < 0) return 'przed';
  if (days === 0) return 'dzien';
  if (days === 1) return 'nastepny';
  if (days < STANDARD_GAP) return 'krotko';
  return 'standard';
}

/** Organ do zestawień: przy rozporządzeniach pewniejszy jest tytuł („Rozporządzenie Ministra Zdrowia…”). */
export const organOf = a => (category(a.type, a.title).id === 'ustawa' ? 'Sejm RP' : bodyFromTitle(a.title || '') || issuingBody(a) || 'brak danych');

/** Ustawy i rozporządzenia z obiema datami, z policzonym vacatio legis. */
export function measured(acts) {
  return acts
    .map(a => ({ a, kind: category(a.type, a.title).id, days: vacatioDays(a) }))
    .filter(x => (x.kind === 'ustawa' || x.kind === 'rozporzadzenie') && x.days !== null)
    .map(x => ({ ...x, bucket: bucketOf(x.days), short: x.days < STANDARD_GAP, organ: organOf(x.a) }));
}

export function stats(rows) {
  const count = f => rows.filter(f).length;
  const organs = new Map();
  for (const r of rows) {
    const o = organs.get(r.organ) || { name: r.organ, total: 0, short: 0 };
    o.total += 1;
    if (r.short) o.short += 1;
    organs.set(r.organ, o);
  }
  return {
    total: rows.length,
    short: count(r => r.short),
    ustawy: count(r => r.kind === 'ustawa'),
    ustawyShort: count(r => r.kind === 'ustawa' && r.short),
    rozp: count(r => r.kind === 'rozporzadzenie'),
    rozpShort: count(r => r.kind === 'rozporzadzenie' && r.short),
    buckets: Object.fromEntries(BUCKETS.map(b => [b.id, count(r => r.bucket === b.id)])),
    organs: [...organs.values()].sort((x, y) => y.total - x.total || y.short - x.short || x.name.localeCompare(y.name, 'pl')),
  };
}

// ─── CSV (średniki i BOM, żeby polski Excel otworzył plik bez kreatora) ──────

const csvCell = v => {
  const s = String(v ?? '');
  return /[";\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};
export function toCsv(rows) {
  const head = ['sygnatura', 'rodzaj', 'tytuł', 'organ', 'data ogłoszenia', 'data wejścia w życie', 'dni od ogłoszenia', 'krócej niż standardowe 14 dni', 'adres'];
  const lines = rows.map(r => [signature(r.a), category(r.a.type, r.a.title).label, r.a.title, r.organ, r.a.promulgation,
    r.a.entryIntoForce, r.days, r.short ? 'tak' : 'nie', `${SITE}${actPath(r.a)}`]);
  return `﻿${[head, ...lines].map(l => l.map(csvCell).join(';')).join('\r\n')}\r\n`;
}

// ─── HTML ───────────────────────────────────────────────────────────────────

const CSS = `
.vt{width:100%;border-collapse:collapse;font-size:14px}
.vt th{text-align:left;font-weight:600;color:var(--muted);font-size:12px;padding:8px 10px;border-bottom:1px solid var(--line)}
.vt td{padding:10px;border-bottom:1px solid var(--line);color:var(--ink2);vertical-align:middle}
.vt td.n,.vt th.n{text-align:right;white-space:nowrap;font-variant-numeric:tabular-nums}
.vt a{color:var(--green);font-weight:500;text-decoration:none}.vt a:hover{text-decoration:underline}
.bar{display:block;height:6px;border-radius:3px;background:var(--line);margin-top:5px;min-width:60px}
.bar i{display:block;height:6px;border-radius:3px;background:var(--green)}
.tw{overflow-x:auto;border:1px solid var(--line);border-radius:16px}
.tw .vt tr:last-child td{border-bottom:0}
.days{flex:none;min-width:58px;text-align:center;font-size:13px;font-weight:600;border-radius:10px;padding:6px 8px;background:var(--mint);color:var(--green);margin-top:2px}
.meth p+p{margin-top:8px}.meth p{color:var(--ink2)}
@media (max-width:640px){.vt .hide-s{display:none}}
`;

const breadcrumbs = items => ({
  '@context': 'https://schema.org',
  '@type': 'BreadcrumbList',
  itemListElement: items.map(([name, item], i) => ({ '@type': 'ListItem', position: i + 1, name, item })),
});

const METHOD = `
<section class="meth"><h2>Jak to liczymy</h2>
<p>Zasada z art. 4 ust. 1 ustawy o ogłaszaniu aktów normatywnych: akt wchodzi w życie po upływie 14 dni od dnia ogłoszenia. Dnia ogłoszenia się nie wlicza, więc ustawa ogłoszona 1 marca wchodzi w życie najwcześniej 16 marca. Taki termin, i każdy dłuższy, liczymy jako standardowy.</p>
<p>Krótszy termin nie oznacza naruszenia prawa. Art. 4 ust. 2 pozwala na niego w uzasadnionych przypadkach, a gdy wymaga tego ważny interes państwa – nawet na wejście w życie w dniu ogłoszenia. To zestawienie niczego nie ocenia. Pokazuje tylko, jak często z tej możliwości się korzysta.</p>
<p>Uwzględniamy ustawy i rozporządzenia, dla których ISAP podaje datę ogłoszenia i datę wejścia w życie. Pomijamy obwieszczenia, umowy międzynarodowe i oświadczenia rządowe. ISAP podaje jedną, główną datę wejścia w życie, a część przepisów aktu może wchodzić w życie w innych terminach. Dane: API Sejmu RP, aktualizowane automatycznie.</p>
</section>`;

function actRow(r) {
  const label = r.days < 0 ? 'przed' : r.days === 0 ? 'ten sam dzień' : dni(r.days);
  return `<li><a href="${actPath(r.a)}"><span class="days">${esc(label)}</span><span class="c"><span class="t">${esc(r.a.title)}</span><span class="m"><b>${esc(signature(r.a))}</b><i></i>${esc(r.organ)}<i></i>ogłoszono ${esc(fmtNum(r.a.promulgation))}, w życie ${esc(fmtNum(r.a.entryIntoForce))}</span></span></a></li>`;
}

function monthLinks(year, current, today) {
  const [ty, tm] = today.split('-').map(Number);
  const links = [];
  for (let i = 0; i < 12; i++) {
    const d = new Date(Date.UTC(ty, tm - 1 - i, 1));
    const y = d.getUTCFullYear(), m = d.getUTCMonth() + 1;
    if (y < MIN_YEAR) break;
    links.push(`<a href="/vacatio-legis/${y}/${mm(m)}"${year === y && current === m ? ' aria-current="page"' : ''}>${capital(MONTHS[m - 1])} ${y}</a>`);
  }
  return `<div class="months">${links.join('')}</div>`;
}

export default async function handler(req, res) {
  try {
    const csv = req.query.csv === '1';
    if (req.query.year) return await monthPage(res, Number(req.query.year), Number(req.query.month), csv);
    return await overview(res, csv);
  } catch (e) {
    return serverError(res, e);
  }
}

async function overview(res, csv) {
  const today = todayPl();
  const [ty, tm] = today.split('-').map(Number);
  const start = new Date(Date.UTC(ty, tm - 12, 1));
  const from = start.toISOString().slice(0, 10);
  const rows = measured(await fetchPublished(from, today));

  if (csv) return sendCsv(res, rows, 'vacatio-legis-12-miesiecy.csv', 21600);

  const months = [];
  for (let i = 0; i < 12; i++) {
    const d = new Date(Date.UTC(ty, tm - 1 - i, 1));
    const y = d.getUTCFullYear(), m = d.getUTCMonth() + 1;
    const prefix = `${y}-${mm(m)}`;
    months.push({ y, m, inProgress: i === 0, s: stats(rows.filter(r => (r.a.promulgation || '').startsWith(prefix))) });
  }
  const all = stats(rows);
  const last = months.find(x => !x.inProgress && x.s.total) || months[0];
  const l = last.s;

  const table = `<div class="tw"><table class="vt">
<thead><tr><th>Miesiąc</th><th class="n">Akty</th><th class="n">Krócej niż 14 dni</th><th class="n hide-s">W dniu ogłoszenia lub następnego</th><th class="n hide-s">Ustawy krócej</th></tr></thead>
<tbody>${months.map(({ y, m, s, inProgress }) => `<tr>
<td><a href="/vacatio-legis/${y}/${mm(m)}">${capital(MONTHS[m - 1])} ${y}</a>${inProgress ? ' <span class="note-s">(w toku)</span>' : ''}</td>
<td class="n">${s.total}</td>
<td class="n">${s.short} <span class="note-s">(${pct(s.short, s.total)}%)</span><span class="bar"><i style="width:${pct(s.short, s.total)}%"></i></span></td>
<td class="n hide-s">${s.buckets.dzien + s.buckets.nastepny}</td>
<td class="n hide-s">${s.ustawyShort} z ${s.ustawy}</td>
</tr>`).join('')}</tbody></table></div>`;

  const body = `
<h1>Monitor vacatio legis</h1>
<p class="lead">Ile czasu mija od ogłoszenia ustawy lub rozporządzenia w Dzienniku Ustaw do jego wejścia w życie. Zasadą jest co najmniej 14 dni. Zestawienie aktualizuje się samo, na podstawie danych z API Sejmu RP.</p>
${l.total ? `<dl class="facts">
<div class="fact"><dt>${capital(MONTHS[last.m - 1])} ${last.y}</dt><dd>${l.short} z ${l.total} aktów<small>${plural(l.short, 'wszedł', 'weszły', 'weszło')} w życie szybciej niż po 14 dniach (${pct(l.short, l.total)}%)</small></dd></div>
<div class="fact"><dt>Ustawy krócej niż 14 dni</dt><dd>${l.ustawyShort} z ${l.ustawy}<small>rozporządzenia: ${l.rozpShort} z ${l.rozp}</small></dd></div>
<div class="fact"><dt>W dniu ogłoszenia lub następnego dnia</dt><dd>${l.buckets.dzien + l.buckets.nastepny}<small>${pct(l.buckets.dzien + l.buckets.nastepny, l.total)}% aktów z tego miesiąca</small></dd></div>
<div class="fact"><dt>Ostatnie 12 miesięcy</dt><dd>${all.short} z ${all.total} aktów<small>${pct(all.short, all.total)}% krócej niż standardowe 14 dni</small></dd></div>
</dl>` : ''}
<h2>Miesiąc po miesiącu</h2>
${table}
<p class="note-s">Kliknij miesiąc, żeby zobaczyć listę aktów i organy, które je wydały. Dane do pobrania: <a href="/vacatio-legis/dane.csv">CSV z 12 miesięcy</a> (otwiera się w Excelu).</p>
${METHOD}
<div class="box">Chcesz wiedzieć, co wchodzi w życie, zanim to się stanie? Dodaj <a href="/kalendarz">kalendarz wejść w życie</a> do Kalendarza Google, Apple albo Outlooka.</div>`;

  return send(res, 200, page({
    title: 'Monitor vacatio legis – ile czasu od ogłoszenia do wejścia w życie | ZmiennikPrawny',
    description: `Ile ustaw i rozporządzeń wchodzi w życie szybciej niż po 14 dniach od ogłoszenia. ${capital(MONTHS[last.m - 1])} ${last.y}: ${l.short} z ${l.total} aktów. Zestawienie miesięczne z danych Dziennika Ustaw, z plikiem CSV.`,
    path: '/vacatio-legis',
    back: { href: '/akty', label: 'Nowe akty' },
    body,
    css: CSS,
    jsonLd: [
      breadcrumbs([['ZmiennikPrawny', `${LANDING}/`], ['Monitor vacatio legis', `${SITE}/vacatio-legis`]]),
      {
        '@context': 'https://schema.org',
        '@type': 'Dataset',
        name: 'Vacatio legis ustaw i rozporządzeń z Dziennika Ustaw – ostatnie 12 miesięcy',
        description: 'Dla każdej ustawy i rozporządzenia ogłoszonego w Dzienniku Ustaw: data ogłoszenia, data wejścia w życie i liczba dni między nimi. Źródło: API Sejmu RP (ISAP).',
        url: `${SITE}/vacatio-legis`,
        inLanguage: 'pl',
        isAccessibleForFree: true,
        temporalCoverage: `${from}/${today}`,
        creator: { '@type': 'Organization', name: 'ZmiennikPrawny', url: `${LANDING}/` },
        distribution: [{ '@type': 'DataDownload', encodingFormat: 'text/csv', contentUrl: `${SITE}/vacatio-legis/dane.csv` }],
      },
    ],
  }), 'text/html', 21600);
}

async function monthPage(res, year, month, csv) {
  const today = todayPl();
  const [ty, tm] = today.split('-').map(Number);
  if (!Number.isInteger(year) || !Number.isInteger(month) || month < 1 || month > 12 || year < MIN_YEAR
    || year > ty || (year === ty && month > tm)) return notFound(res, 'Nie ma takiego miesiąca w zestawieniu');

  const inProgress = year === ty && month === tm;
  const from = `${year}-${mm(month)}-01`;
  const to = inProgress ? today : `${year}-${mm(month)}-${lastDay(year, month)}`;
  const rows = measured(await fetchPublished(from, to));
  const cache = inProgress ? 3600 : 86400 * 7;

  if (csv) return sendCsv(res, rows, `vacatio-legis-${year}-${mm(month)}.csv`, cache);

  const s = stats(rows);
  const label = `${MONTHS[month - 1]} ${year}`;
  const loc = `${MONTHS_LOC[month - 1]} ${year}`;
  const shortRows = rows.filter(r => r.short).sort((x, y) => x.days - y.days || (y.a.promulgation || '').localeCompare(x.a.promulgation || '') || y.a.pos - x.a.pos);
  const organs = s.organs.filter(o => o.total);

  const body = `
<h1>Vacatio legis – ${esc(label)}</h1>
<p class="lead">${s.total
    ? `W ${loc} r. w Dzienniku Ustaw ogłoszono ${s.total} ${plural(s.total, 'ustawę lub rozporządzenie', 'ustawy i rozporządzenia', 'ustaw i rozporządzeń')} z datą wejścia w życie. ${s.short} z nich (${pct(s.short, s.total)}%) ${plural(s.short, 'wszedł', 'weszły', 'weszło')} w życie szybciej niż po standardowych 14 dniach.${inProgress ? ' Miesiąc jeszcze trwa, więc liczby będą rosły.' : ''}`
    : `W ${loc} r. nie ogłoszono jeszcze żadnej ustawy ani rozporządzenia z datą wejścia w życie.`}</p>
${s.total ? `<dl class="facts">
<div class="fact"><dt>Ustawy krócej niż 14 dni</dt><dd>${s.ustawyShort} z ${s.ustawy}</dd></div>
<div class="fact"><dt>Rozporządzenia krócej niż 14 dni</dt><dd>${s.rozpShort} z ${s.rozp}</dd></div>
</dl>
<div class="tw"><table class="vt"><thead><tr><th>Od ogłoszenia do wejścia w życie</th><th class="n">Akty</th></tr></thead>
<tbody>${BUCKETS.filter(b => b.id !== 'przed' || s.buckets.przed).map(b => `<tr><td>${esc(b.label)}</td><td class="n">${s.buckets[b.id]}<span class="bar"><i style="width:${pct(s.buckets[b.id], s.total)}%"></i></span></td></tr>`).join('')}</tbody></table></div>` : ''}
${shortRows.length ? `<p class="day">Krócej niż standardowe 14 dni<span>· ${shortRows.length}</span><small>Od najkrótszego terminu. Liczba to dni kalendarzowe od ogłoszenia do wejścia w życie.</small></p>
<ul class="list">${shortRows.map(actRow).join('')}</ul>` : ''}
${organs.length ? `<h2>Według organu</h2>
<div class="tw"><table class="vt"><thead><tr><th>Organ</th><th class="n">Akty</th><th class="n">Krócej niż 14 dni</th></tr></thead>
<tbody>${organs.map(o => `<tr><td>${esc(o.name)}</td><td class="n">${o.total}</td><td class="n">${o.short}</td></tr>`).join('')}</tbody></table></div>
<p class="note-s">Organ według tytułu aktu. Dane do pobrania: <a href="/vacatio-legis/${year}/${mm(month)}/dane.csv">CSV z tego miesiąca</a>.</p>` : ''}
<h2>Inne miesiące</h2>
${monthLinks(year, month, today)}
${METHOD}`;

  return send(res, 200, page({
    title: `Vacatio legis – ${label}: ${s.short} z ${s.total} aktów krócej niż 14 dni | ZmiennikPrawny`,
    description: `${capital(label)}: ${s.short} z ${s.total} ustaw i rozporządzeń weszło w życie szybciej niż po 14 dniach od ogłoszenia w Dzienniku Ustaw (ustawy: ${s.ustawyShort} z ${s.ustawy}). Lista aktów, organy i dane CSV.`,
    path: `/vacatio-legis/${year}/${mm(month)}`,
    back: { href: '/vacatio-legis', label: 'Monitor' },
    body,
    css: CSS,
    robots: s.total ? 'index, follow' : 'noindex, follow',
    jsonLd: [breadcrumbs([['ZmiennikPrawny', `${LANDING}/`], ['Monitor vacatio legis', `${SITE}/vacatio-legis`], [capital(label), `${SITE}/vacatio-legis/${year}/${mm(month)}`]])],
  }), 'text/html', cache);
}

function sendCsv(res, rows, filename, maxAge) {
  const sorted = [...rows].sort((x, y) => (x.a.promulgation || '').localeCompare(y.a.promulgation || '') || x.a.year - y.a.year || x.a.pos - y.a.pos);
  return send(res, 200, toCsv(sorted), 'text/csv', maxAge, {
    'Content-Disposition': `inline; filename="${filename}"`,
    'X-Robots-Tag': 'noindex',
  });
}

export const _test = { bucketOf, stats, measured, toCsv, organOf };
