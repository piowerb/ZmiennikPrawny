// Czytanie prawdziwego pliku PDF, a nie samych danych podanych w teście: tu wychodzą zmiany w bibliotece unpdf.

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { pagesOf } from '../api/_brzmienie.js';

/** Najmniejszy poprawny PDF: jedna strona na każdy podany wiersz. @param {string[]} lines */
function pdf(lines) {
  const kids = lines.map((_, i) => `${4 + 2 * i} 0 R`).join(' ');
  const objects = ['<</Type/Catalog/Pages 2 0 R>>', `<</Type/Pages/Kids[${kids}]/Count ${lines.length}>>`, '<</Type/Font/Subtype/Type1/BaseFont/Helvetica>>'];
  lines.forEach((l, i) => {
    const stream = `BT /F1 12 Tf 80 700 Td (${l}) Tj ET`;
    objects.push(`<</Type/Page/Parent 2 0 R/MediaBox[0 0 595 842]/Resources<</Font<</F1 3 0 R>>>>/Contents ${5 + 2 * i} 0 R>>`, `<</Length ${stream.length}>>stream\n${stream}\nendstream`);
  });
  let out = '%PDF-1.4\n';
  const at = objects.map((o, i) => { const n = out.length; out += `${i + 1} 0 obj${o}endobj\n`; return n; });
  const xref = out.length;
  out += `xref\n0 ${at.length + 1}\n0000000000 65535 f \n${at.map(n => `${String(n).padStart(10, '0')} 00000 n \n`).join('')}trailer<</Size ${at.length + 1}/Root 1 0 R>>\nstartxref\n${xref}\n%%EOF`;
  return new TextEncoder().encode(out);
}

const words = pages => pages.map(p => p.map(i => i.s).join(' '));

test('tekst kolejnych stron PDF-u', async () => {
  assert.deepEqual(words(await pagesOf(pdf(['Art. 1. Pierwszy', 'Art. 2. Drugi']))), ['Art. 1. Pierwszy', 'Art. 2. Drugi']);
});

test('kilka PDF-ów naraz: zamknięcie jednego nie psuje pozostałych', async () => {
  const all = await Promise.all(Array.from({ length: 8 }, (_, i) => pagesOf(pdf([`Akt ${i}`, 'Koniec']))));
  assert.deepEqual(all.map(p => words(p)[0]), Array.from({ length: 8 }, (_, i) => `Akt ${i}`));
});
