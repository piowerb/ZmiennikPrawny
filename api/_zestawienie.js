// Składa porównanie jednej ustawy: oznaczenia Kancelarii Sejmu + akty, których Kancelaria jeszcze nie naniosła.
// Odczyt kilku PDF-ów trwa parę sekund, więc wynik czeka w pamięci Vercela i odświeża się w nocy (vercel.json → crons).

import { getCache } from '@vercel/functions';
import { todayPl } from './_lib.js';
import { clean, compare, readPdf } from './_brzmienie.js';
import { readAmendment } from './_nowela.js';
import { pack, unpack } from './_pamiec.js';

const VERSION = 2;               // zmień, gdy zmieni się sposób odczytu
const DAY = 864e5;
const MAX_ACTS = 12;             // tyle najnowszych aktów czytamy przy jednej ustawie
const SEJM = 'https://api.sejm.gov.pl/eli/acts';

const idOf = a => `${a.year}/${a.pos}`;
const later = (a, b) => a.year - b.year || a.pos - b.pos;
const uniq = list => [...new Map(list.map(x => [idOf(x), x])).values()];
const letters = s => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '');
const textOf = a => `${SEJM}/DU/${idOf(a)}/text.pdf`;

/** Po kilka naraz, żeby nie zasypać API Sejmu. */
async function each(list, n, fn) {
  const out = [];
  for (let i = 0; i < list.length; i += n) out.push(...await Promise.all(list.slice(i, i + n).map(fn)));
  return out;
}

/** @param {{year:number,pos:number,date:string}[]} acts wszystkie akty zmieniające z ISAP */
async function build(target, acts, pdf) {
  const today = todayPl();
  const r = compare(await readPdf(pdf), today);
  const official = r.changes.map(c => ({ ...c }));
  const known = new Set([...r.basis, ...r.notes.flatMap(n => n.acts)].map(idOf));
  const base = r.basis[0];         // tekst jednolity, od którego Kancelaria zaczyna
  const fresh = uniq(acts.filter(a => !known.has(idOf(a)) && (a.date > today || (base && later(a, base) > 0)))).sort((a, b) => a.date.localeCompare(b.date) || later(a, b));

  const pages = new Map();
  const load = async a => { try { pages.set(idOf(a), await readPdf(textOf(a))); } catch { /* pokażemy sam odnośnik */ } };
  const mine = fresh.slice(-MAX_ACTS);
  await each(mine, 4, load);

  // Akty wykonujemy po kolei: to, co już obowiązuje, staje się tekstem wyjściowym dla następnych
  const law = r.text;
  const own = [], done = [], left = fresh.slice(0, -MAX_ACTS);
  for (const a of mine) {
    let found = null;
    try { found = pages.has(idOf(a)) ? readAmendment(pages.get(idOf(a)), target, law, a.date) : null; } catch { /* nietypowy układ aktu */ }
    if (!found?.length) { left.push(a); continue; }
    done.push(a);
    for (const c of found) {
      own.push({ art: c.art, path: c.path, before: c.before, after: c.after, literal: c.literal, own: true, notes: [{ date: c.date, unsure: !c.date || undefined, acts: [{ year: a.year, pos: a.pos }] }] });
      if (c.literal || !c.date || c.date > today) continue;
      const at = law.findIndex(p => p.art === c.art && p.path === c.path);
      if (at >= 0) { law[at] = { ...law[at], t: c.after }; for (let i = law.length - 1; i > at; i--) if (law[i].art === c.art && law[i].path === c.path) law.splice(i, 1); }
      else { let i = law.findLastIndex(p => p.art === c.art); if (i < 0) i = law.length - 1; law.splice(i + 1, 0, { art: c.art, path: c.path, t: c.after }); }
    }
  }

  // Oznaczenia bez daty albo zmiany w załącznikach: szukamy ich w aktach, z których pochodzą
  const unsure = official.filter(c => c.notes.length !== 1);
  const open = r.notes.filter(n => !n.date).flatMap(n => n.acts);   // akty, których dzień dopiero ogłosi komunikat
  const waiting = new Set(open.map(idOf));
  const annexActs = uniq(r.notes.filter(n => /zał\.|załączni/i.test(n.what) && (!n.date || n.date > today)).flatMap(n => n.acts));
  const extra = uniq([...annexActs, ...(unsure.length ? [...open, ...acts.filter(a => a.date > today && known.has(idOf(a))), ...r.basis.slice(1)] : [])]).slice(0, 14);
  await each(extra.filter(a => !pages.has(idOf(a))), 4, load);
  for (const a of extra) {
    if (!pages.has(idOf(a))) continue;
    let found = null;
    const isap = acts.find(x => idOf(x) === idOf(a))?.date || null;
    try { found = readAmendment(pages.get(idOf(a)), target, law, isap); } catch { /* jw. */ }
    for (const c of found || []) {
      if (c.literal) {
        if (/załącznik/.test(c.literal) && c.date && c.date > today) own.push({ art: null, path: 'Załączniki', before: '', after: '', literal: c.literal, notes: [{ date: c.date, acts: [{ year: a.year, pos: a.pos }] }] });
        continue;
      }
      for (const u of unsure) if (u.notes.length !== 1 && (c.date || waiting.has(idOf(a))) && u.art === c.art && u.path === c.path && letters(u.after) === letters(c.after) && (u.after || letters(u.before) === letters(c.before))) u.notes = [{ date: waiting.has(idOf(a)) ? null : c.date, acts: [{ year: a.year, pos: a.pos }] }];
    }
  }

  const order = new Map();
  for (const p of law) if (!order.has(p.art)) order.set(p.art, order.size);
  const place = c => (c.art === null ? 1e6 : order.get(c.art) ?? 1e5);
  const slim = c => ({ art: c.art, path: c.path, p: c.p, heading: c.heading || undefined, before: clean(c.before), after: clean(c.after), literal: c.literal, own: c.own, notes: c.notes.map(({ date, acts, unsure }) => ({ date, acts, unsure })) });
  return {
    stamp: r.stamp,
    changes: [...official, ...own].map((c, i) => ({ c: slim(c), i })).sort((a, b) => place(a.c) - place(b.c) || a.i - b.i).map(x => x.c),
    own: done.map(({ year, pos }) => ({ year, pos })),
    left: left.filter(a => a.date > today).map(({ year, pos, date }) => ({ year, pos, date })),
  };
}

const cache = () => getCache({ namespace: 'porownanie' });
/** Co musi się zmienić, żeby liczyć od nowa: ustawa w API Sejmu albo minięcie terminu którejś zmiany. */
const signature = (a, acts, pdf) => [VERSION, a.changeDate, pdf, acts.length, acts.filter(c => c.date <= todayPl()).length].join('|');

/** Wpisy sprzed 26 grudnia 2026 nie są spakowane. */
const dataOf = kept => kept.data || unpack(kept.zip);

/** Gotowe porównanie z pamięci albo null. Nigdy nie liczy, więc nie spowalnia strony. */
export async function keptComparison(law) {
  try { const kept = await cache().get(`${law.year}/${law.pos}`); return kept?.v === VERSION ? dataOf(kept) : null; } catch { return null; }
}

/** Porównanie z pamięci, a gdy go nie ma – policzone teraz. `refresh`: nocne odświeżanie, liczy tylko to, co się zmieniło. */
export async function comparisonFor(law, a, acts, pdf, refresh = false) {
  const key = `${law.year}/${law.pos}`, sign = signature(a, acts, pdf);
  let kept = null;
  try { kept = await cache().get(key); } catch { /* bez pamięci też działa */ }
  const usable = kept?.v === VERSION && Date.now() - kept.at < 28 * DAY;
  if (usable && (kept.sign === sign || (!refresh && Date.now() - kept.at < 2 * DAY))) return dataOf(kept);
  const data = await build(a, acts, pdf);
  try { await cache().set(key, { v: VERSION, sign, at: Date.now(), zip: pack(data) }, { ttl: 30 * 86400 }); } catch { /* za duże albo chwilowy błąd */ }
  return data;
}

export { build as buildComparison };
