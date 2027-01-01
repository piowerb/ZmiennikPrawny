// Strona w plikach: właściwy program dla adresu, plik pod dobrą nazwą i żadnych linków bez końca.
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, test } from 'node:test';
import { compileRoutes, filePath, inRange, linksIn, onlyIndexed, rewriteLinks, withCsp } from '../skrypty/adresy.mjs';
import { fresh, installFetch, keepFor, keepSummary, politeFetch, prune } from '../skrypty/pamiec-dyskowa.mjs';

const match = compileRoutes(JSON.parse(readFileSync(new URL('../vercel.json', import.meta.url), 'utf8')).rewrites);
const DZIS = '2026-12-29', S = 'https://app.zmiennikprawny.pl';

describe('strona w plikach', () => {
  test('adres trafia do właściwego programu', () => {
    assert.deepEqual(match('/ustawa/pit/porownanie'), { name: 'akty', query: { ustawa: 'pit', widok: 'porownanie' } });
    assert.deepEqual(match('/rss/temat/prawo-pracy.xml'), { name: 'rss', query: { temat: 'prawo-pracy' } });
    assert.deepEqual(match('/kalendarz/ustawa.ics'), { name: 'ics', query: { feed: '1', rodzaj: 'ustawa' } });
    assert.equal(match('/nie-ma'), null);
  });
  test('nazwy plików', () => {
    assert.equal(filePath('/akt/2026/1', 'text/html; charset=utf-8'), 'akt/2026/1.html');
    assert.equal(filePath('/og/akt/2026/1', 'image/png'), 'og/akt/2026/1.png');
    assert.equal(filePath('/akt/2026/1/kalendarz.ics', 'text/calendar'), 'akt/2026/1/kalendarz.ics');
  });
  test('zakres stron jest skończony', () => {
    for (const p of ['/akt/2025/1', '/akt/2027/1', '/kalendarz/2027-01-01', '/akty/2025/01', '/ustawa/pit', '/projekt/10/1']) assert.ok(inRange(p, DZIS), p);
    assert.ok(inRange('/akt/2025/1', '2027-01-01') && inRange('/akty/2025/12', '2031-06-01'), 'po Nowym Roku stare strony zostają');
    for (const p of ['/akt/2024/1', '/kalendarz/2026-10-01', '/kalendarz/2099-01-01', '/vacatio-legis/2020/01']) assert.ok(!inRange(p, DZIS), p);
  });
  test('linki poza zakresem prowadzą do aplikacji albo działu', () => {
    const html = `<a href="/akt/2001/259"></a><a href="${S}/kalendarz/2020-01-01"></a><a href="/akt/2026/5"></a><meta content="${S}/og/akt/2026/5">`;
    assert.equal(rewriteLinks(html, S, DZIS), `<a href="/#/DU/2001/259"></a><a href="${S}/kalendarz"></a><a href="/akt/2026/5"></a><meta content="${S}/og/akt/2026/5.png">`);
    assert.deepEqual(linksIn('<a href="/akty#x"></a><a href="/akty?a=1"></a><a href="//obcy.pl/a"></a><a href="/#/DU/1/1"></a>', S), ['/akty']);
  });
  test('w mapie dla Google zostają tylko strony do indeksowania', () => {
    const row = p => `  <url><loc>${S}${p}</loc><lastmod>2026-12-29</lastmod></url>\n`;
    assert.equal(onlyIndexed(`<urlset>\n${row('/')}${row('/akt/2026/1')}${row('/akt/2026/2')}</urlset>`, S, new Set(['/', '/akt/2026/2'])), `<urlset>\n${row('/')}${row('/akt/2026/2')}</urlset>`);
  });
  test('zasady bezpieczeństwa trafiają do strony', () => {
    assert.match(withCsp('<html><head><title>x</title>', "default-src 'self'; frame-ancestors 'none'"), /<head><meta http-equiv="Content-Security-Policy" content="default-src 'self'"><title>/);
  });
  test('świeżych aktów nie trzymamy w pamięci', () => {
    const akt = o => JSON.stringify({ title: 'x', pos: 1, promulgation: '2025-01-01', ...o }), url = 'https://api.sejm.gov.pl/eli/acts/DU/2025/1', now = Date.parse(DZIS);
    assert.ok(keepFor(url, akt({}), now) > 0);
    assert.equal(keepFor(url, akt({ promulgation: '2026-12-20' }), now), 0);
    assert.equal(keepFor(url, akt({ entryIntoForce: '2027-06-01' }), now), 0);
    assert.equal(keepFor('https://api.sejm.gov.pl/eli/acts/search?x', '{}', now), 0);
    const list = 'x'.repeat(2e5), acts = 'https://api.sejm.gov.pl/eli/acts/DU/';
    assert.deepEqual([keepFor(`${acts}2025`, list, now) > 0, keepFor(`${acts}2025`, '{"items":[]}', now), keepFor(`${acts}2026`, list, now)], [true, 0, 0]);
  });
  test('zakończone projekty pamiętamy, a te w toku pobieramy', () => {
    const url = 'https://api.sejm.gov.pl/sejm/term10/processes/12', now = Date.parse(DZIS);
    assert.ok(keepFor(url, '{"closureDate":"2026-01-01"}', now) > 0);
    assert.equal(keepFor(url, '{"closureDate":"2026-12-20"}', now), 0);
    assert.equal(keepFor(url, '{}', now), 0);
  });
  test('o ustawę bez wyjaśnienia AI pytamy za każdym razem', () => {
    const q = n => `https://ai.zmiennikprawny.pl/summary?eli=DU%2F2026%2F${n}&cached=1`;
    fresh.set('2026/1', true).set('2026/2', false);
    assert.deepEqual([keepSummary(q(1), false), keepSummary(q(1), true), keepSummary(q(2), false)], [0, 1, 1]);
    assert.ok(keepSummary(q(3), false) >= 5);
    fresh.clear();
  });
  test('o ten sam adres Sejmu pytamy raz na budowę, ale po odmowie jeszcze raz', async () => {
    const real = globalThis.fetch, dir = mkdtempSync(join(tmpdir(), 'pamiec-')), url = 'https://api.sejm.gov.pl/eli/acts/search?x=1', statuses = [500, 200]; let calls = 0;
    globalThis.fetch = async () => new Response('{"items":[{}]}', { status: statuses[calls++] ?? 200 });
    try {
      installFetch(dir);
      assert.equal((await fetch(url)).status, 500);
      const all = await Promise.all([fetch(url), fetch(url), fetch(url)]);
      assert.deepEqual([...all.map(r => r.status), calls], [200, 200, 200, 2]);
      assert.deepEqual(await all[2].json(), { items: [{}] });
      globalThis.fetch = async () => new Response(calls++ > 2 ? '{"items":[{}]}' : '{"items":[]}');
      installFetch(dir);
      assert.equal((await (await fetch(url)).json()).items.length, 0);
      assert.equal((await (await fetch(url)).json()).items.length, 1, 'pustej listy nie pamiętamy');
      globalThis.fetch = async () => new Response(JSON.stringify({ title: 'x', pos: 1, promulgation: '2020-01-01' }));
      installFetch(dir);
      await fetch('https://api.sejm.gov.pl/eli/acts/DU/2020/1');
      const files = () => readdirSync(dir, { recursive: true }).filter(f => String(f).endsWith('.gz')).length;
      assert.deepEqual([files(), await prune(dir), files()], [1, 0, 1], 'ważne wpisy zostają');
    } finally { globalThis.fetch = real; }
  });
  test('po odmowie Workera pytamy jeszcze raz, a o ten sam adres tylko raz', async () => {
    const statuses = [429, 503, 200]; let calls = 0;
    const ask = politeFetch(async () => new Response('{"czego":"x"}', { status: statuses[calls++] }), { gap: 1, pause: 5 });
    const [a, b] = await Promise.all([ask('https://x/1'), ask('https://x/1')]);
    assert.deepEqual([a.status, await a.json(), b.status, calls], [200, { czego: 'x' }, 200, 3]);
  });
});
