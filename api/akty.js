// Listy aktów dla ludzi i Google:
//   /akty               – nowe akty z ostatnich 30 dni, dzień po dniu
//   /akty/2026/12       – wszystkie akty ogłoszone w danym miesiącu
//   /akty/temat/podatki – nowe akty na dany temat (ostatnie 90 dni)

import {
  LANDING, MONTHS, MONTHS_LOC, SITE, actItem, esc, fetchRecent, fetchYear, fmtDate, hasTopicSlug, isConsolidated, notFound, page,
  plural, send, serverError, slugify, sortActs, todayPl, topicsOf, group,
} from './_lib.js';
import { NOTE, lawNotes } from './_opisy.js';
import { lawHandler } from './_ustawa.js';

export default async function handler(req, res) {
  try {
    if (req.query.ustawa) return await lawHandler(req, res);
    if (req.query.temat) return await topicPage(res, String(req.query.temat));
    if (req.query.year) return await monthPage(res, Number(req.query.year), Number(req.query.month));
    return await latestPage(res);
  } catch (e) {
    return serverError(res, e);
  }
}

/** Od tylu aktów w 90 dniach strona tematu trafia do Google (też w mapie strony). */
export const MIN_TOPIC_ACTS = 10;

const capital = s => s.charAt(0).toUpperCase() + s.slice(1);
/** Nagłówek dnia: „21 grudnia”, a pod nim „poniedziałek” */
const dayLabel = iso => {
  const part = options => new Intl.DateTimeFormat('pl-PL', { ...options, timeZone: 'UTC' }).format(new Date(`${iso}T12:00:00Z`));
  return `${part({ day: 'numeric', month: 'long' })}<small>${part({ weekday: 'long' })}</small>`;
};

/** `notes`: lista nowych aktów, ze zdaniem pod ustawami i zwiniętymi tekstami jednolitymi, bo te nie zmieniają prawa. Archiwum pokazuje wszystko. */
function groupByDay(acts, today, notes = null) {
  const days = new Map();
  for (const a of acts) {
    const d = a.promulgation || '';
    if (!days.has(d)) days.set(d, []);
    days.get(d).push(a);
  }
  return [...days].map(([d, list]) => {
    const texts = notes ? list.filter(isConsolidated) : [];
    const rows = list.filter(a => !texts.includes(a)).map(a => actItem(a, today, undefined, notes?.[a.ELI]));
    if (texts.length) rows.push(`<li><details class="tj"><summary>${texts.length} ${plural(texts.length, 'tekst jednolity', 'teksty jednolite', 'tekstów jednolitych')}</summary><ul class="list">${texts.map(a => actItem(a, today)).join('')}</ul></details></li>`);
    return group(d ? dayLabel(d) : 'Bez daty', rows);
  }).join('');
}

function monthLinks(year, current, today) {
  const [ty, tm] = today.split('-').map(Number);
  const last = year === ty ? tm : 12;
  const links = [];
  for (let m = last; m >= 1; m--) {
    const mm = String(m).padStart(2, '0');
    links.push(`<a href="/akty/${year}/${mm}"${current === m ? ' aria-current="page"' : ''}>${capital(MONTHS[m - 1])} ${year}</a>`);
  }
  if (year > 1918) links.push(`<a href="/akty/${year - 1}/12">${year - 1}</a>`);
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
  const acts = await fetchRecent(30), notes = await lawNotes(acts);
  const topics = popularTopics(acts);
  const ustawy = acts.filter(a => (a.type || '').toLowerCase() === 'ustawa').length;
  const upcoming = acts.filter(a => a.entryIntoForce && a.entryIntoForce >= today).length;

  const body = `
<h1>Nowe akty prawne z Dziennika Ustaw</h1>
<p class="lead">W ciągu ostatnich 30 dni w Dzienniku Ustaw ogłoszono ${acts.length} ${plural(acts.length, 'akt', 'akty', 'aktów')}, w tym ${ustawy} ${plural(ustawy, 'ustawę', 'ustawy', 'ustaw')}. ${upcoming} z nich dopiero ${plural(upcoming, 'wejdzie', 'wejdą', 'wejdzie')} w życie. Lista aktualizuje się sama, na podstawie API Sejmu RP.</p>
${topics.length ? `<p>Najczęstsze tematy: ${topics.slice(0, 8).map(([t]) => `<a href="/akty/temat/${slugify(t)}">${esc(t)}</a>`).join(', ')}.</p>` : ''}
${groupByDay(acts, today, notes)}
${Object.keys(notes).length ? `<p class="small">${NOTE}</p>` : ''}
<div class="box">Wolisz dostawać to na telefon? W <a href="${SITE}/">aplikacji</a> dodasz tematy i włączysz powiadomienia. Możesz też dodać <a href="/rss.xml">kanał RSS</a>, <a href="/kalendarz">kalendarz wejść w życie</a> albo <a href="/dla-stron">widżet na swoją stronę</a>. Co dopiero nadchodzi: <a href="/projekty">projekty ustaw</a>. Ile aktów wchodzi w życie szybciej niż po 14 dniach: <a href="/vacatio-legis">monitor vacatio legis</a>.</div>
<h2>Archiwum według miesięcy</h2>
${monthLinks(Number(today.slice(0, 4)), null, today)}`;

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
  // Pusty rocznik to chwilowy błąd API Sejmu, chyba że rok dopiero się zaczął
  if (!cur.length && (year < ty || tm > 1)) throw new Error(`API Sejmu nie podało aktów z ${year} roku`);
  const acts = sortActs([...cur, ...prev].filter(a => (a.promulgation || '').startsWith(prefix)));
  const label = `${MONTHS[month - 1]} ${year}`;
  // Dla starszych roczników API Sejmu często nie podaje daty ogłoszenia (np. 1998: brak przy ponad 90% aktów).
  // Takich aktów nie da się przypisać do miesiąca, więc nie udajemy pełnej listy i nie dajemy jej do Google.
  const noDate = cur.filter(a => !a.promulgation).length;
  const partial = cur.length > 0 && noDate / cur.length > 0.05;
  const ustawy = acts.filter(a => (a.type || '').toLowerCase() === 'ustawa').length;
  const rozp = acts.filter(a => (a.type || '').toLowerCase() === 'rozporządzenie').length;
  const inne = acts.length - ustawy - rozp;
  const kinds = [
    ustawy && `${ustawy} ${plural(ustawy, 'ustawę', 'ustawy', 'ustaw')}`,
    rozp && `${rozp} ${plural(rozp, 'rozporządzenie', 'rozporządzenia', 'rozporządzeń')}`,
    inne && `${inne} ${plural(inne, 'inny', 'inne', 'innych')}`,
  ].filter(Boolean).join(', ').replace(/, ([^,]*)$/, ' i $1');

  const body = `
<h1>Dziennik Ustaw – ${esc(label)}</h1>
<p class="lead">${partial
    ? `Lista nie jest pełna: przy ${noDate} z ${cur.length} aktów z rocznika ${year} API Sejmu nie podaje daty ogłoszenia, więc nie wiadomo, w którym miesiącu je ogłoszono. Na liście ${plural(acts.length, 'jest', 'są', 'jest')} ${acts.length} ${plural(acts.length, 'akt', 'akty', 'aktów')} z tego miesiąca. Pozostałe znajdziesz po tytule albo numerze w <a href="${SITE}/">wyszukiwarce aplikacji</a>.`
    : acts.length
    ? `W ${MONTHS_LOC[month - 1]} ${year} r. ogłoszono ${acts.length} ${plural(acts.length, 'akt', 'akty', 'aktów')}: ${kinds}.`
    : 'W tym miesiącu nie ogłoszono jeszcze żadnego aktu.'} Kliknij akt, żeby zobaczyć daty, tematy i tekst.</p>
${groupByDay(acts, today)}
<h2>Inne miesiące</h2>
${monthLinks(year, month, today)}`;

  return send(res, 200, page({
    title: `Dziennik Ustaw ${label} – ${partial ? 'akty z datą ogłoszenia' : 'wszystkie akty'} | ZmiennikPrawny`,
    description: partial ? `Akty z Dziennika Ustaw ogłoszone w okresie: ${label}. Lista niepełna – API Sejmu nie podaje daty ogłoszenia części aktów.` : `Wszystkie akty ogłoszone w Dzienniku Ustaw w okresie: ${label} (${acts.length}). Ustawy, rozporządzenia i obwieszczenia z datami ogłoszenia i linkami do tekstu.`,
    path: `/akty/${year}/${mm}`,
    back: { href: '/akty', label: 'Nowe akty' },
    body,
    robots: acts.length && !partial ? 'index, follow' : 'noindex, follow',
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
<h1>Nowe przepisy: ${esc(name)}</h1>
<p class="lead">${acts.length
    ? `W ostatnich 90 dniach w Dzienniku Ustaw ${plural(acts.length, 'ukazał się', 'ukazały się', 'ukazało się')} ${acts.length} ${plural(acts.length, 'akt', 'akty', 'aktów')} na temat „${esc(name)}”${upcoming.length ? `, z czego ${upcoming.length} dopiero ${plural(upcoming.length, 'wejdzie', 'wejdą', 'wejdzie')} w życie` : ''}.`
    : `W ostatnich 90 dniach nie było nowych aktów na temat „${esc(name)}”.`} Temat pochodzi ze słów kluczowych nadanych aktom w ISAP.</p>
${upcoming.length ? group('Wkrótce wchodzi w życie', upcoming.sort((x, y) => x.entryIntoForce.localeCompare(y.entryIntoForce)).map(a => actItem(a, today))) : ''}
${acts.length ? group('Ostatnie 90 dni', acts.map(a => actItem(a, today))) : ''}
${related.length ? `<p>Powiązane tematy: ${related.map(([t]) => `<a href="/akty/temat/${slugify(t)}">${esc(t)}</a>`).join(', ')}.</p>` : ''}
<div class="box"><p>Chcesz wiedzieć o nowych aktach na ten temat?</p><p class="btns"><a class="btn primary" href="${SITE}/#/obserwuj/${encodeURIComponent(name)}">Obserwuj ten temat</a></p><p>Bez konta. Powiadomienia włączysz w aplikacji. Jest też <a href="/rss/temat/${slugify(name)}.xml">kanał RSS</a> i <a href="/kalendarz?temat=${slug}">kalendarz wejść w życie</a> dla tego tematu.</p></div>`;

  return send(res, 200, page({
    title: `Nowe przepisy: ${name} – Dziennik Ustaw | ZmiennikPrawny`,
    description: `Nowe ustawy i rozporządzenia na temat „${name}” z ostatnich 90 dni (${acts.length}). Daty wejścia w życie, organy i tekst aktów z Dziennika Ustaw.`,
    path: `/akty/temat/${slug}`,
    back: { href: '/akty', label: 'Nowe akty' },
    body,
    // Temat z kilkoma aktami to prawie pusta strona – zostaje dla ludzi, ale bez indeksowania w Google
    robots: acts.length >= MIN_TOPIC_ACTS ? 'index, follow' : 'noindex, follow',
    jsonLd: [breadcrumbs([['ZmiennikPrawny', `${LANDING}/`], ['Nowe akty', `${SITE}/akty`], [name, `${SITE}/akty/temat/${slug}`]])],
  }), 'text/html', 3600);
}

export const _test = { monthLinks, popularTopics, groupByDay, dayLabel, fmtDate };
