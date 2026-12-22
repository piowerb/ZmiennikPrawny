import { ChevronRightIcon } from 'lucide-react';
import { Project } from '../types/Project';
import { Highlight, fmt } from '../lib/text';
import { PHASE_META, PHASE_ORDER } from '../lib/phases';
import { termOf } from '../services/projectsService';
import { EmptyState, MetaLine } from './ActList';

interface Props {
  projects: Project[];
  search: string;
  onOpen: (p: Project) => void;
  empty: { title: string; text: string; action?: { label: string; onClick: () => void } };
}

export function ProjectList({ projects, search, onOpen, empty }: Props) {
  if (projects.length === 0) return <EmptyState {...empty} />;

  const groups = PHASE_ORDER
    .map(phase => ({ phase, items: projects.filter(p => p.phase === phase) }))
    .filter(g => g.items.length > 0);

  return (
    <div>
      {groups.map(g => {
        const meta = PHASE_META[g.phase];
        return (
          <section key={g.phase} aria-label={meta.label}>
            <h2 className="sticky top-0 z-10 px-4 py-2 text-xs font-semibold uppercase tracking-wide text-gray-500 bg-gray-50/95 backdrop-blur border-y border-gray-200 dark:bg-[#1c2320]/95 dark:text-[#b4beb8] dark:border-[#3a4640]">
              {meta.label}
              <span className="ml-2 font-normal normal-case tracking-normal">· {g.items.length}</span>
              <span className="block font-normal normal-case tracking-normal text-[11px] mt-0.5">{meta.hint}</span>
            </h2>
            <ul className="divide-y divide-gray-200 dark:divide-[#3a4640]">
              {g.items.map(p => (
                <li key={`${termOf(p)}/${p.number}`}>
                  <ProjectRow project={p} search={search} onOpen={onOpen} />
                </li>
              ))}
            </ul>
          </section>
        );
      })}
    </div>
  );
}

export function ProjectBadges({ project: p }: { project: Project }) {
  const meta = PHASE_META[p.phase];
  const badge = 'text-xs px-2 py-0.5 rounded-full font-medium';
  return (
    <>
      <span className={`${badge} ${meta.cls}`}>{meta.chip}</span>
      {p.urgent && <span className={`${badge} bg-red-100 text-red-800 dark:bg-red-900/40 dark:text-red-200`}>Pilny</span>}
      {p.eu && <span className={`${badge} bg-blue-100 text-blue-800 dark:bg-blue-900/40 dark:text-blue-200`} title="Projekt wykonuje prawo Unii Europejskiej">Prawo UE</span>}
      {p.author && <span className="text-xs text-gray-500 dark:text-[#b4beb8] ml-1">{p.author}</span>}
    </>
  );
}

function ProjectRow({ project: p, search, onOpen }: { project: Project; search: string; onOpen: Props['onOpen'] }) {
  return (
    <button
      onClick={() => onOpen(p)}
      className="w-full px-4 py-4 text-left flex items-start gap-3 hover:bg-gray-50 dark:hover:bg-[#202825] transition-colors"
    >
      <div className="flex-1 min-w-0">
        <div className="flex flex-wrap items-center gap-1.5">
          <ProjectBadges project={p} />
        </div>
        <h3 className="font-semibold mt-1.5 leading-snug text-gray-900 dark:text-[#f0f3f1]">
          <Highlight text={p.title} query={search} />
        </h3>
        <MetaLine items={[
          <span className="font-medium text-gray-700 dark:text-[#d8dfda]">Druk nr {p.number}</span>,
          p.lastStage && `${p.lastStage}${p.lastDate ? `, ${fmt(p.lastDate)}` : ''}`,
        ]} />
      </div>
      <ChevronRightIcon className="w-5 h-5 text-gray-300 dark:text-[#55635c] flex-shrink-0 mt-2" />
    </button>
  );
}
