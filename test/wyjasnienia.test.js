// AI pisze wyjaśnienia, ale numery przepisów i daty sprawdza zwykły program. Te testy pilnują tej kontroli.

import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { checkSummary, checkText } from '../api/_przepisy.js';
import { FIXES, REVIEWED, reviewSummary } from '../api/_poprawki.js';
import { CHECKED } from '../api/_sprawdzone.js';
import { checkedSummary } from '../api/_wyjasnienie.js';
import { lines, newWordings } from '../api/_dotychczas.js';
import { wordDiff } from '../api/_brzmienie.js';
import { lead } from '../src/shared/tytul.js';

const AKT = ['Art. 1. Ustawa określa zasady przyznawania dopłat.', 'Art. 2. 1. Dopłata przysługuje rodzinie.', '2. Dopłatę wypłaca gmina:', '1) co miesiąc;', '2) na wniosek rodzica.', 'Art. 3. Ustawa wchodzi w życie z dniem 1 stycznia 2027 r.'];

describe('numery przepisów w wyjaśnieniach', () => {
  test('prawdziwy przepis zostaje', () => assert.equal(checkText(AKT, 'Dopłatę wypłaca gmina (art. 2 ust. 2).'), 'Dopłatę wypłaca gmina (art. 2 ust. 2).'));
  test('zdanie z przepisem, którego nie ma w akcie, znika', () => assert.equal(checkText(AKT, 'Kara wynosi 500 zł (art. 77).'), ''));
  test('nieistniejący ustęp jest skracany do artykułu', () => assert.equal(checkText(AKT, 'Dopłata przysługuje rodzinie (art. 1 ust. 9).'), 'Dopłata przysługuje rodzinie (art. 1).'));
  test('zdanie bez numeru zostaje bez zmian', () => assert.equal(checkText(AKT, 'Ustawa wprowadza dopłaty.'), 'Ustawa wprowadza dopłaty.'));
  test('w całym wyjaśnieniu zostają tylko sprawdzone zmiany', () => {
    const s = checkSummary(AKT, { czego: 'Ustawa wprowadza dopłaty.', kogo: 'Rodziny', zmiany: ['Wypłaca gmina (art. 2 ust. 2).', 'Kara wynosi 500 zł (art. 77).'], pytania: [] });
    assert.deepEqual(s.zmiany, ['Wypłaca gmina (art. 2 ust. 2).']);
  });
});

describe('ręczne poprawki', () => {
  test('poprawka działa tylko dla swojego aktu', () => {
    const s = { czego: 'Ustawa wprowadza zmiany w Kodeksie postępowania.', zmiany: [], pytania: [] };
    assert.notEqual(reviewSummary('DU/2026/1657', s).czego, s.czego);
    assert.equal(reviewSummary('DU/2026/1', s).czego, s.czego);
  });
  test('każda poprawka ma poprawny adres aktu', () => {
    for (const id of [...Object.keys(FIXES), ...Object.keys(REVIEWED)]) assert.match(id, /^DU\/\d{4}\/\d{1,5}$/);
  });
});

describe('zdanie na liście ustaw', () => {
  test('nie zaczyna się od słowa „Ustawa”', () => assert.equal(lead('Ustawa zwalnia z CIT część dochodów.'), 'Zwalnia z CIT część dochodów.'));
  test('nazwa ustawy zostaje cała', () => assert.equal(lead('Ustawa o VAT zmienia stawki.'), 'Ustawa o VAT zmienia stawki.'));
  test('zdanie z polską literą na początku', () => assert.equal(lead('Ustawa łagodzi skutki.'), 'Łagodzi skutki.'));
});

describe('różnice słowo po słowie', () => {
  test('pokazuje, co znika, a co dochodzi', () => {
    assert.deepEqual(wordDiff('termin wynosi 14 dni', 'termin wynosi 30 dni'), [{ k: '=', t: 'termin wynosi' }, { k: '-', t: '14' }, { k: '+', t: '30' }, { k: '=', t: 'dni' }]);
  });
  test('z różnic da się odtworzyć oba brzmienia', () => {
    const a = 'Organ wydaje decyzję w terminie miesiąca od dnia złożenia wniosku', b = 'Organ wydaje postanowienie w terminie 14 dni od złożenia wniosku przez stronę';
    const d = wordDiff(a, b), bez = znak => d.filter(x => x.k !== znak).map(x => x.t).join(' ');
    assert.deepEqual([bez('+'), bez('-')], [a, b]);
  });
});

describe('sprawdzone wyjaśnienia mają pierwszeństwo', () => {
  test('są kompletne i gotowe do pokazania', () => {
    assert.ok(Object.keys(CHECKED).length >= 54);
    for (const [eli, s] of Object.entries(CHECKED)) {
      assert.match(eli, /^DU\/20\d{2}\/\d{1,5}$/);
      assert.ok(s.czego && s.kogo && s.zmiany.length + s.pytania.length, eli);
      assert.doesNotMatch(JSON.stringify(s), /zmienian(ej ustawy|ego rozporządzenia) zmienian/, eli);
    }
  });
  test('Worker ani aplikacja ich nie nadpiszą', async () => {
    const kept = globalThis.fetch;
    globalThis.fetch = () => { throw new Error('nie powinno pytać Workera'); };
    try { assert.equal((await checkedSummary('DU/2026/1591')).czego, CHECKED['DU/2026/1591'].czego); } finally { globalThis.fetch = kept; }
  });
});

describe('stare brzmienie dla AI', () => {
  const AKT = 'Art. 1. W ustawie w art. 2 w ust. 3 zdanie drugie otrzymuje brzmienie: „Wykaz ten obowiązuje od dnia 1 stycznia 2023 r. do dnia 30 czerwca 2029 r.”.';
  const miejsce = [{ art: '2', path: 'ust. 3', before: '', after: '', literal: 'x' }];
  const ustawa = data => [{ art: '2', path: 'ust. 3', t: `3. Wykaz ogłasza się do 30 września. Wykaz ten obowiązuje od dnia 1 stycznia 2023 r. do dnia ${data}.` }];
  test('tekst już po zmianie nie udaje starego', () => assert.deepEqual(lines(miejsce, ustawa('30 czerwca 2029 r'), newWordings(AKT)), []));
  test('prawdziwe stare brzmienie zostaje', () => assert.match(lines(miejsce, ustawa('31 grudnia 2026 r'), newWordings(AKT))[0], /31 grudnia 2026/));
});
