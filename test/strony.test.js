// Publiczne strony: tytuły dla wyszukiwarki, kalendarz, bezpieczeństwo i ustawienia serwera.

import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { describe, test } from 'node:test';
import { matchesTopic, page, signature, slugify, todayPl } from '../api/_lib.js';
import { pageTitle } from '../api/_ustawa.js';
import { indexable, render } from '../api/akt.js';
import { buildIcs } from '../api/ics.js';
import { listTitle } from '../src/shared/tytul.js';
import { LAWS, lawBySlug, lawIdOf, lawTopic, topicLabel } from '../src/shared/ustawy.js';

const DZIS = '2026-12-25';
const AKT = {
  ELI: 'DU/2026/1762', year: 2026, pos: 1762, type: 'Ustawa', status: 'obowiązujący', inForce: 'IN_FORCE',
  title: 'Ustawa z dnia 19 listopada 2026 r. o zmianie ustawy o podatku dochodowym od osób prawnych',
  promulgation: '2026-12-21', entryIntoForce: '2027-01-01', keywords: ['podatek dochodowy od osób prawnych'], references: {},
};
const tytul = html => /<title>(.*?)<\/title>/.exec(html)[1];

describe('strona aktu', () => {
  test('do Google idą akty z wyjaśnieniem oraz ustawy świeże i nadchodzące', () => {
    const law = { type: 'Ustawa', title: 'Ustawa o zmianie ustawy' }, other = { type: 'Rozporządzenie', title: 'Rozporządzenie w sprawie wzorów' };
    for (const [a, o, yes] of [[law, { ageDays: 3 }, true], [law, { ageDays: 300 }, false], [law, { ageDays: 300, upcoming: true }, true], [law, { ageDays: 300, summary: {} }, true],
      [other, { ageDays: 3, upcoming: true }, false], [other, { ageDays: 300, summary: {} }, true]]) assert.equal(indexable(a, o), yes, `${a.type} ${JSON.stringify(o)}`);
  });
  test('nowy akt ma w tytule numer i datę', () => {
    assert.equal(tytul(render(AKT, { today: DZIS })), 'Dz.U. 2026 poz. 1762: od 1 stycznia 2027 – zmiana ustawy o podatku dochodowym od osób prawnych');
  });
  test('stary akt nie udaje nowości', () => {
    assert.doesNotMatch(tytul(render({ ...AKT, entryIntoForce: '2020-01-01' }, { today: DZIS })), /od 1 stycznia/);
  });
  test('tekst z API nie może wstawić kodu na stronę', () => {
    const html = render({ ...AKT, title: 'Ustawa <script>alert(1)</script>', keywords: ['"><img src=x onerror=alert(1)>'] }, { today: DZIS });
    assert.doesNotMatch(html, /<script>alert|<img src=x/);
    assert.match(html, /&lt;script&gt;alert\(1\)&lt;\/script&gt;/);
  });
  test('dane strukturalne nie dadzą się przerwać znacznikiem', () => {
    const html = page({ title: 'x', description: 'x', path: '/x', body: '', jsonLd: [{ name: '</script><script>alert(1)</script>' }] });
    assert.doesNotMatch(html, /<script>alert/);
  });
});

describe('strona ustawy', () => {
  test('lata w tytule są tylko wtedy, gdy są w nich zmiany', () => {
    const vat = lawBySlug('vat'), kp = lawBySlug('kodeks-pracy');
    assert.match(pageTitle(vat, [{ date: '2026-11-05' }, { date: '2027-01-01' }], DZIS), /^VAT: zmiany 2026 i 2027, aktualny tekst/);
    assert.match(pageTitle(kp, [{ date: '2026-11-05' }], DZIS), /^Kodeks pracy: zmiany 2026, aktualny tekst/);
    assert.match(pageTitle(kp, [{ date: '2019-11-05' }], DZIS), /^Kodeks pracy: zmiany i aktualny tekst/);
  });
  test('każda ustawa ma własny adres', () => assert.equal(new Set(LAWS.map(l => l.slug)).size, LAWS.length));
  test('temat „obserwuj ustawę” pamięta jej numer', () => {
    const vat = lawBySlug('vat'), temat = lawTopic(vat);
    assert.equal(lawIdOf(temat), `${vat.year}/${vat.pos}`);
    assert.equal(topicLabel(temat), vat.name);
    assert.equal(lawIdOf('podatki'), null);
  });
});

describe('nazwy i tematy', () => {
  test('krótki tytuł na listę', () => {
    assert.equal(listTitle('Ustawa z dnia 6 listopada 2026 r. o zmianie ustawy - Karta Nauczyciela'), 'Zmiana ustawy – Karta Nauczyciela');
    assert.equal(listTitle('Rozporządzenie Ministra Zdrowia z dnia 1 grudnia 2026 r. w sprawie recept'), 'Rozporządzenie w sprawie recept');
  });
  test('adres tematu bez polskich znaków', () => assert.equal(slugify('Świadczenia łączone, żłobki'), 'swiadczenia-laczone-zlobki'));
  test('temat pasuje do tytułu, sygnatury i słów kluczowych', () => {
    for (const t of ['podatku', signature(AKT), 'podatek dochodowy', 'najmu, podatku']) assert.ok(matchesTopic(AKT, t), t);
    assert.ok(!matchesTopic(AKT, 'najmu'));
  });
});

describe('plik kalendarza', () => {
  const ics = buildIcs({ ...AKT, title: `${AKT.title}; ustawy o portach, żegludze i ${'bardzo długiej nazwie '.repeat(6)}` }, new Date('2026-12-25T12:00:00Z'));
  test('wydarzenie trwa cały dzień wejścia w życie', () => {
    assert.match(ics, /DTSTART;VALUE=DATE:20270101\r\n/);
    assert.match(ics, /DTEND;VALUE=DATE:20270102\r\n/);
  });
  test('wiersze mają najwyżej 75 bajtów (RFC 5545)', () => {
    for (const w of ics.split('\r\n')) assert.ok(Buffer.byteLength(w) <= 75, w);
  });
  test('przecinki i średniki są zabezpieczone', () => assert.match(ics.replace(/\r\n /g, ''), /portach\\, żegludze/));
});

describe('ustawienia serwera', () => {
  const plik = nazwa => new URL(`../${nazwa}`, import.meta.url);
  const vercel = JSON.parse(readFileSync(plik('vercel.json'), 'utf8'));
  const funkcje = readdirSync(plik('api')).filter(f => f.endsWith('.js') && !f.startsWith('_'));

  test('najwyżej 12 funkcji: tyle pozwala darmowy plan', () => assert.ok(funkcje.length <= 12, `jest ${funkcje.length}`));
  test('każdy adres prowadzi do istniejącej funkcji', () => {
    for (const { source, destination } of vercel.rewrites) {
      const cel = /^\/api\/([a-z-]+)/.exec(destination)?.[1];
      if (cel) assert.ok(funkcje.includes(`${cel}.js`), `${source} → ${destination}`);
    }
  });
});

test('strona kalendarza: dni z wieloma aktami są skrócone, a dalsze terminy zebrane miesiącami', async () => {
  const today = todayPl(), day = n => new Date(Date.parse(`${today}T12:00:00Z`) + n * 864e5).toISOString().slice(0, 10);
  const act = (pos, date, type = 'Rozporządzenie') => ({ ELI: `DU/2026/${pos}`, year: 2026, pos, title: `${type} z dnia 1 grudnia 2026 r. nr ${pos}`, type, promulgation: '2026-12-01', entryIntoForce: date });
  const items = [...Array.from({ length: 30 }, (_, i) => act(i + 1, today)), act(40, today, 'Ustawa'), act(41, day(1)), act(42, day(900), 'Ustawa')];
  const real = globalThis.fetch;
  globalThis.fetch = async () => new Response(JSON.stringify({ items, totalCount: items.length }), { status: 200 });
  let html = '';
  try {
    const { default: handler } = await import('../api/ics.js');
    const res = { setHeader: () => res, status: () => res, end: b => { html = b; }, send: b => { html = b; } };
    await handler({ method: 'GET', headers: {}, query: { strona: '1' } }, res);
  } finally { globalThis.fetch = real; }
  const list = html.slice(html.indexOf('Co wejdzie w życie'));
  assert.match(list, /Wszystkie akty z tego dnia \(31\)/);
  assert.ok(list.indexOf('/akt/2026/40"') < list.indexOf('/akt/2026/30"'), 'ustawa jest pierwsza');
  assert.ok(list.includes(`href="/kalendarz/${day(1)}"`), 'jutro jest na liście');
  assert.ok(list.includes(`${day(900).slice(0, 4)}</h2>`) && list.includes('/akt/2026/42"'), 'odległy termin też');
});
