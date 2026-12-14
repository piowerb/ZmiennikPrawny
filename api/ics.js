// Plik kalendarza: /akt/2026/1586/kalendarz.ics – całodniowe wydarzenie w dniu wejścia aktu w życie,
// z przypomnieniem dzień wcześniej o 9:00. Działa w Kalendarzu Google, Apple i Outlooku.

import { actUrl, clip, fetchAct, notFound, send, serverError, shortTitle, signature } from './_lib.js';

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
  const summary = `Wchodzi w życie: ${clip(shortTitle(a.title), 120)}`;
  const desc = `${a.title}\n\n${signature(a)}\nSzczegóły i tekst aktu: ${actUrl(a)}\n\nZmiennikPrawny – informacje nie są poradą prawną.`;
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//ZmiennikPrawny//Akty prawne//PL',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    'BEGIN:VEVENT',
    `UID:DU-${a.year}-${a.pos}-wejscie@zmiennikprawny.pl`,
    `DTSTAMP:${stamp}`,
    `DTSTART;VALUE=DATE:${ymd(a.entryIntoForce)}`,
    `DTEND;VALUE=DATE:${ymd(nextDay(a.entryIntoForce))}`,
    `SUMMARY:${icsText(summary)}`,
    `DESCRIPTION:${icsText(desc)}`,
    `URL:${actUrl(a)}`,
    'TRANSP:TRANSPARENT',
    'BEGIN:VALARM',
    'ACTION:DISPLAY',
    `DESCRIPTION:${icsText(`Jutro wchodzi w życie ${signature(a)}`)}`,
    'TRIGGER:-PT15H',
    'END:VALARM',
    'END:VEVENT',
    'END:VCALENDAR',
  ];
  return `${lines.map(fold).join('\r\n')}\r\n`;
}

export default async function handler(req, res) {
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
