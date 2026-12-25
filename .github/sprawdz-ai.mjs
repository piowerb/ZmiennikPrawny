// Czy wyjaśnienia AI trzymają się tekstu: każdy podany przepis i każda liczba muszą być w akcie.
// Uruchamiane ręcznie: Actions → „Sprawdzanie wyjaśnień AI”. Wynik to lista miejsc do przeczytania, nie wyrok:
// liczba zapisana w akcie słownie („czternaście dni”) też trafi na listę.

import { gzipSync } from 'node:zlib';
import { readPdf } from '../api/_brzmienie.js';

const APP = 'https://app.zmiennikprawny.pl', WORKER = 'https://ai.zmiennikprawny.pl', SEJM = 'https://api.sejm.gov.pl/eli/acts';
const json = async url => { const r = await fetch(url, { signal: AbortSignal.timeout(30000) }); return r.ok ? r.json() : null; };
const LIMIT = Number(process.env.ILE) || 60;
const SHOW = (process.env.POKAZ || '').split(',').filter(Boolean);   // numery aktów, przy których wypisać całe wyjaśnienie i cytowane przepisy

/** Tekst aktu wiersz po wierszu, od góry strony. */
function linesOf(pages) {
  return pages.flatMap(items => {
    const rows = [];
    for (const i of [...items].sort((a, b) => b.y - a.y || a.x - b.x)) {
      const row = rows.find(r => Math.abs(r.y - i.y) < 3);
      if (row) row.items.push(i); else rows.push({ y: i.y, items: [i] });
    }
    return rows.map(r => r.items.sort((a, b) => a.x - b.x).map(i => i.s + (i.sp ? ' ' : '')).join('').replace(/\s+/g, ' ').trim());
  }).filter(Boolean);
}

/** Fragment aktu, do którego odsyła „art. 3 ust. 2” albo „§ 1 pkt 4”; null, gdy takiej jednostki nie ma. */
function find(lines, ref) {
  const [, kind, nr] = /(art\.|§)\s*(\d+[a-z]*)/i.exec(ref) || [];
  if (!nr) return undefined;
  const head = kind === '§' ? n => new RegExp(`^§ ?${n}\\.`) : n => new RegExp(`^Art\\. ?${n}\\.`);
  const any = kind === '§' ? /^§ ?\d+[a-z]*\./ : /^Art\. ?\d+[a-z]*\./;
  const from = lines.findIndex(l => head(nr).test(l));
  if (from < 0) return null;
  let to = lines.findIndex((l, i) => i > from && any.test(l));
  if (to < 0) to = lines.length;
  let part = lines.slice(from, to);
  for (const [, unit, u] of ref.slice(ref.indexOf(nr) + nr.length).matchAll(/(ust\.|pkt|lit\.)\s*(\d+[a-z]*|[a-z]{1,2})(?![\p{L}])/gu)) {
    const mark = unit === 'ust.' ? new RegExp(`(^|\\. ?)${u}\\. `) : new RegExp(`(^|[ „])${u}\\)`);
    const at = part.findIndex(l => mark.test(l));
    if (at < 0) return null;
    part = part.slice(at);
  }
  return part;
}

const squeeze = s => s.replace(/(\d)[ \u00a0](?=\d{3})/g, '$1').replace(/\s+/g, ' ');
const { items } = await json(`${APP}/nowe.json`);
const { acts = [] } = await json(`${WORKER}/upcoming`) || {};
const all = [...new Map([...items, ...acts].map(a => [a.ELI, a])).values()].filter(a => /^(Ustawa|Rozporządzenie)/i.test(a.type || a.title)).sort((a, b) => (b.type === 'Ustawa') - (a.type === 'Ustawa') || b.year - a.year || b.pos - a.pos);

let checked = 0, refs = 0, numbers = 0, badRefs = 0, badNumbers = 0;
for (const a of all) {
  if (checked >= LIMIT) break;
  const s = await json(`${WORKER}/summary?eli=${encodeURIComponent(a.ELI)}&cached=1`).catch(() => null);
  if (!s?.czego) continue;
  let lines;
  try { lines = linesOf(await readPdf(`${SEJM}/${a.ELI}/text.pdf`)); } catch (e) { console.log(`POMINIĘTY ${a.ELI} ${e.message}`); continue; }
  checked++;
  if (process.env.ZRZUT) console.log(`ZRZUT ${gzipSync(JSON.stringify({ eli: a.ELI, title: a.title, s, lines })).toString('base64')}`);
  const text = squeeze(lines.join(' ').replace(/(\p{L})- (\p{Ll})/gu, '$1$2'));
  const claims = [s.czego, ...(s.zmiany || []), ...(s.pytania || []).map(p => `${p.q} → ${p.a}`)];
  for (const c of claims) {
    for (const [, inside] of c.matchAll(/\(([^()]*(?:art\.|§)[^()]*)\)/gi)) for (const ref of inside.split(/[;,]| i | oraz /).filter(x => /art\.|§/.test(x))) {
      refs++;
      if (find(lines, ref) === null) { badRefs++; console.log(`PRZEPIS ${a.ELI} „${ref.trim()}” | ${c}`); }
    }
    const plain = squeeze(c.replace(/\([^()]*(?:art\.|§)[^()]*\)/gi, '').replace(/(art\.|ust\.|pkt|lit\.|§|poz\.)\s*[\dа-яa-z]+/gi, ''));
    for (const [n] of plain.matchAll(/\d+(?:[.,]\d+)?/g)) {
      numbers++;
      if (!new RegExp(`(?<![\\d,.])${n.replace(/[.,]/, '[.,]')}(?![\\d])`).test(text)) { badNumbers++; console.log(`LICZBA ${a.ELI} „${n}” | ${c}`); }
    }
  }
  if (SHOW.includes(`${a.year}/${a.pos}`)) {
    console.log(`\n=== ${a.ELI} ${a.title}`);
    for (const c of claims) {
      console.log(`* ${c}`);
      for (const [ref] of c.matchAll(/(?:art\.|§)\s*\d+[a-z]*(?:\s*(?:ust\.|pkt|lit\.)\s*[\da-z]+)*/gi)) console.log(`    [${ref}] ${(find(lines, ref) || ['BRAK']).join(' ').slice(0, 700)}`);
    }
  }
}
console.log(`\nWYNIK: ${checked} wyjaśnień, ${refs} odwołań do przepisów (nieznalezione: ${badRefs}), ${numbers} liczb (nieznalezione: ${badNumbers})`);
