import { useEffect, useState } from 'react';
import { LegalAct } from '../types/LegalAct';
import { daysFromToday } from '../lib/text';
import { AskLinks } from './ui';

/** Adres Cloudflare Workera z wyjaśnieniami AI (worker/zp-ai-worker.js). */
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
  limit: 'Darmowy dzienny limit wyjaśnień AI się wyczerpał. Spróbuj jutro albo zapytaj w ChatGPT lub Google AI poniżej.',
  client_limit: 'To już 20 nowych wyjaśnień dzisiaj – więcej będzie dostępnych jutro. Do tego czasu możesz zapytać w ChatGPT lub Google AI poniżej.',
  ai_unavailable: 'Wyjaśnienia AI są chwilowo niedostępne. Spróbuj później albo zapytaj w ChatGPT lub Google AI poniżej.',
  too_old: 'Wyjaśnienia AI są dostępne dla aktów z ostatnich 90 dni i tych, które dopiero wejdą w życie.',
  no_text: 'Tekst tego aktu nie jest jeszcze dostępny w ISAP. Spróbuj za kilka godzin.',
  bad_output: 'Nie udało się przygotować wyjaśnienia tego aktu. Spróbuj ponownie później.',
};

// Co dzieje się po kolei przy pierwszym wyjaśnieniu (czasy orientacyjne)
const STEPS = [
  { from: 0, label: 'Pobieram tekst aktu…' },
  { from: 2, label: 'Czytam przepisy…' },
  { from: 6, label: 'Piszę wyjaśnienie prostym językiem…' },
  { from: 25, label: 'Porównuję wyjaśnienie z tekstem aktu…' },
];

function AiLoading() {
  const [sec, setSec] = useState(0);
  useEffect(() => {
    const t0 = Date.now();
    const id = setInterval(() => setSec((Date.now() - t0) / 1000), 250);
    return () => clearInterval(id);
  }, []);
  // Pasek zbliża się do końca coraz wolniej (nie wiemy dokładnie, ile potrwa) – maks. 92%.
  const progress = Math.max(4, Math.min(92, 92 * (1 - Math.exp(-sec / 25))));
  return (
    <div role="status" aria-live="polite">
      <p>{STEPS.filter(s => sec >= s.from).pop()!.label}</p>
      <div className="my-3 h-1 overflow-hidden rounded-full bg-line" aria-hidden><div className="h-full rounded-full bg-green transition-[width] duration-300 ease-out" style={{ width: `${progress}%` }} /></div>
      <p className="small">{sec < 70 ? 'Zwykle zajmuje to do minuty, przy długiej ustawie do dwóch.' : 'Jeszcze chwila, kończę sprawdzać.'}</p>
    </div>
  );
}

/** „Karta bez opłaty (art. 27).” → opis i przepis osobno; bez zmian, gdy na końcu nie ma jednego przepisu w nawiasie. */
const splitProvision = (text: string): [string, string] => {
  const m = text.match(/^(.+?)\s*\(((?:art\.|§|ust\.|pkt|zał)[^()]{0,90})\)\.?$/);
  return m ? [m[1], m[2]] : [text, ''];
};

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
    const timer = setTimeout(() => ctrl.abort(), 12000);
    let active = true;
    // Numery przepisów sprawdza api/_wyjasnienie.js; gdyby nie odpowiadało, zostaje wersja prosto z Workera
    fetch(`/wyjasnienie/${eli}`, { signal: ctrl.signal })
      .then(r => (r.ok ? r.json() : r.status === 404 ? null : Promise.reject()))
      .catch(() => (active ? fetch(`${AI_URL}/summary?eli=${encodeURIComponent(eli)}&cached=1`).then(r => (r.ok ? r.json() : null)).catch(() => null) : null))
      .then(data => { if (active) setState(data?.czego ? { kind: 'done', data } : rest); });
    return () => { active = false; clearTimeout(timer); ctrl.abort(); };
  }, [eli]);

  const load = async () => {
    setState({ kind: 'loading' });
    try {
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), 200000);
      const res = await fetch(`${AI_URL}/summary?eli=${encodeURIComponent(eli)}`, { signal: ctrl.signal });
      clearTimeout(timer);
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.czego) {
        setState({ kind: 'error', message: ERRORS[data.error] ?? ERRORS.ai_unavailable });
        return;
      }
      const checked = await fetch(`/wyjasnienie/${eli}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data) })
        .then(r => (r.ok ? r.json() : null)).catch(() => null);
      setState({ kind: 'done', data: { ...data, ...checked } });
    } catch {
      setState({ kind: 'error', message: ERRORS.ai_unavailable });
    }
  };

  const askPrompt =
    `Przeczytaj akt prawny ${act.journalNumber} „${act.title}”` +
    (act.pdfUrl ? ` (tekst w PDF: ${act.pdfUrl})` : '') +
    `. Streść go w 3 zdaniach prostym językiem. Potem odpowiadaj na moje pytania wyłącznie na podstawie treści tego aktu i przy każdej odpowiedzi podawaj przepis (artykuł, ustęp).`;

  return (
    <section className="mt-12" aria-labelledby="ai-title">
      <h2 id="ai-title" className="h2">Co się zmienia</h2>
      <div className="mt-3">
        {state.kind === 'idle' && (
          <>
            <p>AI może wyjaśnić ten akt: czego i kogo dotyczy oraz co zmienia.</p>
            <button type="button" onClick={load} className="btn btn-main mt-4">Wyjaśnij prostym językiem</button>
          </>
        )}
        {state.kind === 'checking' && <p role="status" className="text-muted">Sprawdzam, czy wyjaśnienie jest gotowe…</p>}
        {state.kind === 'old' && (
          <p>Wyjaśniamy akty z ostatnich 90 dni i te, które dopiero wejdą w życie. Starsze były często zmieniane, więc streszczenie pierwotnego tekstu mogłoby wprowadzać w błąd.</p>
        )}
        {state.kind === 'loading' && <AiLoading />}
        {state.kind === 'error' && (
          <>
            <p>{state.message}</p>
            {!/90 dni/.test(state.message) && <button type="button" onClick={load} className="link mt-2 min-h-[44px]">Spróbuj ponownie</button>}
          </>
        )}
        {state.kind === 'done' && (
          <>
            {/* Kto to napisał, widać przed treścią, a zastrzeżenia są zaraz pod nią */}
            <p className="small -mt-1.5 mb-3">Wyjaśnienie napisało AI{state.data.model ? ` (${state.data.model.replace(/\s*\(.*\)\s*$/, '')})` : ''} na podstawie {state.data.truncated ? 'początku aktu, bo cały tekst jest bardzo długi' : 'tekstu aktu'}.</p>
            <p>{state.data.czego}</p>
            {state.data.kogo && <p className="mt-3"><b>Kogo dotyczy:</b> {state.data.kogo}</p>}
            {state.data.zmiany.length > 0 && (
              <ul className="mt-5 border-b border-line">
                {state.data.zmiany.map((z, i) => {
                  const [what, where] = splitProvision(z);
                  return (
                    <li key={i} className="border-t border-line py-3 sm:flex sm:justify-between sm:gap-6">
                      <span className="block min-w-0">{what}</span>
                      {where && <span className="small mt-0.5 block sm:mt-0 sm:max-w-[200px] sm:pt-0.5 sm:shrink-0 sm:text-right">{where}</span>}
                    </li>
                  );
                })}
              </ul>
            )}
            <p className="small mt-4">
              Wyjaśnienie może zawierać błędy, wiążący jest tekst w Dzienniku Ustaw. Daty pochodzą z ISAP.{' '}
              <a href={reportHref(act)} className="link">Zgłoś błąd</a> albo zobacz, <a href="/jak-sprawdzamy" className="link">jak sprawdzamy</a>.
            </p>
          </>
        )}
      </div>

      <h2 className="h2 mb-3 mt-12">Pytania</h2>
      {state.kind === 'done' && state.data.pytania?.map((p, i) => (
        <details key={i}>
          <summary>{p.q}</summary>
          <p className="-mt-1 mb-5 pr-8">{p.a}</p>
        </details>
      ))}
      <div className="mt-4"><AskLinks intro="Masz inne pytanie do tego aktu? Zapytaj w" prompt={askPrompt} /></div>
    </section>
  );
}
