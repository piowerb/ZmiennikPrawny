import { LegalAct } from '../types/LegalAct';
import { isConsolidated } from '../../shared/status.js';
import { CATEGORY, Highlight, dayHeading, fmtLong, inForceFrom, listTitle, otherDates } from '../lib/text';
import { Message } from './ui';

interface Props {
  acts: LegalAct[];
  search: string;
  /** 'published' grupuje po dacie publikacji, 'effective' po dacie wejścia w życie,
   *  'none' – jedna sekcja z nagłówkiem `heading` (wyniki z całego Dziennika Ustaw) */
  groupBy: 'published' | 'effective' | 'none';
  heading?: string;
  onOpen: (act: LegalAct) => void;
  empty?: Parameters<typeof Message>[0];
}

export function ActList({ acts, search, groupBy, heading, onOpen, empty }: Props) {
  if (acts.length === 0) return empty ? <Message {...empty} /> : null;

  const groups: { key: string; heading: string; items: LegalAct[] }[] = [];
  if (groupBy === 'none') groups.push({ key: 'all', heading: heading ?? '', items: acts });
  else for (const a of acts) {
    const date = groupBy === 'effective' ? a.effectiveDate! : a.publicationDate;
    const key = date.slice(0, 10);
    const last = groups[groups.length - 1];
    if (last && last.key === key) last.items.push(a);
    else groups.push({ key, heading: dayHeading(date), items: [a] });
  }

  return groups.map(g => (
    <section key={g.key} aria-label={g.heading} className="mb-8">
      <h2 className="h2 rule sticky top-0 z-10 bg-white pt-2">{g.heading}</h2>
      <ul>
        {g.items.map(a => <li key={a.id}><ActRow act={a} search={search} groupBy={groupBy} onOpen={onOpen} /></li>)}
      </ul>
    </section>
  ));
}

function ActRow({ act: a, search, groupBy, onOpen }: { act: LegalAct; search: string; groupBy: Props['groupBy']; onOpen: Props['onOpen'] }) {
  const number = groupBy === 'none' ? `${a.year} poz. ${a.position}` : String(a.position);
  // We „Wkrótce” data wejścia w życie jest już w nagłówku, więc obok tytułu stoi data ogłoszenia
  const when = groupBy === 'effective' ? `ogłoszono ${fmtLong(a.publicationDate, false)}` : inForceFrom(a);
  const note = groupBy === 'none' && isConsolidated(a) && !a.dead ? 'aktualny tekst jednolity' : a.dead ? '' : otherDates(a);
  return (
    <a
      href={`#/${a.id}`}
      onClick={e => { if (e.metaKey || e.ctrlKey || e.shiftKey) return; e.preventDefault(); onOpen(a); }}
      className="block border-b border-line py-[11px] hover:bg-[#eef4f0] sm:-mx-2.5 sm:flex sm:gap-6 sm:px-2.5 sm:py-[13px]"
    >
      <span className={`hidden shrink-0 text-muted sm:block ${groupBy === 'none' ? 'w-[118px]' : 'w-12'}`}>{number}</span>
      <span className="block min-w-0 flex-1 leading-[1.42] sm:leading-normal"><Highlight text={listTitle(a.title)} query={search} /></span>
      <span className="hidden w-[130px] shrink-0 text-muted md:block">{CATEGORY[a.category]}</span>
      <span className="small mt-0.5 block sm:hidden">{[groupBy === 'none' ? number : `poz. ${number}`, when, note].filter(Boolean).join(', ')}</span>
      <span className="hidden w-[190px] shrink-0 text-right sm:block">
        {when}{note && <span className="small block leading-tight">{note}</span>}
      </span>
    </a>
  );
}
