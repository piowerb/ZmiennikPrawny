// Objaśnienia etapów „Przebiegu prac” nad projektem ustawy – wspólne dla aplikacji
// (src/app/components/ProjectDetail.tsx) i publicznych stron projektów (api/projekt.js).
// Rozpoznajemy etap po nazwie z API Sejmu (stageName), bo tylko ją dostaje aplikacja.
// Podstawa: Konstytucja RP (art. 118–122) i Regulamin Sejmu (art. 37–54).

/** @type {[RegExp, string, string][]} */
const STAGES = [
  [/^projekt wpłynął/i, 'Sejm', 'Projekt trafił do Marszałka Sejmu. Następnie zostaje wydrukowany jako druk sejmowy i skierowany do pierwszego czytania.'],
  [/skierowano do i czytania na posiedzeniu/i, 'Sejm', 'Pierwsze czytanie odbywa się na sali posiedzeń. Tak jest obowiązkowo m.in. przy kodeksach, ustawach podatkowych, budżecie i zmianach Konstytucji.'],
  [/skierowano do i czytania/i, 'Sejm', 'Marszałek zdecydował o pierwszym czytaniu w komisji sejmowej, a nie na sali posiedzeń.'],
  [/^i czytanie/i, 'Sejm', 'Wnioskodawca przedstawia projekt, posłowie zadają pytania i dyskutują o jego założeniach. Można tu wnioskować o odrzucenie całego projektu.'],
  [/^ii czytanie/i, 'Sejm', 'Sejm słucha sprawozdania komisji i debatuje. Poprawki można zgłaszać tylko do końca tego czytania.'],
  [/^iii czytanie/i, 'Sejm', 'Głosowanie nad ewentualnym wnioskiem o odrzucenie, nad poprawkami i nad całą ustawą. Uchwalona ustawa trafia do Senatu.'],
  [/komisjach nad stanowiskiem senatu/i, 'Sejm', 'Komisja sejmowa opiniuje poprawki Senatu i rekomenduje, które przyjąć.'],
  [/rozpatrywanie na forum sejmu stanowiska senatu/i, 'Sejm', 'Sejm głosuje nad stanowiskiem Senatu – poprawkami albo wnioskiem o odrzucenie ustawy. Odrzucić je może tylko bezwzględną większością głosów, w obecności co najmniej połowy posłów.'],
  [/komisjach nad wnioskiem prezydenta/i, 'Sejm', 'Komisja opiniuje, czy uchwalić zawetowaną ustawę ponownie.'],
  [/forum sejmu wniosku prezydenta/i, 'Sejm', 'Sejm głosuje, czy uchwalić zawetowaną ustawę ponownie. Potrzeba większości 3/5 głosów, w obecności co najmniej połowy posłów.'],
  [/komisjach (po|podczas) ii czytani/i, 'Sejm', 'Komisja opiniuje poprawki zgłoszone w drugim czytaniu i rekomenduje, które przyjąć.'],
  [/komisjach po i czytaniu|rozpatrywanie w komisjach|podkomisj/i, 'Sejm', 'Komisja omawia projekt przepis po przepisie, może go zmieniać i przygotowuje sprawozdanie dla Sejmu.'],
  [/stanowisko senatu|senat/i, 'Senat', 'Senat ma 30 dni (przy ustawie pilnej 14, przy budżetowej 20), żeby przyjąć ustawę bez zmian, wprowadzić poprawki albo ją odrzucić (budżetowej odrzucić nie może). Jeśli nic nie zrobi, ustawa przechodzi w wersji z Sejmu.'],
  [/przekazano prezydentowi/i, 'Prezydent', 'Prezydent ma 21 dni, żeby podpisać ustawę, zawetować ją albo skierować do Trybunału Konstytucyjnego. Przy ustawie pilnej i budżetowej ma 7 dni, a budżetowej nie może zawetować.'],
  [/prezydent podpisał/i, 'Prezydent', 'Podpisana ustawa trafia do ogłoszenia w Dzienniku Ustaw. Dopiero po ogłoszeniu może wejść w życie.'],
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
  [/skierowano ponownie do komisji/i, 'Zgłoszono poprawki, więc przed głosowaniem opiniuje je komisja.'],
  [/niedokończone/i, 'Czytania nie dokończono na tym posiedzeniu.'],
  [/przyjęto część poprawek/i, 'Część poprawek Senatu weszła do tekstu ustawy.'],
  [/przyjęto poprawk/i, 'Poprawki Senatu weszły do tekstu ustawy.'],
  [/odrzucono poprawk/i, 'Ustawa zostaje w wersji uchwalonej przez Sejm.'],
  [/nie wniósł poprawek/i, 'Ustawa idzie do Prezydenta w wersji uchwalonej przez Sejm.'],
  [/wniósł poprawk/i, 'Poprawki Senatu rozpatruje Sejm.'],
  [/nie uchwalon\S+ ponownie/i, 'Zabrakło większości 3/5 głosów, więc ustawa nie wejdzie w życie.'],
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

// ─── Stan projektu: co o nim napisać na danym etapie ────────────────────────

const LABELS = {
  sejm: 'W Sejmie', senate: 'W Senacie', president: 'U Prezydenta', signed: 'Podpisana przez Prezydenta',
  veto: 'Weto Prezydenta', tribunal: 'W Trybunale Konstytucyjnym',
};
const HINTS = {
  sejm: 'Trwają czytania i prace w komisjach sejmowych',
  signed: 'Ustawa czeka na ogłoszenie w Dzienniku Ustaw',
  veto: 'Sejm może uchwalić ustawę ponownie większością 3/5 głosów, w obecności co najmniej połowy posłów',
  tribunal: 'Prezydent skierował ustawę do Trybunału Konstytucyjnego przed podpisaniem',
};

/** @typedef {{phase:string, title?:string, urgent?:boolean, eli?:string|null, closed?:boolean, stages:{name:string, date?:string|null, decision?:string|null}[]}} ProjectLike */

/** Sejm głosował po wecie i nie uchwalił ustawy ponownie: prace są skończone, choć API nadal ma ją za uchwaloną. @param {ProjectLike} p */
export const vetoStands = p => p.stages.some(s => /nie uchwalon\S+ ponownie/i.test(s.decision || ''));

/**
 * Nazwa etapu, co się teraz dzieje, czy to już ustawa i czy jej treść może się jeszcze zmienić.
 * @param {ProjectLike} p
 * @returns {{label:string, hint:string, law:boolean, text:string}}
 */
export function projectState(p) {
  const last = p.stages[p.stages.length - 1];
  const at = (label, hint, law, text) => ({ label, hint, law, text });
  if (p.eli) return at('Ustawa ogłoszona', 'Tekst jest w Dzienniku Ustaw', true, 'Opis dotyczy projektu i może nie uwzględniać późniejszych poprawek. Wiążący jest tekst ogłoszony w Dzienniku Ustaw.');
  if (vetoStands(p)) return at('Weto Prezydenta', 'Sejm nie uchwalił ustawy ponownie, więc nie wejdzie ona w życie', true, 'Prace są zakończone.');
  if (p.closed) return at('Prace zakończone', 'Projekt nie został uchwalony', false, 'Prace są zakończone, więc projekt nie stanie się ustawą.');
  if (p.phase === 'veto' && p.stages.some(s => /uchwalon\S+ ponownie/i.test(s.decision || ''))) {
    return at('U Prezydenta', 'Sejm uchwalił ustawę ponownie mimo weta, więc Prezydent ma 7 dni na podpis', true, 'Treść ustawy już się nie zmieni.');
  }
  if (p.phase === 'senate' && p.stages.some(s => /^stanowisko senatu/i.test(s.name))) {
    const decision = p.stages.filter(s => /^stanowisko senatu/i.test(s.name)).pop()?.decision || '';
    const sejmVoted = /forum sejmu stanowiska senatu/i.test(last?.name || '');
    if (sejmVoted || /nie wniósł/i.test(decision)) return at('Po pracach w Senacie', 'Ustawa czeka na przekazanie Prezydentowi', true, 'Treść ustawy już się nie zmieni.');
    if (/wniósł/i.test(decision)) return at('Z powrotem w Sejmie', 'Senat wniósł poprawki, teraz głosuje nad nimi Sejm', true, 'Treść ustawy może się jeszcze zmienić, jeśli Sejm przyjmie poprawki Senatu.');
    return at('Po stanowisku Senatu', 'Jeśli Senat wniósł poprawki, głosuje nad nimi Sejm, a jeśli nie, ustawa idzie do Prezydenta', true, 'Treść ustawy może się jeszcze zmienić, jeśli Sejm przyjmie poprawki Senatu.');
  }
  return at(LABELS[p.phase] ?? 'W trakcie prac', phaseHint(p.phase, p) ?? HINTS[p.phase] ?? '', p.phase !== 'sejm', {
    sejm: 'Treść projektu może się jeszcze zmienić w trakcie prac.',
    senate: 'Treść ustawy może się jeszcze zmienić, jeśli Senat wniesie poprawki.',
    president: 'Treść ustawy już się nie zmieni: Prezydent może ją podpisać, zawetować albo skierować do Trybunału.',
    signed: 'Opis dotyczy projektu i może nie uwzględniać późniejszych poprawek. Treść ustawy już się nie zmieni.',
    veto: 'Ustawa nie obowiązuje i wejdzie w życie tylko wtedy, gdy Sejm uchwali ją ponownie.',
    tribunal: 'Ustawa nie obowiązuje. Jej dalszy los zależy od wyroku Trybunału.',
  }[p.phase] ?? '');
}

/** Pytanie do ChatGPT i Google AI: podaje aktualny etap, żeby odpowiedź nie nazywała podpisanej ustawy projektem.
 *  @param {ProjectLike & {number:string}} p @param {string} url @param {string} today */
export function projectQuestion(p, url, today) {
  const { label, hint, law } = projectState(p);
  const what = law ? `ustawę z druku sejmowego nr ${p.number} („${p.title}”)` : `projekt ustawy (druk sejmowy nr ${p.number}) „${p.title}”`;
  return `Wyjaśnij prostym językiem ${what}. Stan na ${today}: ${label}. ${hint}. Przebieg prac: ${url}. ` +
    `Co ${law ? 'zmienia' : 'ma zmienić'} i kogo dotyczy? ` +
    (law ? 'Jeśli nie masz ostatecznego tekstu ustawy, napisz to wyraźnie.' : p.closed ? 'Zaznacz, że projekt nie stał się ustawą.' : 'Zaznacz, że to projekt i jego treść może się jeszcze zmienić.');
}
