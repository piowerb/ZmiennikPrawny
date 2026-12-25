<div align="center">
  <img src="src/imports/squircle_zmiennikprawny.png" width="160" alt="Logo ZmiennikPrawny" />
  <h1>ZmiennikPrawny</h1>
  <p>Nowe ustawy, rozporządzenia i obwieszczenia z Dziennika Ustaw RP w jednym miejscu.</p>

  <p>
    <img alt="React 18" src="https://img.shields.io/badge/React-18-61DAFB?style=flat-square&logo=react&logoColor=black" />
    <img alt="TypeScript" src="https://img.shields.io/badge/TypeScript-3178C6?style=flat-square&logo=typescript&logoColor=white" />
    <img alt="JavaScript (Node.js)" src="https://img.shields.io/badge/JavaScript-Node.js-F7DF1E?style=flat-square&logo=javascript&logoColor=black" />
    <img alt="Tailwind CSS v4" src="https://img.shields.io/badge/Tailwind_CSS-v4-38BDF8?style=flat-square&logo=tailwindcss&logoColor=white" />
    <img alt="Vite" src="https://img.shields.io/badge/Vite-6-646CFF?style=flat-square&logo=vite&logoColor=white" />
    <img alt="Vercel" src="https://img.shields.io/badge/Vercel-000000?style=flat-square&logo=vercel&logoColor=white" />
    <img alt="Cloudflare Workers AI" src="https://img.shields.io/badge/Cloudflare_Workers_AI-F38020?style=flat-square&logo=cloudflare&logoColor=white" />
    <br />
    <img alt="Dane: API Sejmu RP" src="https://img.shields.io/badge/dane-API_Sejmu_RP-005130?style=flat-square" />
    <a href="https://github.com/piowerb/ZmiennikPrawny/actions/workflows/testy.yml"><img alt="Testy" src="https://img.shields.io/github/actions/workflow/status/piowerb/ZmiennikPrawny/testy.yml?branch=main&style=flat-square&label=testy" /></a>
    <img alt="Ostatnia zmiana" src="https://img.shields.io/github/last-commit/piowerb/ZmiennikPrawny?style=flat-square&label=ostatnia%20zmiana" />
  </p>

  <p>
    <a href="https://app.zmiennikprawny.pl/"><img alt="Otwórz aplikację" src="https://img.shields.io/badge/Otwórz_aplikację-005130?style=for-the-badge" /></a>
    &nbsp;
    <a href="https://zmiennikprawny.pl"><img alt="Strona projektu" src="https://img.shields.io/badge/zmiennikprawny.pl-ffffff?style=for-the-badge&labelColor=ffffff&color=e6f4ed" /></a>
  </p>

  <img src="docs/screenshot-mobile-list.png" width="23%" alt="ZmiennikPrawny na telefonie – lista nowych aktów" />
  &nbsp;
  <img src="docs/screenshot-mobile-watch.png" width="23%" alt="ZmiennikPrawny na telefonie – obserwowane tematy i powiadomienia push" />
  &nbsp;
  <img src="docs/screenshot-mobile-ai.png" width="23%" alt="ZmiennikPrawny na telefonie – wyjaśnienie aktu przez AI i najczęstsze pytania" />
  &nbsp;
  <img src="docs/screenshot-mobile-projects.png" width="23%" alt="ZmiennikPrawny na telefonie – projekty ustaw" />

  <br><br>
  <img src="docs/screenshot-porownanie.png" width="96%" alt="Porównanie przepisów: po lewej tekst obowiązujący teraz, po prawej tekst po zmianie, z zaznaczonymi różnicami" />
</div>

<p align="center"><a href="README.en.md">🇬🇧 English version</a></p>

---

**ZmiennikPrawny** – polska aplikacja internetowa z kategorii LegalTech, służąca do śledzenia nowych aktów prawnych ogłaszanych w Dzienniku Ustaw Rzeczypospolitej Polskiej. Pokazuje ustawy, rozporządzenia i obwieszczenia w formie przejrzystej listy, razem z datą wejścia w życie, organem wydającym i tematami. Akty z ostatnich 90 dni i te, które dopiero wejdą w życie, można też wyjaśnić prostym językiem dzięki AI, a osobna zakładka pokazuje projekty ustaw, które dopiero przechodzą przez Sejm, Senat i trafiają do Prezydenta. Działa w przeglądarce i jako aplikacja progresywna (PWA) na telefonie. Korzysta z publicznego API Sejmu RP. Projekt jest rozwijany od 2025 roku przez Piotra Werbowego ([@piowerb](https://github.com/piowerb)).

| Informacja | Szczegóły |
|---|---|
| **Typ** | aplikacja internetowa (PWA), LegalTech |
| **Autor** | Piotr Werbowy ([@piowerb](https://github.com/piowerb)) |
| **Kontakt** | [adres e-mail na stronie zmiennikprawny.pl](https://zmiennikprawny.pl/#kontakt) |
| **Początek prac** | wrzesień 2025 |
| **Pierwsze publiczne wydanie** | listopad 2025 (Beta) |
| **Aktualna wersja** | v1.5 (grudzień 2026) |
| **Język interfejsu** | polski |
| **Platformy** | przeglądarka, Android, iOS (jako PWA) |
| **Technologie** | React, TypeScript, Tailwind CSS, Vite, JavaScript (Node.js na Vercel), Cloudflare Workers i Workers AI |
| **Źródło danych** | API Sejmu RP (ELI i proces legislacyjny) |
| **Licencja** | wszelkie prawa zastrzeżone |
| **Dokumenty** | [Regulamin](https://zmiennikprawny.pl/regulamin) · [Polityka prywatności](https://zmiennikprawny.pl/prywatnosc) |
| **Strona** | [zmiennikprawny.pl](https://zmiennikprawny.pl) |

## Spis treści

- [O projekcie](#o-projekcie)
- [Aspekty prawne projektu](#aspekty-prawne-projektu)
- [Historia projektu](#historia-projektu)
- [Funkcje](#funkcje)
- [System projektowy](#system-projektowy)
- [Technologie](#technologie)
- [Uruchomienie lokalne](#uruchomienie-lokalne)
- [Testy](#testy)
- [Struktura projektu](#struktura-projektu)
- [Źródło danych (API Sejmu RP)](#źródło-danych-api-sejmu-rp)
- [ZmiennikPrawny AI](#zmiennikprawny-ai)
- [Projekty ustaw](#projekty-ustaw)
- [Kalendarz i akty z długim vacatio legis](#kalendarz-i-akty-z-długim-vacatio-legis)
- [Powiadomienia](#powiadomienia)
- [Strony aktów, RSS i widżet](#strony-aktów-rss-i-widżet)
- [Nauka do egzaminu](#nauka-do-egzaminu)
- [iPhone i PWA](#iphone-i-pwa)
- [Licencja i prawa autorskie](#licencja-i-prawa-autorskie)

## O projekcie

### Dlaczego powstał

Dziennik Ustaw jest urzędowym publikatorem, w którym ogłasza się ustawy, rozporządzenia i inne akty prawne. W samym 2026 roku do listopada opublikowano w nim ponad 1500 pozycji, czyli średnio kilka nowych aktów każdego dnia roboczego. Oficjalne serwisy, takie jak ISAP, są przede wszystkim bazami do wyszukiwania konkretnych dokumentów. Trudno w nich szybko sprawdzić, co nowego się ukazało, kiedy zacznie obowiązywać i czego dotyczy, zwłaszcza na telefonie.

ZmiennikPrawny powstał, żeby to uprościć: jedna lista nowych aktów, czytelna na telefonie, bez zakładania konta, a do tego krótkie wyjaśnienie każdego aktu prostym językiem.

### Jak działa

Przy każdym uruchomieniu aplikacja pobiera z API Sejmu RP akty opublikowane w Dzienniku Ustaw w ciągu ostatnich 30 dni. Każdy akt jest przypisywany do kategorii (ustawa, rozporządzenie, obwieszczenie), a jego słowa kluczowe stają się tematami, które można kliknąć albo obserwować. Zakładka „Wkrótce” zbiera akty wchodzące w życie w ciągu 14 dni – także te opublikowane wiele miesięcy wcześniej, z długim vacatio legis. W szczegółach aktu można poprosić AI o wyjaśnienie: czego dotyczy, kogo dotyczy, co zmienia i jakie są odpowiedzi na najczęstsze pytania – zawsze z odnośnikiem do przepisu. Zakładka „Projekty” pokazuje, co dopiero nadchodzi: projekty ustaw w Sejmie, w Senacie i u Prezydenta, z oficjalnym opisem Kancelarii Sejmu i przebiegiem prac. Obserwowane tematy i ustawienia są zapisywane wyłącznie w przeglądarce użytkownika – aplikacja nie ma kont ani ciasteczek, a liczy tylko anonimowe statystyki odwiedzin (Cloudflare Web Analytics, bez ciasteczek i bez identyfikowania użytkownika). Szczegóły opisuje [polityka prywatności](https://zmiennikprawny.pl/prywatnosc).

### Dla kogo

- **Studenci prawa i aplikanci** – szybki przegląd tego, co zmienia się w prawie
- **Prawnicy i kancelarie** – kontrola nowych aktów w obszarach, którymi się zajmują
- **Przedsiębiorcy i księgowi** – śledzenie zmian w podatkach, prawie pracy i opłatach
- **Każdy obywatel** – sprawdzenie prostym językiem, jakie nowe przepisy właśnie wchodzą w życie

## Aspekty prawne projektu

ZmiennikPrawny to nie tylko kod. Autor jest studentem prawa i zagadnienia prawne produktu – te same, z którymi na co dzień mierzą się firmy technologiczne – przygotował samodzielnie:

- **Ochrona danych osobowych (privacy by design)** – aplikacja od początku zaprojektowana tak, żeby nie zbierać danych: bez kont, e-maili i ciasteczek. Ustawienia zostają w przeglądarce, a przy powiadomieniach na serwer trafia tylko adres subskrypcji i lista tematów, usuwane po wyłączeniu powiadomień. Statystyki odwiedzin są anonimowe. Całość opisuje [polityka prywatności](https://zmiennikprawny.pl/prywatnosc).
- **Regulamin usługi świadczonej drogą elektroniczną** – [regulamin](https://zmiennikprawny.pl/regulamin) z datą wejścia w życie; każda zmiana jest publikowana co najmniej 7 dni wcześniej, zgodnie z postanowieniami końcowymi regulaminu.
- **Prawa autorskie i licencje** – kod i projekt aplikacji są zastrzeżone, biblioteki open source działają na swoich licencjach (MIT, ISC), a materiały na licencji CC BY-SA są oznaczone zgodnie z jej warunkami. Akty normatywne nie są przedmiotem prawa autorskiego (art. 4 ustawy o prawie autorskim i prawach pokrewnych), więc mogą być swobodnie pokazywane.
- **Dane publiczne** – akty i projekty ustaw pochodzą z otwartego API Sejmu RP, a przy każdym akcie jest link do oficjalnego tekstu, bo wiążący jest wyłącznie Dziennik Ustaw.
- **Odpowiedzialne korzystanie z AI** – model dostaje tylko publiczny tekst aktu, bez danych użytkownika. Każda zmiana ma odnośnik do przepisu, daty pochodzą z oficjalnych danych, a nie od AI, a przy każdym wyjaśnieniu jest zastrzeżenie, że nie jest to porada prawna.

## Historia projektu

| Data | Wersja | Co się zmieniło |
|---|---|---|
| przed wrześniem 2025 | Prototyp | Aplikacja na macOS w Pythonie, odświeżała dane co ok. 10 minut |
| wrzesień 2025 | Alfa | Początek prac, wewnętrzne testy i fundamenty aplikacji |
| listopad 2025 | Beta | Pierwsza publiczna wersja, pierwsze opinie użytkowników |
| maj 2026 | v1.0 | Pierwsza wersja stabilna: dopracowany interfejs i UX |
| czerwiec–wrzesień 2026 | v1.1 | Wersja wewnętrzna, niewydana publicznie |
| październik 2026 | v1.2 | Aktualizacja: zakładki „Wkrótce” i „Obserwowane”, grupowanie po dniach, linki do aktów, klikalne tematy i organy, ikonki tematów, tryb ciemny, data wejścia w życie i organ wydający z ISAP, naprawa wyszukiwarki, pełne PWA, ok. 4× mniej pobieranych danych |
| listopad 2026 | v1.3 | Wyjaśnienia AI (beta) z odnośnikami do przepisów i przyciskami „Zapytaj ChatGPT / Google AI”, zakładka „Projekty” z projektami ustaw w Sejmie, Senacie i u Prezydenta, własny backend na Cloudflare Workers, domena app.zmiennikprawny.pl, anonimowe statystyki i poprawki dostępności |
| grudzień 2026 | v1.4–v1.5 | Stare i nowe brzmienie przepisów obok siebie, historia zmian 37 ustaw i obserwowanie całej ustawy. Powiadomienia push i podsumowanie tygodnia, najczęstsze pytania do aktu, skróty kodeksów w wyszukiwarce (KC, KPC, KSH…), „Dodaj do kalendarza” i gotowe zestawy tematów. Publiczne strony aktów, projektów ustaw i 450 pytań egzaminacyjnych dla wyszukiwarek, RSS i widżet dla innych stron, listy aktów wchodzących w życie danego dnia i wyszukiwanie prosto ze strony głównej |

## Funkcje

- **Najnowsze akty** – ustawy, rozporządzenia i obwieszczenia z ostatnich 30 dni, pogrupowane według dnia publikacji
- **Wyszukiwarka** – szuka w tytule, sygnaturze, organie i tematach; trafione frazy są podświetlone. Gdy w ostatnich 30 dniach nic nie pasuje albo trzeba sięgnąć dalej, przeszukuje cały Dziennik Ustaw (po tytule albo sygnaturze, np. „2024 poz. 1061”) i pokazuje status aktu, np. „uchylony”; aktualny tekst jednolity szukanej ustawy jest na pierwszym miejscu. Rozumie popularne skróty: „ksh” znajdzie „Kodeks spółek handlowych”, podobnie KC, KPC, KK, KPK, KP, KPA, KRO, PIT, CIT, VAT, RODO i inne
- **Filtry** – Wszystkie / Ustawy / Rozporządzenia / Obwieszczenia
- **Czytelna lista** – numer pozycji, skrócony tytuł, rodzaj i data, od której akt obowiązuje; pełny tytuł jest na stronie aktu
- **Kalendarz** – akty, które zaczną obowiązywać w ciągu 14 dni, z odliczaniem dni – także opublikowane dawno, np. nowelizacja ogłoszona w lutym, a obowiązująca od lutego następnego roku
- **Obserwowane tematy** – własna lista słów (zapisana w przeglądarce, bez konta) z oznaczeniem nowych aktów od ostatniej wizyty; temat można też dodać przyciskiem „Obserwuj” przy akcie (okno wyboru, potwierdzenie i „Cofnij”) albo na publicznej stronie tematu; gotowe zestawy jednym kliknięciem: Przedsiębiorca, Pracownik, Najemca i właściciel, Kierowca, Rodzic, Pacjent
- **Ustawa na górze wyników** – po wpisaniu „KSH” albo „ustawa o VAT” nad listą nowelizacji jest sama ustawa: najbliższa zmiana, aktualny tekst i historia
- **Stare i nowe brzmienie obok siebie** – `/ustawa/pit/porownanie` czyta oznaczenia zmian z tekstu ujednoliconego Kancelarii Sejmu (PDF) i pokazuje różnice słowo po słowie, z dniem wejścia w życie. Zmiany, których Kancelaria jeszcze nie naniosła, nakłada sam na podstawie treści aktu; w teście na 841 zmianach 97% wyników było identycznych z jej wersją, a poleceń, których nie da się wykonać na pewno, nie zgaduje, tylko je cytuje
- **Obserwowanie ustawy** – przy 37 najważniejszych ustawach „Obserwuj tę ustawę” łapie każdą jej zmianę po numerze z odnośników ISAP, także gdy zmienia ją ustawa o zupełnie innym tytule
- **Powiadomienia** – po włączeniu telefon albo komputer daje znać, gdy w Dzienniku Ustaw pojawi się akt z obserwowanego tematu; kliknięcie otwiera ten akt. Dla chętnych także podsumowanie tygodnia w poniedziałek rano
- **Dodaj do kalendarza** – plik `.ics` z datą wejścia aktu w życie i przypomnieniem dzień wcześniej (Kalendarz Google, Apple, Outlook)
- **Krótsza lista** – pod każdą ustawą jest zdanie, co zmienia, a teksty jednolite są zwinięte pod danym dniem
- **Jak sprawdzamy** – `/jak-sprawdzamy`: skąd są dane, jak kontrolowane są wyjaśnienia AI i lista poprawionych błędów; w stopce godzina ostatniego pobrania danych
- **Publiczne strony aktów** – każdy akt ma własną stronę z datami, organem, tematami, aktami zmienionymi i gotowym wyjaśnieniem AI; do tego archiwum miesięcy i strony tematów
- **Strony ustaw** – 37 najważniejszych ustaw (`/ustawy`), każda z najbliższą zmianą, wykresem zmian od początku obowiązywania, listą ostatnich i przyszłych nowelizacji oraz aktualnym tekstem
- **Kalendarz wejść w życie** – kalendarz do subskrypcji w Google, Apple albo Outlooku, sam się aktualizuje; filtr tematu i rodzaju aktu
- **Lista na dany dzień** – np. `/kalendarz/2027-01-01`: wszystkie ustawy i rozporządzenia, które tego dnia wchodzą w życie
- **Monitor vacatio legis** – co miesiąc: ile ustaw i rozporządzeń weszło w życie szybciej niż po standardowych 14 dniach od ogłoszenia, lista takich aktów, organy i dane CSV
- **RSS i widżet** – kanały RSS według tematu i rodzaju aktu oraz widżet „Nowe przepisy” do wklejenia na stronę kancelarii, biura rachunkowego czy koła naukowego
- **Klikalne tematy i organy** – jedno kliknięcie pokazuje wszystkie akty z danym tematem albo od danego organu
- **Wyjaśnienia AI** – w szczegółach aktu jedno kliknięcie daje streszczenie prostym językiem: czego dotyczy, kogo dotyczy, najważniejsze zmiany i odpowiedzi na najczęstsze pytania, każda z przepisem; daty zawsze z ISAP, nie z AI. Dla aktów z ostatnich 90 dni i tych, które dopiero wejdą w życie; pod wyjaśnieniem link „Zgłoś błąd w wyjaśnieniu” (e-mail z gotowym tematem)
- **Projekty ustaw** – co dopiero nadchodzi: projekty pogrupowane według etapu (podpisane, u Prezydenta, w Senacie, w Sejmie, weto, Trybunał Konstytucyjny), z oznaczeniem wnioskodawcy, trybu pilnego i wdrażania prawa UE
- **Szczegóły projektu** – opis Kancelarii Sejmu, pełny przebieg prac z datami i decyzjami, linki do sejm.gov.pl i do prac rządu w RCL, własny adres (np. `/#/projekt/10/3400`)
- **Pytania do aktu i projektu** – linki do ChatGPT i Google AI (tryb AI w wyszukiwarce Google, oparty na Gemini) otwierają rozmowę z gotowym pytaniem o konkretny akt albo projekt
- **Wejście w życie etapami** – gdy część przepisów obowiązuje od innego dnia niż reszta aktu, aplikacja pokazuje wszystkie terminy z numerami przepisów, a plik `.ics` zawiera je jako osobne wydarzenia; terminy pochodzą z uwag ISAP
- **Szczegóły aktu** – sygnatura, data publikacji i wejścia w życie, organ, tematy, link do PDF i do strony w ISAP, kopiowanie sygnatury i linku
- **Linki do aktów** – każdy akt ma własny adres (np. `/#/DU/2026/1539`), działa przycisk „wstecz”; własne adresy mają też zakładki `/#/obserwowane` i `/#/projekty`, dodanie tematu `/#/obserwuj/podatki` oraz wyniki wyszukiwania `/#/szukaj/fraza` (z wyszukiwarki na stronie głównej)
- **Egzamin na aplikację** – 450 oficjalnych pytań z egzaminów wstępnych na aplikację adwokacką i radcowską z lat 2024–2026: szybka seria 20 pytań, egzamin próbny (150 pytań, 150 minut, próg 100 punktów) i powtórka błędnych odpowiedzi; przy każdym pytaniu poprawna odpowiedź i podstawa prawna, postępy zapisane w przeglądarce. Wejście: „Egzamin” w menu
- **Ten sam wygląd co strona główna** – jeden system projektowy (opis niżej), na telefonie dolny pasek jak w aplikacjach na iPhone'a; ekran przewija się tylko w pionie, bez przesuwania na boki i powiększania palcami
- **Data na pierwszym planie** – ekran aktu zaczyna się zieloną tablicą z datą wejścia w życie i etapami, a „Kalendarz” wykresem najbliższych 14 dni, w którym jeden kwadrat to jeden akt
- **PWA** – instalacja na ekranie głównym telefonu albo na komputerze (na komputerze przycisk w „Tematach”: w Chrome i Edge otwiera okno instalacji, w Safari pokazuje obrazkową instrukcję), dopasowanie do notcha i Dynamic Island

## System projektowy

Strona, aplikacja i publiczne strony aktów mają jeden wygląd. Reguły są w `src/styles/index.css` (aplikacja), `api/_lib.js` (publiczne strony aktów) i `styl.css` w repozytorium [zmiennikprawny.pl](https://github.com/piowerb/zmiennikprawny.pl).

| Element | Zasada |
|---|---|
| Kolor | biel, atrament `#14211b`, jedna szarość `#55635b`, jedna linia `#dfe5e1`, jedna zieleń `#005130`; czerwień tylko dla błędu i weta |
| Zielona powierzchnia | zawsze mówi, kiedy coś wchodzi w życie; nie służy do ozdoby |
| Pismo | na urządzeniach Apple systemowe (San Francisco), wszędzie indziej Hanken Grotesk; tekst 17 px, podpisy 15 px, tytuły 21–72 px |
| Odstępy | wielokrotności 4 px, treść najwyżej 1160 px szerokości |
| Listy | linie i typografia zamiast kart i cieni; dzień po lewej, akty po prawej |
| Zaokrąglenia | 10 px na tym, co można kliknąć, 16 px na tablicy z datą |
| Ruch | 0,18–0,28 s, tylko w odpowiedzi na działanie; wyłącza się przy ustawieniu „ogranicz ruch” |
| Dostępność | kontrast co najmniej 4,5:1, widoczny fokus, przyciski główne co najmniej 44 px, obsługa klawiaturą |

## Technologie

| Warstwa | Rozwiązanie |
|---|---|
| Interfejs | React 18 + TypeScript |
| Style | Tailwind CSS v4 |
| Budowanie | Vite 6 |
| Ikony | Lucide React |
| Dane | API Sejmu RP (ELI i proces legislacyjny) |
| AI | Cloudflare Workers AI (Gemma 4 26B, zapasowo GLM-4.7 Flash; gdy Cloudflare wycofa oba, Worker sam wybiera następcę) + Workers KV |
| Backend | Cloudflare Worker: wyjaśnienia AI, projekty ustaw, nadchodzące akty i powiadomienia, harmonogram (Cron Trigger) co 15 minut |
| Powiadomienia | Web Push (VAPID, podpis przez Web Crypto) i service worker, bez zewnętrznych usług |
| Statystyki | Cloudflare Web Analytics (bez ciasteczek) |
| Kontrola działania | osobny Cloudflare Worker (`worker/zp-kontrola.js`): codziennie sprawdza stronę, aplikację, świeżość danych, wyjaśnienia AI i ważność domeny, a e-mail wysyła tylko przy awarii. Te same sprawdzenia uruchamia GitHub Actions po zmianach w kodzie |
| Strony aktów | Funkcje serwerowe Vercel (Node.js): HTML generowany na serwerze, dane strukturalne schema.org `Legislation`, mapa witryny, RSS, pliki `.ics`, widżet; pamięć podręczna CDN |
| Hosting | Vercel (aplikacja i strony aktów), Cloudflare Workers (backend) |

## Uruchomienie lokalne

Wymagania: **Node.js 22+**.

```bash
git clone https://github.com/piowerb/ZmiennikPrawny.git
cd ZmiennikPrawny
npm ci
npm run dev
```

Aplikacja będzie dostępna pod adresem `http://localhost:5173`.

Wersja produkcyjna:

```bash
npm run typy   # sprawdza typy
npm test       # testy
npm run build
```

Zbudowane pliki trafią do folderu `dist/`.

## Testy

`npm test` uruchamia testy wbudowane w Node.js, a GitHub robi to przy każdej zmianie. Oczekiwane wyniki są zapisane ręcznie, według zasad techniki prawodawczej, a nie skopiowane z tego, co zwraca program.

| Plik | Czego pilnuje |
|---|---|
| `nowelizacje.test.js` | nanoszenia ustawy zmieniającej na tekst: albo wynik jest pewny, albo widać dosłowną treść polecenia |
| `daty.test.js` | dat wejścia w życie, vacatio legis, etapów i błędnych dat z API |
| `wyjasnienia.test.js` | kontroli numerów przepisów w wyjaśnieniach AI |
| `pobieranie.test.js` | ponawiania pytań, gdy API Sejmu jest wolne albo odmawia |
| `strony.test.js` | tytułów, plików kalendarza, zabezpieczenia przed wstrzyknięciem kodu i ustawień serwera |

Osobno porównuję wynik programu z tekstami Kancelarii Sejmu: w 821 z 841 zmian (97%) był identyczny.

## Struktura projektu

```text
src/
├── app/
│   ├── App.tsx                 # układ, zakładki, filtry, routing (#/DU/rok/pozycja, #/projekt/kadencja/druk)
│   ├── components/
│   │   ├── ActList.tsx         # lista aktów pogrupowana po dniach
│   │   ├── ui.tsx              # wspólne drobiazgi: filtry, komunikaty, pasek „Wróć”
│   │   ├── DayChart.tsx        # wykres 14 dni w zakładce „Kalendarz”
│   │   ├── ActDetail.tsx       # szczegóły aktu
│   │   ├── TopicsPanel.tsx     # obserwowane tematy
│   │   ├── WatchDialog.tsx     # okno wyboru tematów aktu
│   │   ├── AiSummary.tsx       # karta „Wyjaśnienie AI”
│   │   ├── Learn.tsx           # Nauka: pytania egzaminacyjne, serie, egzamin próbny, powtórki
│   │   ├── InstallButton.tsx   # przycisk instalacji aplikacji (PWA)
│   │   ├── InstallGuide.tsx    # obrazkowa instrukcja instalacji
│   │   ├── ProjectList.tsx     # projekty ustaw pogrupowane według etapu
│   │   └── ProjectDetail.tsx   # szczegóły projektu i przebieg prac
│   ├── lib/
│   │   ├── text.tsx            # daty, kategorie, wyszukiwanie, podświetlanie
│   │   ├── keywords.ts         # tematy zwykłą polszczyzną („prawo lotnicze”, nie „lotnicze prawo”)
│   │   ├── phases.ts           # etapy projektów (nazwy, kolejność, kolory)
│   │   ├── share.ts            # udostępnianie i kopiowanie linków
│   │   └── storage.ts          # zapis ustawień w przeglądarce
│   ├── services/
│   │   ├── isapService.ts      # pobieranie aktów z API Sejmu
│   │   ├── projectsService.ts  # pobieranie projektów ustaw z backendu
│   │   └── pushService.ts      # włączanie i wyłączanie powiadomień
│   └── types/
│       ├── LegalAct.ts         # typ aktu prawnego
│       └── Project.ts          # typ projektu ustawy
├── shared/                     # wspólne dla aplikacji i stron: organ wydający, daty ogłoszenia, status aktu, terminy wejścia w życie, krótkie tytuły, etapy projektów
├── imports/                    # logo aplikacji
└── styles/                     # Tailwind i własne style (jeden plik)
public/                         # manifest PWA, ikony i sw.js (service worker powiadomień)
├── fonts/                      # czcionka Hanken Grotesk (SIL OFL)
└── nauka/                      # baza pytań egzaminacyjnych (JSON)
api/                            # funkcje serwerowe Vercel – publiczne strony dla ludzi i wyszukiwarek
├── _lib.js                     # wspólne: pobieranie z API Sejmu, opis aktu, daty, szablon strony
├── akt.js                      # /akt/2026/1586 – strona aktu
├── _ustawa.js                  # /ustawy i /ustawa/kodeks-pracy – historia zmian ustawy
├── _porownanie.js             # /ustawa/…/porownanie – stare i nowe brzmienie obok siebie
├── _brzmienie.js              # odczyt oznaczeń zmian z PDF-u Kancelarii Sejmu
├── _nowela.js                 # wykonuje polecenia ustawy zmieniającej („otrzymuje brzmienie”, „zastępuje się wyrazami”)
├── _zestawienie.js            # łączy oba źródła i trzyma wynik w pamięci; nocne odświeżanie (crons w vercel.json)
├── _terminy.js               # dokładne terminy zmian ustawy, /ustawa/…/stan.json i /przyklad.json dla strony głównej
├── _wyjasnienie.js           # /wyjasnienie/DU/… – wyjaśnienie AI ze sprawdzonymi numerami przepisów
├── _przepisy.js              # szuka każdego podanego przepisu w tekście aktu i poprawia pomyłki („ust.” zamiast „pkt”)
├── _poprawki.js              # pojedyncze zdania poprawione ręcznie po porównaniu z aktem
├── _dotychczas.js            # /stare/DU/… – dotychczasowe brzmienie zmienianych przepisów, z którego korzysta AI
├── _sprawdzamy.js           # /jak-sprawdzamy (kontrola i lista poprawek) i /stan.json (kiedy pobrano dane)
├── _opisy.js                 # jedno zdanie o tym, co zmienia ustawa, na listy
├── akty.js                     # /akty, /akty/2026/12, /akty/temat/podatki – listy aktów
├── sitemap.js                  # /sitemap-akty.xml
├── nowe.js                     # /nowe.json – szybka lista na start aplikacji (pamięć CDN)
├── rss.js                      # /rss?temat=…&rodzaj=…
├── ics.js                      # /akt/2026/1586/kalendarz.ics, /kalendarz, /kalendarz/2027-01-01 i /kalendarz.ics (subskrypcja)
├── vacatio.js                  # /vacatio-legis… – monitor vacatio legis i dane CSV
├── widzet.js                   # /widzet – widżet do osadzenia (iframe)
├── dla-stron.js                # /dla-stron – kod widżetu i lista kanałów RSS
├── projekt.js                  # /projekty i /projekt/10/3157 – projekty ustaw
├── _projekty.js                # wspólne: etapy projektów, pobieranie z API Sejmu i Workera
├── egzamin.js                  # /egzamin… – publiczna baza pytań egzaminacyjnych
├── _egzamin.js                 # wspólne: pytania (public/nauka/…json), dziedziny
├── og.js                       # /og/… – obrazki podglądu linku (satori + resvg)
└── _og/                        # czcionka Hanken Grotesk (SIL OFL) i logo do obrazków podglądu
worker/
├── zp-ai-worker.js             # backend: wyjaśnienia AI, projekty ustaw, nadchodzące akty i powiadomienia (Cloudflare Worker)
└── zp-kontrola.js              # codzienna kontrola działania z e-mailem przy awarii (Cloudflare Worker)
test/                           # testy (node --test, bez dodatkowych bibliotek)
docs/                           # zrzuty ekranu do README
.github/                        # testy przy każdej zmianie i sprawdzanie działającej strony (GitHub Actions)
```

## Źródło danych (API Sejmu RP)

Aplikacja korzysta z publicznego API Sejmu RP w standardzie ELI (European Legislation Identifier).

- Zapytanie używane w aplikacji: `https://api.sejm.gov.pl/eli/acts/search?publisher=DU&pubDateFrom={data}` – akty z ostatnich 30 dni, razem z datą wejścia w życie, organem wydającym i słowami kluczowymi
- Na start aplikacja pokazuje tę samą listę z `/nowe.json` (pamięć CDN, ok. 18 KB), a zaraz potem dociąga świeżą z API
- Wyszukiwanie w całym Dzienniku Ustaw: `https://api.sejm.gov.pl/eli/acts/search?publisher=DU&title={fraza}&limit=20` (od 3 znaków, po chwili od ostatniego naciśnięcia klawisza)
- Akty opublikowane wcześniej, które dopiero wejdą w życie, przygotowuje Worker (`https://ai.zmiennikprawny.pl/upcoming`, opis niżej)
- Strony aktów (`/akt/…`), archiwum i mapa witryny korzystają dodatkowo z listy rocznika: `https://api.sejm.gov.pl/eli/acts/DU/{rok}` i szczegółów aktu: `https://api.sejm.gov.pl/eli/acts/DU/{rok}/{pozycja}` (akty zmienione, podstawa prawna, druki sejmowe)
- Projekty ustaw: `https://api.sejm.gov.pl/sejm/term{kadencja}/processes` (lista i przebieg prac), a bieżąca kadencja z `https://api.sejm.gov.pl/sejm/term`
- PDF aktu pochodzi z ISAP, np. `https://isap.sejm.gov.pl/isap.nsf/download.xsp/WDU20260001539/O/D20261539.pdf`
- Dokumentacja: [api.sejm.gov.pl/eli_pl.html](https://api.sejm.gov.pl/eli_pl.html) i [api.sejm.gov.pl/sejm.html](https://api.sejm.gov.pl/sejm.html)
- Portal ISAP: [isap.sejm.gov.pl](https://isap.sejm.gov.pl/)

Przykład:

```bash
curl "https://api.sejm.gov.pl/eli/acts/DU/2026/1539"
```

Akty normatywne i urzędowe dokumenty nie są przedmiotem prawa autorskiego (art. 4 ustawy o prawie autorskim i prawach pokrewnych). ZmiennikPrawny nie jest serwisem Sejmu RP ani Rządowego Centrum Legislacji, a informacje w aplikacji nie stanowią porady prawnej. Wiążący jest wyłącznie tekst opublikowany w Dzienniku Ustaw.

## ZmiennikPrawny AI

Wyjaśnienia AI działają na osobnym, małym backendzie – **Cloudflare Worker** pod adresem `https://ai.zmiennikprawny.pl` (kod: [`worker/zp-ai-worker.js`](worker/zp-ai-worker.js)).

```text
Aplikacja ──► ai.zmiennikprawny.pl/summary?eli=DU/2026/1530
                 │
                 ├─ pamięć (Workers KV) ──► gotowe podsumowanie w ~0,2 s
                 │
                 └─ API Sejmu RP: PDF aktu ──► tekst ──► model AI ──► JSON ──► zapis w pamięci
```

**Jak to działa**
1. Aplikacja wysyła tylko sygnaturę aktu (np. `DU/2026/1530`) – żadnych danych użytkownika.
2. Worker sprawdza, czy podsumowanie jest już w pamięci. Jeśli tak, zwraca je od razu.
3. Jeśli nie – pobiera tekst aktu odczytany przez aplikację z oficjalnego PDF-u (`/tekst/…`) i wysyła go do modelu **Gemma 4 26B** z instrukcją: *odpowiadaj wyłącznie na podstawie tekstu, przy każdej zmianie podaj przepis, nie podawaj dat*.
4. Drugie zapytanie porównuje gotowe zdania z tekstem aktu, a podejrzane usuwa. Dokładniejsza kontrola odbywa się później w tle.
5. Odpowiedź (czego dotyczy, kogo dotyczy, do 5 zmian i do 5 najczęstszych pytań z odpowiedziami) trafia do pamięci na 180 dni, więc każdy akt jest streszczany tylko raz. Pytania powstają w tym samym wywołaniu modelu co opis.

**Zasady bezpieczeństwa**
- **Kontrola przed zapisaniem** – Worker porównuje każdą kwotę i każdy przepis z tekstem aktu i usuwa to, czego w nim nie ma. Potem model czyta tekst drugi raz jako korektor; poprawka przechodzi tylko wtedy, gdy liczby się nie zmieniły.
- **Daty nie pochodzą z AI** – data publikacji i wejścia w życie zawsze idą z ISAP.
- **Każda zmiana i odpowiedź ma przepis** – np. „(art. 2)” albo „(§ 3)”, żeby łatwo sprawdzić ją w źródle.
- **Bez zgadywania** – model ma nie dopowiadać, czego dotyczy przepis, i oddawać warunki słowami aktu. Przy nowelizacjach Kodeksu spółek handlowych i Kodeksu cywilnego dostaje dodatkowo spis, które artykuły dotyczą czego (np. art. 300⁹⁵ to prosta spółka akcyjna), bo sama nowelizacja tego nie mówi.
- **Zastrzeżenie przy każdym podsumowaniu** – to pomoc, a nie porada prawna.
- **Limity** – tylko akty z ostatnich 90 dni albo te, które dopiero wejdą w życie (wyjątek: przykładowy akt ze strony zmiennikprawny.pl); przy starszych ustawach aplikacja kieruje do najnowszego tekstu jednolitego, bo streszczenie pierwotnej wersji mogłoby wprowadzać w błąd; maks. 150 nowych podsumowań dziennie i maks. 20 na osobę (gotowe się nie liczą, a adres IP nie jest zapisywany); działa na darmowym planie Cloudflare, bez ryzyka kosztów.

## Projekty ustaw

Zakładka „Projekty” korzysta z tego samego Workera (`https://ai.zmiennikprawny.pl/projects`). AI nie jest tu używane – opis projektu pochodzi od Kancelarii Sejmu, a etapy z oficjalnego przebiegu prac.

```text
Cron co 15 min ──► Worker ──► API Sejmu: bieżąca kadencja ──► lista projektów ──► przebieg prac zmienionych
                                │
Aplikacja ──► /projects ◄───────┴── gotowa lista w pamięci (Workers KV), odpowiedź w ~0,1 s
```

- **Co pokazuje** – projekty, nad którymi trwają prace (ruch w ostatnich 120 dniach), oraz ustawy uchwalone, ale jeszcze nieopublikowane. Projekt znika, gdy trafi do Dziennika Ustaw – wtedy jest już na liście aktów.
- **Etapy** – W Sejmie → W Senacie → U Prezydenta → Podpisane; osobno weto i skierowanie do Trybunału Konstytucyjnego.
- **Kadencja ustalana automatycznie** – Worker sam sprawdza w API bieżącą kadencję Sejmu, więc po wyborach nic nie trzeba zmieniać. Przez pierwsze 120 dni nowej kadencji pokazuje też ustawy uchwalone w poprzedniej, które czekają na Senat, Prezydenta albo publikację (niedokończone projekty wygasają – zasada dyskontynuacji).
- **Aktualność** – harmonogram (Cron Trigger) sprawdza dane co 15 minut, a pełna lista jest odświeżana co godzinę, także bez żadnych odwiedzin. Uchwalone ustawy są sprawdzane ponownie, nawet gdy API nie oznaczy ich jako zmienione, bo podpis Prezydenta nie zmienia daty modyfikacji projektu.
- **Darmowy plan** – maks. 43 zapytania do API Sejmu na jedno odświeżenie (limit planu Free to 50); brakujące szczegóły dochodzą w kolejnych odświeżeniach.

## Kalendarz i akty z długim vacatio legis

Aplikacja sama pobiera z API Sejmu tylko akty z ostatnich 30 dni – tak jest szybko i oszczędnie. Część aktów wchodzi jednak w życie wiele miesięcy po publikacji (np. nowelizacja KSH ogłoszona w lutym 2026, a obowiązująca od 18 lutego 2027). Takie akty przygotowuje Worker (`https://ai.zmiennikprawny.pl/upcoming`).

```text
Cron co 15 min ──► Worker ──► API Sejmu: akty z ostatnich ~13 miesięcy, po 500 na przebieg
                                │         (zostają tylko te, które jeszcze nie weszły w życie)
Aplikacja ──► /upcoming ◄───────┴── gotowa lista w pamięci (Workers KV), ok. 50 KB
```

- **Dlaczego Worker** – API Sejmu wyszukuje akty po dacie wejścia w życie tylko dla jednego dnia, a nie dla zakresu dat. Telefon musiałby pobrać ok. 2,6 MB, a z Workera dostaje ok. 50 KB.
- **Darmowy plan** – jedna strona (500 aktów) na przebieg harmonogramu, żeby zmieścić się w limicie czasu procesora; pełna lista składa się w ok. godzinę i jest odświeżana co 3 godziny. W tym czasie aplikacja dostaje poprzednią wersję.
- **Bez Workera też działa** – gdy lista nie jest dostępna, „Kalendarz” pokazuje akty z ostatnich 30 dni, jak wcześniej.

## Powiadomienia

W zakładce „Tematy” albo od razu po zaobserwowaniu tematu można włączyć powiadomienia; pierwsze przychodzi od razu i potwierdza, że działają. Gdy w Dzienniku Ustaw pojawi się akt pasujący do któregoś z tematów, przychodzi powiadomienie z tytułem aktu; kliknięcie otwiera jego szczegóły.

```text
Cron co 15 min ──► Worker ──► API Sejmu: nowe akty ──► dopasowanie do tematów ──► pusty sygnał Web Push
                                                                                         │
Service worker w telefonie ◄─────────────────────────────────────────────────────────────┘
        └──► /push/new: które akty pokazać ──► powiadomienie „Nowy akt: zdrowia”
```

- **Prywatność** – na serwer trafia tylko adres subskrypcji przeglądarki (losowy adres usługi push) i lista tematów. Bez konta, e-maila i adresu IP. Wyłączenie powiadomień od razu usuwa wpis.
- **Bez szyfrowania treści** – serwer wysyła pusty sygnał, a service worker sam pobiera, co pokazać. Dzięki temu backend nie potrzebuje bibliotek kryptograficznych; podpis VAPID (ES256) robi Web Crypto.
- **Bezpieczeństwo** – Worker wysyła sygnały tylko do prawdziwych usług push przeglądarek (Google, Mozilla, Apple, Microsoft), nie pod dowolny adres.
- **Darmowy plan** – maks. 45 powiadomień na jeden przebieg harmonogramu; przy większej liczbie odbiorców reszta idzie w kolejnych przebiegach (co 15 minut).
- **Ponawianie** – gdy usługa push chwilowo nie odpowiada, Worker próbuje wysłać powiadomienie jeszcze najwyżej 3 razy w kolejnych przebiegach.
- **iPhone** – powiadomienia działają od iOS 16.4, po dodaniu aplikacji do ekranu początkowego (patrz niżej).
- **Podsumowanie tygodnia** – osobny przełącznik (tylko dla chętnych). W poniedziałek po 8:00 Worker liczy akty z poprzedniego tygodnia i wysyła jedno powiadomienie: „34 nowe akty w Dzienniku Ustaw, w tym 5 ustaw. W Twoich tematach: 3”. Koszt: 1 zapytanie do API Sejmu i 2 zapisy w KV na tydzień.

## Strony aktów, RSS i widżet

Aplikacja jest narzędziem (`noindex`), ale każdy akt ma też publiczną stronę, którą Google może zaindeksować. Strony generują funkcje serwerowe w katalogu `api/`, a Vercel trzyma je w pamięci podręcznej (świeże akty 1 godz., starsze 24 godz.).

| Adres | Co pokazuje |
|---|---|
| `/akt/2026/1586` | strona aktu: daty, organ, tematy, akty zmienione, prace w Sejmie, linki do PDF i ISAP, gotowe wyjaśnienie AI |
| `/akt/2026/1586/kalendarz.ics` | wydarzenie w dniu wejścia w życie, z przypomnieniem |
| `/ustawy`, `/ustawa/kodeks-pracy` | spis ustaw i historia zmian ustawy: daty z odnośników ISAP „Akty zmieniające”, także przyszłe |
| `/akty` | nowe akty z ostatnich 30 dni i najczęstsze tematy |
| `/akty/2026/12` | wszystkie akty ogłoszone w danym miesiącu |
| `/akty/temat/podatki` | nowe akty na dany temat (90 dni) |
| `/rss`, `/rss?temat=podatek`, `/rss?rodzaj=ustawa` | kanały RSS |
| `/widzet?temat=…&liczba=5&motyw=auto` | widżet do osadzenia w `<iframe>` |
| `/dla-stron` | generator kodu widżetu i lista kanałów RSS |
| `/kalendarz/2027-01-01` | lista ustaw i rozporządzeń, które wchodzą w życie danego dnia |
| `/kalendarz`, `/kalendarz.ics?temat=…&rodzaj=ustawa` | kalendarz do subskrypcji (Google, Apple, Outlook): akty w dniu wejścia w życie – nadchodzące i z ostatnich 30 dni, z filtrem tematu i rodzaju |
| `/vacatio-legis`, `/vacatio-legis/2026/11` | monitor vacatio legis: ile ustaw i rozporządzeń wchodzi w życie szybciej niż po 14 dniach od ogłoszenia, miesiąc po miesiącu, z podziałem na organy |
| `/vacatio-legis/dane.csv`, `/vacatio-legis/2026/11/dane.csv` | te same dane w CSV (średniki, UTF-8 – otwiera się w Excelu) |
| `/projekty` | projekty ustaw w toku, pogrupowane według etapu |
| `/projekt/10/3157` | strona projektu: etap, opis Kancelarii Sejmu, przebieg prac; po ogłoszeniu ustawy prowadzi do strony aktu |
| `/egzamin`, `/egzamin/2026`, `/egzamin/dziedzina/prawo-karne` | publiczna baza 450 pytań z egzaminów wstępnych na aplikację adwokacką i radcowską (2024–2026), według egzaminu i dziedziny |
| `/egzamin/2026/1` | jedno pytanie: odpowiedzi A–C, poprawna odpowiedź (po kliknięciu), podstawa prawna, źródło i licencja CC BY-SA 4.0; link do ćwiczeń w aplikacji |
| `/og/akt/2026/1586`, `/og/projekt/10/2644` | obrazek podglądu linku (1200×630, PNG) z tytułem i datą wejścia w życie – do LinkedIna, Facebooka, Messengera |
| `/sitemap-akty.xml` | mapa witryny (akty z bieżącego i poprzedniego roku, miesiące, tematy, projekty ustaw) |

Do indeksu Google idą akty z ostatnich dwóch lat, te, które dopiero wejdą w życie, akty z wyjaśnieniem i aktualne teksty jednolite. Starsze akty i pojedyncze pytania egzaminacyjne mają `noindex`: Google i tak je odrzucał, a przez nie wolniej docierał do nowych aktów.

Wyjaśnienie AI pojawia się na stronie aktu tylko wtedy, gdy już jest w pamięci Workera (`/summary?…&cached=1`). Wizyty Google nigdy nie zlecają nowych wyjaśnień, więc nie zużywają dziennego limitu ani nie generują kosztów.

Przy ustawie zmieniającej AI dostaje też dotychczasowe brzmienie zmienianych przepisów. Bez niego z samego „uchyla się pkt 6a” nie wynika, że chodzi o ulgę na internet.

Zanim wyjaśnienie się pokaże, AI jeszcze raz porównuje każde zdanie z tekstem aktu: błędne poprawia albo usuwa. Gdy ktoś czeka na wyjaśnienie, kontrola jest szybka i tylko usuwa podejrzane zdania, a dokładna (model z włączonym rozumowaniem, 2–3 minuty) odbywa się później w tle. Tekst aktu Worker bierze z aplikacji (`/tekst/DU/2026/1728`), bo wbudowany odczyt PDF-ów w Cloudflare gubi spacje i zmieniał przez to sens przepisów. Numery przepisów sprawdza osobno zwykły kod (`api/_przepisy.js`).

Żeby strony najważniejszych aktów miały wyjaśnienie od razu, Worker raz na godzinę przygotowuje z góry wyjaśnienie jednej nowej **ustawy** (z ostatnich 30 dni), najwyżej 8 dziennie i tylko wtedy, gdy z dziennego limitu zostało ponad 100 wyjaśnień dla użytkowników.

## Nauka do egzaminu

Ćwiczenia przed egzaminem wstępnym na aplikację adwokacką i radcowską. Otwiera je „Egzamin” w menu aplikacji (`/#/nauka`). Te same pytania można też przeglądać na publicznych stronach [Egzamin na aplikację](https://app.zmiennikprawny.pl/egzamin).

<p align="center"><img src="docs/screenshot-mobile-nauka.png" width="260" alt="Nauka w aplikacji: opanowane pytania, dzienny cel i postęp w dziedzinach" /></p>

- **Pytania** – 450 pytań testowych z egzaminów z lat 2024, 2025 i 2026 (po 150 z każdego roku), z odpowiedziami według oficjalnych kluczy i podstawą prawną podaną przez komisję egzaminacyjną
- **Tryby** – szybka seria 20 losowych pytań z natychmiastową odpowiedzią (najpierw pytania jeszcze nierozwiązane, potem te z błędną odpowiedzią, a opanowane tylko na dopełnienie, więc kolejne serie się nie powtarzają), egzamin próbny z wybranego roku (150 pytań, 150 minut, wynik na końcu, próg zaliczenia 100 punktów) i powtórka pytań, na które wcześniej padła błędna odpowiedź
- **Nawigacja** – „Poprzednie” wraca do wcześniejszego pytania (w serii tylko do podejrzenia odpowiedzi i podstawy prawnej, w egzaminie także do zmiany odpowiedzi); na komputerze klawisze A/B/C, Enter oraz strzałki ← →
- **Dziedziny** – serię można zacząć tylko z jednej dziedziny i roku: prawo karne, cywilne, gospodarcze, administracyjne, prawo pracy, Konstytucja z ustrojem i prawem UE oraz zawody prawnicze. Dziedziny przypisano automatycznie na podstawie podanych przepisów
- **Wyjaśnienie** – po odpowiedzi linki do ChatGPT i Google AI otwierają rozmowę z gotowym pytaniem: treścią, odpowiedziami, podstawą prawną i prośbą o sprawdzenie, czy przepis zmienił się po egzaminie
- **Stan prawny** – odpowiedzi odpowiadają stanowi prawnemu z dnia danego egzaminu; przy każdym pytaniu widać tę datę. Przepisy mogły się od tego czasu zmienić
- **Postępy** – „Opanowane pytania: X z 450” (pytanie jest opanowane, gdy ostatnia odpowiedź na nie była dobra), cienki pasek postępu pod każdą dziedziną, dzienny cel 20 pytań i seria dni nauki z rzędu. Bez punktów, rankingów i kar za przerwę. Wszystko zapisuje się tylko w przeglądarce (`localStorage`), bez konta; można to wyzerować jednym przyciskiem
- **Nic nie przepada** – rozpoczęta seria albo egzamin próbny (z odpowiedziami i upływającym czasem) wraca po wyjściu z Nauki, odświeżeniu strony albo zamknięciu aplikacji w tle; „Zakończ” w egzaminie pokazuje wynik zamiast wyrzucać odpowiedzi

Źródło: testy i wykazy prawidłowych odpowiedzi opublikowane przez Ministerstwo Sprawiedliwości na gov.pl, na licencji [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/deed.pl). Pytania zostały przeniesione z plików PDF do formatu JSON (`public/nauka/`) bez zmian w treści; poprawiono jedynie podział wierszy i zapis indeksów górnych w numerach przepisów (np. art. 300⁹⁵).

## iPhone i PWA

Aplikacja działa w przeglądarce, ale można ją też dodać do ekranu głównego jak zwykłą aplikację:

1. Otwórz [app.zmiennikprawny.pl](https://app.zmiennikprawny.pl/) w Safari
2. Kliknij „Udostępnij” (kwadrat ze strzałką)
3. Wybierz „Dodaj do ekranu początkowego”

Interfejs uwzględnia notch i Dynamic Island (safe areas), ma przyciski o rozmiarze min. 44×44 px i własną ikonę na ekranie głównym. Po dodaniu do ekranu początkowego można też włączyć powiadomienia (iOS 16.4 lub nowszy).

## Licencja i prawa autorskie

**Wszelkie prawa zastrzeżone (All Rights Reserved).**

Kod źródłowy, projekt interfejsu i architektura aplikacji ZmiennikPrawny są moją wyłączną własnością.

- Możesz przeglądać ten kod wyłącznie w celach edukacyjnych i poglądowych.
- **Zabronione jest** kopiowanie, modyfikowanie, rozpowszechnianie i wykorzystywanie tego kodu (w całości lub we fragmentach) we własnych projektach, komercyjnych i niekomercyjnych, bez mojej wcześniejszej, wyraźnej zgody.

Jeśli chcesz użyć tego projektu, rozwinąć go albo wdrożyć u siebie, najpierw się ze mną [skontaktuj](https://zmiennikprawny.pl/#kontakt). Błędy i pomysły możesz zgłaszać w zakładce [Issues](https://github.com/piowerb/ZmiennikPrawny/issues).

### Licencje komponentów zewnętrznych

Prawa zastrzeżone dotyczą mojego kodu i projektu aplikacji. Projekt korzysta też z bibliotek open source na ich własnych licencjach, m.in. React (MIT), Tailwind CSS (MIT), ikony Lucide (ISC) i czcionka Hanken Grotesk (SIL OFL 1.1). Ich prawa należą do autorów tych bibliotek. Wyjaśnienia AI generują modele dostępne w Cloudflare Workers AI (m.in. Gemma od Google), na warunkach tej usługi. Pytania w części „Nauka” pochodzą z materiałów Ministerstwa Sprawiedliwości udostępnionych na licencji CC BY-SA 4.0 i nie są objęte zastrzeżeniem praw do mojego kodu.

---

<p align="center">
  Autor: Piotr Werbowy (<a href="https://github.com/piowerb">@piowerb</a>) · <b>ZmiennikPrawny – bądź na bieżąco z prawem</b> ⚖️
  <br />
  <a href="#spis-treści">↑ Wróć na górę</a>
</p>
