// API Sejmu podaje czasem zły rok ogłoszenia: DU/2026/1760 miał datę 22.12.2027, więc przez rok stałby na górze listy.
// Akt już ogłoszony nie może mieć daty z przyszłości, a właściwy rok jest w jego adresie (rocznik Dziennika Ustaw).

// Data wejścia w życie w ISAP też bywa błędna albo jej brakuje. 31 grudnia 2026 r. porównaliśmy z tekstem aktu daty ustaw i rozporządzeń
// z lat 2025–2026: 2401 było zgodnych, 77 nie dało się odczytać, a tych 19 trzeba było poprawić. Nowe akty sprawdza budowa strony (api/_data_z_tekstu.js).
const TEXT_DATES = new Map(Object.entries({
  'DU/2025/333': '2025-03-18', 'DU/2025/564': '2025-04-29', 'DU/2025/613': '2025-05-10', 'DU/2025/739': '2025-06-06', 'DU/2025/793': '2025-07-03',
  'DU/2025/845': '2025-07-01', 'DU/2025/965': '2026-06-14', 'DU/2025/1074': '2025-08-08', 'DU/2025/1075': '2025-08-08', 'DU/2025/1076': '2025-08-07',
  'DU/2025/1091': '2025-08-11', 'DU/2025/1255': '2026-01-01', 'DU/2025/1285': '2025-10-01', 'DU/2025/1325': '2025-10-01', 'DU/2025/1446': '2025-11-06',
  'DU/2025/1522': '2026-02-06', 'DU/2025/1600': '2026-12-04', 'DU/2025/1790': '2025-12-17', 'DU/2026/1233': '2026-09-23',
}));

/** Dopisuje daty odczytane z tekstu nowych aktów: { 'DU/2027/5': '2027-01-20' }. @param {Record<string, string>} [dates] */
export function addDates(dates) {
  for (const [eli, date] of Object.entries(dates ?? {})) if (/^\d{4}-\d\d-\d\d$/.test(date)) TEXT_DATES.set(eli, date);
}
/** Akty, których data z tekstu przypada tego dnia, choć ISAP podaje inną. @param {string} date */
export const actsFixedTo = date => [...TEXT_DATES].filter(([, d]) => d === date).map(([eli]) => eli);

const plDay = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Warsaw' });

/** Ten sam akt z poprawionymi datami; dobre zostają bez zmian. `isapDate` to błędna data z ISAP ('' – gdy jej tam nie ma). */
export function fixDates(a, today = plDay.format(new Date())) {
  const fixed = fixYear(a, today), date = a && TEXT_DATES.get(a.ELI ?? `DU/${a.year}/${a.pos}`);
  return date && date !== fixed.entryIntoForce ? { ...fixed, entryIntoForce: date, isapDate: fixed.entryIntoForce ?? '' } : fixed;
}

function fixYear(a, today) {
  if (!a?.year || !(a.promulgation > today)) return a;
  const shift = Number(a.promulgation.slice(0, 4)) - a.year;
  const back = iso => (iso > today ? `${Number(iso.slice(0, 4)) - shift}${iso.slice(4)}` : iso);
  const promulgation = back(a.promulgation);
  return shift > 0 && promulgation <= today ? { ...a, promulgation, announcementDate: back(a.announcementDate) } : a;
}
