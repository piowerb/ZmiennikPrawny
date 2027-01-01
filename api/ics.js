// Kalendarze:
//   /akt/2026/1586/kalendarz.ics – jeden akt: całodniowe wydarzenie w dniu wejścia w życie,
//                                  z przypomnieniem dzień wcześniej o 9:00
//   /kalendarz.ics               – kalendarz do subskrypcji: co wchodzi w życie (ostatnie 30 dni i przyszłość)
//   /kalendarz/ustawa.ics, /kalendarz/rozporzadzenie.ics, /kalendarz/temat/podatki.ics – to samo dla jednego rodzaju albo tematu
//   /kalendarz                   – strona z instrukcją dodania kalendarza i wszystkimi przyszłymi terminami
//   /kalendarz/2027-01-01        – lista aktów, które wchodzą w życie danego dnia
// Działa w Kalendarzu Google, Apple i Outlooku.

import { partEntries } from './_etapy.js';
import { NOTE, lawNotes } from './_opisy.js';
import {
  LANDING, MONTHS, SITE, actItem, actUrl, category, clip, dni, entryStages, esc, fetchAct, fetchEffective, fetchRecent, fetchUpcoming, fmtDate, fmtNum,
  hasTopicSlug, issuingBody, notFound, page, plural, send, serverError, shortTitle, signature, slugify, todayPl, topicsOf, vacatioDays, group,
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
const DAY_ROWS = 5;      // tyle aktów z jednego dnia na stronie kalendarza; reszta jest na stronie tego dnia

function filters(query) {
  const slug = String(query.temat || '').slice(0, 80);
  const rodzaj = Object.hasOwn(RODZAJE, String(query.rodzaj)) ? String(query.rodzaj) : '';
  return { slug, rodzaj };
}
const calName = ({ temat = '', rodzaj = '' }) =>
  ['Wchodzi w życie', rodzaj === 'ustawa' ? 'ustawy' : rodzaj === 'rozporzadzenie' ? 'rozporządzenia' : '', temat && `temat: ${temat}`]
    .filter(Boolean).join(' – ') + ' (ZmiennikPrawny)';

/**
 * Akty, które weszły w życie w ostatnich 30 dniach albo dopiero wejdą (z listy Workera, także z długim
 * vacatio legis). Gdy Worker nie odpowie, przyszłe akty bierzemy z ostatnich 90 dni publikacji.
 */
export async function calendarActs({ slug = '', rodzaj = '' }, today = todayPl()) {
  const [recent, upcoming, parts] = await Promise.all([fetchRecent(90), fetchUpcoming().catch(() => []), partEntries().catch(() => [])]);
  const past = new Date(Date.parse(`${today}T12:00:00Z`) - PAST_DAYS * 864e5).toISOString().slice(0, 10);
  const byEli = new Map(), keyOf = a => (a.part ? `${a.ELI} ${a.entryIntoForce}` : a.ELI);
  for (const a of [...recent, ...upcoming, ...parts]) {
    if (!a?.ELI || !a.entryIntoForce || a.entryIntoForce < past) continue;
    const cat = category(a.type, a.title).id;
    if (cat === 'obwieszczenie') continue; // obwieszczenie nie ma własnego wejścia w życie
    if (rodzaj && cat !== rodzaj) continue;
    if (slug && !hasTopicSlug(a, slug)) continue;
    byEli.set(keyOf(a), { ...byEli.get(keyOf(a)), ...a });
  }
  return [...byEli.values()]
    .sort((x, y) => x.entryIntoForce.localeCompare(y.entryIntoForce) || y.year - x.year || y.pos - x.pos)
    .slice(0, MAX_EVENTS);
}

export function buildFeed(acts, f, now = new Date()) {
  const stamp = now.toISOString().replace(/[-:]/g, '').replace(/\.\d+Z$/, 'Z');
  const events = acts.flatMap(a => {
    const vac = a.part ? null : vacatioDays(a);
    const body = issuingBody(a);
    const desc = [
      a.part ? `Tego dnia wchodzi w życie tylko: ${a.part}` : '', a.part ? '' : null,
      a.title, '',
      signature(a),
      a.promulgation ? `Ogłoszono: ${fmtNum(a.promulgation)}${vac !== null && vac >= 0 ? ` (${vac === 0 ? 'wchodzi w życie w dniu ogłoszenia' : `${dni(vac)} przed wejściem w życie`})` : ''}` : '',
      body ? `Organ: ${body}` : '',
      `Szczegóły i tekst aktu: ${actUrl(a)}`, '',
      'Część przepisów może wchodzić w życie w innych terminach. Informacje nie są poradą prawną.',
    ].filter((l, i, arr) => l !== null && (l !== '' || (i > 0 && arr[i - 1] !== ''))).join('\n');
    return [
      'BEGIN:VEVENT',
      `UID:DU-${a.year}-${a.pos}-kalendarz${a.part ? `-${ymd(a.entryIntoForce)}` : ''}@zmiennikprawny.pl`,
      `DTSTAMP:${stamp}`,
      `DTSTART;VALUE=DATE:${ymd(a.entryIntoForce)}`,
      `DTEND;VALUE=DATE:${ymd(nextDay(a.entryIntoForce))}`,
      `SUMMARY:${icsText(`${a.part ? 'Część przepisów: ' : ''}${clip(shortTitle(a.title), 120)}`)}`,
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
  const temat = f.slug ? acts.flatMap(topicsOf).find(t => slugify(t) === f.slug) || f.slug.replace(/-/g, ' ') : '';
  return send(res, 200, buildFeed(acts, { ...f, temat }), 'text/calendar', 3600, {
    'Content-Disposition': 'inline; filename="zmiennikprawny-wchodzi-w-zycie.ics"',
    'X-Robots-Tag': 'noindex',
  });
}

// Wybór kalendarza podmienia adresy w przyciskach: każdy kalendarz jest osobnym plikiem
const PICK_SCRIPT = String.raw`(function(){var s=document.getElementById('co');s.addEventListener('change',function(){
var u=location.origin+'/kalendarz'+s.value+'.ics',w=u.replace(/^https?:/,'webcal:');
document.getElementById('adres').textContent=u;document.getElementById('inne').href=w;
document.getElementById('google').href='https://calendar.google.com/calendar/r?cid='+encodeURIComponent(w)});
var t=new URLSearchParams(location.search).get('temat');if(!t||!/^[a-z0-9-]{2,80}$/.test(t))return;
var v='/temat/'+t;if(![].some.call(s.options,function(o){return o.value===v}))s.add(new Option('Temat: '+t.replace(/-/g,' '),v));
s.value=v;s.dispatchEvent(new Event('change'))})()`;

async function calendarPage(req, res) {
  const today = todayPl();
  let acts = [];
  let topics = [];
  let failed = false;
  try {
    acts = await calendarActs({}, today);
    const count = new Map();
    for (const a of await fetchRecent(90)) for (const t of topicsOf(a)) count.set(t, (count.get(t) || 0) + 1);
    topics = [...count].sort((x, y) => y[1] - x[1]).slice(0, 30).map(([t]) => t).sort((x, y) => x.localeCompare(y, 'pl'));
  } catch (e) {
    console.error(e);
    failed = true;
  }
  const next = acts.filter(a => a.entryIntoForce >= today);
  const httpsUrl = `${SITE}/kalendarz.ics`;
  const webcal = httpsUrl.replace(/^https:/, 'webcal:');
  const google = `https://calendar.google.com/calendar/r?cid=${encodeURIComponent(webcal)}`;

  // Dwa najbliższe tygodnie dzień po dniu, a dalej miesiącami, aż do ostatniego znanego terminu
  const soon = shiftDay(today, 14), when = new Map();
  for (const a of next) {
    const key = a.entryIntoForce <= soon ? a.entryIntoForce : a.entryIntoForce.slice(0, 7);
    if (!when.has(key)) when.set(key, []);
    when.get(key).push(a);
  }
  const law = a => Number(category(a.type, a.title).id === 'ustawa');
  const preview = [...when].map(([key, list]) => {
    if (key.length === 7) return group(key === soon.slice(0, 7) ? `Po ${esc(fmtDate(soon))}` : `${MONTHS[Number(key.slice(5)) - 1].replace(/^./, c => c.toUpperCase())} ${key.slice(0, 4)}`, list.map(a => actItem(a, today)));
    const rows = [...list].sort((x, y) => law(y) - law(x)).slice(0, list.length > DAY_ROWS + 1 ? DAY_ROWS : undefined).map(a => actItem(a, today, ''));
    if (rows.length < list.length) rows.push(`<li><a href="/kalendarz/${key}"><span class="t"><b>Wszystkie akty z tego dnia (${list.length})</b></span></a></li>`);
    return group(`<a href="/kalendarz/${key}">${esc(fmtDate(key))}</a>`, rows);
  }).join('');

  const body = `
<h1>Kalendarz: co wchodzi w życie</h1>
<p class="lead">Dodaj do swojego kalendarza ustawy i rozporządzenia w dniu, w którym wchodzą w życie. Kalendarz sam się aktualizuje, gdy w Dzienniku Ustaw pojawiają się nowe akty. Jest darmowy i nie wymaga konta.</p>

<h2>1. Wybierz, co ma pokazywać</h2>
<form class="facts"><label class="fact"><span>Co pokazywać</span><select id="co"><option value="">Ustawy i rozporządzenia</option><option value="/ustawa">Tylko ustawy</option><option value="/rozporzadzenie">Tylko rozporządzenia</option>${topics.length ? `<optgroup label="Temat">${topics.map(t => `<option value="/temat/${slugify(t)}">${esc(t)}</option>`).join('')}</optgroup>` : ''}</select></label></form>
<p class="note-s">Wszystkie ustawy i rozporządzenia to zwykle kilka aktów dziennie. Jeśli to za dużo, wybierz same ustawy albo temat.</p>

<h2>2. Dodaj do kalendarza</h2>
<div class="btns">
<a class="btn primary" id="google" href="${esc(google)}" rel="noopener">Dodaj do Kalendarza Google</a>
<a class="btn" id="inne" href="${esc(webcal)}">Apple, Outlook i inne</a>
</div>
<p>Adres kalendarza do wklejenia ręcznie:</p>
<pre id="adres" style="margin-top:6px">${esc(httpsUrl)}</pre>
<p class="note-s" style="margin-top:8px">Outlook w przeglądarce: Dodaj kalendarz → Subskrybuj z internetu → wklej adres. Google i Outlook odświeżają subskrybowane kalendarze co kilka godzin, czasem rzadziej, więc nowy akt może pojawić się z opóźnieniem.</p>

<h2>Co wejdzie w życie</h2>
${preview || (failed
    ? '<p class="lead">Nie udało się teraz pobrać listy z API Sejmu. Sam kalendarz działa – możesz go dodać, a akty pojawią się przy najbliższym odświeżeniu.</p>'
    : '<p class="lead">Na razie nic nie czeka na wejście w życie. Kalendarz pokaże nowe akty, gdy tylko się pojawią.</p>')}

<div class="box">Kalendarz pokazuje też akty, które weszły w życie w ostatnich ${PAST_DAYS} dniach. Jak często akty wchodzą w życie szybciej niż po 14 dniach, pokazuje <a href="/vacatio-legis">monitor vacatio legis</a>. Wolisz powiadomienia? Włączysz je w <a href="${SITE}/">aplikacji</a>.</div>
<script>${PICK_SCRIPT}</script>`;

  return send(res, 200, page({
    title: 'Kalendarz: co wchodzi w życie – ustawy i rozporządzenia w Google, Apple i Outlook | ZmiennikPrawny',
    description: 'Darmowy kalendarz do subskrypcji: ustawy i rozporządzenia z Dziennika Ustaw w dniu wejścia w życie. Działa w Kalendarzu Google, Apple i Outlooku, z filtrem tematu. Bez konta.',
    path: '/kalendarz',
    body,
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
  let acts, parts;
  try {
    parts = (await partEntries().catch(() => [])).filter(a => a.entryIntoForce === date);
    // Obwieszczenia (np. teksty jednolite) nie zmieniają prawa, więc ich tu nie ma – tak samo jak w kalendarzu
    acts = (await fetchEffective(date)).filter(a => category(a.type, a.title).id !== 'obwieszczenie');
  } catch (e) {
    return serverError(res, e);
  }
  const today = todayPl();
  // Ustawy z jednym zdaniem o tym, co zmieniają, idą na początek: samych tytułów nikt nie przeczyta
  const notes = await lawNotes(acts), noted = a => (notes[a.ELI] ? 0 : 1);
  acts = [...acts].sort((a, b) => noted(a) - noted(b));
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
    : parts.length ? 'Tego dnia zaczynają obowiązywać tylko niektóre przepisy wcześniejszych aktów.' : 'Według danych z API Sejmu tego dnia żadna ustawa ani rozporządzenie nie zaczyna obowiązywać.'}</p>
${groups.map(([label, list]) => group(label, list.map(a => actItem(a, today, undefined, notes[a.ELI])))).join('')}
${parts.length ? group('Tylko część przepisów', parts.map(a => actItem(a, today, ''))) : ''}
${Object.keys(notes).length ? `<p class="small">${NOTE}</p>` : ''}
<div class="btns"><a class="btn" href="/kalendarz/${shiftDay(date, -1)}">${esc(fmtDate(shiftDay(date, -1)))}</a><a class="btn" href="/kalendarz/${shiftDay(date, 1)}">${esc(fmtDate(shiftDay(date, 1)))}</a></div>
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

export const _test = { calendarActs, buildFeed, filters, calName };
