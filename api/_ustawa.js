// Strona ustawy z historią zmian: /ustawa/kodeks-pracy, spis: /ustawy.
// Obsługuje ją funkcja api/akty.js, bo darmowy plan Vercel pozwala na 12 funkcji.
// Sejm podaje przy ustawie wszystkie akty, które ją zmieniają, razem z dniem, od którego zmiana działa – także w przyszłości.

import { getCache } from '@vercel/functions';
import {
  LANDING, SITE, actPath, actUrl, category, clip, daysBetween, dni, esc, fetchAct, fetchCachedSummary, fmtDate, group, isapUrl, listTitle, notFound, page,
  plural, send, signature, todayPl,
} from './_lib.js';
import { comparisonFor } from './_zestawienie.js';
import { comparePage } from './_porownanie.js';
import { reviewSummary } from './_poprawki.js';
import { CHECKED } from './_sprawdzone.js';
import { homeExample, nearest, withExactDates } from './_terminy.js';
import { bank } from './_egzamin.js';
import { LAWS, lawBySlug, lawTopic } from '../src/shared/ustawy.js';

const ID = /^DU\/(\d{4})\/(\d{1,5})$/;
const SHOWN = 12;     // tyle ostatnich zmian ma pełny tytuł; starsze są niżej, zwinięte według lat
const PARTS = 6;      // na tyle części dzielimy nocne odświeżanie porównań
const WITH_AI = 4;    // przy tylu najnowszych i nadchodzących szukamy gotowego zdania z wyjaśnienia AI

const CSS = `
.wykres{display:block;width:100%;height:auto;margin-top:20px}
.wykres rect{fill:var(--green)}
.wykres .potem{fill:#fff;stroke:var(--green);stroke-width:1.4}
.lata{display:flex;justify-content:space-between;margin-top:6px!important;padding-top:8px;border-top:1px solid var(--line);font-size:15px;color:var(--muted)}
.zm .list{margin-top:12px;border-bottom:1px solid var(--line)}
.rok{padding:12px 0;border-top:1px solid var(--line);line-height:1.9}
.rok b{margin-right:12px}
.rok a{margin-right:14px;white-space:nowrap}
details .rok:last-child{margin-bottom:12px}
@media (min-width:1000px){.zm .list .data .m{flex-basis:170px}}
`;

export async function lawHandler(req, res) {
  if (req.query.ustawa === 'spis') return await listPage(res);
  if (req.query.ustawa === 'odswiez') return refresh(req, res);
  if (req.query.ustawa === 'przyklad') return json(res, await homeExample(changesOf), { 'Access-Control-Allow-Origin': '*' });
  const law = lawBySlug(String(req.query.ustawa));
  const a = law && await fetchAct(law.year, law.pos);
  if (!a?.title) return notFound(res, 'Nie ma takiej ustawy');
  if (req.query.widok === 'porownanie') {
    const pdf = unifiedText(law, a);
    if (!pdf) return notFound(res, 'Ta ustawa nie ma tekstu do porównania');
    return send(res, 200, comparePage(law, await comparisonFor(law, a, changesOf(a), pdf), pdf), 'text/html', 10800);
  }
  if (req.query.widok === 'stan') {
    const changes = await withExactDates(law, changesOf(a));
    return json(res, { pdf: unifiedText(law, a), next: nearest(changes) || undefined, last: changes.find(c => c.date <= todayPl())?.date });
  }
  return send(res, 200, await lawPage(law, a), 'text/html', 21600);
}

const json = (res, data, headers) => send(res, 200, JSON.stringify(data), 'application/json', 10800, headers);

/** Tytuł dla wyszukiwarki; Google ucina po około 60 znakach, więc przy długich nazwach skrót idzie na początek, a nazwa serwisu odpada. */
export function pageTitle({ name, short }, changes = [], today = todayPl()) {
  // „zmiany 2026 i 2027”: ten rok i następny, ale tylko wtedy, gdy naprawdę są w nich zmiany
  const year = Number(today.slice(0, 4)), years = [year, year + 1].filter(y => changes.some(c => c.date.startsWith(`${y}-`) || c.next?.startsWith(`${y}-`)));
  const what = years.length ? `zmiany ${years.join(' i ')}, aktualny tekst` : 'zmiany i aktualny tekst';
  const base = short ? `${short.charAt(0).toUpperCase()}${short.slice(1)}: ${what} – ${name.charAt(0).toLowerCase()}${name.slice(1)}` : `${name}: ${what}`;
  return base.length > 60 ? base : `${base} | ZmiennikPrawny`;
}

/** Nocne odświeżanie porównań (crons w vercel.json). Każde wywołanie bierze swoją część ustaw i kończy przed limitem czasu. */
async function refresh(req, res) {
  const part = Math.abs(Math.trunc(Number(req.query.czesc) || 0)) % PARTS, start = Date.now(), done = [];
  // Adres jest publiczny, a przeliczanie długie, więc każda część rusza najwyżej raz na 12 godzin
  const lock = getCache({ namespace: 'odswiezanie' });
  try {
    if (await lock.get(String(part))) return send(res, 200, 'już dziś odświeżone\n', 'text/plain', 0, { 'Cache-Control': 'no-store' });
    await lock.set(String(part), 1, { ttl: 12 * 3600 });
  } catch { /* bez pamięci odświeżamy jak zwykle */ }
  for (const law of LAWS.filter((_, i) => i % PARTS === part)) {
    if (Date.now() - start > 40000) break;
    try {
      const a = await fetchAct(law.year, law.pos), pdf = a?.title && unifiedText(law, a);
      if (pdf) { const t = Date.now(); await comparisonFor(law, a, changesOf(a), pdf, true); done.push(`${law.slug} ${Date.now() - t} ms`); }
    } catch (e) { done.push(`${law.slug} błąd: ${e.message}`); }
  }
  return send(res, 200, `${done.join('\n')}\n`, 'text/plain', 0, { 'Cache-Control': 'no-store' });
}

/** Adres aktualnego tekstu ujednoliconego (PDF) w API Sejmu. */
function unifiedText(law, a) {
  const file = (a.texts || []).find(t => t.type === 'U')?.fileName;
  return file && `https://api.sejm.gov.pl/eli/acts/DU/${law.year}/${law.pos}/text/U/${file}`;
}

/** Akty zmieniające ustawę, od najpóźniejszej daty; bez tych, przy których Sejm nie podaje dnia zmiany. */
export function changesOf(a) {
  return (a.references?.['Akty zmieniające'] || [])
    .map(r => ({ m: ID.exec(r?.id || ''), date: String(r?.date || '').slice(0, 10) }))
    .filter(x => x.m && x.date)
    .map(({ m, date }) => ({ year: Number(m[1]), pos: Number(m[2]), date }))
    .sort((x, y) => y.date.localeCompare(x.date) || y.year - x.year || y.pos - x.pos);
}

async function lawPage(law, a) {
  const today = todayPl();
  const changes = await withExactDates(law, changesOf(a), today);
  const future = changes.filter(c => c.next).sort((x, y) => x.next.localeCompare(y.next) || y.year - x.year || y.pos - x.pos);
  const past = changes.filter(c => !c.next);
  const recent = past.slice(0, SHOWN);
  const older = past.slice(SHOWN);

  const named = [...future, ...recent];
  await Promise.all(named.map(async c => { c.act = await fetchAct(c.year, c.pos, 4000).catch(() => null); }));
  await Promise.all([...future, ...recent.slice(0, WITH_AI)].slice(0, WITH_AI + 2).map(async c => {
    if (c.act?.promulgation && daysBetween(c.act.promulgation, today) <= 270) {
      const eli = `DU/${c.year}/${c.pos}`, found = CHECKED[eli] || await fetchCachedSummary(eli);
      c.ai = CHECKED[eli] || (found && reviewSummary(eli, found));
    }
  }));

  const unified = unifiedText(law, a);
  const consolidated = (a.references?.['Inf. o tekście jednolitym'] || []).map(r => ID.exec(r?.id || '')).filter(Boolean)
    .map(m => ({ year: Number(m[1]), pos: Number(m[2]) })).sort((x, y) => y.year - x.year || y.pos - x.pos);
  const next = nearest(changes);
  const last = past[0];
  const n = changes.length;
  const since = changes.length ? changes[changes.length - 1].date.slice(0, 4) : '';

  const atOnce = next?.count;
  const later = future.length - atOnce;
  const board = next ? `<div class="tablica"><p>${atOnce > 1 ? 'Najbliższe zmiany wejdą' : 'Najbliższa zmiana wejdzie'} w życie</p><strong>${fmtDate(next.date)}</strong><p>za ${dni(daysBetween(today, next.date))}${atOnce > 1 ? `, ${atOnce} ${plural(atOnce, 'zmiana', 'zmiany', 'zmian')} naraz` : ''}${later ? `, a później jeszcze ${later} ${plural(later, 'zmiana', 'zmiany', 'zmian')}` : ''}</p></div>`
    : last ? `<div class="tablica"><p>Ostatnia zmiana obowiązuje od</p><strong>${fmtDate(last.date)}</strong><p>Na razie nie ogłoszono kolejnych zmian.</p></div>` : '';

  const item = c => {
    const title = c.act?.title ? clip(listTitle(c.act.title), 190) : 'Akt zmieniający';
    const about = c.ai?.czego ? `<small>${esc(clip(c.ai.czego, 200))}</small>` : '';
    // Pozostałe terminy tego samego aktu: przepisy, które już działają albo zaczną później
    const day = d => fmtDate(d).replace(/ /g, '&nbsp;'), and = l => [l.slice(0, -1).join(', '), l.at(-1)].filter(Boolean).join(' i&nbsp;');
    const now = c.dates.filter(d => d <= today), then = c.dates.filter(d => d > today && d !== c.next);
    const rest = c.next ? [now.length ? `Część przepisów działa już od ${day(now[0])}.` : '', then.length ? `Kolejne przepisy od ${and(then.map(day))}.` : ''].filter(Boolean).join(' ') : '';
    return `<li><a class="data" href="${actPath(c)}"><span class="m"><b>${c.next ? 'od ' : ''}${fmtDate(c.next || c.date)}</b></span><span class="t">${esc(title).replace(/akt (\S+) (?=\d)/, 'akt&nbsp;$1&nbsp;')}${about}${rest ? `<small>${rest}</small>` : ''}</span><span class="p">${c.year} poz. ${c.pos}</span></a></li>`;
  };
  const section = (title, list) => (list.length ? `<section class="zm"><h2>${title}</h2><ul class="list">${list.map(item).join('')}</ul></section>` : '');

  const years = [...new Set(older.map(c => c.date.slice(0, 4)))];
  const olderBox = older.length ? `<section><details><summary>Starsze zmiany (${older.length})</summary>${years.map(y =>
    `<p class="rok"><b>${y}</b>${older.filter(c => c.date.startsWith(y)).map(c => `<a href="${actPath(c)}" title="od ${fmtDate(c.date)}">${c.year} poz. ${c.pos}</a>`).join(' ')}</p>`).join('')}</details></section>` : '';

  const fact = (label, value) => (value ? `<div class="fact"><dt>${label}</dt><dd>${value}</dd></div>` : '');
  const kind = a.announcementDate ? `${category(a.type, a.title).label} z ${fmtDate(a.announcementDate)} r.` : '';

  const body = `
<div class="cols"><div>
<p class="small">${kind}</p>
<h1 style="margin-top:4px">${esc(law.name)}</h1>
${board}
<div class="btns">
${unified ? `<a class="btn primary" href="${esc(unified)}" rel="noopener">Aktualny tekst (PDF)</a>` : ''}
${unified && next ? `<a class="btn" href="/ustawa/${law.slug}/porownanie">Porównaj brzmienie</a>` : ''}
<a class="btn" href="${SITE}/#/obserwuj/${encodeURIComponent(lawTopic(law))}">Obserwuj tę ustawę</a>
</div>
${n ? `<section><h2>${n} ${plural(n, 'zmiana', 'zmiany', 'zmian')} od ${since} roku</h2>${chart(changes, today)}</section>` : ''}
${section('Co się dopiero zmieni', future)}
${section('Ostatnie zmiany', recent)}
${olderBox}
</div>
<aside>
<dl class="facts">
${fact('Pierwsze ogłoszenie', `<a href="${actPath(law)}">${signature(law)}</a>`)}
${fact('Obowiązuje od', a.entryIntoForce ? fmtDate(a.entryIntoForce) : '')}
${fact('Najnowszy tekst jednolity', consolidated[0] ? `<a href="${actPath(consolidated[0])}">${signature(consolidated[0])}</a>` : '')}
${fact('Wcześniejsze teksty jednolite', consolidated.slice(1, 6).map(t => `<a href="${actPath(t)}">${t.year} poz.&nbsp;${t.pos}</a>`).join('<br>'))}
${fact('Źródło', `<a href="${isapUrl(law)}" rel="noopener">Strona ustawy w ISAP</a>`)}
</dl>
<p class="small" style="margin-top:14px">Aktualny tekst przygotowuje Kancelaria Sejmu. Ułatwia czytanie, ale moc prawną ma tylko tekst z Dziennika Ustaw.</p>
<p class="small" style="margin-top:10px">Daty zmian pochodzą z ISAP, a przy najnowszych aktach także z samych przepisów.</p>
</aside></div>`;

  return page({
    title: pageTitle(law, changes, today),
    description: `${law.name}: ${next ? `najbliższa zmiana ${fmtDate(next.date)}` : last ? `ostatnia zmiana ${fmtDate(last.date)}` : 'historia zmian'}. ${n} ${plural(n, 'zmiana', 'zmiany', 'zmian')} od ${since} roku, aktualny tekst i teksty jednolite.`,
    path: `/ustawa/${law.slug}`,
    image: `${SITE}/og/ustawa/${law.slug}`,
    back: { href: '/ustawy', label: 'Ustawy' },
    body, css: CSS,
    jsonLd: [
      { '@context': 'https://schema.org', '@type': 'Legislation', name: law.name, legislationIdentifier: signature(law), legislationJurisdiction: 'PL', inLanguage: 'pl', url: `${SITE}/ustawa/${law.slug}`, sameAs: [actUrl(law), isapUrl(law)], legislationDate: a.announcementDate },
      { '@context': 'https://schema.org', '@type': 'BreadcrumbList', itemListElement: [['ZmiennikPrawny', `${LANDING}/`], ['Ustawy', `${SITE}/ustawy`], [law.name, `${SITE}/ustawa/${law.slug}`]].map(([name, item], i) => ({ '@type': 'ListItem', position: i + 1, name, item })) },
    ],
  });
}

/** Kolumna to rok, kwadrat to jedna zmiana; pusty dopiero wejdzie w życie. Przy ustawach zmienianych bardzo często kwadraty stają się kreskami, żeby wykres nie zajął całego ekranu. */
function chart(changes, today) {
  const first = Number(changes[changes.length - 1].date.slice(0, 4));
  const lastYear = Math.max(Number(today.slice(0, 4)), Number(changes[0].date.slice(0, 4)));
  const cols = lastYear - first + 1;
  const byYear = Array.from({ length: cols }, (_, i) => changes.filter(c => Number(c.date.slice(0, 4)) === first + i).reverse());
  const top = Math.max(...byYear.map(l => l.length));
  const w = Math.max(cols, 40) * 10;
  const step = w / cols;
  const pitch = Math.min(10, 140 / top);
  const flat = pitch < 10;
  const tall = flat ? pitch * .72 : 8;
  const squares = byYear.flatMap((list, i) => list.map((c, k) => {
    const potem = c.date > today, o = potem ? (flat ? .4 : .7) : 0;
    return `<rect x="${+(i * step + (step - 8) / 2 + o).toFixed(1)}" y="${+((top - k - 1) * pitch + 1 + o).toFixed(2)}" width="${8 - 2 * o}" height="${+(tall - 2 * o).toFixed(2)}" rx="${flat ? .6 : 1.5}"${potem ? ` class="potem"${flat ? ' style="stroke-width:.8"' : ''}` : ''}/>`;
  })).join('');
  const busiest = byYear.reduce((b, l, i) => (l.length > b.n ? { n: l.length, y: first + i } : b), { n: 0, y: first });
  const future = changes.filter(c => c.date > today).length;
  return `<svg class="wykres" viewBox="0 0 ${w} ${+(top * pitch + 2).toFixed(1)}" role="img" aria-label="Liczba zmian w kolejnych latach. Najwięcej w ${busiest.y} roku: ${busiest.n}.">${squares}</svg>
<p class="lata"><span>${first}</span><span>${lastYear}</span></p>
<p class="small" style="margin-top:8px">${flat ? 'Jedna kreska' : 'Jeden kwadrat'} to jedna zmiana. Najwięcej było w ${busiest.y} roku: ${busiest.n}.${future ? ` Puste dopiero wejdą w życie.` : ''}</p>`;
}

/** Najbliższa albo ostatnia zmiana ustawy na listę /ustawy. Pusty tekst, gdy Sejm nie odpowiada. */
async function lastOrNext(law) {
  try {
    const a = await fetchAct(law.year, law.pos), today = todayPl();
    const changes = await withExactDates(law, changesOf(a), today), next = nearest(changes);
    if (next) return `<b>zmiana ${fmtDate(next.date)}</b>`;
    const last = changes.find(c => c.date <= today)?.date;
    return last ? `ostatnio ${fmtDate(last)}` : '';
  } catch { return ''; }
}

async function listPage(res) {
  const codes = LAWS.filter(l => /^(Kodeks|Konstytucja)/.test(l.name));
  const rest = LAWS.filter(l => !codes.includes(l));
  const when = new Map();
  for (let i = 0; i < LAWS.length; i += 10) await Promise.all(LAWS.slice(i, i + 10).map(async l => when.set(l.slug, await lastOrNext(l))));
  const missing = [...when.values()].filter(x => !x).length;
  const rows = list => list.map(l => `<li><a href="/ustawa/${l.slug}"><span class="t">${esc(l.name)}${l.short && l.short !== 'ryczałt' ? ` (${esc(l.short)})` : ''}</span><span class="m">${when.get(l.slug)}</span></a></li>`);
  const body = `
<h1>Ustawy i historia ich zmian</h1>
<p class="lead">Przy każdej ustawie jest dzień najbliższej zmiany, a gdy żadnej nie ogłoszono, dzień ostatniej. W środku znajdziesz aktualny tekst i całą historię.</p>
${group('Konstytucja i kodeksy', rows(codes))}
${group('Inne ustawy', rows(rest))}
<div class="tel">${group('Do nauki', [`<li><a href="/egzamin"><span class="t">Egzamin wstępny na aplikację</span><span class="m">${bank().questions.length} pytań z podstawą prawną</span></a></li>`])}</div>`; // tylko tam, gdzie jest dolny pasek: na komputerze Egzamin jest w menu
  return send(res, 200, page({
    title: 'Ustawy i historia zmian: kodeksy, podatki, prawo pracy | ZmiennikPrawny',
    description: `${LAWS.length} najważniejszych ustaw: aktualny tekst, ostatnie zmiany i te, które dopiero wejdą w życie.`,
    path: '/ustawy', body,
  }), 'text/html', missing ? 600 : 21600);
}
