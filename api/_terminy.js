// Dokładne terminy zmian i dane, które powstają z gotowych porównań: stan ustawy dla aplikacji i przykład na stronę główną.
// ISAP podaje przy każdym akcie jeden dzień. Porównanie czyta przepisy, więc zna też terminy cząstkowe i wyjątki.

import { fetchAct, fetchRecent, todayPl } from './_lib.js';
import { lawNotes } from './_opisy.js';
import { wordDiff } from './_brzmienie.js';
import { keptComparison } from './_zestawienie.js';
import { lead } from '../src/shared/tytul.js';
import { LAWS, lawBySlug } from '../src/shared/ustawy.js';

const uniq = list => [...new Set(list)].sort();

/** Dopisuje każdej zmianie wszystkie jej terminy (`dates`) i najbliższy przyszły (`next`). Gdy przepisy mówią co innego niż ISAP, wygrywają przepisy. */
export async function withExactDates(law, changes, today = todayPl()) {
  const read = new Map();
  for (const { notes } of (await keptComparison(law))?.changes || []) {
    const [n] = notes;
    if (notes.length !== 1 || n.unsure || !n.date || n.acts.length !== 1) continue;
    const id = `${n.acts[0].year}/${n.acts[0].pos}`;
    read.set(id, [...(read.get(id) || []), n.date]);
  }
  return changes.map(c => {
    const found = uniq(read.get(`${c.year}/${c.pos}`) || []);
    const ahead = found.find(d => d > today);
    const date = c.date > today && ahead && !found.includes(c.date) ? ahead : c.date;
    const dates = uniq([date, ...found]);
    return { ...c, date, dates, next: dates.find(d => d > today) };
  }).sort((x, y) => y.date.localeCompare(x.date) || y.year - x.year || y.pos - x.pos);
}

/** Najbliższy dzień zmian i liczba aktów, które wtedy działają. */
export function nearest(changes) {
  const date = uniq(changes.map(c => c.next).filter(Boolean))[0];
  return date ? { date, count: changes.filter(c => c.next === date).length } : null;
}

// ─── Przykład na stronę główną ──────────────────────────────────────────────

const FIRST = ['kodeks-spolek-handlowych', 'kodeks-pracy', 'kodeks-cywilny', 'pit', 'vat'];   // najbardziej znane ustawy
const HARD = /wzor|[⁰¹²³⁴⁵⁶⁷⁸⁹]|\b(art|ust|poz|pkt)\. ?\d|\(uchylon/;   // wzory i odesłania do innych przepisów nic nie mówią bez reszty ustawy

/** Krótki przepis, w którym widać zmianę słów i nie trzeba znać reszty ustawy. */
function example(data, today) {
  const good = (data?.changes || []).filter(c => {
    const [n] = c.notes;
    if (c.notes.length !== 1 || n.unsure || !(n.date > today) || c.literal || c.heading || !c.art || !c.path) return false;
    if (HARD.test(`${c.before} ${c.after}`) || Math.min(c.before.length, c.after.length) < 60 || Math.max(c.before.length, c.after.length) > 200) return false;
    const diff = wordDiff(c.before, c.after), words = k => diff.filter(d => d.k === k).reduce((s, d) => s + d.t.split(' ').length, 0);
    return words('=') >= 6 && words('-') >= 2 && words('+') >= 2;
  });
  return good.sort((a, b) => a.notes[0].date.localeCompare(b.notes[0].date) || (a.before + a.after).length - (b.before + b.after).length)[0];
}

/** /przyklad.json: przepis przed zmianą i po niej oraz liczba zmian ustawy o PIT w kolejnych latach. */
export async function homeExample(changesOf) {
  const today = todayPl();
  let comparison = null;
  for (const slug of new Set([...FIRST, ...LAWS.map(l => l.slug)])) {
    const law = lawBySlug(slug), data = await keptComparison(law), c = example(data, today);
    if (!c) continue;
    const date = c.notes[0].date, diff = wordDiff(c.before, c.after);
    comparison = {
      law: law.name, slug, art: c.art, path: c.path, date,
      articles: new Set(data.changes.filter(x => x.notes.length === 1 && x.notes[0].date === date && x.art).map(x => x.art)).size,
      before: diff.filter(d => d.k !== '+').map(d => [d.t, d.k === '-' ? 1 : 0]),
      after: diff.filter(d => d.k !== '-').map(d => [d.t, d.k === '+' ? 1 : 0]),
    };
    break;
  }
  const pit = lawBySlug('pit'), changes = await withExactDates(pit, changesOf(await fetchAct(pit.year, pit.pos)), today);
  const from = Number(changes.at(-1).date.slice(0, 4)), to = Math.max(Number(today.slice(0, 4)), Number(changes[0].date.slice(0, 4)));
  const years = Array.from({ length: to - from + 1 }, (_, i) => {
    const list = changes.filter(c => Number(c.date.slice(0, 4)) === from + i), ahead = list.filter(c => c.date > today).length;
    return [list.length - ahead, ahead];
  });
  // Zdania do listy „Ostatnio ogłoszone”: strona główna pobiera akty prosto z Sejmu, a tam ich nie ma
  const notes = await lawNotes((await fetchRecent(30)).filter(a => a.type === 'Ustawa').slice(0, 8));
  return { comparison, history: { from, years }, notes: Object.fromEntries(Object.entries(notes).map(([id, note]) => [id, lead(note)])) };
}
