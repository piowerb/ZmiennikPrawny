// Zdania z wyjaśnień AI poprawione ręcznie po porównaniu z tekstem aktu. Klucz to dokładne zdanie z wyjaśnienia, więc nowsza wersja wyjaśnienia nie zostanie przypadkiem zmieniona.
// Automatyczna kontrola numerów przepisów (api/_przepisy.js) nie zobaczy, że zdanie odwraca sens przepisu – to może wychwycić tylko czytelnik.

/** @type {Record<string, Record<string, string>>} */
export const FIXES = {
  'DU/2026/1522': {
    "Producent przekazuje nieodpłatnie jeden egzemplarz nieeksploatowalnej kopii oraz materiały dokumentacyjne w terminie 60 dni od zakończenia produkcji (art. 3 pkt 2).":
      "Producent przekazuje nieodpłatnie jeden egzemplarz nieeksploatowanej kopii oraz materiały dokumentacyjne w terminie 60 dni od zakończenia produkcji (art. 3 pkt 2).",
  },
  'DU/2026/1542': {
    "Zmieniono zasady zwolnień z podatku dochodowego dla przedsiębiorców realizujących nowe inwestycje (art. 1 pkt 5 i 7)":
      "Zmieniono zasady zwolnień z podatku dochodowego dla przedsiębiorców realizujących nowe inwestycje (art. 4, art. 6)",
    "Zwolnienie obejmuje dochody od miesiąca, w którym upłynął termin zakończenia inwestycji lub rozpoczęto ponoszenie kosztów pracy związanych z nowymi miejscami pracy (art. 1 pkt 4 lit. b).":
      "Zwolnienie obejmuje dochody od miesiąca, w którym upłynął termin zakończenia inwestycji lub rozpoczęto ponoszenie kosztów pracy związanych z nowymi miejscami pracy (art. 4).",
  },
  'DU/2026/1585': {
    "Podwyższona stawka ryczałtu 15% dotyczy przychodów uzyskanych od podmiotu powiązanego (art. 3 ust. 1 pkt 4 lit. a)":
      "Ryczałt od niektórych przychodów uzyskanych od podmiotu powiązanego wynosi 15% od nadwyżki ponad 100 000 zł (art. 3)",
    "W przypadku przychodów od podmiotu powiązanego ryczałt wynosi 15% (art. 3 ust. 1 pkt 4 lit. a).":
      "Niektóre przychody uzyskane od podmiotu powiązanego, objęte stawką 8,5%, są opodatkowane stawką 15% od nadwyżki ponad 100 000 zł, a nie 12,5% (art. 3).",
  },
  'DU/2026/1592': {
    "Wykluczono możliwość korzystania z dozoru, jeśli nie zachodzą warunki dotyczące recydywy lub innych określonych przepisów Kodeksu karnego (art. 1 pkt 1)":
      "Z dozoru nie skorzysta skazany, wobec którego zachodzą warunki z przepisów Kodeksu karnego o recydywie i podobnych przypadkach (art. 1 pkt 1)",
    "Zmieniono wymóg dotyczący sumy kar, która musi być niższa niż 3 lata, przy czym pozostała część kary musi przekraczać 1 rok i 6 miesięcy (art. 1 pkt 2 lit. a)":
      "Przy kilku karach ich suma musi być niższa niż 3 lata, a do odbycia może pozostać najwyżej 1 rok i 6 miesięcy (art. 1 pkt 2 lit. a)",
    "Tak, jeśli orzeczono karę pozbawienia wolności nieprzekraczającą 1 roku i 6 miesięcy (art. 1 pkt 1).":
      "Tak, jeśli orzeczona kara jest niższa niż 3 lata i nie zachodzą warunki z przepisów Kodeksu karnego o recydywie i podobnych przypadkach (art. 1 pkt 1).",
  },
  'DU/2026/1608': {
    "Sąd może uchylić decyzję organu rentowego i przekazać sprawę do ponownego rozpoznania, jeśli naruszono przepisy o postępowaniu (art. 1 pkt 1)":
      "Sąd może uchylić decyzję organu rentowego i przekazać sprawę do ponownego rozpoznania, jeśli wydano ją z rażącym naruszeniem przepisów o postępowaniu; nie dotyczy to decyzji, która po raz pierwszy rozstrzyga o prawie do świadczenia (art. 1 pkt 1)",
  },
  'DU/2026/1703': {
    "Wprowadzono zakaz sprzedaży alkoholu między godziną 22.00 a 6.00 (art. 14 ust. 1b)":
      "Wprowadzono zakaz sprzedaży alkoholu na wynos, np. w sklepach, między godziną 22.00 a 6.00 (art. 14 ust. 1b)",
    "Wprowadzono zakaz sprzedaży detalicznej alkoholu w postaci innej niż płyn (art. 14[1])":
      "Wprowadzono zakaz sprzedaży detalicznej alkoholu etylowego do spożycia w postaci innej niż płyn (art. 14[1])",
  },
  'DU/2026/1713': {
    "Można złożyć wniosek po złożeniu kompletnego wniosku o zgodę lub w terminie 30 dni od zakończenia leczenia, jeżeli wynikało ono z pilnej konieczności ratowania życia lub zdrowia (art. 1 pkt 9 lit. a).":
      "Zgoda nie musi być wydana przed leczeniem ratującym życie lub zdrowie, jeśli wcześniej złożono kompletny wniosek o zgodę albo złożono go w terminie 30 dni od zakończenia leczenia (art. 1 pkt 9 lit. a).",
  },
  'DU/2026/1728': {
    "Wprowadzono wyjątek dla wniosków o nadanie uprawnień do certyfikowania kwalifikacji sektorowej złożonych do 31 grudnia 2026 r. (art. 1 pkt 2)":
      "Wprowadzono wyjątek dla kwalifikacji sektorowych włączonych do Zintegrowanego Systemu Kwalifikacji na wniosek złożony po 31 grudnia 2026 r. (art. 1 pkt 2)",
    "Dotyczy to wniosków o nadanie uprawnień do certyfikowania kwalifikacji sektorowej włączonej do Zintegrowanego Systemu Kwalifikacji, złożonych do 31 grudnia 2026 r. (art. 1 pkt 2).":
      "Dotyczy wniosków o uprawnienie do certyfikowania kwalifikacji sektorowej, którą włączono do Zintegrowanego Systemu Kwalifikacji na wniosek złożony po 31 grudnia 2026 r. (art. 1 pkt 2).",
  },
  'DU/2026/1733': {
    "Zwolnienie z opłaty za wydanie Karty Rodziny Mundurowej (art. 27)":
      "Korzyść z bezpłatnego wydania Karty jest zwolniona z podatku dochodowego (art. 27)",
    "Karta jest wydawana bezpłatnie (art. 10). Dodatkowo przysługuje zwolnienie z opłaty za jej wydanie (art. 27).":
      "Karta jest wydawana bezpłatnie (art. 10), a od tej korzyści nie płaci się podatku dochodowego (art. 27).",
  },
  'DU/2026/1739': {
    "W tych przypadkach wymienionych w ustawie popełnianie przestępstwa przestaje się na środkach oddziaływania wychowawczego (art. 1)":
      "W takich przypadkach poprzestaje się na środkach oddziaływania wychowawczego, np. pouczeniu, zamiast karać sprawcę (art. 1)",
    "Wymienione w ustawie czyny przestępstwa przestają się na środkach oddziaływania wychowawczego, pod warunkiem, że sprawca prowadzi i przechowuje dokumentację w innym formacie (art. 1).":
      "Poprzestaje się na środkach oddziaływania wychowawczego, np. pouczeniu, pod warunkiem że sprawca prowadzi i przechowuje dokumentację w innym formacie (art. 1).",
  },
  'DU/2026/1747': {
    "Maksymalna wysokość miesięcznego wynagrodzenia osób kierujących niektórymi podmiotami prawnymi w 2027 roku to 6299,84 zł (art. 2).":
      "Kwota, od której liczy się maksymalne miesięczne wynagrodzenie osób kierujących niektórymi podmiotami prawnymi, wynosi w 2027 roku 6299,84 zł (art. 2).",
  },
  'DU/2026/1691': {
    "Zmiana daty w § 1 rozporządzenia, gdzie zamiast 31 grudnia 2026 r. będzie obowiązywać 30 czerwca 2027 r. (§ 1)":
      'W § 15 rozporządzenia datę 31 grudnia 2026 r. zastąpiono datą 30 czerwca 2027 r. (§ 1)',
  },
};

/** Najważniejsze zmiany, które AI pominęła. @type {Record<string, string[]>} */
const ADDED = {
  'DU/2026/176': [
    'Znika podział na akcje imienne i na okaziciela (art. 1 pkt 16 i 26)',
    'Zarząd zgłasza do sądu rejestrowego, z kim zawarł umowę o prowadzenie rejestru akcjonariuszy (art. 1 pkt 8 lit. a)',
    'Zmiany danych zapisanych w rejestrze akcjonariuszy zarząd zgłasza w ciągu 7 dni (art. 1 pkt 9 lit. b)',
    'Numeru PESEL, daty urodzenia i adresu zamieszkania akcjonariusza nie udostępnia się pozostałym akcjonariuszom (art. 1 pkt 11 lit. a)',
  ],
};

/** @param {string} eli @param {{zmiany?:string[], pytania?:{q:string,a:string}[]}} s */
export function fixSummary(eli, s) {
  const by = FIXES[eli] || {}, added = (s.zmiany || []).length < 3 ? ADDED[eli] || [] : [];
  return { ...s, zmiany: [...added, ...(s.zmiany || []).map(z => by[z] ?? z)], pytania: (s.pytania || []).map(p => ({ ...p, a: by[p.a] ?? p.a })) };
}
