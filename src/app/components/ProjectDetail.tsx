import { useState } from 'react';
import { canShare, shareOrCopy } from '../lib/share';
import { Project } from '../types/Project';
import { Highlight, capitalizeFirst, fmtLong } from '../lib/text';
import { PHASE_META } from '../lib/phases';
import { romanTerm, sejmProcessUrl, termOf } from '../services/projectsService';
import { StageBar } from './ProjectList';
import { AskLinks, BackBar, Fact, titleClass } from './ui';
import { phaseHint, stageInfo } from '../../shared/etapy.js';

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
      <div className="wejscie lg:flex lg:items-start lg:gap-16">
        <div className="min-w-0 lg:flex-1">
          <h1 className={titleClass(p.title)}><Highlight text={p.title} query={search} /></h1>

          <div className="mt-7"><StageBar phase={p.phase} labels /></div>
          <p className="mt-5"><b>{PHASE_META[p.phase].label ?? PHASE_META[p.phase].filter}.</b> {phaseHint(p.phase, p) ?? PHASE_META[p.phase].hint}.</p>

          <div className="mt-5 flex flex-wrap gap-2">
            <a href={processUrl} target="_blank" rel="noopener noreferrer" className="btn btn-main">Przebieg prac na sejm.gov.pl</a>
            {p.rcl && <a href={p.rcl} target="_blank" rel="noopener noreferrer" className="btn">Projekt w RCL</a>}
            <button type="button" onClick={share} className="btn">{copied ? 'Skopiowano' : canShare() ? 'Udostępnij' : 'Kopiuj link'}</button>
          </div>

          {p.description && (
            <section className="mt-12">
              <h2 className="h2">O czym jest projekt</h2>
              <p className="mt-2">{capitalizeFirst(p.description)}</p>
              <p className="small mt-2">Opis: Kancelaria Sejmu. Treść projektu może się jeszcze zmienić w trakcie prac.</p>
            </section>
          )}

          {stages.length > 0 && (
            <section className="mt-12">
              <h2 className="h2">Przebieg prac</h2>
              <ol className="mt-4">
                {stages.map((s, i) => {
                  const info = stageInfo(s.name, s.decision);
                  const hint = [info?.hint, info?.decisionHint].filter(Boolean).join(' ');
                  return (
                    <li key={i} className="relative pb-6 pl-7 last:pb-0">
                      {/* Kreska łączy etapy, pełna kropka oznacza ostatni z nich */}
                      {i < stages.length - 1 && <span className="absolute bottom-0 left-[5px] top-[9px] w-0.5 bg-line" aria-hidden />}
                      <span className={`absolute left-0 top-[7px] size-3 rounded-full ${i === 0 ? 'bg-green' : 'border-2 border-[#93a69b] bg-white'}`} aria-hidden />
                      <span className="small block">{s.date ? fmtLong(s.date) : 'bez daty'}</span>
                      <span className={`block ${i === 0 ? 'font-semibold' : ''}`}>{s.name}{s.decision ? `, ${s.decision}` : ''}</span>
                      {hint && <span className="small mt-0.5 block">{hint}</span>}
                    </li>
                  );
                })}
              </ol>
              <p className="small mt-5">Objaśnienia są uproszczone, na podstawie Konstytucji i Regulaminu Sejmu.</p>
            </section>
          )}

          <section className="mt-12">
            <h2 className="h2">Pytania</h2>
            <div className="mt-2">
              <AskLinks intro="Masz pytanie do tego projektu? Zapytaj w" prompt={
                `Wyjaśnij prostym językiem projekt ustawy (druk sejmowy nr ${p.number}) „${p.title}”. ` +
                `Przebieg prac: ${processUrl}. Na jakim jest etapie, co ma zmienić i kogo dotyczy? ` +
                `Zaznacz, że to projekt i jego treść może się jeszcze zmienić.`} />
            </div>
          </section>
        </div>

        <aside className="mt-12 lg:mt-1 lg:w-[300px] lg:shrink-0">
          <dl className="border-b border-line">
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
