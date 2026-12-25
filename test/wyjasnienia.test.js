// AI pisze wyjaśnienia, ale numery przepisów i daty sprawdza zwykły program. Te testy pilnują tej kontroli.

import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { checkSummary, checkText } from '../api/_przepisy.js';
import { FIXES, REVIEWED, reviewSummary } from '../api/_poprawki.js';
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
