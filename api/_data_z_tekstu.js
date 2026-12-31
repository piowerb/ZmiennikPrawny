// Data ogłoszenia z nagłówka Dziennika Ustaw i data wejścia w życie z ostatniego przepisu aktu, żeby pomyłka w ISAP nie trafiła na stronę.

import { addDates } from '../src/shared/daty.js';
import { fetchYear, todayPl } from './_lib.js';
import { remember } from './_pamiec.js';
import { actText } from './_wyjasnienie.js';

const MONTHS = ['stycznia', 'lutego', 'marca', 'kwietnia', 'maja', 'czerwca', 'lipca', 'sierpnia', 'września', 'października', 'listopada', 'grudnia'];
const WORDS = ['jednego', 'dwóch', 'trzech', 'czterech', 'pięciu', 'sześciu', 'siedmiu'];
const iso = (y, m, d) => new Date(Date.UTC(y, m, d)).toISOString().slice(0, 10);
const number = w => Number(w) || WORDS.indexOf(w) + 1;

/** „Warszawa, dnia 5 stycznia 2027 r. Poz. 12”. Numer bywa w PDF-ie podwójny („1212”). @param {string} text @param {number} pos @param {number} year @returns {string | null} */
export function publishedFromText(text, pos, year) {
  const m = [...text.slice(0, 20000).replace(/\s+/g, ' ').matchAll(/Warszawa, dnia (\d{1,2}) (\S+) (\d{4}) r\. Poz\. ?(\d+)/g)].find(x => x[4] === String(pos) || x[4] === `${pos}${pos}`);
  return m && Number(m[3]) === year && MONTHS.includes(m[2]) ? iso(year, MONTHS.indexOf(m[2]), Number(m[1])) : null;
}

/** Tylko jednoznaczne zdania; przy innych null. @param {string} text @param {string} published RRRR-MM-DD @returns {string | null} */
export function dateFromText(text, published) {
  const last = [...text.replace(/\s+/g, ' ').matchAll(/(?:Ustawa|Rozporządzenie) wchodzi w życie ([^.;]{4,220})/g)].at(-1)?.[1].replace(/(\S)- (\S)/g, '$1$2');
  const [y, m, d] = String(published).split('-').map(Number);
  if (!last || !d) return null;
  let x;
  if ((x = /^z dniem (\d{1,2}) (\S+) (\d{4})/.exec(last)) && MONTHS.includes(x[2])) return iso(Number(x[3]), MONTHS.indexOf(x[2]), Number(x[1]));
  if (/^z dniem następującym po dniu ogłoszenia/.test(last)) return iso(y, m - 1, d + 1);
  if (/^z dniem ogłoszenia/.test(last)) return published;
  if ((x = /^po upływie (\S+) dni od dnia ogłoszenia/.exec(last)) && number(x[1])) return iso(y, m - 1, d + number(x[1]) + 1);
  if (/^pierwszego dnia miesiąca następującego po miesiącu ogłoszenia/.test(last)) return iso(y, m, 1);
  return null;
}

/** Starsze akty sprawdziliśmy raz; ich poprawki stoją w src/shared/daty.js. */
const CHECKED_TO = [2026, 1816];
const PER_BUILD = 400;

/** Czyta z tekstu daty wszystkich nowszych aktów i podaje je fixDates. Wynik zostaje w pamięci, więc każdy PDF czytamy raz. */
export async function readDates(thisYear = Number(todayPl().slice(0, 4)), { list = fetchYear, read = actText } = {}) {
  const years = Array.from({ length: thisYear - CHECKED_TO[0] + 1 }, (_, i) => thisYear - i), acts = [];
  for (const y of years) acts.push(...(await list(y)).filter(a => a.ELI && a.promulgation && (y > CHECKED_TO[0] || a.pos > CHECKED_TO[1])).sort((a, b) => b.pos - a.pos));
  const dates = {}, queue = acts.values();
  let fresh = 0;
  await Promise.all(Array.from({ length: 5 }, async () => {
    for (const a of queue) try {
      const pair = await remember('daty-z-tekstu', `1|${a.ELI}`, 3 * 365 * 86400, async () => {
        if (++fresh > PER_BUILD) throw new Error('reszta przy następnej budowie');
        const text = await read(a.ELI), published = publishedFromText(text, a.pos, a.year);
        const entry = /^(ustawa|rozporządzenie)$/i.test(a.type || '') ? dateFromText(text, published || a.promulgation) : null;
        return [published, entry && entry >= (published || a.promulgation) ? entry : null];
      });
      if (pair.some(Boolean)) dates[a.ELI] = pair;
    } catch { /* tekstu jeszcze nie ma albo go nie czytamy tym razem; spróbuje następna budowa */ }
  }));
  addDates(dates);
  return Object.keys(dates).length;
}
