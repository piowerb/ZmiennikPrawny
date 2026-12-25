import { useEffect, useState, type ReactNode } from 'react';
import { ChevronDown, ChevronLeft } from 'lucide-react';

/** Filtry: na komputerze przełącznik obok tytułu, na telefonie systemowa lista wyboru. */
export function Filters<T extends string>({ label, items, value, onChange }: {
  label: string; items: { id: T; label: string; count?: number }[]; value: T; onChange: (id: T) => void;
}) {
  // Na telefonie lista systemowa, szerzej przełącznik: cztery opcje mieszczą się od 500 px, etapy projektów od 768 px
  const few = items.length <= 4;
  return (
    <>
      <div role="group" aria-label={label} className={`seg hidden ${few ? 'min-[500px]:flex' : 'md:flex'}`}>
        {items.map(f => (
          <button key={f.id} type="button" aria-pressed={value === f.id} onClick={() => onChange(f.id)}>
            {f.label}{f.count !== undefined && <span className="font-normal text-muted"> {f.count}</span>}
          </button>
        ))}
      </div>
      <span className={`relative -mr-1 min-w-0 ${few ? 'min-[500px]:hidden' : 'md:hidden'}`}>
        <select aria-label={label} value={value} onChange={e => onChange(e.target.value as T)} className="wybor">
          {items.map(f => <option key={f.id} value={f.id}>{f.label}{f.count !== undefined && ` (${f.count})`}</option>)}
        </select>
        <ChevronDown size={18} aria-hidden className="pointer-events-none absolute right-0 top-[14px] text-green" />
      </span>
    </>
  );
}

/** Pasek nad szczegółami: na telefonie przyklejony do góry ekranu, na komputerze zwykły link nad tytułem. */
export function BackBar({ onBack }: { onBack: () => void }) {
  return (
    <div className="sticky top-0 z-20 -mx-5 mb-2 bg-white/95 px-3 sm:-mx-6 sm:px-4 pt-[env(safe-area-inset-top)] backdrop-blur-xl lg:static lg:mx-0 lg:mb-6 lg:px-0">
      <button type="button" onClick={onBack} className="-ml-0.5 flex min-h-[48px] items-center gap-0.5 pr-3 text-green hover:underline lg:-ml-1.5"><ChevronLeft size={24} aria-hidden />Wróć do listy</button>
    </div>
  );
}

export interface Notice { text: string; action?: { label: string; onClick: () => void } }

/** Krótkie potwierdzenie na dole ekranu, np. „Obserwujesz temat…”. Znika samo po 8 s, chyba że ktoś na nim stoi. */
export function Toast({ notice, onClose }: { notice: Notice | null; onClose: () => void }) {
  const [held, setHeld] = useState(false);
  useEffect(() => {
    if (!notice || held) return;
    const t = setTimeout(onClose, 8000);
    return () => clearTimeout(t);
  }, [notice, held]);
  return (
    <div role="status" className="dymek-miejsce">
      {notice && (
        <div className="dymek" onMouseEnter={() => setHeld(true)} onMouseLeave={() => setHeld(false)} onFocus={() => setHeld(true)} onBlur={() => setHeld(false)}>
          <span className="min-w-0 flex-1 py-3">{notice.text}</span>
          {notice.action && <button type="button" onClick={() => { setHeld(false); onClose(); notice.action!.onClick(); }}>{notice.action.label}</button>}
        </div>
      )}
    </div>
  );
}

/** Tytuł aktu albo projektu; bardzo długie tytuły są mniejsze, żeby treść pod nimi mieściła się na ekranie. */
export const titleClass = (title: string) =>
  `font-semibold tracking-[-.02em] ${title.length > 150 ? 'text-[21px] leading-[1.28] sm:text-[24px] lg:text-[26px]' : 'text-[26px] leading-[1.18] sm:text-[30px] lg:text-[34px]'}`;

/** Komunikat w miejscu listy: brak wyników albo błąd pobierania. */
export function Message({ title, text, action }: { title: string; text: string; action?: { label: string; onClick: () => void } }) {
  return (
    <div className="border-t border-line py-12">
      <p className="h2">{title}</p>
      <p className="mt-2 max-w-[600px] text-muted">{text}</p>
      {action && <button type="button" onClick={action.onClick} className="btn mt-5">{action.label}</button>}
    </div>
  );
}

export function ListSkeleton() {
  return (
    <div aria-busy="true" aria-label="Wczytywanie listy" className="animate-pulse md:grid md:grid-cols-[200px_1fr] md:gap-8 lg:gap-16">
      <div className="mb-4 h-7 w-36 rounded bg-line md:mt-4" />
      <div>
        {Array.from({ length: 8 }, (_, i) => (
          <div key={i} className="border-t border-line py-[18px]">
            <div className="h-4 rounded bg-line" style={{ width: `${88 - (i * 17) % 40}%` }} />
            <div className="mt-3 h-3 w-40 rounded bg-line md:hidden" />
          </div>
        ))}
      </div>
    </div>
  );
}

/** Pytania poza serwisem: gotowe pytanie otwiera się w nowej karcie. */
export function AskLinks({ intro, prompt }: { intro: string; prompt: string }) {
  const q = encodeURIComponent(prompt);
  return (
    <p>
      {intro}{' '}
      <a href={`https://chatgpt.com/?q=${q}`} target="_blank" rel="noopener noreferrer" className="link">ChatGPT</a> albo{' '}
      <a href={`https://www.google.com/search?udm=50&q=${q}`} target="_blank" rel="noopener noreferrer" className="link">Google AI</a>. Pytanie będzie już wpisane.
    </p>
  );
}

/** Dane w bocznej kolumnie: podpis i wartość. */
export function Fact({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="border-t border-line py-3">
      <dt className="small">{label}</dt>
      <dd>{children}</dd>
    </div>
  );
}
