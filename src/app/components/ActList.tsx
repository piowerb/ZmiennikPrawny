import type { ReactNode } from 'react';
import { ChevronRightIcon } from 'lucide-react';
import { LegalAct } from '../types/LegalAct';
import { TopicIcon } from '../lib/topicIcon';
import { isConsolidated } from '../../shared/status.js';
import { CATEGORY_META, Highlight, dayHeading, daysFromToday, effectiveLabel, fmt, otherDates, publishedLabel } from '../lib/text';

interface Props {
  acts: LegalAct[];
  search: string;
  /** 'published' grupuje po dacie publikacji, 'effective' po dacie wejścia w życie,
   *  'none' – jedna sekcja z nagłówkiem `heading` (wyniki z całego Dziennika Ustaw) */
  groupBy: 'published' | 'effective' | 'none';
  heading?: string;
  onOpen: (act: LegalAct) => void;
  empty: { title: string; text: string; action?: { label: string; onClick: () => void } };
}

export function EmptyState({ title, text, action }: Props['empty']) {
  return (
    <div className="px-6 py-16 text-center">
      <p className="font-medium text-gray-800 dark:text-[#f0f3f1]">{title}</p>
      <p className="text-sm mt-1 text-gray-500 dark:text-[#b4beb8] text-balance">{text}</p>
      {action && (
        <button onClick={action.onClick} className="mt-4 px-4 min-h-[44px] rounded-xl text-sm font-medium text-[#005130] bg-[#e6f4ed] hover:bg-[#d7ede2] dark:text-[#6fd3a2] dark:bg-[#1d4631] dark:hover:bg-[#25573e]">
          {action.label}
        </button>
      )}
    </div>
  );
}

export function ActList({ acts, search, groupBy, heading, onOpen, empty }: Props) {
  if (acts.length === 0) return <EmptyState {...empty} />;

  const groups: { key: string; heading: string; items: LegalAct[] }[] = [];
  if (groupBy === 'none') groups.push({ key: 'all', heading: heading ?? '', items: acts });
  else for (const a of acts) {
    const date = groupBy === 'effective' ? a.effectiveDate! : a.publicationDate;
    const key = date.slice(0, 10);
    const last = groups[groups.length - 1];
    if (last && last.key === key) last.items.push(a);
    else groups.push({ key, heading: dayHeading(date), items: [a] });
  }

  return (
    <div>
      {groups.map(g => (
        <section key={g.key} aria-label={g.heading}>
          <h2 className="sticky top-0 z-10 px-4 py-2 text-xs font-semibold uppercase tracking-wide text-gray-500 bg-gray-50/95 backdrop-blur border-y border-gray-200 dark:bg-[#1c2320]/95 dark:text-[#b4beb8] dark:border-[#3a4640]">
            {groupBy === 'effective' ? `Wchodzi w życie: ${g.heading.toLowerCase()}` : g.heading}
            <span className="ml-2 font-normal normal-case tracking-normal">· {g.items.length}</span>
          </h2>
          <ul className="divide-y divide-gray-200 dark:divide-[#3a4640]">
            {g.items.map(a => (
              <li key={a.id}>
                <ActRow act={a} search={search} groupBy={groupBy} onOpen={onOpen} />
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}

function ActRow({ act: a, search, groupBy, onOpen }: { act: LegalAct; search: string; groupBy: Props['groupBy']; onOpen: Props['onOpen'] }) {
  const cat = CATEGORY_META[a.category];
  return (
    <button
      onClick={() => onOpen(a)}
      className="w-full px-4 py-4 text-left flex items-start gap-3 hover:bg-gray-50 dark:hover:bg-[#202825] transition-colors"
    >
      <div className="flex-1 min-w-0">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className={`text-xs px-2 py-0.5 rounded-full font-medium ${cat.cls}`}>{cat.label}</span>
          {groupBy === 'none' && a.status && a.status !== 'obowiązujący' && (
            <span className="text-xs px-2 py-0.5 rounded-full font-medium bg-gray-100 text-gray-600 dark:bg-[#2f3a35] dark:text-[#b4beb8]">{a.status}</span>
          )}
          {groupBy === 'none' && isConsolidated(a) && !a.dead && (
            <span className="text-xs px-2 py-0.5 rounded-full font-medium bg-[#e6f4ed] text-[#005130] dark:bg-[#1d4631] dark:text-[#6fd3a2]">Aktualny tekst jednolity</span>
          )}
          {a.isNew && (
            <span className="text-xs px-2 py-0.5 rounded-full font-medium bg-[#e6f4ed] text-[#005130] dark:bg-[#1d4631] dark:text-[#6fd3a2]">Nowy</span>
          )}
          {a.tags[0] && a.tags[0] !== 'ogólne' && (
            <span className="inline-flex items-center gap-1 text-xs text-gray-500 dark:text-[#b4beb8] ml-1">
              <TopicIcon topic={a.tags[0]} className="w-3.5 h-3.5" />
              {a.tags[0]}
            </span>
          )}
        </div>
        <h3 className="font-semibold mt-1.5 leading-snug text-gray-900 dark:text-[#f0f3f1]">
          <Highlight text={a.title} query={search} />
        </h3>
        <MetaLine items={[
          <span className="font-medium text-gray-700 dark:text-[#d8dfda]">{a.journalNumber}</span>,
          // „Wkrótce”: najważniejsza jest data wejścia w życie (w nagłówku), a przy starszych aktach
          // „171 dni temu” myliło – zostaje sama data ogłoszenia.
          groupBy === 'effective' ? `ogłoszono ${fmt(a.publicationDate)}`
            : groupBy === 'none' ? (a.publicationKnown ? fmt(a.publicationDate) : `z dnia ${fmt(a.publicationDate)}`)
            : `${fmt(a.publicationDate)}, ${publishedLabel(a.publicationDate)}`,
          a.effectiveDate && groupBy !== 'effective' && (
            (groupBy === 'none' || a.dead) && daysFromToday(a.effectiveDate) < 0
              ? `${a.dead ? 'w życie weszło' : 'w życie od'} ${fmt(a.effectiveDate)}`
              : effectiveLabel(a.effectiveDate)
          ),
          !a.dead && otherDates(a),
        ]} />
      </div>
      <ChevronRightIcon className="w-5 h-5 text-gray-300 dark:text-[#55635c] flex-shrink-0 mt-2" />
    </button>
  );
}

/** Dane rozdzielone kropkami. Kropka stoi przed elementem na ujemnym marginesie, więc na początku wiersza jej nie widać. */
export function MetaLine({ items }: { items: ReactNode[] }) {
  return (
    <p className="overflow-hidden mt-1.5 text-sm text-gray-500 dark:text-[#b4beb8]">
      <span className="flex flex-wrap -ml-4">
        {items.filter(Boolean).map((item, i) => (
          <span key={i} className="relative pl-4 before:absolute before:left-1.5 before:top-1/2 before:-mt-0.5 before:w-1 before:h-1 before:rounded-full before:bg-gray-300 dark:before:bg-[#55635c]">{item}</span>
        ))}
      </span>
    </p>
  );
}

export function ListSkeleton() {
  return (
    <div aria-busy="true" aria-label="Ładowanie aktów prawnych">
      {Array.from({ length: 6 }).map((_, i) => (
        <div key={i} className="px-4 py-4 border-b border-gray-200 dark:border-[#3a4640] animate-pulse">
          <div className="h-4 w-24 rounded-full bg-gray-200 dark:bg-[#2f3a35]" />
          <div className="h-4 mt-3 w-11/12 rounded bg-gray-200 dark:bg-[#2f3a35]" />
          <div className="h-4 mt-2 w-2/3 rounded bg-gray-200 dark:bg-[#2f3a35]" />
          <div className="h-3 mt-3 w-40 rounded bg-gray-100 dark:bg-[#252e2a]" />
        </div>
      ))}
    </div>
  );
}
