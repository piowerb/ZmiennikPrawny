// Wyjaśnienie AI z numerami przepisów sprawdzonymi w tekście aktu: /wyjasnienie/DU/2026/1586
// Samo wyjaśnienie tworzy i przechowuje Worker (worker/zp-ai-worker.js); tu tylko czytamy gotowe i poprawiamy numery.

import { getCache } from '@vercel/functions';
import { fetchCachedSummary, send } from './_lib.js';
import { readPdf } from './_brzmienie.js';
import { fixSummary } from './_poprawki.js';
import { checkSummary, linesOf } from './_przepisy.js';

const VERSION = 2;   // zmień, gdy zmieni się sposób sprawdzania albo lista poprawek
const cache = () => getCache({ namespace: 'wyjasnienie' });

/** Sprawdza wyjaśnienie; gdy tekstu aktu nie da się pobrać, oddaje je bez zmian. */
async function check(eli, summary) {
  try { return checkSummary(linesOf(await readPdf(`https://api.sejm.gov.pl/eli/acts/${eli}/text.pdf`)), summary); }
  catch (e) { console.error('wyjaśnienie', eli, e); return null; }
}

/** Gotowe wyjaśnienie po kontroli albo null. */
export async function checkedSummary(eli) {
  const found = await fetchCachedSummary(eli);
  if (!found) return null;
  const summary = fixSummary(eli, found);
  const key = `${VERSION}|${eli}|${summary.generated || ''}`;
  try { const kept = await cache().get(key); if (kept) return kept; } catch { /* bez pamięci też działa */ }
  const done = await check(eli, summary);
  if (!done) return summary;
  try { await cache().set(key, done, { ttl: 120 * 86400 }); } catch { /* następnym razem */ }
  return done;
}

const text = (v, max) => (typeof v === 'string' ? v.slice(0, max) : '');

/** GET: gotowe wyjaśnienie. POST: sprawdzenie dopiero co utworzonego, które aplikacja dostała z Workera; nic nie zapisujemy. */
export async function summaryHandler(req, res, eli) {
  if (req.method === 'POST') {
    const b = req.body;
    if (!b || typeof b !== 'object' || !Array.isArray(b.zmiany) || !Array.isArray(b.pytania)) return send(res, 400, '{"error":"bad_body"}', 'application/json', 0);
    const summary = { czego: text(b.czego, 700), kogo: text(b.kogo, 500), zmiany: b.zmiany.slice(0, 5).map(z => text(z, 400)), pytania: b.pytania.slice(0, 5).map(p => ({ q: text(p?.q, 250), a: text(p?.a, 600) })) };
    const fixed = fixSummary(eli, summary);
    return send(res, 200, JSON.stringify(await check(eli, fixed) || fixed), 'application/json', 0, { 'Cache-Control': 'no-store' });
  }
  const summary = await checkedSummary(eli);
  return summary ? send(res, 200, JSON.stringify(summary), 'application/json', 3600) : send(res, 404, '{"error":"not_cached"}', 'application/json', 0, { 'Cache-Control': 'no-store' });
}
