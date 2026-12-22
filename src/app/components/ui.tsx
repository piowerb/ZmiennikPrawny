import type { ReactNode } from 'react';

/** Filtry: napisy z podkreśleniem pod wybranym. */
export function Filters<T extends string>({ label, items, value, onChange }: {
  label: string; items: { id: T; label: string; count?: number }[]; value: T; onChange: (id: T) => void;
}) {
  return (
    <div role="group" aria-label={label} className="flex flex-wrap gap-x-[18px] sm:gap-x-6 text-base sm:text-[17px]">
      {items.map(f => (
        <button key={f.id} type="button" aria-pressed={value === f.id} onClick={() => onChange(f.id)} className="tab">
          {f.label}{f.count !== undefined && <span className="font-normal text-muted"> {f.count}</span>}
        </button>
      ))}
    </div>
  );
}

/** Pasek nad szczegółami: na telefonie zastępuje nagłówek, na komputerze to zwykły link nad tytułem. */
export function BackBar({ onBack, children }: { onBack: () => void; children?: ReactNode }) {
  return (
    <div className="-mx-[18px] mb-4 flex justify-between gap-4 border-b border-line px-[18px] pt-[env(safe-area-inset-top)] sm:mx-0 sm:border-0 sm:px-0">
      <button type="button" onClick={onBack} className="link min-h-[46px]">Wróć do listy</button>
      {children}
    </div>
  );
}

/** Komunikat w miejscu listy: brak wyników albo błąd pobierania. */
export function Message({ title, text, action }: { title: string; text: string; action?: { label: string; onClick: () => void } }) {
  return (
    <div className="py-10">
      <p className="h2">{title}</p>
      <p className="mt-1 max-w-[600px]">{text}</p>
      {action && <button type="button" onClick={action.onClick} className="btn mt-4">{action.label}</button>}
    </div>
  );
}

export function ListSkeleton() {
  return (
    <div aria-busy="true" aria-label="Wczytywanie listy" className="animate-pulse pt-2">
      {Array.from({ length: 8 }, (_, i) => (
        <div key={i} className="border-b border-line py-4">
          <div className="h-4 rounded bg-line" style={{ width: `${88 - (i * 17) % 40}%` }} />
          <div className="mt-2.5 h-3 w-40 rounded bg-line sm:hidden" />
        </div>
      ))}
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
    <div className="border-b border-line py-2.5">
      <dt className="small">{label}</dt>
      <dd>{children}</dd>
    </div>
  );
}
