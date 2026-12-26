// Najważniejszy kod w projekcie: nanoszenie ustawy zmieniającej na obowiązujący tekst.
// Zasada: albo wynik jest pewny, albo pokazujemy treść polecenia dosłownie (pole `literal`). Nigdy nie zgadujemy.

import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { expand, plainText, readAmendment } from '../api/_nowela.js';
import { lines, newWordings } from '../api/_dotychczas.js';

const KODEKS = { title: 'Ustawa z dnia 2 marca 2020 r. o przykładach', announcementDate: '2020-03-02' };
const TEKST = [
  { art: '5', path: 'ust. 1', t: 'Art. 5. 1. Wniosek składa się w terminie 14 dni.' },
  { art: '5', path: 'ust. 2', t: '2. Do wniosku dołącza się oświadczenie. Oświadczenie składa się na piśmie.' },
  { art: '5', path: 'ust. 3', t: '3. Opłata wynosi:' },
  { art: '5', path: 'ust. 3 pkt 1', t: '1) 100 zł od osoby fizycznej;' },
  { art: '5', path: 'ust. 3 pkt 2', t: '2) 200 zł od osoby prawnej.' },
  { art: '6', path: '', t: 'Art. 6. Organ wydaje decyzję w terminie miesiąca.' },
];

/** Strona PDF-u z podanych wierszy: nagłówek z dniem ogłoszenia większym krojem, niżej treść. */
function pdf(polecenia, wejscie = 'Art. 2. Ustawa wchodzi w życie z dniem 1 stycznia 2027 r.') {
  const wiersze = ['Art. 1. W ustawie z dnia 2 marca 2020 r. o przykładach (Dz. U. z 2025 r. poz. 100) wprowadza się', 'następujące zmiany:', ...polecenia, ...[wejscie].flat()];
  const kawalek = (s, y, h) => ({ s, x: 60, y, h, w: s.length * h * .5 });
  return [[kawalek('Warszawa, dnia 10 grudnia 2026 r.', 770, 14), ...wiersze.map((s, i) => kawalek(s, 740 - i * 14, 10))]];
}
const nanies = (polecenia, wejscie) => readAmendment(pdf([polecenia].flat(), wejscie), KODEKS, TEKST, '2027-01-01');

describe('polecenia, które program wykonuje', () => {
  test('nowe brzmienie ustępu', () => {
    const [z, ...reszta] = nanies('1) w art. 5 ust. 1 otrzymuje brzmienie: „1. Wniosek składa się w terminie 30 dni.”.');
    assert.equal(reszta.length, 0);
    assert.equal(z.art, '5');
    assert.equal(z.path, 'ust. 1');
    assert.match(z.before, /w terminie 14 dni\.$/);
    assert.match(z.after, /Wniosek składa się w terminie 30 dni\.$/);
  });

  test('zamiana wyrazów zmienia tylko te wyrazy', () => {
    const [z] = nanies('1) w art. 6 wyrazy „w terminie miesiąca” zastępuje się wyrazami „w terminie 14 dni”.');
    assert.equal(z.before, 'Art. 6. Organ wydaje decyzję w terminie miesiąca.');
    assert.equal(z.after, 'Art. 6. Organ wydaje decyzję w terminie 14 dni.');
  });

  test('zamiana kwoty w punkcie', () => {
    const [z] = nanies('1) w art. 5 w ust. 3 w pkt 2 wyrazy „200 zł” zastępuje się wyrazami „250 zł”.');
    assert.equal(z.path, 'ust. 3 pkt 2');
    assert.equal(z.after, '2) 250 zł od osoby prawnej.');
  });

  test('wyraz „organ” to nie początek słowa „organizacja”', () => {
    const tekst = [{ art: '5', path: '', t: 'Art. 5. Organizacja składa wniosek, a organ go rozpatruje.' }];
    const [z] = readAmendment(pdf(['1) w art. 5 wyraz „organ” zastępuje się wyrazem „sąd”.']), KODEKS, tekst, '2027-01-01');
    assert.equal(z.after, 'Art. 5. Organizacja składa wniosek, a sąd go rozpatruje.');
  });

  test('skreślenie i dopisanie wyrazów', () => {
    assert.equal(nanies('1) w art. 5 w ust. 3 w pkt 1 skreśla się wyrazy „od osoby fizycznej”.')[0].after, '1) 100 zł;');
    assert.equal(nanies('1) w art. 5 w ust. 3 w pkt 2 po wyrazach „200 zł” dodaje się wyrazy „rocznie”.')[0].after, '2) 200 zł rocznie od osoby prawnej.');
  });

  test('uchylenie: przepis znika, nic go nie zastępuje', () => {
    const [z] = nanies('1) w art. 5 uchyla się ust. 1.');
    assert.equal(z.path, 'ust. 1');
    assert.notEqual(z.before, '');
    assert.equal(z.after, '');
  });

  test('uchylenie ustępu obejmuje jego punkty', () => {
    assert.deepEqual(nanies('1) w art. 5 uchyla się ust. 3.').map(z => z.path), ['ust. 3', 'ust. 3 pkt 1', 'ust. 3 pkt 2']);
  });

  test('dodanie ustępu: przed zmianą go nie było', () => {
    const [z] = nanies('1) w art. 5 po ust. 2 dodaje się ust. 2a w brzmieniu: „2a. Wniosek można złożyć elektronicznie.”.');
    assert.equal(z.path, 'ust. 2a');
    assert.equal(z.before, '');
    assert.equal(z.after, '2a. Wniosek można złożyć elektronicznie.');
  });

  test('zmiana jednego zdania zostawia drugie', () => {
    const [z] = nanies('1) w art. 5 w ust. 2 zdanie drugie otrzymuje brzmienie: „Oświadczenie składa się elektronicznie.”.');
    assert.equal(z.after, '2. Do wniosku dołącza się oświadczenie. Oświadczenie składa się elektronicznie.');
  });

  test('kilka poleceń w literach', () => {
    const zmiany = nanies(['1) w art. 5:', 'a) w ust. 1 wyrazy „14 dni” zastępuje się wyrazami „21 dni”,', 'b) uchyla się ust. 2;', '2) uchyla się art. 6.']);
    assert.deepEqual(zmiany.map(z => [z.art, z.path, z.after === '']), [['5', 'ust. 1', false], ['5', 'ust. 2', true], ['6', '', true]]);
  });
});

describe('gdy nie ma pewności, treść polecenia zostaje dosłowna', () => {
  const niepewne = {
    'wyrazów nie ma w przepisie': '1) w art. 6 wyrazy „w terminie roku” zastępuje się wyrazami „w terminie 14 dni”.',
    'wyraz występuje dwa razy': '1) w art. 5 w ust. 3 wyrazy „od osoby” zastępuje się wyrazami „od podmiotu”.',
    'przepisu nie ma w ustawie': '1) w art. 99 ust. 1 otrzymuje brzmienie: „1. Nowa treść.”.',
    'polecenie jest spoza znanych wzorów': '1) w art. 5 tytuł załącznika otrzymuje brzmienie: „Nowy tytuł”.',
  };
  for (const [powod, polecenie] of Object.entries(niepewne)) {
    test(powod, () => {
      const zmiany = nanies(polecenie);
      assert.equal(zmiany.length, 1);
      assert.ok(zmiany[0].literal, 'brak dosłownej treści polecenia');
      assert.equal(zmiany[0].after, '', 'program nie może zgadywać brzmienia');
    });
  }

  test('liczba ukryta w większej liczbie to nie to samo', () => {
    // Błąd znaleziony przez ten test: „1100 zł” zmieniało się w „1250 zł”, a „15%” w „18%”
    for (const [t, polecenie] of [['Art. 5. Opłata wynosi 1100 zł.', '„100 zł” zastępuje się wyrazami „250 zł”'], ['Art. 5. Stawka wynosi 15%.', '„5%” zastępuje się wyrazami „8%”']]) {
      const [z] = readAmendment(pdf([`1) w art. 5 wyrazy ${polecenie}.`]), KODEKS, [{ art: '5', path: '', t }], '2027-01-01');
      assert.ok(z.literal);
      assert.equal(z.after, '');
    }
  });

  test('akt, który nie zmienia tej ustawy, daje null', () => {
    assert.equal(readAmendment(pdf(['1) uchyla się art. 6.']), { title: 'Ustawa z dnia 3 marca 2020 r. o czym innym', announcementDate: '2020-03-03' }, TEKST, '2027-01-01'), null);
  });
});

describe('od kiedy działa zmiana', () => {
  const termin = wejscie => nanies('1) uchyla się art. 6.', wejscie)[0].date;

  test('data podana wprost', () => assert.equal(termin('Art. 2. Ustawa wchodzi w życie z dniem 1 stycznia 2027 r.'), '2027-01-01'));

  test('po upływie 14 dni: dnia ogłoszenia się nie liczy', () => {
    // Ogłoszona 10 grudnia: 14 dni mija 24 grudnia, więc obowiązuje od 25 grudnia. Bez daty z ISAP program musi policzyć to sam
    const strony = pdf(['1) uchyla się art. 6.'], 'Art. 2. Ustawa wchodzi w życie po upływie 14 dni od dnia ogłoszenia.');
    assert.equal(readAmendment(strony, KODEKS, TEKST, null)[0].date, '2026-12-25');
  });

  test('gdy inny akt przesunął termin, wygrywa data z ISAP', () => {
    assert.equal(readAmendment(pdf(['1) uchyla się art. 6.']), KODEKS, TEKST, '2028-01-01')[0].date, '2028-01-01');
  });

  test('wyjątek dotyczy tylko wskazanego punktu', () => {
    const zmiany = nanies(['1) w art. 5 uchyla się ust. 1;', '2) uchyla się art. 6.'],
      ['Art. 2. Ustawa wchodzi w życie z dniem 1 stycznia 2027 r., z wyjątkiem art. 1 pkt 2, który wchodzi w życie', 'z dniem 1 lipca 2027 r.']);
    assert.deepEqual(zmiany.map(z => [z.art, z.date]), [['5', '2027-01-01'], ['6', '2027-07-01']]);
  });
});

describe('wyliczenia przepisów', () => {
  const przypadki = { '5 i 6': ['5', '6'], '1–4': ['1', '2', '3', '4'], '1a–1c': ['1a', '1b', '1c'], 'a–c': ['a', 'b', 'c'], '2, 4 oraz 7': ['2', '4', '7'], 12: ['12'] };
  for (const [zapis, lista] of Object.entries(przypadki)) test(zapis, () => assert.deepEqual(expand(zapis), lista));
});

describe('stare brzmienie dla AI, gdy ustawa już obowiązuje', () => {
  const ZDANIE = 'Wykaz ten obowiązuje od dnia 1 stycznia 2023 do dnia 30 czerwca 2029.';
  const zmiana = stare => {
    const law = [{ art: '5', path: '', t: `Art. 5. Wykaz ogłasza się co roku. ${stare}` }];
    const strony = pdf([`1) w art. 5 zdanie drugie otrzymuje brzmienie: „${ZDANIE}”.`]);
    return lines(readAmendment(strony, KODEKS, law, '2027-01-01'), law, newWordings(plainText(strony)));
  };
  test('tekst z naniesioną zmianą jest pomijany', () => assert.deepEqual(zmiana(ZDANIE), []));
  test('„(Dz. U. z …)” nie kończy zdania', () => {
    const law = [{ art: '5', path: '', t: 'Art. 5. Wykaz z ustawy o lekach (Dz. U. z 2021 r. poz. 1285, z późn. zm.) ogłasza się co roku. Obowiązuje rok.' }];
    const [z] = readAmendment(pdf(['1) w art. 5 zdanie drugie otrzymuje brzmienie: „Obowiązuje 2 lata.”.']), KODEKS, law, '2027-01-01');
    assert.equal(z.after, 'Art. 5. Wykaz z ustawy o lekach (Dz. U. z 2021 r. poz. 1285, z późn. zm.) ogłasza się co roku. Obowiązuje 2 lata.');
  });
  test('prawdziwe stare brzmienie zostaje', () => assert.match(zmiana('Wykaz ten obowiązuje do dnia 30 czerwca 2027.')[0], /2027/));
});
