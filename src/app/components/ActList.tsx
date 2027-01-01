import { startTransition, useEffect, useState } from 'react';
import { LegalAct } from '../types/LegalAct';
import { isConsolidated } from '../../shared/status.js';
import { onlyParts } from '../../shared/wejscie.js';
import { CATEGORY, Highlight, dayHeading, daysFromToday, effectiveShort, fmtLong, inForceFrom, lead, listTitle, otherDates } from '../lib/text';
import { Message } from './ui';

interface Props {
  acts: LegalAct[];
  search: string;
  /** 'published' grupuje po dacie publikacji, 'effective' po dacie wejścia w życie,
   *  'none' – jedna sekcja z nagłówkiem `heading` (wyniki z całego Dziennika Ustaw) */
  groupBy: 'published' | 'effective' | 'none';
  heading?: string;
  /** Teksty jednolite zwinięte na końcu dnia: tylko zbierają zmiany w jednym miejscu, więc prawa nie zmieniają */
  foldTexts?: boolean;
  /** Dzień z wieloma aktami (1 stycznia bywa ich ponad sto) pokazuje najpierw kilka, żeby następne dni nie były daleko w dole */
  foldLong?: boolean;
  onOpen: (act: LegalAct) => void;
  empty?: Parameters<typeof Message>[0];
}

export const daySection = (iso: string) => `dzien-${iso.slice(0, 10)}`;

// Przy pierwszym otwarciu najpierw rysuje się to, co mieści się na ekranie, a reszta listy zaraz potem.
// Później (powrót z aktu, zmiana zakładki) lista jest od razu cała, żeby wrócić w to samo miejsce.
const FIRST = 16;
let started = false;
const LONG = 10, SHORT = 6;
const opened = new Set<string>(); // rozwinięte listy zostają rozwinięte po powrocie z aktu

/** Rozkład: dzień po lewej (na telefonie nad listą), akty po prawej. Dzień zostaje widoczny przy przewijaniu. */
export function ActList({ acts: all, search, groupBy, heading, foldTexts, foldLong, onOpen, empty }: Props) {
  const [whole, setWhole] = useState(started);
  useEffect(() => {
    if (whole) return;
    const t = setTimeout(() => { started = true; startTransition(() => setWhole(true)); }, 300);
    return () => clearTimeout(t);
  }, [whole]);
  const acts = whole ? all : all.slice(0, FIRST);
  if (acts.length === 0) return empty ? <Message {...empty} /> : null;

  const groups: { id?: string; date: string; name: string; items: LegalAct[] }[] = [];
  if (groupBy === 'none') groups.push({ date: heading ?? '', name: '', items: acts });
  else for (const a of acts) {
    const iso = groupBy === 'effective' ? a.effectiveDate! : a.publicationDate;
    const id = daySection(iso);
    const last = groups[groups.length - 1];
    if (last && last.id === id) last.items.push(a);
    else {
      const h = dayHeading(iso);
      groups.push({ id, date: h.date, name: groupBy === 'effective' && daysFromToday(iso) > 1 ? `${h.name}, ${effectiveShort(iso)}` : h.name, items: [a] });
    }
  }

  return groups.map(g => {
    const texts = foldTexts ? g.items.filter(isConsolidated) : [];
    const shown = g.items.filter(a => !texts.includes(a));
    const rest = foldLong && shown.length > LONG ? shown.splice(SHORT) : [];
    const fold = (key: string, label: string, list: LegalAct[]) => list.length > 0 && (
      <li>
        <details className="teksty" open={opened.has(key)} onToggle={e => { if (e.currentTarget.open) opened.add(key); else opened.delete(key); }}>
          <summary>{label}</summary>
          <ul>{rows(list)}</ul>
        </details>
      </li>
    );
    const rows = (list: LegalAct[]) => list.map(a => <li key={a.id}><ActRow act={a} search={search} groupBy={groupBy} onOpen={onOpen} /></li>);
    return (
    <section key={g.id ?? 'all'} id={g.id} aria-label={[g.date, g.name].filter(Boolean).join(', ')} className="pod-naglowkiem mb-10 md:mb-14 md:grid md:grid-cols-[200px_1fr] md:gap-8 lg:gap-16">
      <div className="sticky top-(--gora) z-10 -mx-5 bg-white/95 px-5 backdrop-blur-xl sm:-mx-6 sm:px-6 md:static md:m-0 md:bg-transparent md:p-0 md:backdrop-blur-none">
        <h2 className="flex items-baseline justify-between gap-4 py-2.5 md:sticky md:top-(--gora) md:block md:py-3">
          <span className="text-[21px] font-semibold leading-tight tracking-[-.018em] md:block md:text-[28px]">{g.date}</span>
          {g.name && <span className="small font-normal md:mt-1 md:block">{g.name}</span>}
        </h2>
      </div>
      <ul>
        {rows(shown)}
        {fold(`${g.id} reszta`, `Pozostałe akty z tego dnia (${rest.length})`, rest)}
        {fold(`${g.id} teksty`, `${texts.length} ${textsLabel(texts.length)}`, texts)}
      </ul>
    </section>
    );
  });
}

const textsLabel = (n: number) => (n === 1 ? 'tekst jednolity' : n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 12 || n % 100 > 14) ? 'teksty jednolite' : 'tekstów jednolitych');

function ActRow({ act: a, search, groupBy, onOpen }: { act: LegalAct; search: string; groupBy: Props['groupBy']; onOpen: Props['onOpen'] }) {
  const thisYear = a.year === new Date().getFullYear();
  const number = groupBy === 'none' || (groupBy === 'effective' && !thisYear) ? `${a.year} poz. ${a.position}` : `poz. ${a.position}`;
  // W „Kalendarzu” data wejścia w życie jest już w nagłówku, więc przy tytule stoi data ogłoszenia
  // Tekst jednolity tylko zbiera zmiany w jednym miejscu, więc nie ma własnej daty wejścia w życie
  const consolidated = isConsolidated(a) && !a.dead && !a.effectiveDate;
  const when = groupBy === 'effective' ? '' : consolidated ? 'tekst jednolity' : inForceFrom(a);
  const published = groupBy === 'effective' ? `ogłoszono ${fmtLong(a.publicationDate, daysFromToday(a.publicationDate) < -180)}` : '';
  const note = consolidated ? (groupBy === 'none' ? 'aktualny' : '') : a.dead ? '' : a.part ? onlyParts(a.part.what) : otherDates(a);
  const ahead = !a.dead && !!a.effectiveDate && daysFromToday(a.effectiveDate) >= 0;
  return (
    <a
      href={`#/${a.id}`}
      onClick={e => { if (e.metaKey || e.ctrlKey || e.shiftKey) return; e.preventDefault(); onOpen(a.part?.act ?? a); }}
      className="wiersz lg:flex lg:gap-6 lg:py-4"
    >
      {when && (
        <span className="hidden w-[184px] shrink-0 lg:block">
          <span className={ahead ? 'font-semibold' : 'text-muted'}>{when}</span>
          {note && <span className="small block">{note}</span>}
        </span>
      )}
      <span className="block min-w-0 flex-1 leading-[1.42] lg:leading-normal">
        {a.note && <span className="block max-w-[680px]">{lead(a.note)}</span>}
        <span className={a.note ? 'small mt-0.5 line-clamp-2 max-w-[680px]' : ''}><Highlight text={listTitle(a.title)} query={search} /></span>
        {!when && note && <span className="small hidden lg:block">{note}</span>}
      </span>
      <span className="small mt-1 block lg:hidden">
        {when && <><span className={ahead ? 'font-semibold text-ink' : ''}>{when}</span>, </>}{[number, published, note].filter(Boolean).join(', ')}
      </span>
      <span className="small hidden w-[168px] shrink-0 pt-0.5 text-right lg:block">{number}<span className="block">{published || CATEGORY[a.category]}</span></span>
    </a>
  );
}
