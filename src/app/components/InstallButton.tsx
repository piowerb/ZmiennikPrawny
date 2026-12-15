import { useEffect, useState } from 'react';
import { MonitorDownIcon, SmartphoneIcon } from 'lucide-react';

// Instalacja aplikacji (PWA) – przycisk w stopce.
// Chrome i Edge dają zdarzenie beforeinstallprompt: przycisk otwiera wtedy systemowe okienko instalacji.
// Safari go nie ma, więc tam przycisk pokazuje jedno zdanie, jak to zrobić z menu.
// Gdy aplikacja jest już zainstalowana (działa we własnym oknie), przycisku nie ma.

type PromptEvent = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }> };

// Zdarzenie potrafi przyjść, zanim React zamontuje stopkę – łapiemy je od razu przy wczytaniu modułu
let deferred: PromptEvent | null = null;
const listeners = new Set<() => void>();
if (typeof window !== 'undefined') {
  window.addEventListener('beforeinstallprompt', e => {
    e.preventDefault();
    deferred = e as PromptEvent;
    listeners.forEach(f => f());
  });
  window.addEventListener('appinstalled', () => {
    deferred = null;
    listeners.forEach(f => f());
  });
}

const installed = () =>
  window.matchMedia('(display-mode: standalone)').matches ||
  (navigator as Navigator & { standalone?: boolean }).standalone === true;

const ua = typeof navigator !== 'undefined' ? navigator.userAgent : '';
const isMobile = /Android|iPhone|iPad|iPod/i.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1);
const isSafari = /Safari\//.test(ua) && !/Chrome|Chromium|CriOS|Edg|FxiOS|Firefox|OPR/.test(ua);
const safariVersion = Number(ua.match(/Version\/(\d+)/)?.[1] || 0);

// Instrukcja dla Safari: na Macu „Dodaj do Docka” jest od Safari 17, na iPhonie i iPadzie – ekran początkowy
function safariHint(): string | null {
  if (!isSafari) return null;
  if (isMobile) return 'W Safari stuknij „Udostępnij”, a potem „Do ekranu początkowego”.';
  if (safariVersion >= 17) return 'W Safari wybierz z menu Plik → „Dodaj do Docka”.';
  return null;
}

export function InstallButton() {
  const [, rerender] = useState(0);
  const [hint, setHint] = useState(false);
  const [done, setDone] = useState(false);

  useEffect(() => {
    const f = () => rerender(n => n + 1);
    listeners.add(f);
    return () => { listeners.delete(f); };
  }, []);

  if (done || installed()) return null;
  const manual = safariHint();
  if (!deferred && !manual) return null;

  const label = isMobile ? 'Dodaj aplikację ZmiennikPrawny do ekranu głównego' : 'Zainstaluj aplikację ZmiennikPrawny na komputerze';
  const Icon = isMobile ? SmartphoneIcon : MonitorDownIcon;

  const onClick = async () => {
    if (deferred) {
      const e = deferred;
      deferred = null;
      await e.prompt();
      const { outcome } = await e.userChoice;
      if (outcome === 'accepted') setDone(true);
      else rerender(n => n + 1);
      return;
    }
    setHint(h => !h);
  };

  return (
    <div className="mt-4 flex flex-col items-center gap-2">
      <button
        type="button"
        onClick={onClick}
        aria-expanded={deferred ? undefined : hint}
        className="inline-flex items-center gap-1.5 min-h-[36px] rounded-full text-xs border border-gray-200 dark:border-[#26302b] px-3.5 font-medium text-gray-600 dark:text-[#9aa59f] hover:text-gray-900 hover:border-gray-300 dark:hover:text-[#e8ece9] dark:hover:border-[#3a4640]"
      >
        <Icon className="w-3.5 h-3.5" aria-hidden />{label}
      </button>
      {hint && manual && <p className="leading-relaxed" role="status">{manual} {isMobile ? 'Ikona aplikacji pojawi się obok innych.' : 'Aplikacja otworzy się we własnym oknie.'}</p>}
    </div>
  );
}
