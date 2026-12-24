// API Sejmu podaje czasem zły rok ogłoszenia: DU/2026/1760 miał datę 22.12.2027, więc przez rok stałby na górze listy.
// Akt już ogłoszony nie może mieć daty z przyszłości, a właściwy rok jest w jego adresie (rocznik Dziennika Ustaw).

const plDay = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Warsaw' });

/** Ten sam akt z poprawionym rokiem ogłoszenia i wydania; dobre daty zostają bez zmian. */
export function fixDates(a, today = plDay.format(new Date())) {
  if (!a?.year || !(a.promulgation > today)) return a;
  const shift = Number(a.promulgation.slice(0, 4)) - a.year;
  const back = iso => (iso > today ? `${Number(iso.slice(0, 4)) - shift}${iso.slice(4)}` : iso);
  const promulgation = back(a.promulgation);
  return shift > 0 && promulgation <= today ? { ...a, promulgation, announcementDate: back(a.announcementDate) } : a;
}
