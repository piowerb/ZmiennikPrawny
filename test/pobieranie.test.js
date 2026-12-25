// API Sejmu bywa wolne albo odmawia. Strona ma wtedy ponowić pytanie, a nie pokazać błąd.

import assert from 'node:assert/strict';
import { afterEach, describe, test } from 'node:test';
import { cacheControl, fetchJson, fetchRetry, send, toMidnight } from '../api/_lib.js';

const prawdziwy = globalThis.fetch;
afterEach(() => { globalThis.fetch = prawdziwy; });

const ok = body => new Response(JSON.stringify(body), { status: 200 });
const blad = status => new Response('', { status });
/** Zapytanie, które nigdy nie odpowiada, dopóki ktoś go nie przerwie. */
const cisza = signal => new Promise((_, nie) => signal?.addEventListener('abort', () => nie(signal.reason)));

/** Podstawia kolejne odpowiedzi i liczy pytania. */
function odpowiedzi(...lista) {
  const stan = { pytania: 0 };
  globalThis.fetch = (_, opcje) => Promise.resolve(lista[stan.pytania++]).then(o => (o === 'cisza' ? cisza(opcje?.signal) : o instanceof Error ? Promise.reject(o) : o));
  return stan;
}

describe('pobieranie z API Sejmu', () => {
  test('szybka odpowiedź to jedno pytanie', async () => {
    const s = odpowiedzi(ok({ a: 1 }));
    assert.deepEqual(await fetchJson('https://x.pl'), { a: 1 });
    assert.equal(s.pytania, 1);
  });
  test('odmowa: pyta drugi raz', async () => {
    const s = odpowiedzi(blad(429), ok({ a: 2 }));
    assert.deepEqual(await fetchJson('https://x.pl'), { a: 2 });
    assert.equal(s.pytania, 2);
  });
  test('dwie odmowy: pyta trzeci raz', async () => {
    const s = odpowiedzi(blad(503), new TypeError('zerwane połączenie'), ok({ a: 3 }));
    assert.deepEqual(await fetchJson('https://x.pl'), { a: 3 });
    assert.equal(s.pytania, 3);
  });
  test('zawieszone pytanie: drugie rusza w trakcie czekania', async () => {
    const s = odpowiedzi('cisza', ok({ a: 4 }));
    const c = new AbortController();
    assert.equal((await fetchRetry('https://x.pl', { signal: c.signal }, 20)).status, 200);
    assert.equal(s.pytania, 2);
    c.abort();
  });
  test('po przekroczeniu czasu kończy i nie pyta dalej', async () => {
    const s = odpowiedzi('cisza', 'cisza', 'cisza');
    await assert.rejects(fetchJson('https://x.pl', 60));
    assert.equal(s.pytania, 1);
  });
  test('brak aktu to null, a nie błąd', async () => {
    const s = odpowiedzi(blad(404));
    assert.equal(await fetchJson('https://x.pl'), null);
    assert.equal(s.pytania, 1);
  });
  test('trzy odmowy to błąd', async () => {
    odpowiedzi(blad(500), blad(500), blad(500));
    await assert.rejects(fetchJson('https://x.pl'), /HTTP 500/);
  });
});

describe('pamięć serwera', () => {
  const naglowki = status => {
    const h = {};
    send({ setHeader: (k, v) => { h[k] = v; }, end() {} }, status, '<p></p>', 'text/html');
    return h['Cache-Control'];
  };
  test('dobra strona zostaje na wypadek awarii, a błąd nigdy', () => {
    assert.match(naglowki(200), /stale-if-error=86400/);
    assert.equal(naglowki(503), 'no-store');
  });
  test('strona z „jutro” i „za 5 dni” nie przeżywa północy', () => {
    const zycie = (type, maxAge, now) => { const c = cacheControl(type, maxAge, new Date(now)); return [/s-maxage=(\d+)/, /revalidate=(\d+)/].reduce((n, re) => n + Number(re.exec(c)[1]), 0); };
    assert.equal(toMidnight(new Date('2026-12-26T22:59:00Z')), 60);   // 23:59 w Polsce
    assert.equal(toMidnight(new Date('2026-07-01T22:00:00Z')), 86400); // północ, czas letni
    for (const [maxAge, now] of [[3600, '2026-12-26T10:00:00Z'], [86400, '2026-12-26T10:00:00Z'], [21600, '2026-12-26T22:59:00Z']]) {
      assert.equal(zycie('text/html', maxAge, now), toMidnight(new Date(now)));
    }
    assert.equal(zycie('text/calendar', 3600, '2026-12-26T22:59:00Z'), 90000); // pliki z samymi datami mogą leżeć dłużej
  });
});
