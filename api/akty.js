// Listy aktów dla ludzi i Google:
//   /akty               – nowe akty z ostatnich 30 dni, dzień po dniu
//   /akty/2026/12       – wszystkie akty ogłoszone w danym miesiącu
//   /akty/temat/podatki – nowe akty na dany temat (ostatnie 90 dni)

import {
  LANDING, MONTHS, MONTHS_GEN, SITE, actItem, esc, fetchRecent, fetchYear, fmtDate, hasTopicSlug, notFound, page,
  plural, send, serverError, slugify, sortActs, todayPl, topicsOf,
} from './_lib.js';

export default async function handler(req, res) {
  try {
    if (req.query.temat) return await topicPage(res, String(req.query.temat));
    if (req.query.year) return await monthPage(res, Number(req.query.year), Number(req.query.month));
    return await latestPage(res);
  } catch (e) {
    return serverError(res, e);
  }
}

const capital = s => s.charAt(0).toUpperCase() + s.slice(1);
const dayLabel = iso => capital(new Intl.DateTimeFormat('pl-PL', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' })
  .format(new Date(`${iso}T12:00:00Z`)));

function groupByDay(acts, today) {
  const days = new Map();
  for (const a of acts) {
    const d = a.promulgation || a.announcementDate || '';
    if (!days.has(d)) days.set(d, []);
    days.get(d).push(a);
  }
  return [...days].map(([d, list]) =>
    `<p class="day">${d ? esc(dayLabel(d)) : 'Bez daty'} · ${list.length} ${plural(list.length, 'akt', 'akty', 'aktów')}</p><ul class="list">${list.map(a => actItem(a, today)).join('')}</ul>`).join('');
}

function monthLinks(year, current, today) {
  const [ty, tm] = today.split('-').map(Number);
  const last = year === ty ? tm : 12;
  const links = [];
  for (let m = last; m >= 1; m--) {
    const mm = String(m).padStart(2, '0');
    links.push(`<a href="/akty/${year}/${mm}"${current === m ? ' aria-current="page"' : ''}>${capital(MONTHS[m - 1])} ${year}</a>`);
  }
  if (year > 1918) links.push(`<a href="/akty/${year - 1}/12">${year - 1} →</a>`);
  return `<div class="months">${links.join('')}</div>`;
}

function popularTopics(acts, n = 14) {
  const count = new Map();
  for (const a of acts) for (const t of topicsOf(a)) count.set(t, (count.get(t) || 0) + 1);
  return [...count].sort((x, y) => y[1] - x[1] || x[0].localeCompare(y[0], 'pl')).slice(0, n);
}

const breadcrumbs = items => ({
  '@context': 'https://schema.org',
  '@type': 'BreadcrumbList',
  itemListElement: items.map(([name, item], i) => ({ '@type': 'ListItem', position: i + 1, name, item })),
});

async function latestPage(res) {
  const today = todayPl();
  const acts = await fetchRecent(30);
  const topics = popularTopics(acts);
  const ustawy = acts.filter(a => (a.type || '').toLowerCase() === 'ustawa').length;
  const upcoming = acts.filter(a => a.entryIntoForce && a.entryIntoForce >= today).length;

  const body = `
<nav class="crumbs" aria-label="Okruszki"><a href="${LANDING}/">ZmiennikPrawny</a> <span aria-hidden="true">›</span> <span>Nowe akty</span></nav>
<h1>Nowe akty prawne z Dziennika Ustaw</h1>
<p class="lead">W ciągu ostatnich 30 dni w Dzienniku Ustaw ogłoszono ${acts.length} ${plural(acts.length, 'akt', 'akty', 'aktów')}, w tym ${ustawy} ${plural(ustawy, 'ustawę', 'ustawy', 'ustaw')}. ${upcoming} z nich dopiero ${plural(upcoming, 'wejdzie', 'wejdą', 'wejdzie')} w życie. Lista aktualizuje się sama, na podstawie API Sejmu RP.</p>
${topics.length ? `<h2>Najczęstsze tematy</h2><div class="tags">${topics.map(([t, n]) => `<a class="tag" href="/akty/temat/${slugify(t)}">${esc(t)} (${n})</a>`).join('')}</div>` : ''}
<h2>Archiwum według miesięcy</h2>
${monthLinks(Number(today.slice(0, 4)), null, today)}
<h2>Ostatnie 30 dni</h2>
${groupByDay(acts, today)}
<div class="box">Wolisz dostawać to na telefon? W <a href="${SITE}/">aplikacji</a> dodasz tematy i włączysz powiadomienia. Możesz też dodać <a href="/rss">kanał RSS</a> albo <a href="/dla-stron">widżet na swoją stronę</a>. Co dopiero nadchodzi: <a href="/projekty">projekty ustaw</a>.</div>`;

  return send(res, 200, page({
    title: 'Nowe akty prawne z Dziennika Ustaw – ostatnie 30 dni | ZmiennikPrawny',
    description: `Nowe ustawy, rozporządzenia i obwieszczenia z Dziennika Ustaw z ostatnich 30 dni: ${acts.length} ${plural(acts.length, 'akt', 'akty', 'aktów')}, daty wejścia w życie, tematy i organy. Aktualizowane na bieżąco.`,
    path: '/akty',
    body,
    jsonLd: [breadcrumbs([['ZmiennikPrawny', `${LANDING}/`], ['Nowe akty', `${SITE}/akty`]])],
  }), 'text/html', 1800);
}

async function monthPage(res, year, month) {
  const today = todayPl();
  const [ty, tm] = today.split('-').map(Number);
  if (!Number.isInteger(year) || !Number.isInteger(month) || month < 1 || month > 12 || year < 1918
    || year > ty || (year === ty && month > tm)) return notFound(res, 'Nie ma takiego miesiąca w archiwum');

  const mm = String(month).padStart(2, '0');
  const prefix = `${year}-${mm}`;
  // Akty ogłoszone w styczniu mogą mieć numer z poprzedniego rocznika – dlatego dwa roczniki
  const [cur, prev] = await Promise.all([fetchYear(year), month === 1 ? fetchYear(year - 1).catch(() => []) : []]);
  const acts = sortActs([...cur, ...prev].filter(a => (a.promulgation || '').startsWith(prefix)));
  const label = `${MONTHS[month - 1]} ${year}`;
  const ustawy = acts.filter(a => (a.type || '').toLowerCase() === 'ustawa').length;
  const rozp = acts.filter(a => (a.type || '').toLowerCase() === 'rozporządzenie').length;

  const body = `
<nav class="crumbs" aria-label="Okruszki"><a href="${LANDING}/">ZmiennikPrawny</a> <span aria-hidden="true">›</span> <a href="/akty">Nowe akty</a> <span aria-hidden="true">›</span> <span>${esc(capital(label))}</span></nav>
<h1>Dziennik Ustaw – ${esc(label)}</h1>
<p class="lead">${acts.length
    ? `W ${MONTHS_GEN[month - 1].replace(/a$/, 'u').replace(/^lutego$/, 'lutym')} ${year} r. ogłoszono ${acts.length} ${plural(acts.length, 'akt', 'akty', 'aktów')}: ${ustawy} ${plural(ustawy, 'ustawę', 'ustawy', 'ustaw')}, ${rozp} ${plural(rozp, 'rozporządzenie', 'rozporządzenia', 'rozporządzeń')} i ${acts.length - ustawy - rozp} innych.`
    : 'W tym miesiącu nie ogłoszono jeszcze żadnego aktu.'} Kliknij akt, żeby zobaczyć daty, tematy i tekst.</p>
${monthLinks(year, month, today)}
${groupByDay(acts, today)}`;

  return send(res, 200, page({
    title: `Dziennik Ustaw ${label} – wszystkie akty | ZmiennikPrawny`,
    description: `Wszystkie akty ogłoszone w Dzienniku Ustaw w okresie: ${label} (${acts.length}). Ustawy, rozporządzenia i obwieszczenia z datami ogłoszenia i linkami do tekstu.`,
    path: `/akty/${year}/${mm}`,
    body,
    robots: acts.length ? 'index, follow' : 'noindex, follow',
    jsonLd: [breadcrumbs([['ZmiennikPrawny', `${LANDING}/`], ['Nowe akty', `${SITE}/akty`], [capital(label), `${SITE}/akty/${year}/${mm}`]])],
  }), 'text/html', year === ty && month === tm ? 3600 : 86400);
}

async function topicPage(res, slug) {
  slug = slugify(slug);
  if (!slug) return notFound(res, 'Nie ma takiego tematu');
  const today = todayPl();
  const all = await fetchRecent(90);
  const acts = all.filter(a => hasTopicSlug(a, slug));
  const name = acts.flatMap(topicsOf).find(t => slugify(t) === slug) || slug.replace(/-/g, ' ');
  const upcoming = acts.filter(a => a.entryIntoForce && a.entryIntoForce >= today);
  const related = popularTopics(acts, 10).filter(([t]) => slugify(t) !== slug);

  const body = `
<nav class="crumbs" aria-label="Okruszki"><a href="${LANDING}/">ZmiennikPrawny</a> <span aria-hidden="true">›</span> <a href="/akty">Nowe akty</a> <span aria-hidden="true">›</span> <span>${esc(name)}</span></nav>
<h1>Nowe przepisy: ${esc(name)}</h1>
<p class="lead">${acts.length
    ? `W ostatnich 90 dniach w Dzienniku Ustaw ${plural(acts.length, 'ukazał się', 'ukazały się', 'ukazało się')} ${acts.length} ${plural(acts.length, 'akt', 'akty', 'aktów')} na temat „${esc(name)}”${upcoming.length ? `, z czego ${upcoming.length} dopiero ${plural(upcoming.length, 'wejdzie', 'wejdą', 'wejdzie')} w życie` : ''}.`
    : `W ostatnich 90 dniach nie było nowych aktów na temat „${esc(name)}”.`} Temat pochodzi ze słów kluczowych nadanych aktom w ISAP.</p>
${upcoming.length ? `<h2>Wkrótce wchodzi w życie</h2><ul class="list">${upcoming.sort((x, y) => x.entryIntoForce.localeCompare(y.entryIntoForce)).map(a => actItem(a, today)).join('')}</ul>` : ''}
${acts.length ? `<h2>Wszystkie z ostatnich 90 dni</h2><ul class="list">${acts.map(a => actItem(a, today)).join('')}</ul>` : ''}
${related.length ? `<h2>Powiązane tematy</h2><div class="tags">${related.map(([t]) => `<a class="tag" href="/akty/temat/${slugify(t)}">${esc(t)}</a>`).join('')}</div>` : ''}
<div class="box">Nowe akty na ten temat możesz dostawać w powiadomieniach: w <a href="${SITE}/">aplikacji</a> dodaj temat w zakładce „Obserwowane”. Jest też <a href="/rss?temat=${encodeURIComponent(name)}">kanał RSS dla tego tematu</a>.</div>`;

  return send(res, 200, page({
    title: `Nowe przepisy: ${name} – Dziennik Ustaw | ZmiennikPrawny`,
    description: `Nowe ustawy i rozporządzenia na temat „${name}” z ostatnich 90 dni (${acts.length}). Daty wejścia w życie, organy i tekst aktów z Dziennika Ustaw.`,
    path: `/akty/temat/${slug}`,
    body,
    robots: acts.length ? 'index, follow' : 'noindex, follow',
    jsonLd: [breadcrumbs([['ZmiennikPrawny', `${LANDING}/`], ['Nowe akty', `${SITE}/akty`], [name, `${SITE}/akty/temat/${slug}`]])],
  }), 'text/html', 3600);
}

export const _test = { monthLinks, popularTopics, groupByDay, dayLabel, fmtDate };
