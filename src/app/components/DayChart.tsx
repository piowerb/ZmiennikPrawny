import { LegalAct } from '../types/LegalAct';
import { daysFromToday, fmtLong } from '../lib/text';
import { daySection } from './ActList';

const DAY = 86400000;
const WEEKDAYS = ['nd', 'pn', 'wt', 'śr', 'cz', 'pt', 'sb'];

/** Wykres w „Kalendarzu”: jeden kwadrat to jeden akt, a dzień przewija listę do swojej sekcji. Pod nim są dalsze miesiące, aż do ostatniego znanego terminu. */
export function DayChart({ acts, days }: { acts: LegalAct[]; days: number }) {
  const list = Array.from({ length: days + 1 }, (_, i) => {
    const iso = new Date(Date.now() + i * DAY).toLocaleDateString('sv-SE');
    const items = acts.filter(a => daysFromToday(a.effectiveDate!) === i);
    return { iso, date: new Date(`${iso}T12:00:00`), laws: items.filter(a => a.category === 'ustawa').length, all: items.length };
  });
  // Tyle kwadratów w rzędzie, żeby najwyższy słupek zmieścił się na wykresie (pole 32 × 72)
  const max = Math.max(...list.map(d => d.all));
  let cols = 5;
  while (Math.ceil(max / cols) * 32 / cols > 72) cols++;
  const unit = 32 / cols;
  const height = Math.max(24, Math.ceil(max / cols) * unit);
  const scrollTo = (iso: string) => document.getElementById(daySection(iso))?.scrollIntoView({
    behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'start',
  });
  // Pierwszy termin w każdym miesiącu po ostatnim dniu wykresu, a dalej w każdym roku
  const end = list[days].iso, year = end.slice(0, 4);
  const later = new Map<string, string>();
  for (const a of acts) {
    const iso = a.effectiveDate!.slice(0, 10), key = iso.startsWith(year) ? iso.slice(0, 7) : iso.slice(0, 4);
    if (iso > end && !later.has(key)) later.set(key, iso);
  }
  const label = (key: string) => (key.length === 4 ? key : key === end.slice(0, 7) ? `po ${fmtLong(end, false)}`
    : new Date(`${key}-15T12:00:00`).toLocaleDateString('pl-PL', { month: 'long' }));
  return (
    <div className="mb-8 rounded-2xl bg-green px-3 pb-3 pt-5 text-white sm:px-6 lg:mb-14 lg:px-8 lg:pt-8">
      <div className="grid" style={{ gridTemplateColumns: `repeat(${days + 1}, minmax(0, 1fr))` }} role="group" aria-label={`Najbliższe ${days} dni`}>
        {list.map(d => {
          const body = (
            <>
              <svg viewBox={`0 0 32 ${height}`} aria-hidden className="mx-auto w-full max-w-[48px]">
                {Array.from({ length: d.all }, (_, i) => (
                  <rect key={i} x={(32 - Math.min(d.all, cols) * unit) / 2 + (i % cols) * unit} y={height - (Math.floor(i / cols) + 1) * unit} width={unit * .84} height={unit * .84}
                    className={i < d.laws ? 'fill-white' : 'fill-kwadrat'} />
                ))}
              </svg>
              <span className="mt-2 block border-t border-white/40 pt-2 text-[15px] leading-tight" aria-hidden>
                {d.date.getDate()}<span className="block text-[13px]">{WEEKDAYS[d.date.getDay()]}</span>
              </span>
            </>
          );
          return d.all ? (
            <button key={d.iso} type="button" onClick={() => scrollTo(d.iso)} className="min-w-0 rounded-md pb-2 font-semibold transition-colors hover:bg-white/10 focus-visible:outline-white">
              <span className="sr-only">{fmtLong(d.iso, false)}, liczba aktów: {d.all}</span>{body}
            </button>
          ) : <div key={d.iso} className="min-w-0 pb-2 text-center text-na-zieleni">{body}</div>;
        })}
      </div>
      <p className="px-1 pb-1 pt-1 text-[15px] leading-snug text-na-zieleni">Jeden kwadrat to jeden akt, białe to ustawy. Wybierz dzień, żeby przejść do listy.</p>
      {later.size > 0 && (
        <p className="flex flex-wrap items-baseline gap-x-4 px-1 text-[15px]">
          <span className="text-na-zieleni">Później:</span>
          {[...later].map(([key, iso]) => <button key={key} type="button" onClick={() => scrollTo(iso)} className="py-2 font-semibold underline decoration-white/40 underline-offset-4 hover:decoration-white focus-visible:outline-white">{label(key)}</button>)}
        </p>
      )}
    </div>
  );
}
