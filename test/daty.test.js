// „Od kiedy obowiązuje?” to główne pytanie, na które odpowiada ten serwis, więc daty muszą być pewne.

import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { daysBetween, dni, effectiveText, fmtDate, plural, vacatioDays, STANDARD_GAP } from '../api/_lib.js';
import { dateFromText, publishedFromText, readDates } from '../api/_data_z_tekstu.js';
import { actsDated, addDates, fixDates } from '../src/shared/daty.js';
import { isDead, isPartlyInForce, isPending, newerText, statusText } from '../src/shared/status.js';
import { confirms } from '../api/_etapy.js';
import { entryPlan, entryStages, onlyParts, otherDates, partDates } from '../src/shared/wejscie.js';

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

describe('data wejścia w życie z tekstu aktu', () => {
  const z = (zdanie, dzien = '2026-12-31') => dateFromText(`§ 1. Coś. § 2. Rozporządzenie wchodzi w życie ${zdanie}. Minister: X. Y`, dzien);
  test('jednoznaczne zdania', () => {
    assert.equal(z('z dniem 1 lutego 2027 r'), '2027-02-01');
    assert.equal(z('z dniem następującym po dniu ogłoszenia'), '2027-01-01');
    assert.equal(z('z dniem ogłoszenia, z mocą od dnia 1 grudnia 2026 r'), '2026-12-31');
    assert.equal(z('po upływie 14 dni od dnia ogłoszenia, z wyjątkiem § 1', '2026-03-01'), '2026-03-16');
    assert.equal(z('po upływie siedmiu dni od dnia ogłoszenia', '2026-03-01'), '2026-03-09');
    assert.equal(z('pierwszego dnia miesiąca następującego po miesiącu ogłoszenia', '2026-12-10'), '2027-01-01');
  });
  test('niejednoznaczne zostają bez daty', () => {
    for (const s of ['z dniem określonym w komunikacie', 'po upływie 3 miesięcy od dnia ogłoszenia', 'po upływie dni od dnia ogłoszenia', 'z dniem marca 2027 r']) assert.equal(z(s), null, s);
    assert.equal(dateFromText('Obwieszczenie bez takiego przepisu.', '2026-12-31'), null);
  });
  test('data ogłoszenia z nagłówka', () => {
    assert.equal(publishedFromText('Warszawa, dnia 5 stycznia 2027 r. Poz. 12 USTAWA', 12, 2027), '2027-01-05');
    assert.equal(publishedFromText('Warszawa, dnia 5 stycznia 2027 r. Poz. 1212 OBWIESZCZENIE', 12, 2027), '2027-01-05');
    assert.equal(publishedFromText('Warszawa, dnia 5 stycznia 2027 r. Poz. 13', 12, 2027), null, 'inny akt');
    assert.equal(publishedFromText('Warszawa, dnia 5 stycznia 2026 r. Poz. 12', 12, 2027), null, 'inny rok');
  });
  test('błędna data z ISAP ustępuje tej z aktu', () => {
    const a = { ELI: 'DU/2025/1091', year: 2025, pos: 1091, promulgation: '2025-08-08', entryIntoForce: '2028-08-11' };
    assert.deepEqual([fixDates(a).entryIntoForce, fixDates(a).isap], ['2025-08-11', { entryIntoForce: '2028-08-11' }]);
    assert.equal('isap' in fixDates({ ...a, entryIntoForce: '2025-08-11' }), false, 'po poprawce w ISAP nie ma dopisku');
    assert.deepEqual(fixDates({ ...a, ELI: 'DU/2025/845', pos: 845, entryIntoForce: undefined }).isap, { entryIntoForce: '' });
    const b = fixDates({ ELI: 'DU/2026/295', year: 2026, pos: 295, promulgation: '2026-06-10', entryIntoForce: '2026-03-25' });
    assert.deepEqual([b.promulgation, b.entryIntoForce, b.isap], ['2026-03-10', '2026-03-25', { promulgation: '2026-06-10' }]);
    assert.deepEqual(actsDated(1, '2025-08-11'), ['DU/2025/1091']);
    assert.deepEqual(actsDated(0, '2026-03-01', '2026-03-31'), ['DU/2026/295', 'DU/2026/348']);
    addDates({ 'DU/2099/1': [null, '2099-02-01'], 'DU/2099/2': ['bzdura', null], 'DU/2099/3': '2099-02-01' });
    assert.deepEqual(actsDated(1, '2099-02-01'), ['DU/2099/1']);
  });
  test('budowa czyta tylko akty nowsze niż sprawdzone', async () => {
    const pytania = [], akt = (year, pos, type, promulgation) => ({ ELI: `DU/${year}/${pos}`, year, pos, type, promulgation });
    const n = await readDates(2027, {
      list: async y => (y === 2027 ? [akt(2027, 1, 'Ustawa', '2027-01-05'), akt(2027, 2, 'Obwieszczenie', '2027-01-04')] : [akt(2026, 1816, 'Ustawa', '2026-12-30'), akt(2026, 1817, 'Rozporządzenie', '2026-12-31')]),
      read: async eli => {
        pytania.push(eli);
        if (eli.endsWith('1817')) throw new Error('brak tekstu');
        return `Warszawa, dnia 4 stycznia 2027 r. Poz. ${eli.split('/')[2]} Art. 2. Ustawa wchodzi w życie po upływie 14 dni od dnia ogłoszenia.`;
      },
    });
    assert.deepEqual([n, pytania.sort()], [2, ['DU/2026/1817', 'DU/2027/1', 'DU/2027/2']]);
    const a = fixDates({ ...akt(2027, 1, 'Ustawa', '2027-01-05'), entryIntoForce: '2027-01-20' }, '2027-02-01');
    assert.deepEqual([a.promulgation, a.entryIntoForce], ['2027-01-04', '2027-01-19']);
  });
});

describe('terminy części przepisów w kalendarzu', () => {
  test('z listy bierzemy tylko punkty z pewną datą', () => {
    const comments = '1) art. 1 pkt 7 wchodzi w życie z dniem 1 września 2027 r.;\n2) art. 2 wchodzi w życie po upływie 9 września 2026 r.;\n3) art. 3 - wchodzi w życie z dniem określonym w komunikacie, o którym mowa w art. 47\n4) art. 7 pkt 5 - wchodzi w życie z dniem 1 stycznia 2032 r.';
    assert.deepEqual(partDates({ type: 'Ustawa', entryIntoForce: '2028-01-01', comments }), [{ date: '2027-09-01', what: 'art. 1 pkt 7' }, { date: '2032-01-01', what: 'art. 7 pkt 5' }]);
  });
  test('przepis stojący przed listą dotyczy każdego punktu', () => {
    const comments = '§ 1 w zakresie:\n1) pkt 14-17 wchodzą w życie z dniem 1 kwietnia 2027 r.;\n2) pkt 18 wchodzi w życie z dniem 1 czerwca 2027 r.';
    assert.deepEqual(partDates({ type: 'Rozporządzenie', entryIntoForce: '2027-02-01', comments }).map(p => p.what), ['§ 1 pkt 14–17', '§ 1 pkt 18']);
  });
  test('długi wykaz kończy się całym przepisem', () => {
    assert.equal(onlyParts('art. 7, art. 8 ust. 1–10, art. 9–15, art. 17, art. 18, art. 20, art. 27, art. 28, art. 30–35 i art. 36'), 'tylko art. 7, art. 8 ust. 1–10, art. 9–15, art. 17, art. 18, art. 20, art. 27, art. 28 i dalsze');
    assert.equal(onlyParts('art. 3'), 'tylko art. 3');
  });
  test('termin musi wynikać z tekstu aktu', () => {
    const act = end => `Art. 1. Zmiana od 5 maja 2027 r. Art. 9. Ustawa wchodzi w życie po upływie 14 dni od dnia ogłoszenia, z wyjątkiem art. 3, który wchodzi w życie ${end}.`;
    for (const [end, date] of [['z dniem 1 lipca 2027 r', '2027-07-01'], ['po upływie 5 lat i 3 miesięcy od dnia ogłoszenia', '2032-02-26'], ['pierwszego dnia miesiąca następującego po upływie 5 miesięcy od dnia ogłoszenia', '2027-05-01'],
      ['po upływie sześciu miesięcy od dnia wejścia w życie ustawy', '2027-06-11'], ['z dniem następującym po dniu ogłoszenia', '2026-11-26']]) assert.ok(confirms(act(end), date, '2026-11-25', '2026-12-10'), end);
    assert.ok(!confirms(act('z dniem 1 lipca 2027 r'), '2027-05-05', '2026-11-25'), 'data spoza przepisu końcowego');
    assert.ok(!confirms(act('po upływie 6 miesięcy od dnia ogłoszenia'), '2027-05-27', '2026-11-25'));
  });
});
