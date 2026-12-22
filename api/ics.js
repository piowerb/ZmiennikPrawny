// Kalendarze:
//   /akt/2026/1586/kalendarz.ics – jeden akt: całodniowe wydarzenie w dniu wejścia w życie,
//                                  z przypomnieniem dzień wcześniej o 9:00
//   /kalendarz.ics               – kalendarz do subskrypcji: co wchodzi w życie (ostatnie 30 dni i przyszłość)
//                                  filtry jak w RSS: ?temat=podatek (kilka po przecinku), ?rodzaj=ustawa|rozporzadzenie
//   /kalendarz                   – strona z instrukcją dodania kalendarza
//   /kalendarz/2027-01-01        – lista aktów, które wchodzą w życie danego dnia
// Działa w Kalendarzu Google, Apple i Outlooku.

import {
  CHEV, LANDING, SITE, actItem, actPath, actUrl, category, clip, dni, entryStages, esc, fetchAct, fetchEffective, fetchRecent, fetchUpcoming, fmtDate, fmtNum,
  issuingBody, matchesTopic, notFound, page, plural, send, serverError, shortTitle, signature, todayPl, topicsOf, vacatioDays,
} from './_lib.js';

/** Linie pliku .ics: znaki specjalne i zawijanie co 75 bajtów (RFC 5545). */
const icsText = s => String(s).replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');
function fold(line) {
  const bytes = new TextEncoder().encode(line);
  if (bytes.length <= 75) return line;
  const out = [];
  let cur = '';
  for (const ch of line) {
    if (new TextEncoder().encode(cur + ch).length > (out.length ? 74 : 75)) { out.push(cur); cur = ''; }
    cur += ch;
  }
  out.push(cur);
  return out.join('\r\n ');
}

const ymd = iso => iso.slice(0, 10).replace(/-/g, '');
const nextDay = iso => new Date(Date.parse(`${iso.slice(0, 10)}T12:00:00Z`) + 864e5).toISOString().slice(0, 10);

export function buildIcs(a, now = new Date()) {
  const stamp = now.toISOString().replace(/[-:]/g, '').replace(/\.\d+Z$/, 'Z');
  const name = clip(shortTitle(a.title), 120);
  const desc = `${a.title}\n\n${signature(a)}\nSzczegóły i tekst aktu: ${actUrl(a)}\n\nZmiennikPrawny – informacje nie są poradą prawną.`;
  // Termin główny i osobno każdy etap, jeśli część przepisów wchodzi w życie kiedy indziej
  const events = [
    { uid: 'wejscie', date: a.entryIntoForce, summary: `Wchodzi w życie: ${name}`, desc },
    ...entryStages(a).stages.map(s => ({ uid: `etap-${ymd(s.date)}`, date: s.date, summary: `Wchodzi w życie część przepisów: ${name}`, desc: `Przepisy: ${s.what}\n\n${desc}` })),
  ];
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//ZmiennikPrawny//Akty prawne//PL',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    ...events.flatMap(e => [
      'BEGIN:VEVENT',
      `UID:DU-${a.year}-${a.pos}-${e.uid}@zmiennikprawny.pl`,
      `DTSTAMP:${stamp}`,
      `DTSTART;VALUE=DATE:${ymd(e.date)}`,
      `DTEND;VALUE=DATE:${ymd(nextDay(e.date))}`,
      `SUMMARY:${icsText(e.summary)}`,
      `DESCRIPTION:${icsText(e.desc)}`,
      `URL:${actUrl(a)}`,
      'TRANSP:TRANSPARENT',
      'BEGIN:VALARM',
      'ACTION:DISPLAY',
      `DESCRIPTION:${icsText(`Jutro: ${e.summary.replace(/: .*/, '').replace(/^W/, 'w')}, ${signature(a)}`)}`,
      'TRIGGER:-PT15H',
      'END:VALARM',
      'END:VEVENT',
    ]),
    'END:VCALENDAR',
  ];
  return `${lines.map(fold).join('\r\n')}\r\n`;
}

export default async function handler(req, res) {
  if (req.query.feed === '1') return feed(req, res);
  if (req.query.dzien) return dayPage(res, String(req.query.dzien));
  if (req.query.strona === '1') return calendarPage(req, res);
  const year = Number(req.query.year);
  const pos = Number(req.query.pos);
  if (!Number.isInteger(year) || !Number.isInteger(pos) || year < 1918 || pos < 1) return notFound(res, 'Nie ma takiego aktu');
  let a;
  try {
    a = await fetchAct(year, pos);
  } catch (e) {
    return serverError(res, e);
  }
  if (!a?.title) return notFound(res, `Nie ma aktu Dz.U. ${year} poz. ${pos}`);
  if (!a.entryIntoForce) return notFound(res, 'Ten akt nie ma daty wejścia w życie w ISAP');

  return send(res, 200, buildIcs(a), 'text/calendar', 86400, {
    'Content-Disposition': `attachment; filename="wejscie-w-zycie-dz-u-${year}-poz-${pos}.ics"`,
    'X-Robots-Tag': 'noindex',
  });
}

// ─── Kalendarz do subskrypcji ───────────────────────────────────────────────

const RODZAJE = { ustawa: 'Tylko ustawy', rozporzadzenie: 'Tylko rozporządzenia' };
const PAST_DAYS = 30;
const MAX_EVENTS = 600;

function filters(query) {
  const temat = String(query.temat || '').trim().replace(/\s+/g, ' ').slice(0, 120);
  const rodzaj = Object.hasOwn(RODZAJE, String(query.rodzaj)) ? String(query.rodzaj) : '';
  return { temat, rodzaj };
}
const feedQuery = ({ temat, rodzaj }) => {
  const p = new URLSearchParams();
  if (temat) p.set('temat', temat);
  if (rodzaj) p.set('rodzaj', rodzaj);
  const q = p.toString();
  return q ? `?${q}` : '';
};
const calName = ({ temat, rodzaj }) =>
  ['Wchodzi w życie', rodzaj === 'ustawa' ? 'ustawy' : rodzaj === 'rozporzadzenie' ? 'rozporządzenia' : '', temat && `temat: ${temat}`]
    .filter(Boolean).join(' – ') + ' (ZmiennikPrawny)';

/**
 * Akty, które weszły w życie w ostatnich 30 dniach albo dopiero wejdą (z listy Workera, także z długim
 * vacatio legis). Gdy Worker nie odpowie, przyszłe akty bierzemy z ostatnich 90 dni publikacji.
 */
export async function calendarActs({ temat, rodzaj }, today = todayPl()) {
  const [recent, upcoming] = await Promise.all([fetchRecent(90), fetchUpcoming().catch(() => [])]);
  const past = new Date(Date.parse(`${today}T12:00:00Z`) - PAST_DAYS * 864e5).toISOString().slice(0, 10);
  const byEli = new Map();
  for (const a of [...recent, ...upcoming]) {
    if (!a?.ELI || !a.entryIntoForce || a.entryIntoForce < past) continue;
    const cat = category(a.type, a.title).id;
    if (cat === 'obwieszczenie') continue; // obwieszczenie nie ma własnego wejścia w życie
    if (rodzaj && cat !== rodzaj) continue;
    if (temat && !matchesTopic(a, temat)) continue;
    byEli.set(a.ELI, { ...byEli.get(a.ELI), ...a });
  }
  return [...byEli.values()]
    .sort((x, y) => x.entryIntoForce.localeCompare(y.entryIntoForce) || y.year - x.year || y.pos - x.pos)
    .slice(0, MAX_EVENTS);
}

export function buildFeed(acts, f, now = new Date()) {
  const stamp = now.toISOString().replace(/[-:]/g, '').replace(/\.\d+Z$/, 'Z');
  const events = acts.flatMap(a => {
    const vac = vacatioDays(a);
    const body = issuingBody(a);
    const desc = [
      a.title, '',
      signature(a),
      a.promulgation ? `Ogłoszono: ${fmtNum(a.promulgation)}${vac !== null && vac >= 0 ? ` (${vac === 0 ? 'wchodzi w życie w dniu ogłoszenia' : `${dni(vac)} przed wejściem w życie`})` : ''}` : '',
      body ? `Organ: ${body}` : '',
      `Szczegóły i tekst aktu: ${actUrl(a)}`, '',
      'Część przepisów może wchodzić w życie w innych terminach. Informacje nie są poradą prawną.',
    ].filter((l, i, arr) => l !== '' || arr[i - 1] !== '').join('\n');
    return [
      'BEGIN:VEVENT',
      `UID:DU-${a.year}-${a.pos}-kalendarz@zmiennikprawny.pl`,
      `DTSTAMP:${stamp}`,
      `DTSTART;VALUE=DATE:${ymd(a.entryIntoForce)}`,
      `DTEND;VALUE=DATE:${ymd(nextDay(a.entryIntoForce))}`,
      `SUMMARY:${icsText(clip(shortTitle(a.title), 120))}`,
      `DESCRIPTION:${icsText(desc)}`,
      `URL:${actUrl(a)}`,
      `CATEGORIES:${icsText(category(a.type, a.title).label)}`,
      'TRANSP:TRANSPARENT',
      'END:VEVENT',
    ];
  });
  const name = calName(f);
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//ZmiennikPrawny//Kalendarz wejsc w zycie//PL',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    `X-WR-CALNAME:${icsText(name)}`,
    `X-WR-CALDESC:${icsText(`Akty z Dziennika Ustaw w dniu wejścia w życie. Dane: API Sejmu RP. ${SITE}/kalendarz`)}`,
    'X-WR-TIMEZONE:Europe/Warsaw',
    'REFRESH-INTERVAL;VALUE=DURATION:PT6H',
    'X-PUBLISHED-TTL:PT6H',
    ...events,
    'END:VCALENDAR',
  ];
  return `${lines.map(fold).join('\r\n')}\r\n`;
}

async function feed(req, res) {
  const f = filters(req.query);
  let acts;
  try {
    acts = await calendarActs(f);
  } catch (e) {
    // Kalendarz odpytuje nas co kilka godzin – przy awarii API niech spróbuje później, zamiast dostać pusty plik
    console.error(e);
    res.statusCode = 503;
    res.setHeader('Retry-After', '1800');
    res.setHeader('Cache-Control', 'no-store');
    return res.end('');
  }
  return send(res, 200, buildFeed(acts, f), 'text/calendar', 3600, {
    'Content-Disposition': 'inline; filename="zmiennikprawny-wchodzi-w-zycie.ics"',
    'X-Robots-Tag': 'noindex',
  });
}

async function calendarPage(req, res) {
  const f = filters(req.query);
  const today = todayPl();
  let acts = [];
  let topics = [];
  let failed = false;
  try {
    acts = await calendarActs(f, today);
    const count = new Map();
    for (const a of await fetchRecent(90)) for (const t of topicsOf(a)) count.set(t, (count.get(t) || 0) + 1);
    topics = [...count].sort((x, y) => y[1] - x[1]).slice(0, 30).map(([t]) => t);
  } catch (e) {
    console.error(e);
    failed = true;
  }
  const next = acts.filter(a => a.entryIntoForce >= today);
  const httpsUrl = `${SITE}/kalendarz.ics${feedQuery(f)}`;
  const webcal = httpsUrl.replace(/^https:/, 'webcal:');
  const google = `https://calendar.google.com/calendar/r?cid=${encodeURIComponent(webcal)}`;
  const filtered = !!(f.temat || f.rodzaj);
  const sel = v => (f.rodzaj === v ? ' selected' : '');
  const field = 'width:100%;font:inherit;padding:8px 10px;border:1px solid var(--line);border-radius:10px;background:transparent;color:inherit';

  // Najbliższe dni z wydarzeniami – podgląd tego, co pojawi się w kalendarzu
  const days = new Map();
  for (const a of next.slice(0, 15)) {
    if (!days.has(a.entryIntoForce)) days.set(a.entryIntoForce, []);
    days.get(a.entryIntoForce).push(a);
  }
  const preview = [...days].slice(0, 6).map(([d, list]) =>
    `<p class="day"><a href="/kalendarz/${d}">${esc(fmtDate(d))} r.</a><span> · ${list.length}</span></p><ul class="list">${list.map(a => `<li><a href="${actPath(a)}"><span class="c"><span class="pills"><span class="pill ${category(a.type, a.title).cls}">${esc(category(a.type, a.title).label)}</span></span><span class="t">${esc(a.title)}</span><span class="m"><b>${esc(signature(a))}</b></span></span>${CHEV}</a></li>`).join('')}</ul>`).join('');

  const body = `
<h1>Kalendarz: co wchodzi w życie</h1>
<p class="lead">Dodaj do swojego kalendarza ustawy i rozporządzenia w dniu, w którym wchodzą w życie. Kalendarz sam się aktualizuje, gdy w Dzienniku Ustaw pojawiają się nowe akty. Jest darmowy i nie wymaga konta.</p>

<h2>1. Wybierz, co ma pokazywać</h2>
<form method="get" action="/kalendarz" class="facts">
<label class="fact"><dt>Temat (opcjonalnie)</dt><dd><input name="temat" list="tematy" value="${esc(f.temat)}" placeholder="np. podatek, prawo pracy" style="${field}"></dd></label>
<label class="fact"><dt>Rodzaj aktów</dt><dd><select name="rodzaj" style="${field}"><option value="">Ustawy i rozporządzenia</option><option value="ustawa"${sel('ustawa')}>Tylko ustawy</option><option value="rozporzadzenie"${sel('rozporzadzenie')}>Tylko rozporządzenia</option></select></dd></label>
<div style="grid-column:1/-1"><button class="btn" type="submit" style="display:inline-flex">Pokaż kalendarz</button>${filtered ? ' <a href="/kalendarz" class="note-s" style="margin-left:8px">wyczyść</a>' : ''}</div>
</form>
<datalist id="tematy">${topics.map(t => `<option value="${esc(t)}">`).join('')}</datalist>
<p class="note-s">Wszystkie ustawy i rozporządzenia to zwykle kilka aktów dziennie. Jeśli to za dużo, wybierz same ustawy albo temat.</p>

<h2>2. Dodaj do kalendarza${filtered ? `: ${esc(calName(f).replace(/ \(ZmiennikPrawny\)$/, ''))}` : ''}</h2>
<div class="btns"><div class="row">
<a class="btn primary" href="${esc(google)}" rel="noopener">Dodaj do Kalendarza Google</a>
<a class="btn" href="${esc(webcal)}">Apple, Outlook i inne</a>
</div></div>
<p style="margin-top:12px">Adres kalendarza do wklejenia ręcznie:</p>
<pre style="white-space:pre-wrap;word-break:break-all;margin-top:6px">${esc(httpsUrl)}</pre>
<p class="note-s" style="margin-top:8px">Outlook w przeglądarce: Dodaj kalendarz → Subskrybuj z internetu → wklej adres. Google i Outlook odświeżają subskrybowane kalendarze co kilka godzin, czasem rzadziej, więc nowy akt może pojawić się z opóźnieniem.</p>

<h2>Najbliższe w tym kalendarzu</h2>
${preview || (failed
    ? '<p class="lead">Nie udało się teraz pobrać listy z API Sejmu. Sam kalendarz działa – możesz go dodać, a akty pojawią się przy najbliższym odświeżeniu.</p>'
    : '<p class="lead">Na razie nic nie czeka na wejście w życie. Kalendarz pokaże nowe akty, gdy tylko się pojawią.</p>')}
${next.length > 15 ? `<p class="note-s">To tylko początek – w kalendarzu jest ${next.length} nadchodzących ${next.length === 1 ? 'aktu' : 'aktów'}.</p>` : ''}

<div class="box">Kalendarz pokazuje też akty, które weszły w życie w ostatnich ${PAST_DAYS} dniach. Jak często akty wchodzą w życie szybciej niż po 14 dniach, pokazuje <a href="/vacatio-legis">monitor vacatio legis</a>. Wolisz powiadomienia? Włączysz je w <a href="${SITE}/">aplikacji</a>.</div>`;

  return send(res, 200, page({
    title: filtered
      ? `Kalendarz wejść w życie – ${calName(f).replace(/^Wchodzi w życie – /, '').replace(/ \(ZmiennikPrawny\)$/, '')} | ZmiennikPrawny`
      : 'Kalendarz: co wchodzi w życie – ustawy i rozporządzenia w Google, Apple i Outlook | ZmiennikPrawny',
    description: 'Darmowy kalendarz do subskrypcji: ustawy i rozporządzenia z Dziennika Ustaw w dniu wejścia w życie. Działa w Kalendarzu Google, Apple i Outlooku, z filtrem tematu. Bez konta.',
    path: '/kalendarz',
    back: { href: '/akty', label: 'Nowe akty' },
    body,
    robots: filtered ? 'noindex, follow' : 'index, follow',
  }), 'text/html', failed ? 300 : 3600);
}

// ─── Jeden dzień ────────────────────────────────────────────────────────────

const breadcrumbs = items => ({
  '@context': 'https://schema.org',
  '@type': 'BreadcrumbList',
  itemListElement: items.map(([name, item], i) => ({ '@type': 'ListItem', position: i + 1, name, item })),
});
const shiftDay = (iso, n) => new Date(Date.parse(`${iso}T12:00:00Z`) + n * 864e5).toISOString().slice(0, 10);

async function dayPage(res, date) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || Number.isNaN(Date.parse(`${date}T12:00:00Z`)) || shiftDay(date, 0) !== date || date < '1945' || date > '2100') {
    return notFound(res, 'Nie ma takiej daty');
  }
  let acts;
  try {
    // Obwieszczenia (np. teksty jednolite) nie zmieniają prawa, więc ich tu nie ma – tak samo jak w kalendarzu
    acts = (await fetchEffective(date)).filter(a => category(a.type, a.title).id !== 'obwieszczenie');
  } catch (e) {
    return serverError(res, e);
  }
  const today = todayPl();
  const groups = [['ustawa', 'Ustawy'], ['rozporzadzenie', 'Rozporządzenia'], [null, 'Inne akty']].map(([id, label]) =>
    [label, acts.filter(a => { const c = category(a.type, a.title).id; return id ? c === id : c !== 'ustawa' && c !== 'rozporzadzenie'; })]).filter(([, list]) => list.length);
  const n = acts.length;
  const [u, r] = ['ustawa', 'rozporzadzenie'].map(id => acts.filter(a => category(a.type, a.title).id === id).length);
  const day = `${fmtDate(date)} r.`;
  const verb = date < today ? (plural(n, 'wszedł', 'weszły', 'weszło')) : plural(n, 'wchodzi', 'wchodzą', 'wchodzi');
  const kinds = [u && `${u} ${plural(u, 'ustawa', 'ustawy', 'ustaw')}`, r && `${r} ${plural(r, 'rozporządzenie', 'rozporządzenia', 'rozporządzeń')}`].filter(Boolean).join(' i ');
  const head = `Co ${date < today ? 'weszło' : 'wchodzi'} w życie ${day}`;
  const body = `
<h1>${esc(head)}</h1>
<p class="lead">${n
    ? `Tego dnia w życie ${verb} ${n} ${plural(n, 'akt', 'akty', 'aktów')} z Dziennika Ustaw${kinds ? `: ${kinds}` : ''}.${date > today ? ' Lista może się jeszcze wydłużyć, gdy zostaną ogłoszone nowe akty.' : ''}`
    : 'Według danych z API Sejmu tego dnia żadna ustawa ani rozporządzenie nie zaczyna obowiązywać.'}</p>
${groups.map(([label, list]) => `<p class="day">${label}<span> · ${list.length}</span></p><ul class="list">${list.map(a => actItem(a, today)).join('')}</ul>`).join('')}
<div class="btns"><div class="row"><a class="btn" href="/kalendarz/${shiftDay(date, -1)}">${esc(fmtDate(shiftDay(date, -1)))}</a><a class="btn" href="/kalendarz/${shiftDay(date, 1)}">${esc(fmtDate(shiftDay(date, 1)))}</a></div></div>
<div class="box">Akty mogą mieć przepisy, które zaczynają obowiązywać w innym terminie niż cały akt. Szczegóły są w przepisach końcowych. Wszystkie nadchodzące daty dodasz do <a href="/kalendarz">swojego kalendarza</a>.</div>`;

  return send(res, 200, page({
    title: `${head}${n ? ` – ${n} ${plural(n, 'akt', 'akty', 'aktów')}` : ''} | ZmiennikPrawny`,
    description: n ? `${kinds || `${n} ${plural(n, 'akt', 'akty', 'aktów')}`} z Dziennika Ustaw: lista z tytułami, sygnaturami i linkami do tekstu. Stan na ${fmtDate(today)} r.` : `Akty z Dziennika Ustaw, które wchodzą w życie ${day}`,
    path: `/kalendarz/${date}`,
    back: { href: '/kalendarz', label: 'Kalendarz' },
    body,
    // Do Google tylko dni bliskie i takie, w których coś się dzieje – reszta to niemal puste strony
    robots: n >= 3 && date >= shiftDay(today, -60) ? 'index, follow' : 'noindex, follow',
    jsonLd: [breadcrumbs([['ZmiennikPrawny', `${LANDING}/`], ['Kalendarz', `${SITE}/kalendarz`], [day, `${SITE}/kalendarz/${date}`]])],
  }), 'text/html', 3600);
}

export const _test = { calendarActs, buildFeed, filters, feedQuery, calName };
