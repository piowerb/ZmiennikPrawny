import { Suspense, lazy, useEffect, useState } from 'react';

const InstallGuide = lazy(() => import('./InstallGuide').then(m => ({ default: m.InstallGuide })).catch(() => ({ default: (_: { onClose: () => void }) => <></> })));

// Instalacja aplikacji (PWA) na komputerze – wiersz w „Tematach”, pod powiadomieniami.
// Chrome i Edge dają zdarzenie beforeinstallprompt: przycisk otwiera wtedy systemowe okienko instalacji.
// Safari na Macu go nie ma, więc tam przycisk otwiera okienko z obrazkową instrukcją.
// Na telefonie i w zainstalowanej aplikacji wiersza nie ma.

type PromptEvent = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }> };

// Zdarzenie potrafi przyjść, zanim React pokaże ten wiersz – łapiemy je od razu przy wczytaniu modułu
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
// „Dodaj do Docka” jest w Safari od wersji 17
const macSafari = !isMobile && /Safari\//.test(ua) && !/Chrome|Chromium|CriOS|Edg|FxiOS|Firefox|OPR/.test(ua) && Number(ua.match(/Version\/(\d+)/)?.[1] || 0) >= 17;

export function InstallButton() {
  const [, rerender] = useState(0);
  const [hint, setHint] = useState(false);
  const [done, setDone] = useState(false);

  useEffect(() => {
    const f = () => rerender(n => n + 1);
    listeners.add(f);
    return () => { listeners.delete(f); };
  }, []);

  if (isMobile || done || installed() || (!deferred && !macSafari)) return null;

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
    <section className="mt-10" aria-labelledby="instaluj">
      <h2 id="instaluj" className="h2 mb-3">Aplikacja na komputerze</h2>
      <div className="flex items-center justify-between gap-5 border-t border-line py-4">
        <p className="text-[15px] leading-[1.45] text-muted">ZmiennikPrawny otworzy się we własnym oknie, bez paska przeglądarki.</p>
        <button type="button" onClick={onClick} aria-haspopup={deferred ? undefined : 'dialog'} className="btn shrink-0">Zainstaluj</button>
      </div>
      {hint && <Suspense fallback={null}><InstallGuide onClose={() => setHint(false)} /></Suspense>}
    </section>
  );
}
