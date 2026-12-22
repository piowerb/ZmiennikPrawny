import { useMemo, useState } from 'react';
import { ArrowDownIcon, ArrowUpIcon, FileTextIcon } from 'lucide-react';
import { LegalAct } from '../types/LegalAct';
import { CATEGORY_META, Highlight, daysFromToday, effectiveShort, fmt, otherDates } from '../lib/text';

// Widok tabeli (tylko komputer): dużo aktów naraz, sortowanie po kolumnach.
type Column = 'position' | 'category' | 'title' | 'published' | 'effective';

const COLUMNS: { id: Column; label: string; cls: string }[] = [
  { id: 'position', label: 'Pozycja', cls: 'w-[132px]' },
  { id: 'category', label: 'Rodzaj', cls: 'w-[136px]' },
  { id: 'title', label: 'Tytuł', cls: '' },
  { id: 'published', label: 'Ogłoszono', cls: 'w-[116px]' },
  { id: 'effective', label: 'W życie od', cls: 'w-[126px]' },
];

/** Wartość do sortowania; brak daty zawsze ląduje na końcu. */
const sortValue = (a: LegalAct, c: Column): string | number | undefined => {
  if (c === 'position') return a.year * 100000 + a.position;
  if (c === 'category') return CATEGORY_META[a.category].label;
  if (c === 'title') return a.title;
  if (c === 'published') return a.publicationKnown ? a.publicationDate.slice(0, 10) : undefined;
  return a.effectiveDate?.slice(0, 10);
};

interface Props {
  acts: LegalAct[];
  search: string;
  /** Jak akty są ułożone na starcie: od najnowszych czy od najbliższego wejścia w życie */
  order: 'published' | 'effective';
  heading?: string;
  onOpen: (act: LegalAct) => void;
}

// Sortowanie zostaje po powrocie ze szczegółów aktu (tabela jest wtedy rysowana od nowa)
const lastSort = new Map<string, { col: Column; asc: boolean }>();

export function ActTable({ acts, search, order, heading, onOpen }: Props) {
  const [sort, setSort] = useState(() => lastSort.get(order) ?? { col: order as Column, asc: order === 'effective' });

  const rows = useMemo(() => {
    const dir = sort.asc ? 1 : -1;
    return [...acts].sort((a, b) => {
      const x = sortValue(a, sort.col), y = sortValue(b, sort.col);
      if (x === undefined || y === undefined) return x === y ? 0 : x === undefined ? 1 : -1;
      const c = typeof x === 'number' ? x - (y as number) : x.localeCompare(y as string, 'pl');
      return c * dir || b.year - a.year || b.position - a.position;
    });
  }, [acts, sort]);

  // Pierwsze kliknięcie daty lub pozycji pokazuje najnowsze, a tytułu i rodzaju – od A do Z
  const toggle = (col: Column) => {
    const next = sort.col === col ? { col, asc: !sort.asc } : { col, asc: col === 'title' || col === 'category' };
    lastSort.set(order, next);
    setSort(next);
  };

  return (
    <section aria-label={heading ?? 'Tabela aktów'} className="px-4 pb-2">
      {heading && <h2 className="pt-6 pb-2 text-sm font-semibold text-gray-700 dark:text-[#d8dfda]">{heading} <span className="font-normal text-gray-500 dark:text-[#b4beb8]">· {acts.length}</span></h2>}
      <table className="w-full table-fixed border-separate border-spacing-0 text-left text-sm">
        <thead>
          <tr>
            {COLUMNS.map(c => {
              const on = sort.col === c.id;
              return (
                <th key={c.id} scope="col" aria-sort={on ? (sort.asc ? 'ascending' : 'descending') : 'none'}
                  className={`${c.cls} sticky top-0 z-10 p-0 font-semibold bg-gray-50 border-y border-gray-200 text-gray-600 dark:bg-[#1c2320] dark:border-[#3a4640] dark:text-[#b4beb8]`}>
                  <button type="button" onClick={() => toggle(c.id)}
                    className={`w-full min-h-[40px] px-3 flex items-center gap-1 text-left text-[13px] hover:text-[#005130] dark:hover:text-[#6fd3a2] ${on ? 'text-[#005130] dark:text-[#6fd3a2]' : ''}`}>
                    {c.label}
                    {on && (sort.asc ? <ArrowUpIcon className="w-3.5 h-3.5" aria-hidden /> : <ArrowDownIcon className="w-3.5 h-3.5" aria-hidden />)}
                  </button>
                </th>
              );
            })}
            <th scope="col" className="w-[60px] sticky top-0 z-10 px-3 text-[13px] font-semibold bg-gray-50 border-y border-gray-200 text-gray-600 dark:bg-[#1c2320] dark:border-[#3a4640] dark:text-[#b4beb8]">PDF</th>
          </tr>
        </thead>
        <tbody>
          {rows.map(a => {
            const td = 'px-3 py-2.5 align-top border-b border-gray-200 dark:border-[#3a4640]';
            const note = !a.effectiveDate ? '' : a.dead ? 'już nie obowiązuje' : daysFromToday(a.effectiveDate) >= 0 ? effectiveShort(a.effectiveDate) : '';
            return (
              <tr key={a.id} onClick={e => { if (!(e.target as HTMLElement).closest('a') && !window.getSelection()?.toString()) onOpen(a); }}
                className="cursor-pointer hover:bg-gray-50 dark:hover:bg-[#202825]">
                <td className={`${td} whitespace-nowrap tabular-nums text-gray-600 dark:text-[#b4beb8]`}>{a.year} poz. <span className="font-medium text-gray-900 dark:text-[#f0f3f1]">{a.position}</span></td>
                <td className={td}><span className={`inline-block text-xs px-2 py-0.5 rounded-full font-medium ${CATEGORY_META[a.category].cls}`}>{CATEGORY_META[a.category].label}</span></td>
                <td className={`${td} leading-snug`}>
                  <a href={`#/${a.id}`} onClick={e => { if (e.metaKey || e.ctrlKey || e.shiftKey) return; e.preventDefault(); onOpen(a); }}
                    className="font-medium text-gray-900 hover:text-[#005130] hover:underline underline-offset-2 dark:text-[#f0f3f1] dark:hover:text-[#6fd3a2]"><Highlight text={a.title} query={search} /></a>
                </td>
                <td className={`${td} whitespace-nowrap tabular-nums text-gray-600 dark:text-[#b4beb8]`}>{a.publicationKnown ? fmt(a.publicationDate) : 'brak danych'}</td>
                <td className={`${td} tabular-nums text-gray-600 dark:text-[#b4beb8]`}>
                  {a.effectiveDate ? fmt(a.effectiveDate) : 'brak danych'}
                  {note && <span className={`block text-xs mt-0.5 ${a.dead ? '' : 'font-medium text-[#005130] dark:text-[#6fd3a2]'}`}>{note}</span>}
                  {!a.dead && otherDates(a) && <span className="block text-xs mt-0.5">{otherDates(a)}</span>}
                </td>
                <td className={td}>
                  {a.pdfUrl && <a href={a.pdfUrl} target="_blank" rel="noopener noreferrer" aria-label={`PDF: ${a.journalNumber}`}
                    className="inline-grid place-items-center w-9 h-9 -my-2 -ml-1 rounded-lg text-[#005130] hover:bg-[#e6f4ed] dark:text-[#6fd3a2] dark:hover:bg-[#1d4631]"><FileTextIcon className="w-[18px] h-[18px]" aria-hidden /></a>}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </section>
  );
}
