// Status aktu po ludzku – wspólne dla aplikacji (src/app) i publicznych stron (api/).
//
// ISAP daje status „obowiązujący” już w dniu ogłoszenia, także aktom, które dopiero wejdą w życie,
// a przy aktach uchylonych sama data wejścia w życie nie znaczy, że akt nadal obowiązuje.

const DEAD = /uchylon|wygaś|nieobowiąz|unieważn/i;

/** Akt już nie obowiązuje (uchylony, wygasły…). */
export const isDead = a => a?.inForce === 'NOT_IN_FORCE' || DEAD.test(a?.status || '');

/** Obwieszczenie z tekstem jednolitym – gdy „wygasa”, traci aktualność tekst, a nie sama ustawa. */
export const isConsolidated = a => /jednolitego tekstu|tekstu jednolitego/i.test(a?.title || '');
export const deadText = a => (isConsolidated(a) ? 'nieaktualny tekst jednolity' : 'już nie obowiązuje');

/** Akt ogłoszony, który jeszcze nie wszedł w życie; today = RRRR-MM-DD (czas polski). */
export const isPending = (a, today) =>
  !isDead(a) && !!a?.entryIntoForce && String(a.entryIntoForce).slice(0, 10) > today;

const ending = type => (/^ustawa/i.test(type || '') ? 'a' : /e$/i.test(String(type || '').split(' ')[0]) ? 'e' : 'y');

/** Status do pokazania: „ogłoszona, jeszcze nie obowiązuje” albo status z ISAP. */
export function statusText(a, today) {
  if (isPending(a, today)) return `ogłoszon${ending(a.type)}, jeszcze nie obowiązuje`;
  if (isDead(a) && isConsolidated(a)) return deadText(a);
  return a?.status || '';
}
