// /jak-sprawdzamy – skąd są dane, co robi AI, co jest kontrolowane i jakie błędy już poprawiliśmy.
// Same poprawki są w api/_poprawki.js. Tutaj stoi ich lista dla czytelnika: tylko błędy, które zmieniały sens. Nowe dopisuje się na górze.

import { LANDING, SITE, actPath, esc, fetchRecent, fmtDate, page, send, signature } from './_lib.js';

const CORRECTIONS = [
  { date: '2026-12-31', about: 'Porównaliśmy z całym tekstem aktu wyjaśnienie długiej ustawy refundacyjnej, bo AI widziała tylko jej początek. To też robota modelu AI, a nie prawnika.', acts: [
    [1814, 'Refundacja leków', 'Brakowało daty: zasady dotyczące leków robionych w aptece zmieniają się dopiero 1 lipca 2027 r. Dodane, że niższa jest dopłata pacjenta.'],
  ].map(([pos, name, text]) => ({ year: 2026, pos, name, text })) },
  { date: '2026-12-30', about: 'Sprawdziliśmy sześć najnowszych ustaw. Trzy wyjaśnienia były mylące. To też robota modelu AI, a nie prawnika.', acts: [
    [1799, 'Poszukiwanie zabytków', 'Brakowało najważniejszego: nowe zasady przesunięto o rok, na 1 stycznia 2028 r. Nagroda pieniężna nie należy się za znalezisko z wykrywacza.'],
    [1790, 'Raportowanie ESG', 'Odwrócony sens. Ustawa nie wprowadza obowiązku raportowania, tylko mocno ogranicza liczbę firm, które go mają.'],
    [1801, 'Pranie pieniędzy', 'Usunięte zdanie o zniesieniu obowiązku zgłaszania danych do rejestru, bo takiej zmiany nie ma. Dodane daty wejścia w życie.'],
  ].map(([pos, name, text]) => ({ year: 2026, pos, name, text })) },
  { date: '2026-12-29', about: 'Sprawdziliśmy pozostałe wyjaśnienia z tekstem aktów, a te o ustawach zmieniających także z dotychczasowymi przepisami. Najczęstszy błąd: coś, co obowiązywało już wcześniej, było opisane jako nowość. To też robota modelu AI, a nie prawnika. Najważniejsze poprawki:', acts: [
    [1545, 'Pożyczki dla powodzian', 'Wyjaśnienie myliło podatników z pożyczkodawcami. Zwolnienie z podatku dotyczy tych, którym umorzono pożyczkę.'],
    [1538, 'Deklaracje od wydobycia kopalin', 'Błędna data. Rozporządzenie obowiązuje od lipca 2021 r., a od 1 stycznia 2026 r. tylko jego zmiana.'],
    [1669, 'Tajemnica bankowa', 'Odwrócony sens. Ustawa zawęża dane, które bank przekazuje skarbówce na samo żądanie, a nie je rozszerza.'],
    [1680, 'Wsparcie mieszkalnictwa', 'Organizacje pozarządowe nie zyskują prawa do wsparcia. Dochodzi im dodatkowy warunek.'],
    [1518, 'Reklama aptek', 'Brakowało najważniejszego: reklama aptek była dotąd całkowicie zakazana, a teraz jest dozwolona z ograniczeniami.'],
    [1440, 'Kodeks spółek handlowych', 'Zawiadomienia e-mailem nie są nowością. Nowe jest to, że zgoda i pełnomocnictwo nie muszą być na piśmie.'],
    [1600, 'Kodeks postępowania karnego', 'Adresy i telefony świadków były chronione już wcześniej. Dochodzi PESEL i dane dokumentu tożsamości.'],
    [1604, 'Poręczenia Skarbu Państwa', 'Opłata i progi kwotowe istniały już wcześniej. Nowe jest to, że poręczeń w imieniu państwa nie udziela już Bank Gospodarstwa Krajowego.'],
    [1656, 'Rejestr PESEL', 'Banki mają dostęp do danych o dowodach już dziś. Nowi są ubezpieczyciele.'],
    [1762, 'CIT portów morskich', 'Zwolnienie z podatku istniało już wcześniej. Ustawa zmienia jego zasady.'],
    [1775, 'Najem na doby', 'Brakowało daty: wspólnoty i spółdzielnie zakażą takiego najmu dopiero od 1 stycznia 2028 r.'],
    [1556, 'Asystencja osobista', 'Brakowało, że system do składania wniosków ruszy dopiero po roku od ogłoszenia ustawy.'],
  ].map(([pos, name, text]) => ({ year: 2026, pos, name, text })) },
  { date: '2026-12-26', about: 'Nowsze wersje kilku wyjaśnień okazały się słabsze od wcześniej poprawionych, więc wróciły tamte. Przy okazji poprawiliśmy dwa. To też robota modelu AI, a nie prawnika.', acts: [
    [1591, 'Sieć szpitali', 'Wyjaśnienie podawało, że termin się nie zmienia. Zmienia się: wykaz szpitali przedłużono z 30 czerwca 2027 r. na 30 czerwca 2029 r.'],
    [1592, 'Kodeks karny wykonawczy', 'Brakowało, co było wcześniej. Dotąd do odbycia mogło zostać najwyżej 6 miesięcy kary, a teraz rok i 6 miesięcy.'],
  ].map(([pos, name, text]) => ({ year: 2026, pos, name, text })) },
  { date: '2026-12-25', about: 'Porównaliśmy z tekstem aktów ponad 50 gotowych wyjaśnień i w 24 poprawiliśmy zdania błędne, mylące albo zbyt ogólne. Zrobił to dokładniejszy model AI, a nie prawnik. Najważniejsze poprawki:', acts: [
    [1541, 'PIT i CIT', 'Wyjaśnienie nie mówiło, że znika ulga na internet i ulga na ekspansję.'],
    [1703, 'Wychowanie w trzeźwości', 'Brakowało zakazu reklamy alkoholu, także piwa. Nocny zakaz sprzedaży dotyczy zakupów na wynos, a tego też nie było.'],
    [1745, 'VAT', 'Brakowało najważniejszego: kary za naruszenia w KSeF przesunięto na 1 stycznia 2028 r.'],
    [1592, 'Kodeks karny wykonawczy', 'Odwrócony warunek. Do odbycia może zostać najwyżej rok i 6 miesięcy kary, a nie więcej niż rok i 6 miesięcy.'],
    [1728, 'Prawo oświatowe', 'Pomylona strona daty. Wyjątek dotyczy kwalifikacji włączonych na wniosek złożony po 31 grudnia 2026 r., a nie do tego dnia.'],
    [1733, 'Karta Rodziny Mundurowej', 'Zwolnienie z podatku dochodowego opisano jako zwolnienie z opłaty.'],
    [1608, 'Kodeks postępowania cywilnego', 'Sąd uchyli decyzję organu rentowego tylko przy rażącym naruszeniu przepisów, a nie przy każdym.'],
    [1747, 'Ustawa okołobudżetowa', '6299,84 zł to kwota, od której liczy się maksymalne wynagrodzenie, a nie samo wynagrodzenie.'],
    [1621, 'Ustrój sądów powszechnych', 'Mogło się wydawać, że PESEL biegłego sądowego będzie publiczny. Nie będzie.'],
    [1522, 'Produkcja audiowizualna', 'Wsparcie do 90% kosztów dotyczy tylko tak zwanych trudnych utworów, a nie wszystkich.'],
  ].map(([pos, name, text]) => ({ year: 2026, pos, name, text })) },
];

/** Dzień i godzina w Polsce: „25 grudnia 2026 o 19:50” */
const moment = date => {
  const part = options => new Intl.DateTimeFormat('pl-PL', { ...options, timeZone: 'Europe/Warsaw' }).format(date);
  return `${part({ day: 'numeric', month: 'long', year: 'numeric' })} o ${part({ hour: '2-digit', minute: '2-digit' })}`;
};

/** /stan.json – kiedy ostatnio pobraliśmy dane z API Sejmu. Stopka pokazuje z tego godzinę. */
export async function stateHandler(res) {
  const [latest] = await fetchRecent(30);
  return send(res, 200, JSON.stringify({ updated: new Date().toISOString(), latest: latest?.ELI }), 'application/json', 1800, { 'Access-Control-Allow-Origin': '*' });
}

export async function checksHandler(res) {
  const latest = await fetchRecent(30).then(l => l[0], e => { console.error(e); return null; });
  const body = `
<h1>Jak sprawdzamy</h1>
<p class="lead">Skąd są dane, co pisze AI, co kontroluje program i jakie błędy już poprawiliśmy.</p>
<section class="box"><h2>Dane</h2>
<p>Tytuły, daty i teksty aktów pochodzą z oficjalnego API Sejmu. Nikt ich nie przepisuje ręcznie, a daty ogłoszenia i wejścia w życie nigdy nie pochodzą od AI.</p>
<p>Daty program porównuje z samym aktem: ogłoszenie z nagłówkiem Dziennika Ustaw, a wejście w życie z ostatnim przepisem. 31 grudnia 2026 sprawdził tak wszystkie 3716 aktów z lat 2025–2026. W ISAP błędnych było 30 dat ogłoszenia, a 17 dat wejścia w życie było błędnych albo ich brakowało. Pokazujemy te z aktu, z dopiskiem. Części dat nie da się odczytać automatycznie i wtedy zostaje ta z ISAP.</p>
<p>Gdy niektóre przepisy zaczynają działać w innym dniu niż cały akt, kalendarz pokazuje je osobno. Termin musi się zgadzać z tekstem aktu albo z późniejszą ustawą, która go zmieniła. Terminów ogłaszanych w komunikatach w kalendarzu nie ma.</p>
${latest ? `<dl class="facts" style="margin-top:20px">
<div class="fact"><dt>Ostatnio pobrane</dt><dd>${moment(new Date())}</dd></div>
<div class="fact"><dt>Najnowszy akt</dt><dd><a href="${actPath(latest)}">${esc(signature(latest))}</a>${latest.promulgation ? `, ogłoszony ${fmtDate(latest.promulgation)}` : ''}</dd></div>
</dl>` : ''}</section>
<section class="box"><h2>Wyjaśnienia AI</h2>
<p>Każde jest podpisane jako napisane przez AI. Zanim je zobaczysz:</p>
<ol class="kroki">
<li>Model dostaje cały tekst aktu, a jeśli jest bardzo długi, jego początek. Od 25 grudnia 2026 przy ustawie zmieniającej dostaje też stare brzmienie przepisów.</li>
<li>Program szuka w tekście aktu każdej kwoty i każdego numeru przepisu. To, czego tam nie ma, poprawia albo usuwa.</li>
<li>AI jeszcze raz porównuje gotowe zdania z aktem i usuwa podejrzane.</li>
</ol>
<p>To nie wyłapie wszystkiego. Wyjaśnień nie sprawdza prawnik, dlatego przy zmianach jest numer przepisu, a obok link do oficjalnego tekstu.</p></section>
<section class="box"><h2>Stare i nowe brzmienie</h2>
<p>Porównania przepisów powstają bez AI. Na 841 sprawdzonych zmianach wynik w 97% był identyczny z wersją Kancelarii Sejmu. Gdy program nie jest pewien, pokazuje treść zmiany, zamiast zgadywać.</p></section>
<section class="box"><h2>Poprawione błędy</h2>
${CORRECTIONS.map(c => `<h3 class="kiedy">${fmtDate(c.date)}</h3>
<p>${c.about}</p>
<ul class="zmiany" style="margin-top:16px">${c.acts.map(a => `<li><span><a href="${actPath(a)}">${esc(a.name)}</a><br>${esc(a.text)}</span></li>`).join('')}</ul>`).join('')}</section>
<section class="box"><h2>Widzisz błąd?</h2>
<p>Napisz, w którym akcie i co jest nie tak: <span class="mail">kontakt [at] zmiennikprawny.pl</span>. Przy każdym wyjaśnieniu jest też link „Zgłoś błąd”.</p></section>`;

  return send(res, 200, page({
    title: 'Jak sprawdzamy dane i wyjaśnienia AI – ZmiennikPrawny',
    description: 'Skąd ZmiennikPrawny ma dane, jak kontroluje wyjaśnienia AI i jakie błędy już poprawił. Lista poprawek z linkami do aktów.',
    path: '/jak-sprawdzamy',
    body,
    css: '.kroki{list-style:decimal;margin-top:12px;padding-left:22px}.kroki li{margin-top:8px;padding-left:4px}.kroki li::marker{color:var(--muted)}.box p+p,.kroki+p{margin-top:12px}.kiedy{font-size:17px;font-weight:600}.kiedy+p{margin-top:4px}',
    jsonLd: [{ '@context': 'https://schema.org', '@type': 'WebPage', name: 'Jak sprawdzamy', url: `${SITE}/jak-sprawdzamy`, inLanguage: 'pl', publisher: { '@type': 'Organization', name: 'ZmiennikPrawny', url: `${LANDING}/` } }],
  }), 'text/html', 600);
}
