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

export const projectTitle = (title: string) => capitalizeFirst(title.replace(/^(?:\S+ )?projekt ustawy /i, '').replace(/^o zmianie /, 'zmiana ').replace(/^o /, 'o ')).replace(/ oraz niektórych innych ustaw$/, ' i innych ustaw');

export function StageBar({ phase }: { phase: ProjectPhase }) {
  return (
    <span className="flex gap-[3px]" aria-hidden>
      {[0, 1, 2, 3].map(i => (
        <i key={i} className={`h-[5px] flex-1 ${i < STEP[phase] ? 'bg-green' : i > STEP[phase] ? 'bg-line' : phase === 'veto' ? 'bg-red' : 'bg-[#69b08d]'}`} />
      ))}
    </span>
  );
}

export function ProjectList({ projects, search, onOpen, empty }: Props) {
  if (projects.length === 0) return <Message {...empty} />;
  return (
    <>
      <div className="small hidden justify-between gap-10 border-b border-ink pb-1.5 sm:flex" aria-hidden>
        <span>Projekt</span>
        <span className="flex w-[340px] gap-[3px]">{['Sejm', 'Senat', 'Prezydent', 'Ogłoszenie'].map(s => <span key={s} className="flex-1">{s}</span>)}</span>
      </div>
      <ul className="border-t border-ink sm:border-0">
        {projects.map(p => (
          <li key={`${termOf(p)}/${p.number}`}>
            <a
              href={`#/projekt/${termOf(p)}/${p.number}`}
              onClick={e => { if (e.metaKey || e.ctrlKey || e.shiftKey) return; e.preventDefault(); onOpen(p); }}
              className="block border-b border-line py-3.5 hover:bg-[#eef4f0] sm:-mx-2.5 sm:flex sm:gap-10 sm:px-2.5"
            >
              <span className="block min-w-0 flex-1 leading-[1.42] sm:leading-normal">
                <Highlight text={projectTitle(p.title)} query={search} />
                <span className="small block">{projectMeta(p)}</span>
              </span>
              <span className="mt-2 block shrink-0 sm:w-[340px]">
                <StageBar phase={p.phase} />
                {p.lastStage && <span className="mt-1.5 block leading-snug">{p.lastStage}{p.lastDate && <span className="small">, {fmtLong(p.lastDate, false)}</span>}</span>}
              </span>
            </a>
          </li>
        ))}
      </ul>
    </>
  );
}
