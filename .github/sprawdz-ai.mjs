// Czy wyjaśnienia AI trzymają się tekstu: każdy podany przepis i każda liczba muszą być w akcie.
// Uruchamiane ręcznie: Actions → „Sprawdzanie wyjaśnień AI”. Wynik to lista miejsc do przeczytania, nie wyrok:
// liczba zapisana w akcie słownie („czternaście dni”) też trafi na listę.

import { gzipSync } from 'node:zlib';
import { readPdf } from '../api/_brzmienie.js';
import { previousText } from '../api/_dotychczas.js';
import { checkRef, linesOf, REF } from '../api/_przepisy.js';

const APP = 'https://app.zmiennikprawny.pl', WORKER = 'https://ai.zmiennikprawny.pl', SEJM = 'https://api.sejm.gov.pl/eli/acts';
const json = async url => { const r = await fetch(url, { signal: AbortSignal.timeout(30000) }); return r.ok ? r.json() : null; };
/** Gotowe wyjaśnienie prosto z Workera, żeby nie zużywać procesora na Vercelu. Worker hamuje szybkie serie, więc wtedy czekamy. */
async function ready(eli) {
  for (let i = 0; ; i++) {
    const r = await fetch(`${WORKER}/summary?eli=${eli}&cached=1`, { signal: AbortSignal.timeout(30000) });
    if (r.ok) return r.json();
    if (r.status === 404 || i === 4) { if (r.status !== 404) console.log(`WORKER ${eli} ${r.status}`); return null; }
    await new Promise(done => setTimeout(done, 20000));
  }
}
const LIMIT = Number(process.env.ILE) || 60;
const SHOW = (process.env.POKAZ || '').split(',').filter(Boolean);   // numery aktów, przy których wypisać całe wyjaśnienie

// Nowe wyjaśnienia na próbę: Worker tworzy je i kontroluje tak samo jak dla użytkownika
for (const n of (process.env.NOWE || '').split(',').filter(Boolean)) {
  const t0 = Date.now(), r = await fetch(`${WORKER}/summary?eli=DU/${n}`, { signal: AbortSignal.timeout(240000) }).catch(e => ({ status: e.message, json: () => ({}) }));
  const s = await r.json();
  console.log(`NOWE ${n}: ${r.status} ${s.error || ''} ${s.verified || ''} ${s.cached ? 'z pamięci' : ''} ${Math.round((Date.now() - t0) / 1000)} s`);
}

// Długie wiersze giną w logach GitHuba, więc zrzut idzie w kawałkach
const dump = text => { for (let i = 0; i < text.length; i += 30000) console.log(`ZRZUT ${i ? '+' : '='}${text.slice(i, i + 30000)}`); };
const squeeze = s => s.replace(/(\d)[ \u00a0](?=\d{3})/g, '$1').replace(/\s+/g, ' ');
const { items } = await json(`${APP}/nowe.json`);
const { acts = [] } = await json(`${WORKER}/upcoming`) || {};
const all = [...new Map([...items, ...acts].map(a => [a.ELI, a])).values()].filter(a => /^(Ustawa|Rozporządzenie)/i.test(a.type || a.title)).sort((a, b) => (b.type === 'Ustawa') - (a.type === 'Ustawa') || b.year - a.year || b.pos - a.pos);

// „pokaz” wskazuje konkretne akty, także starsze niż na liście nowych
if (SHOW.length) all.splice(0, all.length, ...(await Promise.all(SHOW.map(n => json(`${SEJM}/DU/${n}`)))).filter(Boolean));

process.on('exit', code => { if (!done) { console.log(`PRZERWANE przy ${now}, kod ${code}`); process.exitCode = 1; } });
let done = false, now = '';
let checked = 0, refs = 0, numbers = 0, badRefs = 0, badNumbers = 0;
for (const a of all) {
  if (checked >= LIMIT) break;
  now = a.ELI;
  const s = await ready(a.ELI).catch(() => null);
  if (!s?.czego) { if (/^Ustawa/i.test(a.type || a.title)) console.log(`BEZ WYJAŚNIENIA ${a.ELI} ogłoszona ${a.promulgation || '?'} | ${a.title.slice(0, 110)}`); continue; }
  let lines;
  try { lines = linesOf(await readPdf(`${SEJM}/${a.ELI}/text.pdf`)); } catch (e) { console.log(`POMINIĘTY ${a.ELI} ${e.message}`); continue; }
  checked++;
  console.log(`${a.ELI}: ${lines.length} wierszy, ${lines.join(' ').length} znaków`);
  if (process.env.ZRZUT) dump(gzipSync(JSON.stringify({ eli: a.ELI, title: a.title, s, lines, old: await previousText(a.ELI).catch(e => ({ text: '', error: e.message })) })).toString('base64'));
  const text = squeeze(lines.join(' ').replace(/(\p{L})- (\p{Ll})/gu, '$1$2'));
  const claims = [s.czego, ...(s.zmiany || []), ...(s.pytania || []).map(p => `${p.q} → ${p.a}`)];
  for (const c of claims) {
    for (const [whole, kind, n, tail] of c.replace(/[⁰¹²³⁴⁵⁶⁷⁸⁹ᵃ-ᵍ]+/g, x => `[${[...x].map(y => '0123456789'['⁰¹²³⁴⁵⁶⁷⁸⁹'.indexOf(y)] ?? 'a').join('')}]`).matchAll(REF)) {
      refs++;
      const ref = checkRef(lines, whole, kind, n, tail);
      if (ref !== whole && !/zmieniane(j ustawy|go rozporządzenia)/.test(c)) { badRefs++; console.log(`PRZEPIS ${a.ELI} „${whole}” → „${ref}” | ${c}`); }
    }
    const plain = squeeze(c.replace(/\([^()]*(?:art\.|§)[^()]*\)/gi, '').replace(/(art\.|ust\.|pkt|lit\.|§|poz\.)\s*[\dа-яa-z]+/gi, ''));
    for (const [n] of plain.matchAll(/\d+(?:[.,]\d+)?/g)) {
      numbers++;
      if (!new RegExp(`(?<![\\d,.])${n.replace(/[.,]/, '[.,]')}(?![\\d])`).test(text)) { badNumbers++; console.log(`LICZBA ${a.ELI} „${n}” | ${c}`); }
    }
  }
  if (SHOW.includes(`${a.year}/${a.pos}`)) console.log(`\n=== ${a.ELI} ${a.title}\n${claims.map(c => `* ${c}`).join('\n')}\n`);
}
console.log(`\nWYNIK: ${checked} wyjaśnień, ${refs} odwołań do przepisów (nieznalezione: ${badRefs}), ${numbers} liczb (nieznalezione: ${badNumbers})`);
done = true;
