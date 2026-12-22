import { useEffect, useState } from 'react';
import { CheckIcon, ChevronDownIcon, ExternalLinkIcon, SparklesIcon } from 'lucide-react';
import { LegalAct } from '../types/LegalAct';
import { daysFromToday } from '../lib/text';

/** Adres Cloudflare Workera z podsumowaniami AI (worker/zp-ai-worker.js). */
const AI_URL = 'https://ai.zmiennikprawny.pl';

interface Summary {
  czego: string;
  kogo: string;
  zmiany: string[];
  pytania?: { q: string; a: string }[];
  model: string;
  truncated?: boolean;
}

type State =
  | { kind: 'checking' }
  | { kind: 'old' }
  | { kind: 'idle' }
  | { kind: 'loading' }
  | { kind: 'done'; data: Summary }
  | { kind: 'error'; message: string };

const ERRORS: Record<string, string> = {
  limit: 'Darmowy dzienny limit podsumowań AI się wyczerpał. Spróbuj jutro albo zapytaj ChatGPT lub Google AI poniżej.',
  client_limit: 'To już 20 nowych podsumowań dzisiaj – więcej będzie dostępnych jutro. Do tego czasu możesz zapytać ChatGPT lub Google AI poniżej.',
  ai_unavailable: 'Podsumowania AI są chwilowo niedostępne. Spróbuj później albo zapytaj ChatGPT lub Google AI poniżej.',
  too_old: 'Podsumowania AI są dostępne dla aktów z ostatnich 90 dni i tych, które dopiero wejdą w życie.',
  no_text: 'Tekst tego aktu nie jest jeszcze dostępny w ISAP. Spróbuj za kilka godzin.',
  bad_output: 'Nie udało się przygotować podsumowania tego aktu. Spróbuj ponownie później.',
};

// Co dzieje się po kolei przy pierwszym wyjaśnieniu (orientacyjne czasy z pomiarów: zwykle 10–30 s, długie ustawy do minuty).
const STEPS = [
  { from: 0, label: 'Pobieram oficjalny tekst aktu' },
  { from: 2, label: 'Czytam przepisy' },
  { from: 6, label: 'Piszę wyjaśnienie prostym językiem' },
];

/** Ładowanie wyjaśnienia: kroki, pasek postępu i podpowiedź przy dłuższym czekaniu. */
function AiLoading() {
  const [sec, setSec] = useState(0);
  useEffect(() => {
    const t0 = Date.now();
    const id = setInterval(() => setSec((Date.now() - t0) / 1000), 250);
    return () => clearInterval(id);
  }, []);
  const current = STEPS.reduce((acc, s, i) => (sec >= s.from ? i : acc), 0);
  // Pasek zbliża się do końca coraz wolniej (nie wiemy dokładnie, ile potrwa) – maks. 92%.
  const progress = Math.min(92, 92 * (1 - Math.exp(-sec / 10)));

  return (
    <div className="space-y-4" role="status" aria-live="polite">
      <div className="h-1.5 rounded-full bg-[#dcefe4] dark:bg-[#24372c] overflow-hidden" aria-hidden>
        <div className="h-full rounded-full bg-[#005130] dark:bg-[#6fd3a2] transition-[width] duration-300 ease-out" style={{ width: `${Math.max(4, progress)}%` }} />
      </div>
      <ol className="space-y-2.5">
        {STEPS.map((s, i) => {
          const done = i < current;
          const active = i === current;
          return (
            <li key={s.label} className={`flex items-center gap-3 text-sm transition-colors ${active ? 'text-gray-900 dark:text-[#f0f3f1] font-medium' : done ? 'text-gray-600 dark:text-[#b4beb8]' : 'text-gray-400 dark:text-[#8f9a94]'}`}>
              <span className="w-5 h-5 shrink-0 grid place-items-center" aria-hidden>
                {done ? (
                  <span className="w-5 h-5 rounded-full bg-[#005130] dark:bg-[#1f7a52] grid place-items-center"><CheckIcon className="w-3 h-3 text-white" strokeWidth={3} /></span>
                ) : active ? (
                  <span className="w-4 h-4 rounded-full border-2 border-[#cfe6da] border-t-[#005130] dark:border-[#2f5140] dark:border-t-[#6fd3a2] motion-safe:animate-spin" />
                ) : (
                  <span className="w-2 h-2 rounded-full bg-gray-300 dark:bg-[#55635c]" />
                )}
              </span>
              {s.label}{active && <span className="sr-only"> – w toku</span>}
            </li>
          );
        })}
      </ol>
      <div className="space-y-2" aria-hidden>
        <div className="zp-shimmer h-3 rounded w-11/12" />
        <div className="zp-shimmer h-3 rounded w-9/12" />
        <div className="zp-shimmer h-3 rounded w-10/12" />
      </div>
      <p className="text-sm text-gray-600 dark:text-[#b4beb8]">
        {sec < 30
          ? 'Zwykle zajmuje to 10–30 sekund, przy długiej ustawie do minuty.'
          : 'Jeszcze chwilka – kończę pisać wyjaśnienie.'}
      </p>
    </div>
  );
}

// „Zgłoś błąd”: e-mail z gotowym tematem; adres składany w kodzie, żeby nie leżał w pliku jako całość
const reportHref = (act: LegalAct) => {
  const to = ['kontakt', ['zmiennikprawny', 'pl'].join('.')].join(String.fromCharCode(64));
  const sig = `Dz.U. ${act.year} poz. ${act.position}`;
  const subject = `Błąd w wyjaśnieniu AI – ${sig}`;
  const body = `Strona: https://app.zmiennikprawny.pl/akt/${act.year}/${act.position}\n\nCo jest nie tak:\n`;
  return `mai${'lto'}:${to}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
};

// Te same zasady co w Workerze (MAX_DAYS, PINNED)
const MAX_DAYS = 90;
const KEPT_DAYS = 270;
const EXAMPLE = 'DU/2026/1530';
const age = (a: LegalAct) => -daysFromToday(a.publicationDate);
const canExplain = (a: LegalAct) =>
  a.id === EXAMPLE || age(a) <= MAX_DAYS || (!!a.effectiveDate && daysFromToday(a.effectiveDate) >= 0);

export function AiSummary({ act }: { act: LegalAct }) {
  const rest: State = { kind: canExplain(act) ? 'idle' : 'old' };
  const mayExist = canExplain(act) || age(act) <= KEPT_DAYS;
  const [state, setState] = useState<State>(mayExist ? { kind: 'checking' } : rest);
  const eli = `DU/${act.year}/${act.position}`;

  // Gotowe wyjaśnienie pokazujemy od razu; pytanie o nie nigdy nie zleca nowego
  useEffect(() => {
    if (!mayExist) return;
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 4000);
    let active = true;
    fetch(`${AI_URL}/summary?eli=${encodeURIComponent(eli)}&cached=1`, { signal: ctrl.signal })
      .then(r => (r.ok ? r.json() : null))
      .catch(() => null)
      .then(data => { if (active) setState(data?.czego ? { kind: 'done', data } : rest); });
    return () => { active = false; clearTimeout(timer); ctrl.abort(); };
  }, [eli]);

  const load = async () => {
    setState({ kind: 'loading' });
    try {
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), 120000);
      const res = await fetch(`${AI_URL}/summary?eli=${encodeURIComponent(eli)}`, { signal: ctrl.signal });
      clearTimeout(timer);
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.czego) {
        setState({ kind: 'error', message: ERRORS[data.error] ?? ERRORS.ai_unavailable });
        return;
      }
      setState({ kind: 'done', data });
    } catch {
      setState({ kind: 'error', message: ERRORS.ai_unavailable });
    }
  };

  const askPrompt =
    `Przeczytaj akt prawny ${act.journalNumber} „${act.title}”` +
    (act.pdfUrl ? ` (tekst w PDF: ${act.pdfUrl})` : '') +
    `. Streść go w 3 zdaniach prostym językiem. Potem odpowiadaj na moje pytania wyłącznie na podstawie treści tego aktu i przy każdej odpowiedzi podawaj przepis (artykuł, ustęp).`;
  const q = encodeURIComponent(askPrompt);

  const askBtn =
    'flex items-center justify-center gap-2 min-h-[44px] px-4 rounded-xl border border-gray-200 bg-white text-sm font-medium text-gray-800 hover:border-[#005130] hover:text-[#005130] dark:bg-transparent dark:border-[#3a4640] dark:text-[#f0f3f1] dark:hover:border-[#6fd3a2] dark:hover:text-[#6fd3a2] transition-colors';

  return (
    <section className="rounded-2xl border border-[#cfe6da] bg-[#f4faf6] p-4 sm:p-5 space-y-4 dark:border-[#2f5140] dark:bg-[#1b2621]" aria-labelledby="ai-title">
      <div className="flex items-center gap-2">
        <SparklesIcon className="w-5 h-5 text-[#005130] dark:text-[#6fd3a2]" aria-hidden />
        <h2 id="ai-title" className="font-semibold text-gray-900 dark:text-[#f0f3f1]">Wyjaśnienie AI</h2>
      </div>

      {state.kind === 'idle' && (
        <div className="space-y-3">
          <p className="text-sm text-gray-600 dark:text-[#b4beb8]">Krótkie streszczenie prostym językiem: czego dotyczy akt, kogo dotyczy, co zmienia i odpowiedzi na najczęstsze pytania.</p>
          <button onClick={load} className="flex items-center justify-center gap-2 w-full min-h-[48px] rounded-xl font-medium text-white bg-[#005130] hover:bg-[#003d24] dark:bg-[#1f7a52] dark:hover:bg-[#25905f] transition-colors">
            <SparklesIcon className="w-5 h-5" aria-hidden /> Wyjaśnij prostym językiem
          </button>
        </div>
      )}

      {state.kind === 'checking' && (
        <div className="space-y-3 py-1" role="status" aria-label="Sprawdzam, czy wyjaśnienie jest gotowe">
          <div className="zp-shimmer h-3 rounded w-11/12" />
          <div className="zp-shimmer h-3 rounded w-9/12" />
          <div className="zp-shimmer h-3 rounded w-10/12" />
        </div>
      )}

      {state.kind === 'old' && (
        <p className="text-sm text-gray-700 dark:text-[#d8dfda]">
          Wyjaśnienia robimy dla aktów z ostatnich 90 dni i tych, które dopiero wejdą w życie. Starsze akty były często zmieniane, więc streszczenie pierwotnego tekstu mogłoby wprowadzać w błąd.
        </p>
      )}

      {state.kind === 'loading' && <AiLoading />}

      {state.kind === 'error' && (
        <div className="space-y-3">
          <p className="text-sm text-gray-700 dark:text-[#d8dfda]">{state.message}</p>
          {!/90 dni/.test(state.message) && (
            <button onClick={load} className="text-sm font-medium text-[#005130] dark:text-[#6fd3a2] hover:underline underline-offset-2">Spróbuj ponownie</button>
          )}
        </div>
      )}

      {state.kind === 'done' && (
        <div className="space-y-4 text-gray-800 dark:text-[#d8dfda]">
          <div>
            <h3 className="text-xs font-semibold uppercase tracking-wide text-gray-500 dark:text-[#b4beb8] mb-1">Czego dotyczy</h3>
            <p>{state.data.czego}</p>
          </div>
          {state.data.kogo && (
            <div>
              <h3 className="text-xs font-semibold uppercase tracking-wide text-gray-500 dark:text-[#b4beb8] mb-1">Kogo dotyczy</h3>
              <p>{state.data.kogo}</p>
            </div>
          )}
          {state.data.zmiany.length > 0 && (
            <div>
              <h3 className="text-xs font-semibold uppercase tracking-wide text-gray-500 dark:text-[#b4beb8] mb-1">Najważniejsze zmiany</h3>
              <ul className="list-disc pl-5 space-y-1.5 marker:text-[#005130] dark:marker:text-[#6fd3a2]">
                {state.data.zmiany.map((z, i) => <li key={i}>{z}</li>)}
              </ul>
            </div>
          )}
          {!!state.data.pytania?.length && (
            <div>
              <h3 className="text-xs font-semibold uppercase tracking-wide text-gray-500 dark:text-[#b4beb8] mb-2">Najczęstsze pytania</h3>
              <div className="space-y-2">
                {state.data.pytania.map((p, i) => (
                  <details key={i} className="group rounded-xl border border-[#cfe6da] bg-white dark:border-[#2f5140] dark:bg-[#161f1a]">
                    <summary className="flex items-start gap-3 min-h-[44px] px-3 py-2.5 cursor-pointer list-none [&::-webkit-details-marker]:hidden font-medium text-gray-900 dark:text-[#f0f3f1]">
                      <span className="flex-1">{p.q}</span>
                      <ChevronDownIcon className="w-5 h-5 mt-0.5 shrink-0 text-[#005130] dark:text-[#6fd3a2] transition-transform group-open:rotate-180" aria-hidden />
                    </summary>
                    <p className="px-3 pb-3 text-[15px] leading-relaxed">{p.a}</p>
                  </details>
                ))}
              </div>
            </div>
          )}
          <p className="text-xs leading-relaxed text-gray-500 dark:text-[#a3ada7]">
            {/* Nazwa modelu bez dopisku „(Cloudflare Workers AI)”, który przychodzi z backendu – mniej nawiasów */}
            Wygenerowane przez AI{state.data.model ? ` (${state.data.model.replace(/\s*\(.*\)\s*$/, '')})` : ''} na podstawie {state.data.truncated ? 'początku aktu, bo cały tekst jest bardzo długi' : 'tekstu aktu'}. Może zawierać błędy i nie jest poradą prawną – wiąże tylko tekst w Dzienniku Ustaw, a daty pochodzą z ISAP.{' '}
            <a href={reportHref(act)} className="font-medium text-[#005130] dark:text-[#6fd3a2] underline-offset-2 hover:underline">Zgłoś błąd w wyjaśnieniu</a>
          </p>
        </div>
      )}

      <div className="pt-3 border-t border-[#cfe6da] dark:border-[#2f5140] space-y-2">
        <p className="text-sm font-medium text-gray-700 dark:text-[#d8dfda]">Masz pytanie do tego aktu?</p>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          <a href={`https://chatgpt.com/?q=${q}`} target="_blank" rel="noopener noreferrer" className={askBtn}>
            Zapytaj ChatGPT <ExternalLinkIcon className="w-4 h-4" aria-hidden />
          </a>
          <a href={`https://www.google.com/search?udm=50&q=${q}`} target="_blank" rel="noopener noreferrer" className={askBtn}>
            Zapytaj Google AI <ExternalLinkIcon className="w-4 h-4" aria-hidden />
          </a>
        </div>
        <p className="text-xs text-gray-500 dark:text-[#a3ada7]">Otworzy się nowa karta z gotowym pytaniem. Google AI (tryb AI w wyszukiwarce, oparty na Gemini) odpowiada od razu, także bez logowania.</p>
      </div>
    </section>
  );
}
