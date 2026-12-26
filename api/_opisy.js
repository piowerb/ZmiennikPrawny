// Jedno zdanie pod tytułem ustawy na listach: co ona zmienia. To pierwsze zdanie gotowego wyjaśnienia AI, po poprawkach. Numerów przepisów w nim nie ma, więc tekstu aktu nie trzeba czytać.

import { getCache } from '@vercel/functions';
import { clip, fetchCachedSummary } from './_lib.js';
import { fixSummary, reviewSummary } from './_poprawki.js';
import { CHECKED } from './_sprawdzone.js';

const VERSION = 2;                 // zmień po poprawkach w api/_poprawki.js
const KEPT = 86400, MISSING = 1800; // nowe wyjaśnienie powstaje w ciągu godzin od ogłoszenia, więc o brak pytamy częściej
const VAGUE = /^(?:Ustawa|Akt) (?:wprowadza zmiany w|dotyczy zmian|zmienia przepisy|zmienia ustawę)/;   // „wprowadza zmiany w przepisach…” nic nie mówi
export const NOTE = 'Zdania przy ustawach przygotowało AI na podstawie tekstu aktu.';

const cache = () => getCache({ namespace: 'opisy' });

async function noteOf(eli) {
  const sentence = said => (VAGUE.test(said) ? '' : clip(said, 170));
  if (CHECKED[eli]) return sentence(CHECKED[eli].czego);
  const key = `${VERSION}|${eli}`;
  try { const kept = await cache().get(key); if (typeof kept === 'string') return kept; } catch { /* bez pamięci też działa */ }
  const found = await fetchCachedSummary(eli), said = found ? reviewSummary(eli, fixSummary(eli, found)).czego : '';
  const note = sentence(said);
  try { await cache().set(key, note, { ttl: note ? KEPT : MISSING }); } catch { /* następnym razem */ }
  return note;
}

/** @param {{ELI:string,type?:string}[]} acts @returns {Promise<Record<string, string>>} */
export async function lawNotes(acts) {
  const laws = acts.filter(a => a.type === 'Ustawa').slice(0, 80), out = {};
  for (let i = 0; i < laws.length; i += 10) {
    await Promise.all(laws.slice(i, i + 10).map(async a => { const note = await noteOf(a.ELI); if (note) out[a.ELI] = note; }));
  }
  return out;
}
