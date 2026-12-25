import { useEffect, useState } from 'react';
import { Bell, Check, FileText } from 'lucide-react';
import { lawTopic } from '../../shared/ustawy.js';
import { daysFromToday, effectiveShort, fmtLong } from '../lib/text';
import { LawState, fetchLawState } from '../services/isapService';

interface Props {
  law: { name: string; year: number; pos: number; slug: string };
  topics: string[];
  onToggleTopic: (topic: string) => void;
}

const small = 'btn whitespace-nowrap !bg-white hover:!bg-mint max-sm:flex-1 max-sm:!px-2';

/** Ustawa, której ktoś szuka, nad listą jej nowelizacji. */
export function LawCard({ law, topics, onToggleTopic }: Props) {
  const [state, setState] = useState<LawState | 'loading' | 'error'>('loading');
  useEffect(() => {
    let current = true;
    setState('loading');
    fetchLawState(law.year, law.pos).then(s => current && setState(s)).catch(() => current && setState('error'));
    return () => { current = false; };
  }, [law.year, law.pos]);

  const s = typeof state === 'object' ? state : null;
  const topic = lawTopic(law);
  const watching = topics.includes(topic);
  const far = !!s?.next && daysFromToday(s.next.date) > 1;
  return (
    <section aria-label={law.name} className="mb-8 rounded-[16px] bg-soft p-5 lg:mb-12 lg:p-7">
      <h2 className="text-[21px] font-semibold leading-tight tracking-[-.018em] lg:text-[28px]">{law.name}</h2>
      <p className="mt-1.5 min-h-[1.5em]">
        {state === 'loading' ? <span className="text-muted">Sprawdzam najbliższą zmianę…</span>
          : s?.next ? <>{s.next.count > 1 ? 'Najbliższe zmiany' : 'Najbliższa zmiana'}: <b className="font-semibold">{fmtLong(s.next.date)}</b>{far && <>, <span className="whitespace-nowrap">{effectiveShort(s.next.date)}</span></>}</>
          : s?.last ? <>Ostatnia zmiana: <b className="font-semibold">{fmtLong(s.last)}</b>. Kolejnych na razie nie ogłoszono.</>
          : 'Aktualny tekst i wszystkie zmiany znajdziesz w historii zmian.'}
      </p>
      {s?.next && <p className="mt-1"><a href={`/ustawa/${law.slug}/porownanie`} className="link">Zobacz stare i nowe brzmienie przepisów</a></p>}
      <div className="mt-4 flex flex-wrap items-center gap-x-3 gap-y-2">
        <a href={`/ustawa/${law.slug}`} className="btn btn-main max-sm:w-full">Historia zmian</a>
        {(s?.pdf || state === 'loading') && (
          <a href={s?.pdf ?? `/ustawa/${law.slug}`} target={s?.pdf && '_blank'} rel="noopener noreferrer" className={small}><FileText size={18} aria-hidden />Tekst (PDF)</a>
        )}
        <button type="button" onClick={() => onToggleTopic(topic)} aria-pressed={watching} className={small}>
          {watching ? <><Check size={18} aria-hidden />Obserwujesz</> : <><Bell size={18} aria-hidden />Obserwuj</>}
        </button>
      </div>
    </section>
  );
}
