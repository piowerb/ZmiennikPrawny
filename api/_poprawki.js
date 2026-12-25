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

/**
 * Zdania sprawdzone z tekstem aktu już po kontroli numerów. Klucz to zdanie bez numeru przepisu w nawiasie na końcu, `null` usuwa zdanie (a przy odpowiedzi całe pytanie).
 * Większość tych błędów ma jedną przyczynę: ustawa zmieniająca mówi tylko „uchyla się pkt 6a”, a AI nie widzi, co w tym punkcie było.
 * @type {Record<string, Record<string, string | null>>}
 */
export const REVIEWED = {
  'DU/2026/1522': {
    'Zwiększono poziom wsparcia z 70% do 90%': 'Łączna pomoc publiczna dla tzw. trudnego utworu może pokryć do 90% kosztów produkcji, a nie 70% (art. 1 pkt 1)',
  },
  'DU/2026/1541': {
    'Ustawa wprowadza zmiany w przepisach dotyczących podatku dochodowego od osób fizycznych, osób prawnych oraz ryczałtu, m.in. w zakresie robotyzacji i krwiodawstwa.':
      'Ustawa likwiduje ulgę na internet i ulgę na ekspansję, podwaja odliczenie dla honorowych dawców krwi i przedłuża ulgę na robotyzację o 10 lat.',
    'Zmieniono sposób wyliczania odliczenia za krwiodawstwo dla honorowych dawców krwi':
      'Znika ulga na internet; kto skorzysta z niej pierwszy raz w zeznaniu za 2026 r., odliczy ją jeszcze za 2027 r. (art. 1 pkt 1 lit. a, art. 5)',
    'Uchylono niektóre przepisy dotyczące odliczeń w podatku dochodowym od osób fizycznych i prawnych':
      'Znika ulga na ekspansję w PIT i CIT (art. 1 pkt 2, art. 2 pkt 1)',
    'Przedłużono okres stosowania odliczeń na robotyzację dla osób prawnych do końca roku podatkowego rozpoczynającego się w 2036 r.':
      'Odliczenie dla honorowych dawców krwi liczy się od podwojonej kwoty rekompensaty (art. 1 pkt 1 lit. a)',
    'Przedłużono okres stosowania odliczeń na robotyzację do końca roku podatkowego rozpoczynającego się w 2036 r.':
      'Ulga na robotyzację w PIT i CIT działa do końca roku podatkowego, który zaczął się w 2036 r. (art. 1 pkt 4 lit. b, art. 2 pkt 2 lit. b)',
    'Co się stanie z kosztami poniesionymi przed zmianami?': 'Czy koszty poniesione przed 2027 rokiem można jeszcze odliczyć w ramach ulgi na ekspansję?',
    'Do kosztów poniesionych przed 1 stycznia 2027 r. stosuje się przepisy dotychczasowe.':
      'Tak, do kosztów poniesionych przed 1 stycznia 2027 r. stosuje się dotychczasowe przepisy (art. 6).',
  },
  'DU/2026/1585': {
    'Podstawę daniny solidarnościowej stanowi nadwyżka ponad 1 000 000 zł dochodów':
      'Danina solidarnościowa nadal dotyczy nadwyżki dochodów ponad 1 000 000 zł, ale ustawa zamyka listę pomniejszeń dochodu (art. 1 pkt 14)',
  },
  'DU/2026/1586': {
    'Zaktualizowano definicję członka rodziny fundatora w kontekście przychodów':
      'Zmieniono definicję członka rodziny fundatora, od której zależy zwolnienie z podatku (art. 1)',
    'Ograniczono zwolnienie dla fundacji rodzinnych z przychodów z najmu budynków mieszkalnych, chyba że są wynajmowane bezpośrednio wyłącznie na cele mieszkaniowe':
      'Ograniczono zwolnienie fundacji rodzinnych od przychodów z najmu mieszkań, chyba że fundacja wynajmuje je sama i wyłącznie na cele mieszkaniowe (art. 2 pkt 1 lit. b)',
    'Zmieniono zasady zwolnienia przy zbyciu mienia wniesionego do fundacji przed upływem 2 lat':
      'Zwolnienie nie obejmie sprzedaży mienia przed upływem 2 lat od końca roku, w którym trafiło do fundacji (art. 2 pkt 1 lit. b)',
    'Podniesiono stawkę podatku w określonych sytuacjach z 15% na 19%':
      'Podatek fundacji rodzinnej od świadczeń dla beneficjentów i ukrytych zysków rośnie z 15% do 19% (art. 2 pkt 4 lit. a)',
    'Jakie są nowe stawki podatku w niektórych przepisach?': 'Ile wyniesie podatek fundacji rodzinnej od świadczeń dla beneficjentów?',
    'W określonych przypadkach stawka podatku zostaje zmieniona z 15% na 19%.': '19% zamiast 15% (art. 2 pkt 4 lit. a).',
  },
  'DU/2026/1609': {
    'Beneficjenci, spadkobiercy oraz wykonawcy':
      'Beneficjenci programu „Czyste Powietrze” z wniosków złożonych od 15 lipca 2022 r. do 28 listopada 2024 r. (w niektórych przypadkach także wcześniej), ich spadkobiercy oraz wykonawcy',
    'Co mogę zrobić, jeśli nie wykonałem umowy przez wykonawcę i muszę oddać pieniądze?': 'Co mogę zrobić, jeśli umowy nie wykonano z winy wykonawcy, a ja muszę oddać pieniądze?',
  },
  'DU/2026/1618': {
    'Ustawa zmienia zasady finansowania programów polityki zdrowotnej oraz koszty świadczeń zdrowotnych dla osób bez ubezpieczenia.':
      'Ustawa zmienia zasady finansowania programów polityki zdrowotnej. Określa też, kto płaci za część świadczeń dla osób bez ubezpieczenia, związanych z chorobami zakaźnymi.',
    'Koszty świadczeń dla osób bez ubezpieczenia finansuje budżet państwa z części dysponenta ministra zdrowia':
      'Budżet państwa płaci za świadczenia dla osób bez ubezpieczenia, ale tylko za te związane z zadaniami z ustawy o zwalczaniu zakażeń i chorób zakaźnych (art. 2)',
    'Kto pokrywa koszty świadczeń zdrowotnych dla osób, które nie mają ubezpieczenia zdrowotnego?': 'Kto płaci za świadczenia związane z chorobami zakaźnymi, gdy ktoś nie ma ubezpieczenia?',
    'Koszty te są finansowane z budżetu państwa z części dysponenta ministra właściwego do spraw zdrowia.':
      'Budżet państwa. Dotyczy to tylko świadczeń związanych z zadaniami z ustawy o zwalczaniu zakażeń i chorób zakaźnych, a nie całego leczenia (art. 2).',
  },
  'DU/2026/1621': {
    'Na liście biegłych sądowych zamieszcza się imię i nazwisko, numer PESEL, adres, adres e-mail, numer telefonu, termin ustanowienia oraz informacje o specjalizacjach':
      'Na liście biegłych są m.in. imię i nazwisko, PESEL, dane kontaktowe i specjalizacje, ale PESEL-u nie widać publicznie, a dane kontaktowe tylko za zgodą biegłego (art. 1 pkt 2)',
    'Lista musi zawierać imię i nazwisko, numer PESEL, adres do korespondencji, adres e-mail, numer telefonu, termin ustanowienia oraz informacje o specjalizacjach.':
      'Imię i nazwisko, PESEL, adres do korespondencji, e-mail, telefon, termin ustanowienia i specjalizacje. Publicznie widać tylko imię i nazwisko, termin i specjalizacje, a dane kontaktowe za zgodą biegłego (art. 1 pkt 2).',
    'Minister Sprawiedliwości w porozumieniu z ministrem informatyzacji określa wymagania dla sądowych systemów teleinformatycznych':
      'Minister Sprawiedliwości w porozumieniu z ministrem do spraw informatyzacji może określić wymagania dla sądowych systemów teleinformatycznych (art. 1 pkt 3)',
  },
  'DU/2026/1680': {
    'Zmieniono wskaźniki przeliczeniowe kosztu odtworzenia 1 m2 powierzchni użytkowej budynków mieszkalnych':
      'Inaczej liczy się opłaty dzienne za miejsca dla studentów i doktorantów w budynkach powstałych z tym wsparciem (art. 1 pkt 4)',
  },
  'DU/2026/1703': {
    'Ustawa wprowadza zmiany w przepisach dotyczących promocji, reklamy oraz sprzedaży napojów alkoholowych, a także określa nowe wymogi dla opakowań i zasady sprzedaży na odległość.':
      'Ustawa zakazuje reklamy i promocji alkoholu, także piwa, wprowadza nocny zakaz sprzedaży na wynos i nowe wymogi dla opakowań oraz dopuszcza sprzedaż na odległość.',
    'Wprowadzono definicje wydarzeń enokulinarnych oraz piwa rzemieślniczego':
      'Zakaz reklamy i promocji alkoholu obejmie też piwo, z wyjątkami m.in. dla informacji o winie i piwie rzemieślniczym; reklama piwa na starych zasadach jest dozwolona najdłużej do 31 grudnia 2027 r. (art. 1 pkt 10, art. 6)',
    'Określono nowe wymogi dotyczące wyglądu i oznaczeń graficznych opakowań alkoholu':
      'Opakowania do 300 ml będą mogły być tylko szklane albo metalowe, a na wszystkich pojawią się oznaczenia o szkodliwości alkoholu (art. 1 pkt 9)',
  },
  'DU/2026/1739': {
    'Środki te stosuje się pod warunkiem, że sprawca prowadzi i przechowuje dokumentację w innym formacie':
      'Są dwa warunki: dokumentacja jest prowadzona w innym formacie, a czyn popełniono przed terminem z art. 3 akapit trzeci rozporządzenia UE 2023/564 (art. 1)',
    'Zmiana dotyczy wyłącznie sprawców czynów określonych w ustawie o środkach ochrony roślin w zakresie nieprowadzenia lub nieprzechowywania dokumentacji.': null,
    'Zmiana dotyczy sprawców popełniających czyn w zakresie nieprowadzenia lub nieprzechowywania dokumentacji.': null,
  },
  'DU/2026/1744': {
    'Akt zmienia wysokość procentową podwyższenia wynagrodzeń w ustawie Karta Nauczyciela oraz określa zasady podwyżek w 2027 roku.':
      'Ustawa podnosi średnie wynagrodzenie nauczyciela początkującego i określa, do kiedy ma nastąpić podwyżka w 2027 roku.',
    'Zmienia się wartość procentową w art. 30 ust. 3 pkt 1 z „120 %” na „122,7696 %”':
      'Średnie wynagrodzenie nauczyciela początkującego wyniesie 122,7696% kwoty bazowej zamiast 120% (art. 1)',
  },
  'DU/2026/1745': {
    'Ustawa wprowadza zmiany w przepisach dotyczących podatku od towarów i usług, w tym w zakresie faktur ustrukturyzowanych oraz terminów obowiązywania niektórych przepisów.':
      'Ustawa przesuwa kary za naruszenia obowiązków w KSeF na 1 stycznia 2028 r. i przedłuża do 30 czerwca 2030 r. odwrotne obciążenie VAT przy gazie, energii elektrycznej i uprawnieniach do emisji.',
    'Podatnicy i podmioty związane z systemem podatku od towarów i usług': 'Podatnicy VAT wystawiający faktury w KSeF oraz firmy handlujące gazem, energią elektryczną i uprawnieniami do emisji',
    'Zmieniono sposób przydzielania fakturom ustrukturyzowanym numeru identyfikującego w Krajowym Systemie e-Faktur':
      'Kary pieniężne za naruszenia obowiązków w KSeF zaczną obowiązywać 1 stycznia 2028 r., a nie w 2027 r. (art. 2 pkt 2)',
    'Zaktualizowano zakres przepisów odnoszących się do art. 106nda': null,
    'Przedłużono termin obowiązywania przepisów z art. 145e ust. 1':
      'Odwrotne obciążenie VAT przy gazie, energii elektrycznej i uprawnieniach do emisji przedłużono do 30 czerwca 2030 r. (art. 1 pkt 3)',
    'Skreślono wybrane wyrazy w przepisach dotyczących art. 106ni': null,
    'Wprowadzono nowe terminy wejścia w życie określonych przepisów': null,
    'Czego dotyczy zmiana w kwestii faktur ustrukturyzowanych?': 'Od kiedy grożą kary za naruszenia obowiązków w KSeF?',
    'Dotyczy ona przydzielania tym fakturom numeru identyfikującego w Krajowym Systemie e-Faktur.': 'Od 1 stycznia 2028 r. (art. 2 pkt 2).',
    'Do kiedy obowiązują przepisy z art. 145e ust. 1?': 'Do kiedy działa odwrotne obciążenie VAT przy gazie i energii?',
    'Obowiązują one do dnia 30 czerwca 2030 r.': 'Do 30 czerwca 2030 r. (art. 1 pkt 3).',
  },
  'DU/2026/1748': {
    'Akt dotyczy zmiany w załączniku do rozporządzenia w sprawie czasowego zawieszenia lub ograniczenia ruchu granicznego na określonych przejściach granicznych.':
      'Rozporządzenie zmienia zasady ruchu na drogowym przejściu granicznym Kuźnica Białostocka – Bruzgi na granicy z Białorusią.',
    'Zmiana brzmienia wiersza oznaczonego lp. 7 lit. b załącznika nr 2 dotyczącego granicy państwowej z Republiką Białorusi':
      'Zmieniono wpis o drogowym przejściu Kuźnica Białostocka – Bruzgi na granicy z Białorusią (§ 1)',
    'Zmiana dotyczy zapisu w załączniku nr 2 w lit. b wiersza oznaczonego lp. 7, który odnosi się do granicy państwowej z Republiką Białorusi.':
      'Drogowego przejścia granicznego Kuźnica Białostocka – Bruzgi na granicy z Białorusią (§ 1).',
  },
  'DU/2026/1749': { 'Narodowy Program Zdrowia': '' },
  'DU/2026/1762': {
    'Traci się prawo do zwolnienia w zakresie określonym w decyzji i należy zapłacić podatek należny w terminie określonym do wpłaty zaliczki za okres, w którym decyzja stała się ostateczna.':
      'Traci się prawo do zwolnienia w zakresie określonym w decyzji i trzeba zapłacić podatek w terminie wpłaty zaliczki za okres, w którym decyzja stała się ostateczna (art. 1 pkt 2).',
  },
};

/** Zdanie bez numeru przepisu i kropki na końcu: „Karta jest bezpłatna (art. 10).” → „Karta jest bezpłatna”. @param {string} t */
const bare = t => String(t || '').replace(/\s*\([^()]*(?:art\.|§)[^()]*\)\.?$/, '').replace(/\.$/, '');

/** Zdania sprawdzone ręcznie; używane po kontroli numerów przepisów. @template {{czego?:string, kogo?:string, zmiany?:string[], pytania?:{q:string,a:string}[]}} S @param {string} eli @param {S} s @returns {S} */
export function reviewSummary(eli, s) {
  if (!REVIEWED[eli]) return s;
  const by = new Map(Object.entries(REVIEWED[eli]).map(([from, to]) => [bare(from), to]));
  /** @param {string} t */
  const fix = t => (by.has(bare(t)) ? by.get(bare(t)) : t);
  return {
    ...s, czego: fix(s.czego) ?? s.czego, kogo: fix(s.kogo) ?? s.kogo,
    zmiany: (s.zmiany || []).map(fix).filter(Boolean),
    pytania: (s.pytania || []).map(p => ({ q: fix(p.q) ?? p.q, a: fix(p.a) })).filter(p => p.a),
  };
}

/** @param {string} eli @param {{zmiany?:string[], pytania?:{q:string,a:string}[]}} s */
export function fixSummary(eli, s) {
  const by = FIXES[eli] || {}, added = (s.zmiany || []).length < 3 ? ADDED[eli] || [] : [];
  return { ...s, zmiany: [...added, ...(s.zmiany || []).map(z => by[z] ?? z)], pytania: (s.pytania || []).map(p => ({ ...p, a: by[p.a] ?? p.a })) };
}
