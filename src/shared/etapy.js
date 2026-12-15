// Objaśnienia etapów „Przebiegu prac” nad projektem ustawy – wspólne dla aplikacji
// (src/app/components/ProjectDetail.tsx) i publicznych stron projektów (api/projekt.js).
// Rozpoznajemy etap po nazwie z API Sejmu (stageName), bo tylko ją dostaje aplikacja.
// Podstawa: Konstytucja RP (art. 118–122) i Regulamin Sejmu (art. 37–54).

const STAGES = [
  [/^projekt wpłynął/i, 'Sejm', 'Projekt złożono u Marszałka Sejmu i nadano mu numer druku. Marszałek kieruje go teraz do pierwszego czytania.'],
  [/skierowano do i czytania na posiedzeniu/i, 'Sejm', 'Pierwsze czytanie odbędzie się na sali posiedzeń. Tak jest obowiązkowo m.in. przy kodeksach, ustawach podatkowych, budżecie i zmianach Konstytucji.'],
  [/skierowano do i czytania/i, 'Sejm', 'Marszałek zdecydował, że pierwsze czytanie odbędzie się w komisji sejmowej, a nie na sali posiedzeń.'],
  [/^i czytanie/i, 'Sejm', 'Wnioskodawca przedstawia projekt, posłowie zadają pytania i dyskutują o jego założeniach. Można tu wnioskować o odrzucenie całego projektu.'],
  [/^ii czytanie/i, 'Sejm', 'Sejm słucha sprawozdania komisji i debatuje. To ostatni moment, w którym posłowie mogą zgłosić poprawki.'],
  [/^iii czytanie/i, 'Sejm', 'Głosowanie: najpierw nad poprawkami, potem nad całą ustawą. Uchwalona ustawa trafia do Senatu.'],
  [/komisjach nad stanowiskiem senatu/i, 'Sejm', 'Komisja sejmowa opiniuje poprawki Senatu i rekomenduje, które przyjąć.'],
  [/rozpatrywanie na forum sejmu stanowiska senatu/i, 'Sejm', 'Sejm głosuje nad poprawkami Senatu. Odrzucić je może tylko bezwzględną większością głosów.'],
  [/komisjach po ii czytaniu/i, 'Sejm', 'Komisja opiniuje poprawki zgłoszone w drugim czytaniu i rekomenduje, które przyjąć.'],
  [/komisjach po i czytaniu|rozpatrywanie w komisjach|podkomisj/i, 'Sejm', 'Komisja omawia projekt przepis po przepisie, może go zmieniać i przygotowuje sprawozdanie dla Sejmu.'],
  [/stanowisko senatu|senat/i, 'Senat', 'Senat ma 30 dni, żeby przyjąć ustawę bez zmian, wprowadzić poprawki albo ją odrzucić. Jeśli nic nie zrobi, ustawa przechodzi w wersji z Sejmu.'],
  [/przekazano prezydentowi/i, 'Prezydent', 'Prezydent ma 21 dni, żeby podpisać ustawę, zawetować ją albo skierować do Trybunału Konstytucyjnego.'],
  [/prezydent podpisał/i, 'Prezydent', 'Ustawa czeka na ogłoszenie w Dzienniku Ustaw. Dopiero od ogłoszenia liczy się termin do wejścia w życie.'],
  [/weto/i, 'Prezydent', 'Prezydent odmówił podpisu i odesłał ustawę Sejmowi. Sejm może odrzucić weto większością 3/5 głosów, przy obecności co najmniej połowy posłów.'],
  [/trybunał/i, 'Trybunał Konstytucyjny', 'Trybunał sprawdza, czy ustawa jest zgodna z Konstytucją. Do tego czasu Prezydent jej nie podpisuje.'],
  [/stanowisko rządu/i, 'Rząd', 'Rząd przedstawił opinię o projekcie, który przygotował ktoś inny, np. posłowie albo Senat.'],
  [/wysłuchanie publiczne/i, 'Sejm', 'Każdy zainteresowany mógł zabrać głos w sprawie projektu przed komisją.'],
  [/opinia/i, null, 'Do Sejmu wpłynęła opinia o projekcie. Nie jest wiążąca, ale posłowie mogą ją uwzględnić.'],
];

const DECISIONS = [
  [/niezwłocznie przystąpiono do iii czytania/i, 'Sejm od razu przeszedł do głosowania, bez odsyłania projektu do komisji.'],
  [/niezwłocznie przystąpiono do ii czytania/i, 'Sejm od razu przeszedł do drugiego czytania, bez prac w komisji.'],
  [/skierowano ponownie do komisji/i, 'Zgłoszono poprawki, więc komisja musi je zaopiniować przed głosowaniem.'],
  [/niedokończone/i, 'Czytanie nie zostało dokończone i będzie kontynuowane.'],
  [/przyjęto poprawki/i, 'Poprawki Senatu weszły do tekstu ustawy.'],
  [/odrzucon/i, 'Na tym prace nad projektem się kończą.'],
];

/** Gdzie jest projekt na danym etapie i co ten etap oznacza. Nieznany etap → null. */
export function stageInfo(name, decision) {
  const s = STAGES.find(([re]) => re.test(String(name || '')));
  const d = decision ? DECISIONS.find(([re]) => re.test(String(decision))) : null;
  if (!s && !d) return null;
  return { where: s ? s[1] : null, hint: s ? s[2] : null, decisionHint: d ? d[1] : null };
}
