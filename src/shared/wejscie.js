// Wejście w życie etapami – wspólne dla aplikacji (src/app) i publicznych stron (api/).
//
// Część przepisów aktu może obowiązywać wcześniej albo później niż reszta. ISAP zapisuje to zdaniem w polu
// `comments`, np. „1) art. 8 ust. 11 wchodzi w życie 19 maja 2027 r.; 2) art. 7 i art. 27 wchodzą w życie…”.
// Rozbijamy je na daty tylko wtedy, gdy da się odczytać całość. W przeciwnym razie pokazujemy zdanie z ISAP bez zmian.

const MONTHS = ['stycz', 'lut', 'mar', 'kwie', 'maj', 'czerw', 'lip', 'sierp', 'wrze', 'pazdz', 'listop', 'grud'];
const plain = s => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
const STAGE = /^(?:\d+\)\s*)?(.+?),?\s+(?:które\s+)?(?:wchodz\S*|weszł\S*)\s+w\s+[żz]ycie\s+(?:z dniem\s+)?(\d{1,2})\s+(\S+)\s+(\d{4})(?:\s*r)?(?=[\s.,;]|$)(?:[\s.,]*(z mocą od(?: dnia)? \d{1,2} \S+ \d{4}(?: r)?))?[\s.,;]*/i;
const PROVISION = /^(art\.|§|pkt|lp\.|ust\.|lit\.|rozdzia|załącznik)/i;

const isoDate = (day, month, year) => {
  const m = MONTHS.findIndex(x => plain(month).startsWith(x)) + 1;
  const iso = `${year}-${String(m).padStart(2, '0')}-${day.padStart(2, '0')}`;
  const d = new Date(`${iso}T12:00:00Z`);
  return m && !Number.isNaN(d.getTime()) && d.toISOString().startsWith(iso) ? iso : null;
};

/**
 * { stages: [{ date, what }], note }: przepisy z innym terminem niż reszta aktu, od najwcześniejszego,
 * albo samo zdanie z ISAP (note), gdy nie da się go bezpiecznie rozbić.
 */
export function entryStages(a) {
  const none = { stages: [], note: null };
  const text = String(a?.comments || '').replace(/\s+/g, ' ').trim();
  if (!/w [żz]ycie/i.test(text) || /^(obwieszczenie|ogłoszenie|umowa|oświadczenie)/i.test(a?.type || '')) return none;

  const main = String(a.entryIntoForce || '').slice(0, 10);
  const byDate = new Map();
  let rest = text;
  while (rest) {
    const m = rest.match(STAGE);
    const what = m && `${m[1]}${m[5] ? ` (${m[5]}${/ r$/.test(m[5]) ? '.' : ''})` : ''}`.replace(/\bpar\.\s*/gi, '§ ').replace(/(\d)-(\d)/g, '$1–$2').trim();
    const date = m && isoDate(m[2], m[3], m[4]);
    // Rok odległy o ponad 15 lat od terminu głównego to literówka w źródle
    if (!date || !PROVISION.test(what) || /w [żz]ycie/i.test(what) || (main && Math.abs(Number(m[4]) - Number(main.slice(0, 4))) > 15)) return { stages: [], note: text };
    byDate.set(date, byDate.has(date) ? `${byDate.get(date)}; ${what}` : what);
    rest = rest.slice(m[0].length);
  }
  byDate.delete(main);
  return { stages: [...byDate].map(([date, what]) => ({ date, what })).sort((x, y) => x.date.localeCompare(y.date)), note: null };
}

/** Wszystkie terminy razem z głównym (what: null = pozostałe przepisy); pusta lista, gdy akt wchodzi w życie w całości. */
export function entryPlan(a) {
  const { stages } = entryStages(a);
  if (!stages.length || !a.entryIntoForce) return [];
  return [...stages, { date: String(a.entryIntoForce).slice(0, 10), what: null }].sort((x, y) => x.date.localeCompare(y.date));
}

/** Dopisek do listy aktów: „art. 1 od 5.01.2027”, „część przepisów później”. Pusty, gdy wszystkie terminy już minęły. */
export function otherDates(plan, main, today, fmt) {
  const stages = plan.filter(p => p.what);
  if (!stages.length || plan.every(p => p.date <= today)) return '';
  if (stages.length === 1) return `${stages[0].what.length <= 22 ? stages[0].what : 'część przepisów'} od ${fmt(stages[0].date)}`;
  const start = String(main).slice(0, 10);
  if (stages.every(s => s.date > start)) return 'część przepisów później';
  if (stages.every(s => s.date < start)) return 'część przepisów wcześniej';
  return 'część przepisów w innych terminach';
}

/**
 * Terminy części przepisów do kalendarza: [{ date, what }]. Gdy uwagi ISAP nie dają się odczytać w całości, bierzemy z numerowanej listy
 * te punkty, które są jednoznaczne; reszta (np. „z dniem określonym w komunikacie”) nie trafia do kalendarza, ale jej treść jest na stronie aktu.
 */
export function partDates(a) {
  const { stages, note } = entryStages(a);
  const [head, ...items] = `\n${String(a?.comments || '')}`.split(/\n\s*(?=\d+[a-z]?\)\s)/);
  const scope = /^(§|par\.|art\.)\s*(\d+[a-z]*)\s*(?:w zakresie)?\s*:$/i.exec(head.trim());   // „§ 1: 1) pkt 3 wchodzi…”
  if (!note && !scope) return stages.filter(s => !/z dniem/i.test(s.what));
  const byDate = new Map();
  for (const item of items) {
    const [one, ...more] = entryStages({ ...a, comments: item.replace(/^\d+[a-z]?\)\s*/, '').replace(/\s+[-–]\s+(?=wchodz)/, ' ') }).stages;
    if (!one || more.length || /z dniem/i.test(one.what)) continue;
    const what = scope ? `${/^art/i.test(scope[1]) ? 'art.' : '§'} ${scope[2]} ${one.what}` : one.what;
    byDate.set(one.date, byDate.has(one.date) ? `${byDate.get(one.date)}; ${what}` : what);
  }
  return [...byDate].map(([date, what]) => ({ date, what })).sort((x, y) => x.date.localeCompare(y.date));
}

/** „tylko art. 7, art. 8 ust. 1–10 i dalsze”: długi wykaz ucinamy po całym przepisie. @param {string} what */
export const onlyParts = what => `tylko ${what.length > 90 ? `${what.slice(0, 88).replace(/(?:[,;]| oraz | i )[^,;]*$/, '')} i dalsze` : what}`;
