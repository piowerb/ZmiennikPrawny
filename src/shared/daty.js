// API Sejmu podaje czasem zły rok ogłoszenia: DU/2026/1760 miał datę 22.12.2027, więc przez rok stałby na górze listy.
// Akt już ogłoszony nie może mieć daty z przyszłości, a właściwy rok jest w jego adresie (rocznik Dziennika Ustaw).

// Mylą się też same dni. 31 grudnia 2026 r. porównaliśmy z PDF-ami Dziennika Ustaw wszystkie 3716 aktów z lat 2025–2026.
// Tu stoi to, co się nie zgadzało: [data ogłoszenia z nagłówka, data wejścia w życie z ostatniego przepisu]; null – w ISAP jest dobra.
// Nowe akty sprawdza budowa strony (api/_data_z_tekstu.js).
/** @type {Map<string, (string | null)[]>} */
const FROM_TEXT = new Map(Object.entries({
  'DU/2025/26': ['2025-01-09', null],
  'DU/2025/85': ['2025-01-22', null],
  'DU/2025/109': ['2025-01-27', null],
  'DU/2025/329': ['2025-03-17', '2025-03-18'],
  'DU/2025/333': [null, '2025-03-18'],
  'DU/2025/404': ['2025-03-27', null],
  'DU/2025/564': [null, '2025-04-29'],
  'DU/2025/613': [null, '2025-05-10'],
  'DU/2025/728': ['2025-06-03', null],
  'DU/2025/739': [null, '2025-06-06'],
  'DU/2025/793': [null, '2025-07-03'],
  'DU/2025/798': ['2025-06-18', null],
  'DU/2025/817': ['2025-06-24', null],
  'DU/2025/845': [null, '2025-07-01'],
  'DU/2025/874': ['2025-07-03', null],
  'DU/2025/965': [null, '2026-06-14'],
  'DU/2025/1065': ['2025-08-05', null],
  'DU/2025/1074': ['2025-08-06', null],
  'DU/2025/1075': ['2025-08-06', null],
  'DU/2025/1076': ['2025-08-06', null],
  'DU/2025/1091': [null, '2025-08-11'],
  'DU/2025/1136': ['2025-08-19', null],
  'DU/2025/1255': [null, '2026-01-01'],
  'DU/2025/1273': ['2025-09-23', null],
  'DU/2025/1285': [null, '2025-10-01'],
  'DU/2025/1325': [null, '2025-10-01'],
  'DU/2025/1329': ['2025-10-01', null],
  'DU/2025/1400': ['2025-10-16', null],
  'DU/2025/1446': [null, '2025-11-06'],
  'DU/2025/1454': ['2025-10-23', null],
  'DU/2025/1522': [null, '2026-02-06'],
  'DU/2025/1562': ['2025-11-17', null],
  'DU/2025/1600': [null, '2026-12-04'],
  'DU/2025/1684': ['2025-12-03', null],
  'DU/2025/1790': [null, '2025-12-17'],
  'DU/2026/233': ['2026-02-27', null],
  'DU/2026/295': ['2026-03-10', null],
  'DU/2026/348': ['2026-03-17', null],
  'DU/2026/545': ['2026-04-21', null],
  'DU/2026/671': ['2026-05-22', null],
  'DU/2026/834': ['2026-06-24', null],
  'DU/2026/1233': [null, '2026-09-23'],
  'DU/2026/1258': ['2026-09-28', null],
  'DU/2026/1541': ['2026-11-23', null],
  'DU/2026/1551': ['2026-11-25', null],
}));

const isDate = d => typeof d === 'string' && /^\d{4}-\d\d-\d\d$/.test(d);

/** Dopisuje daty odczytane z tekstu nowych aktów: { 'DU/2027/5': ['2027-01-05', '2027-01-20'] }. @param {Record<string, (string | null)[]>} [dates] */
export function addDates(dates) {
  for (const [eli, pair] of Object.entries(dates ?? {})) if (Array.isArray(pair)) FROM_TEXT.set(eli, [0, 1].map(i => (isDate(pair[i]) ? pair[i] : null)));
}
/** Akty, których data z tekstu (0 – ogłoszenie, 1 – wejście w życie) mieści się w tych dniach; ISAP może podawać inną. @param {0 | 1} which @param {string} from @param {string} to */
export const actsDated = (which, from, to = from) => [...FROM_TEXT].filter(([, p]) => p[which] && p[which] >= from && p[which] <= to).map(([eli]) => eli);

const plDay = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Warsaw' });

/** Ten sam akt z poprawionymi datami; dobre zostają bez zmian. `isap` to błędne daty z ISAP ('' – gdy żadnej tam nie ma). */
export function fixDates(a, today = plDay.format(new Date())) {
  const act = fixYear(a, today), pair = a && FROM_TEXT.get(a.ELI ?? `DU/${a.year}/${a.pos}`);
  if (!pair) return act;
  const isap = {};
  for (const [i, field] of [[0, 'promulgation'], [1, 'entryIntoForce']]) if (pair[i] && pair[i] !== act[field]) isap[field] = act[field] ?? '';
  return Object.keys(isap).length ? { ...act, ...('promulgation' in isap ? { promulgation: pair[0] } : {}), ...('entryIntoForce' in isap ? { entryIntoForce: pair[1] } : {}), isap } : act;
}

function fixYear(a, today) {
  if (!a?.year || !(a.promulgation > today)) return a;
  const shift = Number(a.promulgation.slice(0, 4)) - a.year;
  const back = iso => (iso > today ? `${Number(iso.slice(0, 4)) - shift}${iso.slice(4)}` : iso);
  const promulgation = back(a.promulgation);
  return shift > 0 && promulgation <= today ? { ...a, promulgation, announcementDate: back(a.announcementDate) } : a;
}
