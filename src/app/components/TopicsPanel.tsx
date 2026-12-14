import { useState, type FormEvent } from 'react';
import { BellIcon, BellOffIcon, BellRingIcon, BriefcaseIcon, CalendarDaysIcon, CarIcon, HeartPulseIcon, HomeIcon, PlusIcon, StoreIcon, UsersIcon, XIcon } from 'lucide-react';
import { TopicIcon } from '../lib/topicIcon';
import type { PushState } from '../services/pushService';

interface Props {
  topics: string[];
  counts: Record<string, number>;
  onAdd: (topic: string) => void;
  onAddMany: (topics: string[]) => void;
  onRemove: (topic: string) => void;
  push: PushState | 'loading';
  pushBusy: boolean;
  pushError: boolean;
  onPushToggle: () => void;
  weekly: boolean;
  onWeeklyToggle: () => void;
}

const SUGGESTIONS = ['podatku', 'pracy', 'zdrowia', 'energii', 'cyfryzacji'];

// Gotowe zestawy tematów („kim jesteś”) – dodają kilka tematów naraz. Tematy dopasowują się do tytułów
// i słów kluczowych tak samo jak wpisane ręcznie, więc formy są takie, jakie występują w tytułach aktów.
const PRESETS: { label: string; icon: typeof BellIcon; topics: string[] }[] = [
  { label: 'Przedsiębiorca', icon: StoreIcon, topics: ['podatku', 'działalności gospodarczej', 'ubezpieczeń społecznych', 'przedsiębiorców'] },
  { label: 'Pracownik', icon: BriefcaseIcon, topics: ['pracy', 'wynagrodzenia', 'zatrudnienia', 'emerytur'] },
  { label: 'Najemca i właściciel', icon: HomeIcon, topics: ['najmu', 'nieruchomości', 'budowlane', 'lokali'] },
  { label: 'Kierowca', icon: CarIcon, topics: ['pojazd', 'ruchu drogowym', 'kierowców', 'dróg'] },
  { label: 'Rodzic', icon: UsersIcon, topics: ['oświaty', 'szkół', 'dzieci', 'rodzin'] },
  { label: 'Pacjent', icon: HeartPulseIcon, topics: ['zdrowia', 'leków', 'pacjentów', 'opieki zdrowotnej'] },
];

export function TopicsPanel({ topics, counts, onAdd, onAddMany, onRemove, push, pushBusy, pushError, onPushToggle, weekly, onWeeklyToggle }: Props) {
  const [value, setValue] = useState('');

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const v = value.trim().toLowerCase();
    if (v.length >= 2 && !topics.includes(v)) onAdd(v);
    setValue('');
  };

  return (
    <div className="p-4 space-y-3 border-b border-gray-200 dark:border-[#26302b]">
      <div className="flex items-start gap-3">
        <div className="w-9 h-9 rounded-xl grid place-items-center bg-[#e6f4ed] text-[#005130] dark:bg-[#143323] dark:text-[#6fd3a2] flex-shrink-0">
          <BellIcon className="w-5 h-5" />
        </div>
        <p className="text-sm text-gray-600 dark:text-[#9aa59f]">
          Dodaj tematy, a zobaczysz pasujące akty i kropkę przy nowych od ostatniej wizyty. Lista zapisuje się w tej przeglądarce, a po włączeniu powiadomień także na serwerze, bez konta i danych osobowych.
        </p>
      </div>

      <form onSubmit={submit} className="flex gap-2">
        <input
          value={value}
          onChange={e => setValue(e.target.value)}
          placeholder="np. podatku, pracy, energii…"
          aria-label="Nowy temat do obserwowania"
          className="flex-1 min-w-0 px-4 py-3 rounded-xl border border-gray-200 bg-white text-gray-900 placeholder:text-gray-400 focus:outline-none focus:ring-2 focus:ring-[#005130] dark:bg-[#121916] dark:border-[#26302b] dark:text-[#e8ece9] dark:focus:ring-[#6fd3a2]"
        />
        <button type="submit" className="flex items-center gap-1.5 min-h-[44px] px-4 rounded-xl font-medium text-white bg-[#005130] hover:bg-[#003d24] dark:bg-[#1f7a52] dark:hover:bg-[#25905f]">
          <PlusIcon className="w-4 h-4" /> Dodaj
        </button>
      </form>

      {topics.length > 0 ? (
        <div className="flex flex-wrap gap-2">
          {topics.map(t => (
            <span key={t} className="inline-flex items-center gap-1.5 pl-3 pr-1 min-h-[36px] rounded-full text-sm bg-[#e6f4ed] text-[#005130] dark:bg-[#143323] dark:text-[#6fd3a2]">
              <TopicIcon topic={t} />
              {t}
              <span className="text-xs opacity-70">({counts[t] ?? 0})</span>
              <button onClick={() => onRemove(t)} aria-label={`Usuń temat ${t}`} className="w-8 h-8 grid place-items-center rounded-full hover:bg-black/5 dark:hover:bg-white/10">
                <XIcon className="w-3.5 h-3.5" />
              </button>
            </span>
          ))}
        </div>
      ) : (
        <div className="flex flex-wrap items-center gap-2 text-sm text-gray-500 dark:text-[#9aa59f]">
          Podpowiedzi:
          {SUGGESTIONS.map(s => (
            <button key={s} onClick={() => onAdd(s)} className="min-h-[36px] px-3 rounded-full border border-dashed border-gray-300 hover:border-[#005130] hover:text-[#005130] dark:border-[#3a4640] dark:hover:border-[#6fd3a2] dark:hover:text-[#6fd3a2]">
              + {s}
            </button>
          ))}
        </div>
      )}

      <div>
        <p className="text-xs font-medium text-gray-500 dark:text-[#9aa59f] mb-1.5">{topics.length ? 'Dodaj gotowy zestaw:' : 'Albo wybierz gotowy zestaw:'}</p>
        <div className="flex flex-wrap gap-2">
          {PRESETS.map(p => {
            const added = p.topics.every(t => topics.includes(t));
            return (
              <button key={p.label} onClick={() => onAddMany(p.topics.filter(t => !topics.includes(t)))} disabled={added}
                title={`Dodaje tematy: ${p.topics.join(', ')}`}
                className="inline-flex items-center gap-1.5 min-h-[36px] px-3 rounded-full text-sm border border-gray-200 text-gray-700 hover:border-[#005130] hover:text-[#005130] disabled:opacity-50 disabled:hover:border-gray-200 disabled:hover:text-gray-700 dark:border-[#26302b] dark:text-[#c9d1cc] dark:hover:border-[#6fd3a2] dark:hover:text-[#6fd3a2]">
                <p.icon className="w-4 h-4" aria-hidden />
                {p.label}
              </button>
            );
          })}
        </div>
      </div>

      <PushRow push={push} busy={pushBusy} error={pushError} hasTopics={topics.length > 0} onToggle={onPushToggle} />
      {push === 'on' && <WeeklyRow on={weekly} busy={pushBusy} onToggle={onWeeklyToggle} />}
    </div>
  );
}

function PushRow({ push, busy, error, hasTopics, onToggle }: {
  push: PushState | 'loading'; busy: boolean; error: boolean; hasTopics: boolean; onToggle: () => void;
}) {
  if (push === 'loading') return null;
  const on = push === 'on';
  const canToggle = push === 'on' || (push === 'off' && hasTopics);
  const text = error
    ? 'Nie udało się zmienić ustawienia. Spróbuj ponownie za chwilę.'
    : {
        on: 'Włączone. Dostaniesz powiadomienie, gdy w Dzienniku Ustaw pojawi się akt z Twoich tematów.',
        off: hasTopics
          ? 'Dostaniesz powiadomienie, gdy w Dzienniku Ustaw pojawi się akt z Twoich tematów.'
          : 'Najpierw dodaj temat, potem włącz powiadomienia.',
        denied: 'Zablokowane w ustawieniach przeglądarki. Zezwól tej stronie na powiadomienia, żeby je włączyć.',
        'ios-install': 'Na iPhonie: kliknij Udostępnij → „Do ekranu początkowego”, otwórz aplikację z ikonki i włącz tu powiadomienia.',
        unsupported: 'Ta przeglądarka nie obsługuje powiadomień.',
      }[push];
  const Icon = on ? BellRingIcon : push === 'off' ? BellIcon : BellOffIcon;

  return (
    <div className="flex items-center gap-3 p-3 rounded-xl border border-gray-200 dark:border-[#26302b]">
      <Icon className={`w-5 h-5 flex-shrink-0 ${on ? 'text-[#005130] dark:text-[#6fd3a2]' : 'text-gray-400 dark:text-[#7f8a84]'}`} aria-hidden />
      <div className="flex-1 min-w-0">
        <p id="push-label" className="text-sm font-medium text-gray-900 dark:text-[#e8ece9]">Powiadomienia o nowych aktach</p>
        <p className={`text-xs mt-0.5 ${error ? 'text-red-700 dark:text-red-300' : 'text-gray-500 dark:text-[#9aa59f]'}`} role={error ? 'alert' : undefined}>{text}</p>
      </div>
      {(push === 'on' || push === 'off') && (
        <button
          role="switch"
          aria-checked={on}
          aria-labelledby="push-label"
          disabled={!canToggle || busy}
          onClick={onToggle}
          className={`relative flex-shrink-0 w-12 h-7 rounded-full transition-colors disabled:opacity-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#005130] dark:focus-visible:ring-[#6fd3a2] ${
            on ? 'bg-[#005130] dark:bg-[#1f7a52]' : 'bg-gray-300 dark:bg-[#3a4640]'}`}
        >
          <span className={`absolute top-0.5 left-0.5 w-6 h-6 rounded-full bg-white shadow transition-transform ${on ? 'translate-x-5' : ''} ${busy ? 'animate-pulse' : ''}`} />
        </button>
      )}
    </div>
  );
}

function WeeklyRow({ on, busy, onToggle }: { on: boolean; busy: boolean; onToggle: () => void }) {
  return (
    <div className="flex items-center gap-3 p-3 rounded-xl border border-gray-200 dark:border-[#26302b]">
      <CalendarDaysIcon className={`w-5 h-5 flex-shrink-0 ${on ? 'text-[#005130] dark:text-[#6fd3a2]' : 'text-gray-400 dark:text-[#7f8a84]'}`} aria-hidden />
      <div className="flex-1 min-w-0">
        <p id="weekly-label" className="text-sm font-medium text-gray-900 dark:text-[#e8ece9]">Podsumowanie tygodnia</p>
        <p className="text-xs mt-0.5 text-gray-500 dark:text-[#9aa59f]">
          W poniedziałek rano jedno powiadomienie: ile aktów ukazało się w zeszłym tygodniu i ile z Twoich tematów.
        </p>
      </div>
      <button
        role="switch"
        aria-checked={on}
        aria-labelledby="weekly-label"
        disabled={busy}
        onClick={onToggle}
        className={`relative flex-shrink-0 w-12 h-7 rounded-full transition-colors disabled:opacity-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#005130] dark:focus-visible:ring-[#6fd3a2] ${
          on ? 'bg-[#005130] dark:bg-[#1f7a52]' : 'bg-gray-300 dark:bg-[#3a4640]'}`}
      >
        <span className={`absolute top-0.5 left-0.5 w-6 h-6 rounded-full bg-white shadow transition-transform ${on ? 'translate-x-5' : ''}`} />
      </button>
    </div>
  );
}
