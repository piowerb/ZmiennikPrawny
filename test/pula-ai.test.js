// Darmowa pula AI: Worker ma zatrzymać się sam, zanim Cloudflare odetnie go na dobę, a dokładna kontrola ma zmieścić się w odpowiedzi.

import assert from 'node:assert/strict';
import { beforeEach, describe, test } from 'node:test';
import { countNeurons, poolUsed, pregenerateIfDue, recheckIfDue, verify } from '../worker/zp-ai-worker.js';

const GEMMA = { id: 'g', maxTokens: 4000, neurons: [9.1, 27.3] };
const T = Date.parse('2026-12-27T10:05:00Z'), H = 36e5;

function srodowisko(run = () => { throw new Error('AI nie powinno być pytane'); }) {
  const kv = new Map(), pytania = [];
  return {
    kv, pytania,
    CACHE: {
      get: async (k, typ) => (kv.has(k) ? (typ === 'json' ? JSON.parse(kv.get(k)) : kv.get(k)) : null),
      put: async (k, v) => { kv.set(k, v); }, delete: async k => { kv.delete(k); },
      list: async ({ prefix }) => ({ keys: [...kv.keys()].filter(k => k.startsWith(prefix)).map(name => ({ name })) }),
    },
    AI: { run: async (id, o) => { pytania.push(o); return run(o); } },
  };
}
/** Odpowiedź modelu w strumieniu, tak jak przysyła ją Cloudflare. */
const strumien = (tekst, tokeny = 3000) => new Response(
  `data: {"choices":[{"delta":{"reasoning_content":"myślę"}}]}\n\ndata: {"choices":[{"delta":{"content":${JSON.stringify(tekst)}}}]}\n\ndata: {"usage":{"prompt_tokens":1000,"completion_tokens":${tokeny}}}\n\ndata: [DONE]`).body;
const ileZdan = o => o.messages[1].content.split('ZDANIA:\n')[1].split('\n').length;
const oceny = (o, zle = []) => strumien(JSON.stringify({ zdania: Array.from({ length: ileZdan(o) }, (_, i) => ({ n: i + 1, ok: !zle.includes(i + 1), poprawka: 'Poprawione zdanie (art. 1).' })) }));

beforeEach(async () => { await poolUsed(srodowisko(), T); }); // zeruje licznik między testami

describe('licznik puli', () => {
  test('liczy koszt według tokenów i sumuje ostatnie 24 godziny', async () => {
    const env = srodowisko();
    assert.equal(Math.round(countNeurons(GEMMA, { prompt_tokens: 5000, completion_tokens: 9000 })), 291);
    assert.equal(await poolUsed(env, T), 291);
    countNeurons(GEMMA, { prompt_tokens: 0, completion_tokens: 10000 });
    assert.equal(await poolUsed(env, T + 5 * H), 291 + 273);
    assert.equal(await poolUsed(env, T + 24 * H), 273, 'zużycie sprzed doby wypada');
    assert.equal(await poolUsed(env, T + 30 * H), 0);
  });
  test('odpowiedź bez danych o tokenach też kosztuje, a nieznany model liczy się drożej', () => {
    assert.ok(countNeurons(GEMMA, undefined, 30000, 3000) > 100);
    assert.ok(countNeurons({ id: 'nowy' }, { prompt_tokens: 1000, completion_tokens: 1000 }) > countNeurons(GEMMA, { prompt_tokens: 1000, completion_tokens: 1000 }));
  });
});

describe('zadania w tle zostawiają pulę użytkownikom', () => {
  const pelna = env => env.kv.set('ai:use', JSON.stringify({ [Math.floor(T / H) - 3]: 6500 }));
  test('kontrola w tle czeka', async () => {
    const env = srodowisko(); pelna(env);
    env.kv.set('check:DU/2026/1', '0');
    assert.equal(await recheckIfDue(env, T), null);
    assert.ok(env.kv.has('check:DU/2026/1'), 'akt zostaje w kolejce');
  });
  test('przygotowanie z góry czeka i nie pyta API Sejmu', async () => {
    const env = srodowisko(); pelna(env);
    assert.match(await pregenerateIfDue(env, T, () => { throw new Error('zbędne zapytanie'); }), /zostawiam pulę AI/);
  });
});

describe('dokładna kontrola', () => {
  const wyjasnienie = { czego: 'Ustawa zmienia podatek.', kogo: 'Podatnicy', zmiany: ['Zmiana pierwsza (art. 1)', 'Zmiana druga (art. 1)', 'Zmiana trzecia (art. 1)', 'Zmiana czwarta (art. 1)'], pytania: [{ q: 'Czy to działa?', a: 'Tak (art. 1).' }, { q: 'Czy na pewno?', a: 'Tak (art. 1).' }, { q: 'Ile?', a: 'Tyle samo (art. 1).' }] };
  const log = () => {};
  test('pyta po trzy zdania i składa oceny we właściwej kolejności', async () => {
    const env = srodowisko(o => oceny(o, /Zmiana trzecia/.test(o.messages[1].content) ? [1] : []));
    const { summary, level } = await verify(env, wyjasnienie, 'Art. 1. Tekst ustawy.', log, ['deep'], GEMMA);
    assert.equal(level, 'deep');
    assert.deepEqual(env.pytania.map(ileZdan), [3, 3, 2]);
    assert.deepEqual(summary.zmiany.map(z => /Poprawione/.test(z)), [false, false, true, false]);
    assert.equal(await poolUsed(env, T), Math.round(3 * (9.1 + 3 * 27.3)));
  });
  test('pusta odpowiedź na jedną część nie przechodzi jako sprawdzone', async () => {
    const env = srodowisko(o => (/Zmiana trzecia/.test(o.messages[1].content) ? strumien('', 8000) : oceny(o)));
    await assert.rejects(verify(env, wyjasnienie, 'Art. 1. Tekst ustawy.', log, ['deep'], GEMMA), /pusta/);
  });
  test('gdy rozumowanie zużyje całą odpowiedź, model kończy na podstawie notatek', async () => {
    const env = srodowisko(o => (o.messages.length === 2 ? strumien('', 8000) : oceny(o)));
    const { level } = await verify(env, wyjasnienie, 'Art. 1. Tekst ustawy.', log, ['deep'], GEMMA);
    assert.equal(level, 'deep');
    assert.equal(env.pytania.length, 6);
    assert.match(env.pytania.find(o => o.messages.length === 4).messages[2].content, /myślę/);
    assert.ok(![...env.kv.keys()].some(k => k.startsWith('deep:')), 'udana próba zeruje licznik');
  });
  test('po dwóch porażkach odpoczywa do jutra i nie zużywa puli', async () => {
    const env = srodowisko(() => strumien('', 8000));
    for (let i = 0; i < 2; i++) await assert.rejects(verify(env, wyjasnienie, 'Art. 1.', log, ['deep'], GEMMA), /pusta/);
    const ile = env.pytania.length;
    await assert.rejects(verify(env, wyjasnienie, 'Art. 1.', log, ['deep'], GEMMA), /dziś zawodzi/);
    assert.equal(env.pytania.length, ile);
    env.kv.set('check:DU/2026/1', '0');
    assert.equal(await recheckIfDue(env), null);
    assert.equal(env.kv.get('check:DU/2026/1'), '0', 'akt czeka w kolejce bez straty próby');
  });
  test('wyczerpana pula jest rozpoznawana po treści błędu', async () => {
    const env = srodowisko(() => { throw new Error('4006: you have used up your daily free allocation'); });
    await assert.rejects(verify(env, wyjasnienie, 'Art. 1.', log, ['deep', 'quick'], GEMMA), /4006/);
  });
});

describe('nowy akt bez dotychczasowego brzmienia', () => {
  test('Worker czeka, aż aplikacja je poda, i nie pyta AI', async t => {
    const eli = 'DU/2026/1800', akt = { ELI: eli, type: 'Ustawa', title: 'Ustawa o zmianie ustawy', promulgation: new Date(Date.now() - 36e5).toISOString().slice(0, 10) };
    t.mock.method(globalThis, 'fetch', async url => (/app\.zmiennikprawny\.pl/.test(url) ? new Response('', { status: 404 }) : Response.json(akt)));
    const env = srodowisko(), teraz = new Date(); teraz.setUTCMinutes(5);
    assert.equal(await pregenerateIfDue(env, teraz.getTime(), async () => Response.json({ items: [akt] })), `${eli}: no_text`);
    assert.equal(env.pytania.length, 0);
    assert.equal(env.kv.get(`skip:${eli}`), 'no_text');
  });
});
