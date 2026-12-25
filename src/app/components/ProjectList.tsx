import { Project, ProjectPhase } from '../types/Project';
import { Highlight, capitalizeFirst, fmtLong } from '../lib/text';
import { termOf } from '../services/projectsService';
import { Message } from './ui';

interface Props {
  projects: Project[];
  search: string;
  onOpen: (p: Project) => void;
  empty: Parameters<typeof Message>[0];
}

/** Na którym z czterech etapów jest projekt: Sejm, Senat, Prezydent, ogłoszenie. */
const STEP: Record<ProjectPhase, number> = { sejm: 0, senate: 1, president: 2, veto: 2, tribunal: 2, signed: 3 };

/** „druk nr 3407, projekt rządowy, pilny” */
export const projectMeta = (p: Project) => [
  `druk nr ${p.number}`, p.author && `projekt ${p.author.toLowerCase()}`, p.urgent && 'pilny', p.eu && 'wykonuje prawo UE',
].filter(Boolean).join(', ');

export const projectTitle = (title: string) => capitalizeFirst(title.replace(/^(?:\S+ )?projekt ustawy /i, '').replace(/^(zmieniając|uchylając|wprowadzając)ej /, 'ustawa $1a ').replace(/^o zmianie /, 'zmiana ').replace(/^o /, 'o ')).replace(/ oraz niektórych innych ustaw$/, ' i innych ustaw');

const STAGES = ['Sejm', 'Senat', 'Prezydent', 'Ogłoszenie'];

/** Droga projektu w czterech odcinkach: zielone to etapy za nim, jaśniejszy to obecny, czerwony to weto. */
export function StageBar({ phase, labels }: { phase: ProjectPhase; labels?: boolean }) {
  return (
    <span className="grid grid-cols-4 gap-1" aria-hidden>
      {STAGES.map((s, i) => (
        <span key={s} className="block">
          <i className={`block h-1 rounded-full ${i < STEP[phase] ? 'bg-green' : i > STEP[phase] ? 'bg-line' : phase === 'veto' ? 'bg-red' : 'bg-kwadrat'}`} />
          {labels && <span className={`mt-2 block text-[15px] leading-tight max-sm:text-[13px] ${i === STEP[phase] ? 'font-semibold text-ink' : 'text-muted'}`}>{s}</span>}
        </span>
      ))}
    </span>
  );
}

export function ProjectList({ projects, search, onOpen, empty }: Props) {
  if (projects.length === 0) return <Message {...empty} />;
  return (
    <>
      <div className="small hidden justify-between gap-16 pb-3 lg:flex" aria-hidden>
        <span>Projekt</span>
        <span className="grid w-[360px] grid-cols-4 gap-1">{STAGES.map(s => <span key={s}>{s}</span>)}</span>
      </div>
      <ul>
        {projects.map(p => (
          <li key={`${termOf(p)}/${p.number}`}>
            <a
              href={`#/projekt/${termOf(p)}/${p.number}`}
              onClick={e => { if (e.metaKey || e.ctrlKey || e.shiftKey) return; e.preventDefault(); onOpen(p); }}
              className="wiersz lg:flex lg:gap-16 lg:py-4"
            >
              <span className="block min-w-0 flex-1 leading-[1.42] lg:leading-normal">
                <Highlight text={projectTitle(p.title)} query={search} />
                <span className="small mt-0.5 block">{projectMeta(p)}</span>
              </span>
              <span className="mt-2.5 block shrink-0 lg:mt-2.5 lg:w-[360px]">
                <StageBar phase={p.phase} />
                {p.lastStage && <span className="mt-1.5 block text-[15px] leading-snug">{p.lastStage}{p.lastDate && <>, <span className="whitespace-nowrap text-muted">{fmtLong(p.lastDate, false)}</span></>}</span>}
              </span>
            </a>
          </li>
        ))}
      </ul>
    </>
  );
}
