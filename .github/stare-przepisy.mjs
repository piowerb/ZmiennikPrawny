// Dotychczasowe brzmienie wybranych artykułów z tekstu jednolitego, do porównania z wyjaśnieniem AI.
// ARTY="2026/490:119,132,148a;2026/384:49a" node .github/stare-przepisy.mjs
// Gwiazdka zamiast artykułów („2026/1098:*”) wypisuje cały akt i dotychczasowe brzmienie przepisów, które zmienia.
import { gzipSync } from 'node:zlib';
import { readPdf } from '../api/_brzmienie.js';
import { previousText } from '../api/_dotychczas.js';
import { linesOf } from '../api/_przepisy.js';

const out = {};
for (const [id, arts] of (process.env.ARTY || '').split(';').filter(Boolean).map(x => x.split(':'))) {
  for (let i = 0; i < 3 && !out[id]; i++) {
    try {
      const lines = linesOf(await readPdf(`https://api.sejm.gov.pl/eli/acts/DU/${id}/text.pdf`));
      if (arts === '*') { out[id] = { lines, old: await previousText(`DU/${id}`).catch(e => ({ text: '', error: e.message })) }; break; }
      const heads = lines.flatMap((l, n) => { const m = /^Art\. ?(\d+[a-z]*(?:\[\w+\]|\^\w+)?)\./.exec(l); return m ? [[m[1], n]] : []; });
      out[id] = Object.fromEntries(arts.split(',').map(a => [a, heads.flatMap(([h, n], k) => (h === a ? [lines.slice(n, heads[k + 1]?.[1] ?? n + 60).join('\n')] : [])).slice(0, 2)]));
    } catch (e) { console.log(id, e.message); }
  }
}
const text = gzipSync(JSON.stringify(out)).toString('base64');
for (let i = 0; i < text.length; i += 30000) console.log(`ZRZUT ${i ? '+' : '='}${text.slice(i, i + 30000)}`);
