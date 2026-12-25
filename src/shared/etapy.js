// Objaśnienia etapów „Przebiegu prac” nad projektem ustawy – wspólne dla aplikacji
// (src/app/components/ProjectDetail.tsx) i publicznych stron projektów (api/projekt.js).
// Rozpoznajemy etap po nazwie z API Sejmu (stageName), bo tylko ją dostaje aplikacja.
// Podstawa: Konstytucja RP (art. 118–122) i Regulamin Sejmu (art. 37–54).

/** @type {[RegExp, string, string][]} */
const STAGES = [
  [/^projekt wpłynął/i, 'Sejm', 'Projekt trafił do Marszałka Sejmu. Następnie zostaje wydrukowany jako druk sejmowy i skierowany do pierwszego czytania.'],
  [/skierowano do i czytania na posiedzeniu/i, 'Sejm', 'Pierwsze czytanie odbędzie się na sali posiedzeń. Tak jest obowiązkowo m.in. przy kodeksach, ustawach podatkowych, budżecie i zmianach Konstytucji.'],
  [/skierowano do i czytania/i, 'Sejm', 'Marszałek zdecydował, że pierwsze czytanie odbędzie się w komisji sejmowej, a nie na sali posiedzeń.'],
  [/^i czytanie/i, 'Sejm', 'Wnioskodawca przedstawia projekt, posłowie zadają pytania i dyskutują o jego założeniach. Można tu wnioskować o odrzucenie całego projektu.'],
  [/^ii czytanie/i, 'Sejm', 'Sejm słucha sprawozdania komisji i debatuje. Poprawki można zgłaszać tylko do końca tego czytania.'],
  [/^iii czytanie/i, 'Sejm', 'Głosowanie nad ewentualnym wnioskiem o odrzucenie, nad poprawkami i nad całą ustawą. Uchwalona ustawa trafia do Senatu.'],
  [/komisjach nad stanowiskiem senatu/i, 'Sejm', 'Komisja sejmowa opiniuje poprawki Senatu i rekomenduje, które przyjąć.'],
  [/rozpatrywanie na forum sejmu stanowiska senatu/i, 'Sejm', 'Sejm głosuje nad stanowiskiem Senatu – poprawkami albo wnioskiem o odrzucenie ustawy. Odrzucić je może tylko bezwzględną większością głosów, w obecności co najmniej połowy posłów.'],
  [/komisjach po ii czytaniu/i, 'Sejm', 'Komisja opiniuje poprawki zgłoszone w drugim czytaniu i rekomenduje, które przyjąć.'],
  [/komisjach po i czytaniu|rozpatrywanie w komisjach|podkomisj/i, 'Sejm', 'Komisja omawia projekt przepis po przepisie, może go zmieniać i przygotowuje sprawozdanie dla Sejmu.'],
  [/stanowisko senatu|senat/i, 'Senat', 'Senat ma 30 dni (przy ustawie pilnej 14, przy budżetowej 20), żeby przyjąć ustawę bez zmian, wprowadzić poprawki albo ją odrzucić. Jeśli nic nie zrobi, ustawa przechodzi w wersji z Sejmu.'],
  [/przekazano prezydentowi/i, 'Prezydent', 'Prezydent ma 21 dni, żeby podpisać ustawę, zawetować ją albo skierować do Trybunału Konstytucyjnego. Przy ustawie pilnej i budżetowej ma 7 dni, a budżetowej nie może zawetować.'],
  [/prezydent podpisał/i, 'Prezydent', 'Ustawa czeka na ogłoszenie w Dzienniku Ustaw. Dopiero od ogłoszenia liczy się termin do wejścia w życie.'],
  [/weto/i, 'Prezydent', 'Prezydent odmówił podpisu i odesłał ustawę Sejmowi. Sejm może odrzucić weto większością 3/5 głosów, w obecności co najmniej połowy posłów – wtedy Prezydent ma 7 dni na podpis.'],
  [/trybunał/i, 'Trybunał Konstytucyjny', 'Trybunał sprawdza, czy ustawa jest zgodna z Konstytucją. Do tego czasu Prezydent jej nie podpisuje.'],
  [/stanowisko rządu/i, 'Rząd', 'Rząd przedstawił stanowisko wobec projektu, który przygotował ktoś inny, np. posłowie albo Senat.'],
  [/wysłuchanie publiczne/i, 'Sejm', 'Osoby i organizacje, które się zgłosiły, mogły przedstawić komisji swoje zdanie o projekcie.'],
  [/opinia/i, null, 'Do Sejmu wpłynęła opinia o projekcie. Nie jest wiążąca, ale posłowie mogą ją uwzględnić.'],
];

/** @type {[RegExp, string][]} */
const DECISIONS = [
  [/niezwłocznie przystąpiono do iii czytania/i, 'Sejm od razu przeszedł do głosowania, bez odsyłania projektu do komisji.'],
  [/niezwłocznie przystąpiono do ii czytania/i, 'Sejm od razu przeszedł do drugiego czytania, bez kierowania projektu do komisji.'],
  [/skierowano ponownie do komisji/i, 'Zgłoszono poprawki, więc komisja musi je zaopiniować przed głosowaniem.'],
  [/niedokończone/i, 'Czytanie nie zostało dokończone i będzie kontynuowane.'],
  [/przyjęto poprawki/i, 'Poprawki Senatu weszły do tekstu ustawy.'],
  [/^(odrzucono|odrzucony)$/i, 'Na tym prace nad projektem się kończą.'],
];

/**
 * Ile dni mają Senat i Prezydent (art. 121–123, 223 i 224 Konstytucji): zwykle 30 i 21, przy ustawie pilnej 14 i 7, przy budżetowej 20 i 7.
 * @param {{title?:string, urgent?:boolean}} p
 */
export const timeLimits = p => (/ustaw[ay] budżetow/i.test(p.title || '') && !/okołobudżet|realizacji ustawy budżetowej|zmianie ustawy/i.test(p.title || '') ? { senate: 20, president: 7, budget: true } : p.urgent ? { senate: 14, president: 7, budget: false } : { senate: 30, president: 21, budget: false });

/** Co czeka projekt na etapie Senatu albo Prezydenta, z terminem właściwym dla tej ustawy. @param {string} phase @param {{title?:string, urgent?:boolean}} p @returns {string | null} */
export function phaseHint(phase, p) {
  const t = timeLimits(p);
  if (phase === 'president') return `Prezydent ma ${t.president} dni na podpis${t.budget ? ' albo' : ', weto albo'} skierowanie ustawy do Trybunału Konstytucyjnego${t.budget ? ', ustawy budżetowej nie może zawetować' : ''}`;
  if (phase === 'senate') return `Ustawa uchwalona przez Sejm. Senat ma ${t.senate} dni${t.budget ? ', żeby zaproponować poprawki' : ', żeby ją przyjąć, wprowadzić poprawki albo odrzucić'}`;
  return null;
}

/** Gdzie jest projekt na danym etapie i co ten etap oznacza. Nieznany etap → null. */
export function stageInfo(name, decision) {
  const s = STAGES.find(([re]) => re.test(String(name || '')));
  const d = decision ? DECISIONS.find(([re]) => re.test(String(decision))) : null;
  if (!s && !d) return null;
  return { where: s ? s[1] : null, hint: s ? s[2] : null, decisionHint: d ? d[1] : null };
}
