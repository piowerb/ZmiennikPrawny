// Worker uruchamia budowę strony po nowych aktach, po północy i co najmniej co 3 godziny.

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buildIfDue } from '../worker/zp-ai-worker.js';

const T = Date.parse('2026-12-31T12:00:00Z'), MIN = 60e3;
function srodowisko(GITHUB_KEY = 'klucz') {
  const kv = new Map(), pytania = [], statusy = [];
  return {
    env: { GITHUB_KEY, CACHE: { get: async (k, typ) => (kv.has(k) ? (typ === 'json' ? JSON.parse(kv.get(k)) : kv.get(k)) : null), put: async (k, v) => { kv.set(k, v); } } },
    akty: (...e) => kv.set('push:seen', JSON.stringify({ elis: Object.fromEntries(e.map(x => [x, 'd'])) })),
    kv, pytania, statusy,
    siec: async (url, o) => { pytania.push(`${o.method} ${url.split('/').pop()}`); return new Response(null, { status: statusy.shift() ?? 204 }); },
  };
}

test('budowa rusza po nowym akcie, ale nie częściej niż co pół godziny', async () => {
  const s = srodowisko(), go = min => buildIfDue(s.env, T + min * MIN, s.siec);
  s.akty('DU/2026/1');
  assert.equal(await go(0), 'uruchomiona');
  assert.equal(await go(45), 'aktualna');
  s.akty('DU/2026/1', 'DU/2026/2');
  assert.equal(await go(60), 'uruchomiona');
  s.akty('DU/2026/1', 'DU/2026/2', 'DU/2026/3');
  assert.equal(await go(75), 'aktualna');
  assert.equal(await go(90), 'uruchomiona');
  assert.equal(await go(90 + 179), 'aktualna');
  assert.equal(await go(90 + 180), 'uruchomiona');
});
test('zaraz po północy w Polsce', async () => {
  const s = srodowisko();
  await buildIfDue(s.env, Date.parse('2026-12-31T22:45:00Z'), s.siec);
  assert.equal(await buildIfDue(s.env, Date.parse('2026-12-31T23:01:00Z'), s.siec), 'uruchomiona');
});
test('wyłączone zadanie włącza się samo, a błąd nie liczy się jako budowa', async () => {
  const s = srodowisko();
  s.statusy.push(401);
  assert.equal(await buildIfDue(s.env, T, s.siec), 'BŁĄD GitHub 401');
  s.statusy.push(422, 204, 204);
  assert.equal(await buildIfDue(s.env, T + MIN, s.siec), 'uruchomiona');
  assert.deepEqual(s.pytania, ['POST dispatches', 'POST dispatches', 'PUT enable', 'POST dispatches']);
});
test('bez klucza nic nie robi', async () => {
  const s = srodowisko('');
  assert.equal(await buildIfDue(s.env, T, s.siec), 'brak klucza');
  assert.equal(s.pytania.length, 0);
});
