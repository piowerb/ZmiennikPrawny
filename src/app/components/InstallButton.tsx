import { Suspense, lazy, useEffect, useState } from 'react';
import type { Guide } from './InstallGuide';

const InstallGuide = lazy(() => import('./InstallGuide').then(m => ({ default: m.InstallGuide })).catch(() => ({ default: (_: { guide: Guide; onClose: () => void }) => <></> })));

// Instalacja aplikacji (PWA) – przycisk w stopce.
// Chrome i Edge dają zdarzenie beforeinstallprompt: przycisk otwiera wtedy systemowe okienko instalacji.
// Safari go nie ma, więc tam przycisk otwiera okienko z obrazkową instrukcją.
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
function safariGuide(): Guide | null {
  if (!isSafari) return null;
  if (isMobile) return 'ios';
  if (safariVersion >= 17) return 'mac';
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
  const manual = safariGuide();
  if (!deferred && !manual) return null;

  const label = isMobile ? 'Dodaj do ekranu głównego' : 'Zainstaluj na komputerze';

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
    setHint(true);
  };

  return (
    <>
      <button type="button" onClick={onClick} aria-haspopup={deferred ? undefined : 'dialog'} className="min-h-[32px] hover:text-ink hover:underline">{label}</button>
      {hint && manual && <Suspense fallback={null}><InstallGuide guide={manual} onClose={() => setHint(false)} /></Suspense>}
    </>
  );
}
