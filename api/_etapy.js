// Przepisy, które wchodzą w życie w innym terminie niż reszta aktu: /etapy.json i wszystkie kalendarze.
// Terminy podaje ISAP w uwagach do aktu. Do kalendarza trafiają tylko te, które potwierdza tekst aktu.

import { partDates } from '../src/shared/wejscie.js';
import { fetchPublished, isDead, send, todayPl } from './_lib.js';
import { remember } from './_pamiec.js';
import { actText } from './_wyjasnienie.js';

const YEARS = 10;       // tak dawno ogłoszone akty jeszcze sprawdzamy; zdarzają się terminy po dziesięciu latach
const PAST_DAYS = 31;   // kalendarz do subskrypcji pokazuje też ostatni miesiąc
const FIELDS = ['ELI', 'year', 'pos', 'title', 'type', 'status', 'promulgation', 'announcementDate', 'entryIntoForce', 'comments', 'inForce', 'releasedBy', 'keywords'];

const MONTHS = ['stycznia', 'lutego', 'marca', 'kwietnia', 'maja', 'czerwca', 'lipca', 'sierpnia', 'września', 'października', 'listopada', 'grudnia'];
const WORDS = ['jednego', 'dwóch', 'trzech', 'czterech', 'pięciu', 'sześciu', 'siedmiu', 'ośmiu', 'dziewięciu', 'dziesięciu', 'jedenastu', 'dwunastu'];
const shift = (iso, { d = 0, m = 0 }) => { const [y, mm, dd] = iso.split('-').map(Number); return new Date(Date.UTC(y, mm - 1 + m, dd + d)).toISOString().slice(0, 10); };

/** Ostatni przepis aktu, od słów „Ustawa wchodzi w życie”. @param {string} text */
export function entryText(text) {
  const flat = text.replace(/\s+/g, ' ').replace(/(\p{L})- (\p{Ll})/gu, '$1$2');
  const start = [...flat.matchAll(/(?:Ustawa|Rozporządzenie) wchodzi w życie/g)].at(-1);
  return start ? flat.slice(start.index) : flat;
}

/** Czy przepis o wejściu w życie podaje tę datę: wprost („z dniem 1 lipca 2027 r.”) albo przez termin od dnia ogłoszenia. @param {string} text @param {string} date @param {string} published */
export function confirms(text, date, published) {
  const end = entryText(text);
  const [y, m, d] = date.split('-').map(Number);
  if (new RegExp(`(?<!\\d)${d} ${MONTHS[m - 1]} ${y}(?!\\d)`, 'i').test(end)) return true;
  for (const [, n, unit] of end.matchAll(/po upływie (\S+?) ?(dni|tygodni|miesięcy|miesiąca|lat|roku) od dnia ogłoszenia/g)) {
    const count = Number(n) || WORDS.indexOf(n) + 1;
    if (!count) continue;
    const due = shift(published, unit === 'dni' ? { d: count + 1 } : unit === 'tygodni' ? { d: 7 * count + 1 } : { d: 1, m: unit.startsWith('mies') ? count : 12 * count });
    if (due === date) return true;
  }
  return /po upływie (?:miesiąca|roku) od dnia ogłoszenia/.test(end) && [1, 12].some(k => shift(published, { d: 1, m: k }) === date);
}

/** Akty z terminami części przepisów od `from`. Starsze roczniki zmieniają się rzadko, więc czytamy je raz na kilka dni. */
async function candidates(from) {
  const year = Number(todayPl().slice(0, 4));
  const pick = acts => acts.filter(a => !isDead(a))
    .map(a => ({ ...Object.fromEntries(FIELDS.filter(k => a[k] !== undefined).map(k => [k, a[k]])), amended: !!a.references?.['Akty zmieniające']?.length, parts: partDates(a).filter(p => p.date >= from) }))
    .filter(a => a.parts.length);
  const recent = shift(todayPl(), { d: -150 });
  const lists = [pick(await fetchPublished(recent, todayPl()))];
  for (let y = year; y > year - YEARS; y--) {
    const until = [`${y}-12-31`, shift(recent, { d: -1 })].sort()[0];
    if (until >= `${y}-01-01`) lists.push(await remember('etapy', `1|${y}`, (3 + y % 5) * 86400, async () => pick(await fetchPublished(`${y}-01-01`, until))));
  }
  return [...new Map(lists.flat().reverse().map(a => [a.ELI, { ...a, parts: a.parts.filter(p => p.date >= from) }])).values()].filter(a => a.parts.length);
}

/** @param {{ check?: boolean }} [options] check: zwraca też niepotwierdzone, z powodem (.github/sprawdz-etapy.mjs) */
export async function loadParts({ check = false } = {}) {
  const acts = await candidates(shift(todayPl(), { d: -PAST_DAYS })), queue = acts.values(), out = [];
  await Promise.all(Array.from({ length: 5 }, async () => {
    for (const { amended, ...a } of queue) {
      const ok = await Promise.all(a.parts.map(p => remember('etap-potwierdzony', `1|${a.ELI}|${p.date}`, 365 * 86400, async () => confirms(await actText(a.ELI), p.date, a.promulgation))
        .catch(() => null)));
      // Daty, której nie ma w pierwotnym tekście, nie odrzucamy tylko wtedy, gdy późniejsza ustawa zmieniła akt: ISAP dopisuje przesunięte terminy
      const parts = a.parts.filter((_, i) => ok[i] || (ok[i] === false && amended));
      if (check) out.push({ ...a, amended, ok }); else if (parts.length) out.push({ ...a, parts });
    }
  }));
  return out.sort((x, y) => y.year - x.year || y.pos - x.pos);
}

let loaded;
/** To samo co loadParts, raz na budowę strony. */
export const actParts = () => (loaded ??= loadParts().catch(e => { loaded = undefined; throw e; }));

/** Wpisy do kalendarza: akt z datą i przepisami jednego etapu. */
export const partEntries = async () => (await actParts()).flatMap(({ parts, ...a }) => parts.map(p => ({ ...a, entryIntoForce: p.date, part: p.what })));

export async function partsHandler(res) {
  return send(res, 200, JSON.stringify({ items: await actParts() }), 'application/json', 1800);
}
