import { useEffect, useMemo, useRef, useState } from 'react';
import { X } from 'lucide-react';
import { load, save } from '../lib/storage';
import { AskLinks, Filters, ListSkeleton, Message } from './ui';

// Nauka: pytania z egzaminów wstępnych na aplikację adwokacką i radcowską.
// Dane: public/nauka/aplikacja-adwokacka-radcowska.json – przygotowane z zestawów pytań
// i wykazów odpowiedzi Ministerstwa Sprawiedliwości (gov.pl, CC BY-SA 4.0).
// Postępy zapisują się tylko w przeglądarce (localStorage: zp:nauka), a rozpoczęta seria albo egzamin
// także (zp:nauka-run) – żeby nie przepadły po wyjściu z Nauki, odświeżeniu albo zamknięciu aplikacji w tle.

type Question = { id: string; e: string; n: number; q: string; o: [string, string, string]; a: number; b: string; d: string };
type Bank = {
  title: string;
  source: string;
  exams: { id: string; date: string; url: string }[];
  domains: { id: string; label: string }[];
  questions: Question[];
};
// mastered – pytania, na które ostatnia odpowiedź była dobra; days – dni, w które była nauka (do serii dni);
// today – ile odpowiedzi padło dzisiaj (dzienny cel)
type Progress = { wrong: string[]; done: number; correct: number; mastered: string[]; days: string[]; today: { d: string; n: number } };
type Mode = 'series' | 'exam' | 'review';
type Run = { mode: Mode; items: Question[]; answers: (number | null)[]; index: number; started: number; examId?: string };

const DATA_URL = '/nauka/aplikacja-adwokacka-radcowska.json';
const SERIES = 20;
const EXAM_MINUTES = 150;
const PASS = 100; // próg zaliczenia egzaminu wstępnego: 100 z 150
const LETTERS = ['a', 'b', 'c'];
const DAILY_GOAL = 20;
const RUN_KEY = 'zp:nauka-run';
const FILTER_KEY = 'zp:nauka-filtry';
type SavedRun = { mode: Mode; ids: string[]; answers: (number | null)[]; index: number; started: number; examId?: string };
const saveRun = (r: Run | null) => save(RUN_KEY, r ? { mode: r.mode, ids: r.items.map(q => q.id), answers: r.answers, index: r.index, started: r.started, examId: r.examId } : null);
const restoreRun = (bank: Bank): Run | null => {
  const s = load<SavedRun | null>(RUN_KEY, null);
  if (!s || !Array.isArray(s.ids) || !Array.isArray(s.answers) || !['series', 'exam', 'review'].includes(s.mode) || !Number.isFinite(s.started)) return null;
  const byId = new Map(bank.questions.map(q => [q.id, q]));
  const items = s.ids.map(id => byId.get(id)).filter((q): q is Question => !!q);
  if (!items.length || items.length !== s.answers.length) return null;
  // Seria starsza niż doba nie wraca – po takim czasie lepiej zacząć od nowa
  if (s.mode !== 'exam' && Date.now() - s.started > 24 * 3600 * 1000) return null;
  return { mode: s.mode, items, answers: s.answers, index: Math.min(Math.max(0, s.index), items.length - 1), started: s.started, examId: s.examId };
};

let cache: Promise<Bank> | null = null;
const loadBank = () => (cache ??= fetch(DATA_URL).then(r => {
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  return r.json() as Promise<Bank>;
}).catch(e => { cache = null; throw e; }));

const shuffle = <T,>(list: T[]) => {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
};
const fmtDate = (iso: string) => new Date(iso).toLocaleDateString('pl-PL', { day: 'numeric', month: 'numeric', year: 'numeric' });
const plural = (n: number, one: string, few: string, many: string) =>
  n === 1 ? one : n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 10 || n % 100 >= 20) ? few : many;

// Data w strefie użytkownika jako RRRR-MM-DD (format „sv-SE”)
const dayKey = (d = new Date()) => d.toLocaleDateString('sv-SE');
const EMPTY_PROGRESS: Progress = { wrong: [], done: 0, correct: 0, mastered: [], days: [], today: { d: '', n: 0 } };
const strings = (x: unknown) => (Array.isArray(x) ? x.filter((v): v is string => typeof v === 'string') : []);
const loadProgress = (): Progress => {
  const p = load<Record<string, unknown> | null>('zp:nauka', null);
  const t = p?.today as { d?: unknown; n?: unknown } | undefined;
  return {
    wrong: strings(p?.wrong),
    done: Number.isFinite(p?.done) ? Number(p?.done) : 0,
    correct: Number.isFinite(p?.correct) ? Number(p?.correct) : 0,
    mastered: strings(p?.mastered),
    days: strings(p?.days),
    today: typeof t?.d === 'string' && Number.isFinite(t?.n) ? { d: t.d, n: Number(t.n) } : { d: '', n: 0 },
  };
};
const todayCount = (p: Progress) => (p.today.d === dayKey() ? p.today.n : 0);
// Seria dni: ile kolejnych dni z nauką kończy się dziś (albo wczoraj – dzisiejszy dzień jeszcze trwa)
const streakOf = (days: string[]) => {
  const set = new Set(days);
  const d = new Date();
  if (!set.has(dayKey(d))) d.setDate(d.getDate() - 1);
  let n = 0;
  while (set.has(dayKey(d))) { n++; d.setDate(d.getDate() - 1); }
  return n;
};
// Krótkie nazwy na liście; nad pytaniem zostaje pełna nazwa
const DOMAIN_SHORT: Record<string, string> = {
  karne: 'Prawo karne', cywilne: 'Prawo cywilne', gospodarcze: 'Prawo gospodarcze', administracyjne: 'Prawo administracyjne',
  pracy: 'Prawo pracy', konstytucja: 'Konstytucja i UE', zawody: 'Zawody prawnicze',
};

/** onQuiz: czy trwa seria albo egzamin – wtedy na telefonie znika nagłówek z menu. */
export function Learn({ onQuiz }: { onQuiz: (on: boolean) => void }) {
  const [bank, setBank] = useState<Bank | null>(null);
  const [failed, setFailed] = useState(false);
  const [exam, setExamState] = useState<string>(() => {
    const f = load<{ exam?: unknown } | null>(FILTER_KEY, null);
    return typeof f?.exam === 'string' ? f.exam : 'all';
  });
  const setExam = (v: string) => { save(FILTER_KEY, { exam: v }); setExamState(v); };
  // Dane z pamięci przeglądarki sprawdzamy, zanim ich użyjemy – uszkodzony wpis nie może wywrócić Nauki
  const [progress, setProgress] = useState<Progress>(loadProgress);
  // Stan sprzed rozpoczętej serii – żeby w wyniku pokazać, ile pytań doszło do opanowanych i czy padł dzienny cel
  const before = useRef<{ mastered: Set<string>; today: number } | null>(null);
  const [run, setRunState] = useState<Run | null>(null);
  const setRun = (r: Run | null) => { setRunState(r); saveRun(r); };
  const [finished, setFinished] = useState(false);
  const topRef = useRef<HTMLDivElement>(null);

  const fetchBank = () => {
    setFailed(false);
    loadBank().then(b => { setBank(b); setRunState(r => r ?? restoreRun(b)); }).catch(() => setFailed(true));
  };
  useEffect(fetchBank, []);
  const quiz = !!run && !finished;
  useEffect(() => { onQuiz(quiz); return () => onQuiz(false); }, [quiz]);

  const updateProgress = (fn: (p: Progress) => Progress) => setProgress(p => { const next = fn(p); save('zp:nauka', next); return next; });
  const record = (results: { id: string; ok: boolean }[]) => updateProgress(p => {
    if (!results.length) return p;
    const wrong = new Set(p.wrong), mastered = new Set(p.mastered);
    for (const r of results) {
      if (r.ok) { wrong.delete(r.id); mastered.add(r.id); } else { wrong.add(r.id); mastered.delete(r.id); }
    }
    const d = dayKey();
    return {
      wrong: [...wrong], mastered: [...mastered],
      done: p.done + results.length, correct: p.correct + results.filter(r => r.ok).length,
      days: (p.days.includes(d) ? p.days : [...p.days, d]).slice(-400),
      today: { d, n: (p.today.d === d ? p.today.n : 0) + results.length },
    };
  });
  const snapshot = () => { before.current = { mastered: new Set(progress.mastered), today: todayCount(progress) }; };

  // Zapisany rok może już nie istnieć w danych
  const validExam = exam === 'all' || !!bank?.exams.some(x => x.id === exam);
  useEffect(() => { if (bank && !validExam) setExam('all'); }, [bank, validExam]);

  const pool = useMemo<Question[]>(() => (bank?.questions ?? []).filter(q => exam === 'all' || q.e === exam), [bank, exam]);
  const wrongQs = useMemo<Question[]>(() => (bank?.questions ?? []).filter(q => progress.wrong.includes(q.id)), [bank, progress.wrong]);
  const examYear = exam === 'all' ? bank?.exams[0]?.id : exam;
  // Opanowane: ogółem i w każdej dziedzinie (w obrębie wybranego roku)
  const masteredSet = useMemo(() => new Set(progress.mastered), [progress.mastered]);
  const masteredAll = useMemo(() => (bank?.questions ?? []).filter(q => masteredSet.has(q.id)).length, [bank, masteredSet]);
  const domains = useMemo(() => (bank?.domains ?? []).map(d => {
    const qs = pool.filter(q => q.d === d.id);
    return { ...d, total: qs.length, known: qs.filter(q => masteredSet.has(q.id)).length };
  }), [bank, pool, masteredSet]);
  const streak = streakOf(progress.days);
  const today = todayCount(progress);
  const examMeta = (id: string) => bank?.exams.find(x => x.id === id);
  const domainLabel = (id: string) => bank?.domains.find(x => x.id === id)?.label ?? '';

  // Szybka seria: najpierw pytania jeszcze nierozwiązane, potem te z błędną odpowiedzią, a opanowane tylko na dopełnienie –
  // każda kolejna seria prowadzi do przodu. Wybrane pytania na koniec mieszamy, żeby kolejność była losowa.
  const pickSeries = (domain?: string) => {
    const scope = pool.filter(q => !domain || q.d === domain);
    const wrongSet = new Set(progress.wrong);
    const fresh = scope.filter(q => !masteredSet.has(q.id) && !wrongSet.has(q.id));
    const wrongOnes = scope.filter(q => wrongSet.has(q.id));
    const known = scope.filter(q => masteredSet.has(q.id));
    return shuffle([...shuffle(fresh), ...shuffle(wrongOnes), ...shuffle(known)].slice(0, SERIES));
  };

  const start = (mode: Mode, domain?: string) => {
    if (!bank) return;
    const items = mode === 'exam'
      ? bank.questions.filter(q => q.e === examYear).sort((a, b) => a.n - b.n)
      : mode === 'review' ? shuffle(wrongQs).slice(0, SERIES) : pickSeries(domain);
    if (!items.length) return;
    snapshot();
    setRun({ mode, items, answers: items.map(() => null), index: 0, started: Date.now(), examId: mode === 'exam' ? examYear : undefined });
    setFinished(false);
    topRef.current?.scrollIntoView({ block: 'start' });
  };

  const finish = (r: Run) => {
    setFinished(true);
    saveRun(null);
    // Egzamin próbny zapisujemy na końcu, seria i powtórki – po każdej odpowiedzi
    if (r.mode === 'exam') record(r.items.map((q, i) => ({ id: q.id, ok: r.answers[i] === q.a })).filter((_, i) => r.answers[i] !== null));
    topRef.current?.scrollIntoView({ block: 'start' });
  };

  if (failed) return (
    <div className="wrap"><Message title="Nie udało się wczytać pytań" text="Sprawdź połączenie z internetem i spróbuj ponownie." action={{ label: 'Spróbuj ponownie', onClick: fetchBank }} /></div>
  );
  if (!bank) return <div key="wczytywanie" className="wrap py-6"><ListSkeleton /></div>;

  return (
    <div ref={topRef} className="lg:scroll-mt-(--gora)">
      {run && finished ? (
        <Result run={run} examMeta={examMeta} progress={progress} before={before.current} onRetryWrong={(qs) => {
          snapshot();
          setRun({ mode: 'review', items: qs, answers: qs.map(() => null), index: 0, started: Date.now() });
          setFinished(false);
        }} onMenu={() => setRun(null)} />
      ) : run ? (
        <Quiz run={run} setRun={setRun} examMeta={examMeta} domainLabel={domainLabel}
          onAnswer={(q, ok) => { if (run.mode !== 'exam') record([{ id: q.id, ok }]); }}
          onFinish={finish} onQuit={() => setRun(null)} />
      ) : (
        <>
          <div className="wrap pb-16 pt-5 lg:pt-14">
            <h1 className="h1 max-w-[760px]">Egzamin wstępny na aplikację</h1>
            <p className="mt-3 text-muted">{bank.questions.length} oficjalnych pytań z lat {bank.exams[bank.exams.length - 1].id}–{bank.exams[0].id}, z odpowiedzią i podstawą prawną.</p>
            {progress.done > 0 && (
              <div className="mt-7">
                <p className="flex flex-wrap items-baseline justify-between gap-x-6">
                  <span className="h2">Umiesz już {masteredAll} z {bank.questions.length}</span>
                  <span className="small">{today >= DAILY_GOAL ? 'Cel na dziś osiągnięty' : `Dziś ${today} z ${DAILY_GOAL}`}{streak >= 2 && `, ${streak} dni z rzędu`}</span>
                </p>
                <Bar value={masteredAll / bank.questions.length} className="mt-3" />
              </div>
            )}

            <div className="mt-10 lg:mt-14 lg:flex lg:items-start lg:gap-16">
              <div className="border-b border-line lg:order-2 lg:w-[400px] lg:shrink-0">
                <Mode title="Krótka seria" text={`${SERIES} pytań, najpierw te, których jeszcze nie umiesz.`} label={progress.done > 0 ? 'Ucz się dalej' : 'Zacznij'} main onClick={() => start('series')} />
                <Mode title={`Egzamin próbny ${examYear ?? ''}`} text={`150 pytań w ${EXAM_MINUTES} minut. Zdaje się od ${PASS} punktów.`} label="Zacznij egzamin" onClick={() => start('exam')} />
                <Mode title="Powtórka błędów" text={wrongQs.length ? `${wrongQs.length} ${plural(wrongQs.length, 'pytanie', 'pytania', 'pytań')} do powtórzenia.` : 'Na razie nie masz błędów do powtórzenia.'}
                  label="Powtórz" disabled={!wrongQs.length} onClick={() => start('review')} />
              </div>
              <section className="mt-12 min-w-0 lg:order-1 lg:mt-0 lg:flex-1" aria-labelledby="dziedziny">
                <div className="mb-3 flex items-center justify-between gap-4">
                  <h2 id="dziedziny" className="h2">Dziedziny</h2>
                  <Filters label="Rok egzaminu" items={[{ id: 'all', label: 'Wszystkie lata' }, ...bank.exams.map(x => ({ id: x.id, label: x.id }))]} value={exam} onChange={setExam} />
                </div>
                <ul className="border-b border-line">
                  {domains.map(d => (
                    <li key={d.id}>
                      <button type="button" onClick={() => start('series', d.id)} title={`Zacznij serię: ${d.label}`} className="wiersz !flex w-[calc(100%+32px)] flex-wrap items-center gap-x-6 text-left">
                        <span className="flex-1 sm:w-[210px] sm:flex-none">{DOMAIN_SHORT[d.id] ?? d.label}</span>
                        <Bar value={d.total ? d.known / d.total : 0} className="order-3 mt-2.5 w-full sm:order-none sm:mt-0 sm:w-auto sm:flex-1" />
                        <span className="small tabular-nums sm:w-[80px] sm:text-right"><span className="sr-only">umiesz </span>{d.known} z {d.total}</span>
                      </button>
                    </li>
                  ))}
                </ul>
                <p className="small mt-3">Kliknij dziedzinę, żeby zacząć serię tylko z niej.</p>
                <div className="small mt-8 space-y-2">
                  {progress.done > 0 && (
                    <p>Wszystkich odpowiedzi: {progress.done}, poprawnych {Math.round(progress.correct / progress.done * 100)}%. <button type="button" onClick={() => { if (window.confirm('Wyzerować postępy w nauce? Tego nie da się cofnąć.')) updateProgress(() => EMPTY_PROGRESS); }} className="link">Wyzeruj postępy</button></p>
                  )}
                  <p>Odpowiedzi uwzględniają stan prawny z dnia egzaminu, więc część przepisów mogła się od tego czasu zmienić. Źródło: {bank.source}. ZmiennikPrawny nie jest serwisem Ministerstwa Sprawiedliwości. Postępy zapisują się tylko w Twojej przeglądarce.</p>
                </div>
              </section>
            </div>
          </div>
        </>
      )}
    </div>
  );
}

/** Cienki pasek postępu (0–1). */
function Bar({ value, className = '' }: { value: number; className?: string }) {
  return <span className={`block h-1 overflow-hidden rounded-full bg-line ${className}`} aria-hidden><i className="block h-full rounded-full bg-green transition-[width] duration-300" style={{ width: `${100 * value}%` }} /></span>;
}

function Mode({ title, text, label, main, disabled, onClick }: {
  title: string; text: string; label: string; main?: boolean; disabled?: boolean; onClick: () => void;
}) {
  return (
    <section className="border-t border-line py-5">
      <h2 className="font-semibold">{title}</h2>
      <p className="mb-3.5 mt-0.5 text-muted">{text}</p>
      <button type="button" onClick={onClick} disabled={disabled} className={`btn w-full sm:w-auto ${main ? 'btn-main' : ''}`}>{label}</button>
    </section>
  );
}

function Quiz({ run, setRun, examMeta, domainLabel, onAnswer, onFinish, onQuit }: {
  run: Run; setRun: (r: Run) => void; examMeta: (id: string) => Bank['exams'][number] | undefined; domainLabel: (id: string) => string;
  onAnswer: (q: Question, ok: boolean) => void; onFinish: (r: Run) => void; onQuit: () => void;
}) {
  const q = run.items[run.index];
  const chosen = run.answers[run.index];
  const isExam = run.mode === 'exam';
  const revealed = !isExam && chosen !== null;
  const last = run.index === run.items.length - 1;
  const answeredCount = run.answers.filter(a => a !== null).length;

  // Nowe pytanie: jeśli jego początek jest nad ekranem (po przewinięciu do „Dalej”), wracamy na górę
  const leaveRef = useRef<HTMLDialogElement>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = rootRef.current;
    if (el && el.getBoundingClientRect().top < parseFloat(getComputedStyle(el).scrollMarginTop)) el.scrollIntoView({ block: 'start' });
  }, [run.index]);

  // Egzamin próbny: odliczanie 150 minut, po czasie koniec testu
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    if (!isExam) return;
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [isExam]);
  const left = Math.max(0, EXAM_MINUTES * 60 - Math.floor((now - run.started) / 1000));
  useEffect(() => { if (isExam && left === 0) onFinish(run); }, [isExam, left]);

  const choose = (i: number) => {
    if (revealed) return;
    const answers = [...run.answers]; answers[run.index] = i;
    setRun({ ...run, answers });
    if (!isExam) onAnswer(q, i === q.a);
  };
  const go = (d: number) => setRun({ ...run, index: Math.min(run.items.length - 1, Math.max(0, run.index + d)) });
  const next = () => (last ? onFinish(run) : go(1));

  // Klawiatura: A/B/C albo 1/2/3 wybiera odpowiedź, Enter albo → – dalej, ← – poprzednie
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (leaveRef.current?.open || e.target instanceof HTMLInputElement || e.metaKey || e.ctrlKey || e.altKey) return;
      const k = e.key.toLowerCase();
      const idx = ['a', 'b', 'c'].indexOf(k) >= 0 ? ['a', 'b', 'c'].indexOf(k) : ['1', '2', '3'].indexOf(k);
      if (idx >= 0) choose(idx);
      else if (e.key === 'Enter' && e.target instanceof Element && e.target.closest('button:not(:disabled), a')) return; // zadziała samo kliknięcie
      else if ((e.key === 'Enter' || e.key === 'ArrowRight') && (isExam ? true : revealed)) next();
      else if (e.key === 'ArrowLeft' && run.index > 0) go(-1);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  const meta = examMeta(q.e);
  const ask =
    `Wyjaśnij, dlaczego poprawna jest odpowiedź ${LETTERS[q.a]} w pytaniu z egzaminu wstępnego na aplikację adwokacką i radcowską (${q.e}):\n\n` +
    `${q.q}\n${q.o.map((o, i) => `${LETTERS[i]}. ${o}`).join('\n')}\n\nPodstawa prawna: ${q.b} (stan prawny na ${meta ? fmtDate(meta.date) : q.e}). ` +
    'Napisz też, czy ten przepis zmienił się od tamtego czasu.';

  const share = ((isExam ? answeredCount : run.index + (revealed ? 1 : 0)) / run.items.length) * 100;
  return (
    <div ref={rootRef} className="lg:scroll-mt-(--gora) mx-auto flex min-h-[100dvh] max-w-[720px] flex-col px-5 pt-[env(safe-area-inset-top)] sm:px-6 lg:min-h-0 lg:pb-16 lg:pt-6">
      <div className="flex min-h-[64px] items-center justify-between gap-3">
        {/* Bez żadnej odpowiedzi nie ma czego stracić, więc nie pytamy */}
        <button type="button" onClick={() => (answeredCount > 0 ? leaveRef.current?.showModal() : onQuit())} className="btn !min-h-[44px] !gap-1.5 !pl-3 !pr-4"><X size={20} aria-hidden />Wyjdź</button>
        <span className="tabular-nums">
          {isExam && <span className="mr-4"><span className="sr-only">Zostało </span>{Math.floor(left / 60)}:{String(left % 60).padStart(2, '0')}</span>}
          {run.index + 1} z {run.items.length}
        </span>
      </div>
      <Bar value={share / 100} />

      <p className="small mt-7">Egzamin {q.e}, pytanie {q.n}. {domainLabel(q.d)}</p>
      <h1 className="mt-2 text-[21px] font-semibold leading-[1.32] tracking-[-.012em] sm:text-[26px] sm:leading-[1.25]">{q.q}</h1>

      <div className="mt-6 space-y-2.5" role="radiogroup" aria-label="Odpowiedzi">
        {q.o.map((o, i) => {
          const isChosen = chosen === i;
          const look = revealed && i === q.a ? 'border-green bg-mint font-semibold' : revealed && isChosen ? 'border-red bg-[#fbeceb]'
            : isChosen ? 'border-green bg-mint font-semibold' : revealed ? 'border-line text-muted' : 'border-[#7b8a82] hover:border-ink hover:bg-soft';
          return (
            <button key={i} type="button" role="radio" aria-checked={isChosen} onClick={() => choose(i)} disabled={revealed}
              className={`flex min-h-[56px] w-full items-center gap-3 rounded-[10px] border px-4 py-3 text-left leading-snug transition-colors ${look}`}>
              <span>{LETTERS[i]})</span><span className="min-w-0">{o}</span>
              {revealed && (i === q.a || isChosen) && <span className="sr-only">{i === q.a ? '– poprawna odpowiedź' : '– błędna odpowiedź'}</span>}
            </button>
          );
        })}
      </div>

      {revealed && (
        <div className="mt-6 pb-2" aria-live="polite">
          <p className="h2">{chosen === q.a ? 'Dobrze.' : `Źle. Prawidłowa odpowiedź: ${LETTERS[q.a]}).`}</p>
          <p className="mt-1">Podstawa prawna: {q.b}</p>
          <p className="small mt-1">Stan prawny na dzień egzaminu{meta ? ` (${fmtDate(meta.date)})` : ''}.</p>
          <div className="mt-3"><AskLinks intro="Chcesz wyjaśnienia? Zapytaj w" prompt={ask} /></div>
        </div>
      )}

      {/* Na telefonie przyciski stoją przy dolnej krawędzi, pod kciukiem */}
      <div className="sticky bottom-0 -mx-5 mt-auto bg-white/95 px-5 pb-[calc(16px+env(safe-area-inset-bottom))] pt-4 backdrop-blur-xl sm:-mx-6 sm:px-6 lg:static lg:mx-0 lg:mt-4 lg:p-0 lg:pt-4">
        <div className="flex gap-2">
          {/* W serii „Poprzednie” służy tylko do podejrzenia, odpowiedzi nie da się zmienić */}
          <button type="button" onClick={() => go(-1)} disabled={run.index === 0} className="btn">Poprzednie</button>
          <button type="button" onClick={next} disabled={!isExam && !revealed} className="btn btn-main flex-1 lg:flex-none">
            {last ? (isExam ? 'Zakończ i sprawdź' : 'Zobacz wynik') : 'Następne pytanie'}
          </button>
        </div>
        {isExam && !last && (
          <button type="button" onClick={() => leaveRef.current?.showModal()} className="link mt-2 min-h-[44px] text-[15px]">Zakończ teraz (odpowiedzi: {answeredCount} z {run.items.length})</button>
        )}
      </div>

      <dialog ref={leaveRef} className="arkusz" aria-labelledby="koniec" onClick={e => { if (e.target === e.currentTarget) leaveRef.current?.close(); }}>
        <div className="p-5 pb-[max(20px,env(safe-area-inset-bottom))] sm:p-6">
          <h2 id="koniec" className="h2">{isExam ? 'Zakończyć egzamin?' : 'Na pewno chcesz wyjść?'}</h2>
          <p className="mt-2 text-muted">Odpowiedzi: {answeredCount} z {run.items.length}. {isExam ? 'Zobaczysz wynik, ale do tego podejścia już nie wrócisz.' : 'Są zapisane w postępach, ale tej serii już nie dokończysz.'}</p>
          <div className="mt-5 flex flex-wrap gap-2 [&>*]:flex-1">
            <button type="button" onClick={() => (isExam ? onFinish(run) : onQuit())} className="btn whitespace-nowrap">{isExam ? 'Zakończ i sprawdź' : 'Wyjdź'}</button>
            <button type="button" onClick={() => leaveRef.current?.close()} className="btn btn-main whitespace-nowrap">Wróć do pytań</button>
          </div>
        </div>
      </dialog>
    </div>
  );
}

function Result({ run, examMeta, progress, before, onRetryWrong, onMenu }: {
  run: Run; examMeta: (id: string) => Bank['exams'][number] | undefined;
  progress: Progress; before: { mastered: Set<string>; today: number } | null;
  onRetryWrong: (qs: Question[]) => void; onMenu: () => void;
}) {
  const correct = run.items.filter((q, i) => run.answers[i] === q.a).length;
  // Do powtórki tylko błędne odpowiedzi; pytania pominięte w egzaminie liczymy osobno
  const wrong = run.items.filter((q, i) => run.answers[i] !== null && run.answers[i] !== q.a);
  const skipped = run.answers.filter(a => a === null).length;
  const total = run.items.length;
  const isExam = run.mode === 'exam';
  const passed = isExam && correct >= PASS;
  // Co nowego po tej serii: pytania, które doszły do opanowanych, dzienny cel, seria dni
  const nowMastered = new Set(progress.mastered);
  const gained = before ? new Set(run.items.filter(q => nowMastered.has(q.id) && !before.mastered.has(q.id)).map(q => q.id)).size : 0;
  const todayNow = todayCount(progress);
  const goalReached = !!before && before.today < DAILY_GOAL && todayNow >= DAILY_GOAL;
  const streak = streakOf(progress.days);

  const news = [
    gained > 0 && `Umiesz ${gained} ${plural(gained, 'nowe pytanie', 'nowe pytania', 'nowych pytań')}.`,
    goalReached && 'Cel na dziś osiągnięty.',
    streak >= 2 && `Uczysz się ${streak} dni z rzędu.`,
  ].filter(Boolean).join(' ');

  return (
    <div className="mx-auto max-w-[720px] px-5 pb-16 pt-8 sm:px-6 lg:pt-14">
      <p className="text-muted">{isExam ? `Egzamin próbny ${run.examId}` : run.mode === 'review' ? 'Powtórka błędów' : 'Krótka seria'}</p>
      <h1 className="h1 mt-1">{correct} z {total} poprawnie</h1>
      <p className="mt-3">
        {isExam && <b>{passed ? 'Zdane. ' : `Zabrakło ${PASS - correct} ${plural(PASS - correct, 'punktu', 'punktów', 'punktów')}. `}</b>}
        {isExam && `Próg to ${PASS} punktów. `}{skipped > 0 && `Bez odpowiedzi: ${skipped}. `}{news}
      </p>
      <div className="mt-5 flex flex-wrap gap-2">
        {wrong.length > 0 && <button type="button" onClick={() => onRetryWrong(wrong)} className="btn btn-main">Powtórz błędne ({wrong.length})</button>}
        <button type="button" onClick={onMenu} className={`btn ${wrong.length ? '' : 'btn-main'}`}>Wróć do egzaminu</button>
      </div>

      {wrong.length > 0 && (
        <section className="mt-12">
          <h2 className="h2 mb-3">Do powtórki</h2>
          <ul>
            {wrong.map(q => {
              const a = run.answers[run.items.indexOf(q)];
              const meta = examMeta(q.e);
              return (
                <li key={q.id} className="border-t border-line py-5">
                  <p className="font-semibold leading-snug">{q.q}</p>
                  {a !== null && a !== undefined && <p className="mt-2 text-red">Twoja odpowiedź: {LETTERS[a]}) {q.o[a]}</p>}
                  <p className="mt-1 text-green">Prawidłowa: {LETTERS[q.a]}) {q.o[q.a]}</p>
                  <p className="small mt-1">{q.b}. Egzamin {q.e}, pytanie {q.n}{meta ? `, stan prawny na ${fmtDate(meta.date)}` : ''}.</p>
                </li>
              );
            })}
          </ul>
        </section>
      )}
    </div>
  );
}
