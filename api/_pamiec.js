// Pamięć na wyniki, których policzenie dużo kosztuje (odczyt PDF-ów). Przeżywa wdrożenia, w przeciwieństwie do pamięci CDN.
// Darmowy plan Vercela daje 4 godziny procesora na 30 dni, a po przekroczeniu wstrzymuje stronę. Wpis może mieć najwyżej 2 MB, dlatego pakujemy.

import { gunzipSync, gzipSync } from 'node:zlib';
import { getCache } from '@vercel/functions';

export const pack = value => gzipSync(JSON.stringify(value)).toString('base64');
/** @param {string} packed */
export const unpack = packed => JSON.parse(gunzipSync(Buffer.from(packed, 'base64')).toString());

/**
 * Wynik z pamięci albo policzony teraz. Błąd liczenia idzie do wywołującego i nic nie zapisuje; wyniku, którego `keep` nie przyjmie, też nie.
 * @template T @param {string} namespace @param {string} key @param {number} ttl w sekundach @param {() => Promise<T>} make @param {(value: T) => boolean} [keep] @returns {Promise<T>}
 */
export async function remember(namespace, key, ttl, make, keep = () => true) {
  const cache = () => getCache({ namespace });
  try { const kept = await cache().get(key); if (typeof kept === 'string') return unpack(kept); } catch { /* bez pamięci też działa */ }
  const value = await make();
  if (keep(value)) try { await cache().set(key, pack(value), { ttl }); } catch { /* następnym razem */ }
  return value;
}
