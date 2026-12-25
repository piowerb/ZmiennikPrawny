import { useState, type FormEvent } from 'react';
import { Plus } from 'lucide-react';
import { lawIdOf, topicLabel } from '../../shared/ustawy.js';
import { InstallButton } from './InstallButton';
import type { PushState } from '../services/pushService';

interface Props {
  topics: string[];
  counts: Record<string, number>;
  onAdd: (topic: string) => void;
  onAddMany: (label: string, topics: string[]) => void;
  onRemove: (topic: string) => void;
  push: PushState | 'loading';
  pushBusy: boolean;
  pushError: boolean;
  onPushToggle: () => void;
  weekly: boolean;
  onWeeklyToggle: () => void;
}

const PUSH_LIMIT = 20; // jak w Workerze (PUSH_MAX_TOPICS)
const SUGGESTIONS = ['podatku', 'pracy', 'zdrowia', 'energii', 'cyfryzacji'];

// Gotowe zestawy tematów („kim jesteś”) – dodają kilka tematów naraz. Tematy dopasowują się do tytułów
// i słów kluczowych tak samo jak wpisane ręcznie, więc formy są takie, jakie występują w tytułach aktów.
const PRESETS: { label: string; topics: string[] }[] = [
  { label: 'przedsiębiorca', topics: ['podatku', 'działalności gospodarczej', 'ubezpieczeń społecznych', 'przedsiębiorców'] },
  { label: 'pracownik', topics: ['pracy', 'wynagrodzenia', 'zatrudnienia', 'emerytur'] },
  { label: 'najemca i właściciel', topics: ['najmu', 'nieruchomości', 'budowlane', 'lokali'] },
  { label: 'kierowca', topics: ['pojazd', 'ruchu drogowym', 'kierowców', 'dróg'] },
  { label: 'rodzic', topics: ['oświaty', 'szkół', 'dzieci', 'rodzin'] },
  { label: 'pacjent', topics: ['zdrowia', 'leków', 'pacjentów', 'opieki zdrowotnej'] },
];

export function TopicsPanel({ topics, counts, onAdd, onAddMany, onRemove, push, pushBusy, pushError, onPushToggle, weekly, onWeeklyToggle }: Props) {
  const [value, setValue] = useState('');

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const v = value.trim().toLowerCase();
    if (v.length >= 2) onAdd(v);
    setValue('');
  };

  const presets = PRESETS.filter(p => !p.topics.every(t => topics.includes(t)));

  return (
    <div className="mb-12 lg:mb-16 lg:flex lg:items-start lg:gap-16">
      <section className="min-w-0 lg:flex-1" aria-label="Tematy">
        <form onSubmit={submit} className="flex max-w-[520px] gap-2">
          <input value={value} onChange={e => setValue(e.target.value)} placeholder="np. najmu, energii" aria-label="Nowy temat do obserwowania" className="field flex-1" />
          <button type="submit" className="btn btn-main">Dodaj</button>
        </form>
        {!topics.length && (
          <p className="mt-3">Na przykład: {SUGGESTIONS.map((t, i) => <span key={t}>{i > 0 && ', '}<button type="button" onClick={() => onAdd(t)} className="link">{t}</button></span>)}</p>
        )}
        {presets.length > 0 && (
          <div className="mt-6">
            <p id="zestawy" className="small mb-2">Gotowe zestawy</p>
            <div role="group" aria-labelledby="zestawy" className="flex flex-wrap gap-2">
              {presets.map(p => (
                <button key={p.label} type="button" onClick={() => onAddMany(p.label, p.topics)} title={`Dodaje tematy: ${p.topics.join(', ')}`} className="btn !min-h-[44px] !gap-1.5 !pl-3 !pr-4 !font-normal"><Plus size={18} aria-hidden />{p.label}</button>
              ))}
            </div>
          </div>
        )}
        {topics.length > 0 && (
          <ul className="mt-8 border-b border-line">
            {topics.map(t => (
              <li key={t} className="flex items-center gap-4 border-t border-line">
                <span className="min-w-0 flex-1 py-3"><b className="block">{topicLabel(t)}</b><span className="small block">{lawIdOf(t) && 'każda zmiana tej ustawy, '}{counts[t] ? `w ostatnich 30 dniach: ${counts[t]}` : 'nic w ostatnich 30 dniach'}</span></span>
                <button type="button" onClick={() => onRemove(t)} aria-label={`Usuń temat ${topicLabel(t)}`} className="link min-h-[46px] shrink-0">Usuń</button>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="mt-12 lg:mt-0 lg:w-[400px] lg:shrink-0" aria-labelledby="powiadomienia">
        <h2 id="powiadomienia" className="h2 mb-3">Powiadomienia</h2>
        {push === 'loading' ? <div className="h-[104px]" aria-hidden /> : (
          <Option label="Nowe akty" text={pushError ? 'Nie udało się zmienić ustawienia. Spróbuj ponownie za chwilę.' : PUSH_TEXT[push === 'off' && !topics.length ? 'empty' : push] + (topics.length > PUSH_LIMIT ? ` Powiadomienia obejmują ${PUSH_LIMIT} pierwszych tematów.` : '')} error={pushError}
            on={push === 'on'} disabled={pushBusy || !(push === 'on' || (push === 'off' && topics.length > 0))} onToggle={onPushToggle} />
        )}
        {push === 'on' && (
          <Option label="Podsumowanie tygodnia" text="Jedno powiadomienie w poniedziałek rano: ile aktów ukazało się w zeszłym tygodniu i ile z Twoich tematów."
            on={weekly} disabled={pushBusy} onToggle={onWeeklyToggle} />
        )}
        <p className="small border-t border-line pt-3">Bez konta i bez e-maila. Tematy zapisują się w tej przeglądarce, a po włączeniu powiadomień także na serwerze.</p>
        <InstallButton />
      </section>
    </div>
  );
}

const PUSH_TEXT: Record<PushState | 'empty', string> = {
  on: 'Włączone. Damy znać, gdy w Dzienniku Ustaw pojawi się akt z Twoich tematów.',
  off: 'Damy znać, gdy w Dzienniku Ustaw pojawi się akt z Twoich tematów.',
  empty: 'Najpierw dodaj temat, potem włącz powiadomienia.',
  denied: 'Zablokowane w ustawieniach przeglądarki. Zezwól tej stronie na powiadomienia, żeby je włączyć.',
  'ios-install': 'Na iPhonie kliknij „Udostępnij”, potem „Do ekranu początkowego”. Otwórz aplikację z nowej ikony i włącz tu powiadomienia.',
  unsupported: 'Ta przeglądarka nie obsługuje powiadomień.',
};

function Option({ label, text, error, on, disabled, onToggle }: {
  label: string; text: string; error?: boolean; on: boolean; disabled: boolean; onToggle: () => void;
}) {
  return (
    <label className="flex items-start justify-between gap-5 border-t border-line py-4">
      <span><b>{label}</b><span role={error ? 'alert' : undefined} className={`mt-0.5 block text-[15px] leading-[1.45] ${error ? 'text-red' : 'text-muted'}`}>{text}</span></span>
      <input type="checkbox" checked={on} disabled={disabled} onChange={onToggle} className="switch mt-0.5" />
    </label>
  );
}
