// „Od kiedy obowiązuje?” to główne pytanie, na które odpowiada ten serwis, więc daty muszą być pewne.

import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { daysBetween, dni, effectiveText, fmtDate, plural, vacatioDays, STANDARD_GAP } from '../api/_lib.js';
import { fixDates } from '../src/shared/daty.js';
import { isDead, isPartlyInForce, isPending, newerText, statusText } from '../src/shared/status.js';
import { entryPlan, entryStages, otherDates } from '../src/shared/wejscie.js';

const DZIS = '2026-12-25';
const ustawa = (pola = {}) => ({ type: 'Ustawa', status: 'obowiązujący', inForce: 'IN_FORCE', promulgation: '2026-12-10', entryIntoForce: '2027-01-01', ...pola });

describe('liczenie dni', () => {
  test('odstęp nie zależy od zmiany czasu', () => {
    assert.equal(daysBetween('2026-03-28', '2026-03-30'), 2);
    assert.equal(daysBetween('2026-10-24', '2026-10-26'), 2);
  });
  test('ogłoszony 1 marca wchodzi w życie najwcześniej 16 marca', () => {
    // Art. 4 ust. 1 ustawy o ogłaszaniu aktów normatywnych: po upływie 14 dni, bez dnia ogłoszenia
    assert.equal(vacatioDays({ promulgation: '2026-03-01', entryIntoForce: '2026-03-16' }), STANDARD_GAP);
  });
  test('bez daty nie ma wyniku', () => assert.equal(vacatioDays({ promulgation: '2026-03-01' }), null));
});

describe('odpowiedź po polsku', () => {
  test('dziś, jutro, za kilka dni i w przeszłości', () => {
    assert.equal(effectiveText('2026-12-25', DZIS), 'wchodzi w życie dziś');
    assert.equal(effectiveText('2026-12-26', DZIS), 'wchodzi w życie jutro');
    assert.equal(effectiveText('2027-01-01', DZIS), 'wchodzi w życie za 7 dni');
    assert.equal(effectiveText('2026-12-01', DZIS), 'obowiązuje od 1 grudnia 2026 r.');
  });
  test('odmiana liczebników', () => {
    const akt = n => plural(n, 'akt', 'akty', 'aktów');
    assert.deepEqual([1, 2, 4, 5, 12, 14, 21, 22, 105, 112, 122].map(akt), ['akt', 'akty', 'akty', 'aktów', 'aktów', 'aktów', 'aktów', 'akty', 'aktów', 'aktów', 'akty']);
    assert.deepEqual([1, 2].map(dni), ['1 dzień', '2 dni']);
  });
  test('data słownie', () => assert.equal(fmtDate('2027-01-01'), '1 stycznia 2027'));
});

describe('błędne daty z API Sejmu', () => {
  test('rok ogłoszenia z przyszłości jest poprawiany na rocznik aktu', () => {
    // Prawdziwy przypadek: DU/2026/1760 miał datę ogłoszenia 22.12.2027
    const a = fixDates({ year: 2026, pos: 1760, promulgation: '2027-12-22', announcementDate: '2027-12-17', entryIntoForce: '2027-01-01' }, DZIS);
    assert.deepEqual([a.promulgation, a.announcementDate, a.entryIntoForce], ['2026-12-22', '2026-12-17', '2027-01-01']);
  });
  test('dobre daty zostają bez zmian', () => {
    const a = { year: 2026, promulgation: '2026-12-22', announcementDate: '2026-12-10' };
    assert.equal(fixDates(a, DZIS), a);
  });
});

describe('przepisy wchodzące w życie w różnych terminach', () => {
  const etapami = ustawa({ comments: '1) art. 8 ust. 11 wchodzi w życie 19 maja 2027 r.; 2) art. 7 i art. 27 wchodzą w życie 1 lipca 2027 r.' });

  test('zdanie z ISAP zamienia się w daty', () => {
    assert.deepEqual(entryStages(etapami).stages, [{ date: '2027-05-19', what: 'art. 8 ust. 11' }, { date: '2027-07-01', what: 'art. 7 i art. 27' }]);
  });
  test('plan zawiera też termin główny', () => {
    assert.deepEqual(entryPlan(etapami).map(p => [p.date, p.what === null]), [['2027-01-01', true], ['2027-05-19', false], ['2027-07-01', false]]);
  });
  test('zdanie, którego nie da się odczytać w całości, zostaje bez zmian', () => {
    const comments = 'art. 5 wchodzi w życie z dniem uzyskania przez Polskę członkostwa';
    assert.deepEqual(entryStages(ustawa({ comments })), { stages: [], note: comments });
  });
  test('nieistniejący dzień nie staje się datą', () => {
    assert.deepEqual(entryStages(ustawa({ comments: 'art. 5 wchodzi w życie 31 lutego 2027 r.' })).stages, []);
  });
  test('dopisek na liście', () => {
    const plan = entryPlan(ustawa({ comments: 'art. 3 wchodzi w życie 1 lipca 2027 r.' }));
    assert.equal(otherDates(plan, '2027-01-01', DZIS, iso => iso), 'art. 3 od 2027-07-01');
    assert.equal(otherDates(plan, '2027-01-01', '2028-01-01', iso => iso), '', 'po ostatnim terminie dopisek znika');
  });
});

describe('status aktu', () => {
  test('ogłoszona ustawa jeszcze nie obowiązuje, choć ISAP pisze „obowiązujący”', () => {
    assert.equal(isPending(ustawa(), DZIS), true);
    assert.equal(statusText(ustawa(), DZIS), 'ogłoszona, jeszcze nie obowiązuje');
    assert.equal(statusText(ustawa({ type: 'Rozporządzenie' }), DZIS), 'ogłoszone, jeszcze nie obowiązuje');
  });
  test('w dniu wejścia w życie już obowiązuje', () => assert.equal(isPending(ustawa(), '2027-01-01'), false));
  test('część przepisów może działać wcześniej', () => {
    assert.equal(isPartlyInForce(ustawa({ comments: 'art. 3 wchodzi w życie 20 grudnia 2026 r.' }), DZIS), true);
  });
  test('uchylona nie jest oczekująca', () => {
    const a = ustawa({ status: 'uchylony' });
    assert.deepEqual([isDead(a), isPending(a, DZIS)], [true, false]);
  });
  test('stara ustawa wskazuje najnowszy tekst jednolity', () => {
    const a = ustawa({ references: { 'Inf. o tekście jednolitym': [{ id: 'DU/2023/1465' }, { id: 'DU/2025/277' }, { id: 'MP/2026/1' }] } });
    assert.deepEqual(newerText(a), { year: 2025, pos: 277, kind: 'consolidated' });
  });
});
