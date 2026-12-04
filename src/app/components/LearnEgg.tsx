import { useEffect, useRef } from 'react';
import { GraduationCapIcon } from 'lucide-react';
import { load } from '../lib/storage';

/* Ukryte wejście do Nauki: po wpisaniu „nauka” w wyszukiwarkę wyskakuje krótkie zaproszenie.
   „Nie teraz” zostawia wpisane słowo, więc można dalej szukać aktów o nauce. */
export function LearnEgg({ onYes, onNo }: { onYes: () => void; onNo: () => void }) {
  const yesRef = useRef<HTMLButtonElement>(null);
  const mastered = (() => {
    const p = load<{ mastered?: unknown } | null>('zp:nauka', null);
    return Array.isArray(p?.mastered) ? p.mastered.length : 0;
  })();

  useEffect(() => {
    yesRef.current?.focus({ preventScroll: true });
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onNo(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onNo]);

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-4" role="dialog" aria-modal="true" aria-labelledby="zp-egg-title">
      <div className="zp-egg-fade absolute inset-0 bg-black/30 dark:bg-black/50" onClick={onNo} aria-hidden />
      <div className="zp-egg-card relative w-full max-w-sm rounded-2xl bg-white dark:bg-[#121916] border border-gray-200 dark:border-[#26302b] shadow-xl p-5 text-center">
        <div className="relative mx-auto w-14 h-14">
          <span className="zp-egg-cap flex w-14 h-14 items-center justify-center rounded-2xl bg-[#e6f2ec] text-[#005130] dark:bg-[#183326] dark:text-[#6fd3a2]">
            <GraduationCapIcon className="w-7 h-7" aria-hidden />
          </span>
          <i className="zp-egg-spark" style={{ top: -4, left: -8, ['--delay' as string]: '0.35s' }} aria-hidden />
          <i className="zp-egg-spark" style={{ top: 2, right: -10, ['--delay' as string]: '0.5s' }} aria-hidden />
          <i className="zp-egg-spark" style={{ bottom: -2, left: -12, ['--delay' as string]: '0.65s' }} aria-hidden />
        </div>
        <p className="mt-3 text-xs font-medium uppercase tracking-wide text-[#005130] dark:text-[#6fd3a2]">Ukryta Nauka</p>
        <h2 id="zp-egg-title" className="mt-1 text-lg font-semibold text-gray-900 dark:text-[#e8ece9]">Hej, chcesz się trochę pouczyć?</h2>
        <p className="mt-1.5 text-sm text-gray-600 dark:text-[#a9b3ae] text-balance">
          {mastered > 0
            ? `Opanowane pytania: ${mastered} z 450. Można ciągnąć dalej.`
            : '450 pytań z egzaminów na aplikację adwokacką i radcowską.'}
        </p>
        <div className="mt-5 flex flex-col gap-2">
          <button ref={yesRef} onClick={onYes}
            className="min-h-[48px] rounded-xl bg-[#005130] text-white font-semibold hover:bg-[#003d24] focus:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-[#005130] dark:bg-[#6fd3a2] dark:text-[#0e1311] dark:hover:bg-[#8ee0b8] dark:focus-visible:ring-offset-[#121916]">
            Tak, zaczynamy
          </button>
          <button onClick={onNo}
            className="min-h-[44px] rounded-xl text-gray-600 hover:bg-gray-100 dark:text-[#a9b3ae] dark:hover:bg-[#1a231f]">
            Nie teraz
          </button>
        </div>
      </div>
    </div>
  );
}
