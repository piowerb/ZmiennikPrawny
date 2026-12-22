// Status aktu po ludzku – wspólne dla aplikacji (src/app) i publicznych stron (api/).
//
// ISAP daje status „obowiązujący” już w dniu ogłoszenia, także aktom, które dopiero wejdą w życie,
// a przy aktach uchylonych sama data wejścia w życie nie znaczy, że akt nadal obowiązuje.

import { entryStages } from './wejscie.js';

const DEAD = /uchylon|wygaś|nieobowiąz|unieważn/i;

/** Akt już nie obowiązuje (uchylony, wygasły…). */
export const isDead = a => a?.inForce === 'NOT_IN_FORCE' || DEAD.test(a?.status || '');

/** Obwieszczenie z tekstem jednolitym – gdy „wygasa”, traci aktualność tekst, a nie sama ustawa. */
export const isConsolidated = a => /jednolitego tekstu|tekstu jednolitego/i.test(a?.title || '');
export const deadText = a => (isConsolidated(a) ? 'nieaktualny tekst jednolity' : 'już nie obowiązuje');

/** Akt ogłoszony, który jeszcze nie wszedł w życie; today = RRRR-MM-DD (czas polski). */
export const isPending = (a, today) =>
  !isDead(a) && !!a?.entryIntoForce && String(a.entryIntoForce).slice(0, 10) > today;

/** Termin główny dopiero nadejdzie, ale część przepisów już obowiązuje. */
export const isPartlyInForce = (a, today) => isPending(a, today) && entryStages(a).stages.some(s => s.date <= today);

const ending = type => (/^ustawa/i.test(type || '') ? 'a' : /e$/i.test(String(type || '').split(' ')[0]) ? 'e' : 'y');

/** Status do pokazania: „ogłoszona, jeszcze nie obowiązuje” albo status z ISAP. */
export function statusText(a, today) {
  if (isPartlyInForce(a, today)) return `ogłoszon${ending(a.type)}, obowiązuje tylko część przepisów`;
  if (isPending(a, today)) return `ogłoszon${ending(a.type)}, jeszcze nie obowiązuje`;
  if (isDead(a) && isConsolidated(a)) return deadText(a);
  return a?.status || '';
}

const DU = /^DU\/(\d{4})\/(\d{1,5})$/;
const refs = (a, name) => (a?.references?.[name] || []).map(r => DU.exec(r?.id || '')).filter(Boolean)
  .map(m => ({ year: Number(m[1]), pos: Number(m[2]) }));

/**
 * Gdzie szukać obowiązującej treści, gdy ktoś trafił na stary tekst:
 * przy ustawie – najnowszy tekst jednolity, przy nieaktualnym tekście jednolitym – ustawa, której dotyczył.
 */
export function newerText(a) {
  const latest = refs(a, 'Inf. o tekście jednolitym').sort((x, y) => y.year - x.year || y.pos - x.pos)[0];
  if (latest && !isDead(a)) return { ...latest, kind: 'consolidated' };
  const base = isDead(a) && isConsolidated(a) && refs(a, 'Tekst jednolity dla aktu')[0];
  return base ? { ...base, kind: 'base' } : null;
}
