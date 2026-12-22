import { useState } from 'react';
import { canShare, shareOrCopy } from '../lib/share';
import { Project } from '../types/Project';
import { Highlight, capitalizeFirst, fmtLong } from '../lib/text';
import { PHASE_META } from '../lib/phases';
import { romanTerm, sejmProcessUrl, termOf } from '../services/projectsService';
import { StageBar } from './ProjectList';
import { AskLinks, BackBar, Fact } from './ui';
import { stageInfo } from '../../shared/etapy.js';

export function ProjectDetail({ project: p, search, onBack }: { project: Project; search: string; onBack: () => void }) {
  const [copied, setCopied] = useState(false);
  const term = termOf(p);
  const processUrl = sejmProcessUrl(p.number, term);
  const stages = [...p.stages].reverse(); // najnowszy etap na górze
  const features = [p.author?.toLowerCase(), p.urgent && 'pilny', p.eu && 'wykonuje prawo UE'].filter(Boolean).join(', ');

  // Na telefonie systemowe menu udostępniania, na komputerze kopiowanie linku do publicznej strony projektu
  const share = async () => {
    if (await shareOrCopy({ title: `${p.title} (druk nr ${p.number})`, url: `https://app.zmiennikprawny.pl/projekt/${term}/${p.number}` }) === 'copied') {
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    }
  };

  return (
    <article>
      <BackBar onBack={onBack} />
      <div className="lg:flex lg:items-start lg:gap-[72px]">
        <div className="min-w-0 lg:flex-1">
          <h1 className={p.title.length > 150 ? 'h1 !text-[22px] sm:!text-[26px]' : 'h1'}><Highlight text={p.title} query={search} /></h1>

          <div className="mt-5 max-w-[560px]">
            <StageBar phase={p.phase} />
            <div className="small mt-1.5 flex gap-[3px]" aria-hidden>{['Sejm', 'Senat', 'Prezydent', 'Ogłoszenie'].map(s => <span key={s} className="flex-1">{s}</span>)}</div>
          </div>
          <p className="mt-3 text-lg"><b>{PHASE_META[p.phase].filter}.</b> {PHASE_META[p.phase].hint}.</p>

          <div className="mt-5 flex flex-wrap gap-2">
            <a href={processUrl} target="_blank" rel="noopener noreferrer" className="btn btn-main">Przebieg prac na sejm.gov.pl</a>
            {p.rcl && <a href={p.rcl} target="_blank" rel="noopener noreferrer" className="btn">Projekt w RCL</a>}
            <button type="button" onClick={share} className="btn">{copied ? 'Skopiowano' : canShare() ? 'Udostępnij' : 'Kopiuj link'}</button>
          </div>

          {p.description && (
            <section className="mt-9">
              <h2 className="h2 rule">O czym jest projekt</h2>
              <p className="mt-3">{capitalizeFirst(p.description)}</p>
              <p className="small mt-2">Opis: Kancelaria Sejmu. Treść projektu może się jeszcze zmienić w trakcie prac.</p>
            </section>
          )}

          {stages.length > 0 && (
            <section className="mt-9">
              <h2 className="h2 rule">Przebieg prac</h2>
              <ol>
                {stages.map((s, i) => {
                  const info = stageInfo(s.name, s.decision);
                  const hint = [info?.hint, info?.decisionHint].filter(Boolean).join(' ');
                  return (
                    <li key={i} className="border-b border-line py-3 sm:flex sm:gap-7">
                      <span className="small block shrink-0 sm:w-[150px] sm:pt-0.5">{s.date ? fmtLong(s.date) : 'bez daty'}</span>
                      <span className="block min-w-0">
                        <span className={i === 0 ? 'font-bold' : ''}>{s.name}</span>{s.decision ? `, ${s.decision}` : ''}
                        {hint && <span className="small block">{hint}</span>}
                      </span>
                    </li>
                  );
                })}
              </ol>
              <p className="small mt-2.5">Objaśnienia są uproszczone, na podstawie Konstytucji i Regulaminu Sejmu.</p>
            </section>
          )}

          <section className="mt-9">
            <h2 className="h2 rule">Pytania</h2>
            <div className="mt-3.5">
              <AskLinks intro="Masz pytanie do tego projektu? Zapytaj w" prompt={
                `Wyjaśnij prostym językiem projekt ustawy (druk sejmowy nr ${p.number}) „${p.title}”. ` +
                `Przebieg prac: ${processUrl}. Na jakim jest etapie, co ma zmienić i kogo dotyczy? ` +
                `Zaznacz, że to projekt i jego treść może się jeszcze zmienić.`} />
            </div>
          </section>
        </div>

        <aside className="mt-10 lg:mt-1 lg:w-[290px] lg:shrink-0">
          <dl className="border-t border-ink">
            <Fact label="Druk sejmowy">nr {p.number}, {romanTerm(term)} kadencja</Fact>
            {features && <Fact label="Projekt">{features}</Fact>}
            {p.started && <Fact label="Wpłynął do Sejmu">{fmtLong(p.started)}</Fact>}
            {p.lastStage && <Fact label="Ostatnia zmiana">{p.lastStage}{p.lastDate && `, ${fmtLong(p.lastDate)}`}</Fact>}
          </dl>
        </aside>
      </div>
    </article>
  );
}
