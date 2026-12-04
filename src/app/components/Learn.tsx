import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { BriefcaseIcon, CalendarCheckIcon, CheckIcon, ChevronLeftIcon, ChevronRightIcon, CircleCheckIcon, ExternalLinkIcon, GavelIcon, GraduationCapIcon, HandshakeIcon, LandmarkIcon, LayersIcon, ListChecksIcon, RotateCcwIcon, ScaleIcon, ScrollTextIcon, StoreIcon, TimerIcon, XIcon, ZapIcon, type LucideIcon } from 'lucide-react';
import { load, save } from '../lib/storage';

// Przyciski „Wyjaśnij z…” – ten sam wygląd co „Zapytaj ChatGPT / Google AI” w wyjaśnieniu aktu
const askBtn =
  'flex items-center justify-center gap-2 min-h-[44px] px-3 rounded-xl border border-gray-200 bg-white text-sm font-medium text-gray-800 hover:border-[#005130] hover:text-[#005130] dark:bg-transparent dark:border-[#26302b] dark:text-[#e8ece9] dark:hover:border-[#6fd3a2] dark:hover:text-[#6fd3a2] transition-colors';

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
const LETTERS = ['A', 'B', 'C'];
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
const reducedMotion = () => { try { return window.matchMedia('(prefers-reduced-motion: reduce)').matches; } catch { return false; } };

// Liczba „dobiega” do wyniku w ok. 0,7 s (przy ograniczonym ruchu – od razu)
function useCountUp(target: number) {
  const [v, setV] = useState(() => (reducedMotion() ? target : 0));
  useEffect(() => {
    if (reducedMotion()) { setV(target); return; }
    let raf = 0; const t0 = performance.now();
    const tick = (t: number) => {
      const k = Math.min(1, (t - t0) / 700);
      setV(Math.round(target * (1 - Math.pow(1 - k, 3))));
      if (k < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [target]);
  return v;
}

// Cienki pasek postępu, który przy pojawieniu się płynnie się wypełnia
function Bar({ value, className = 'h-2' }: { value: number; className?: string }) {
  return (
    <div className={`${className} rounded-full bg-gray-100 dark:bg-[#1a221e] overflow-hidden`} aria-hidden>
      <div className="h-full w-full rounded-full bg-[#005130] dark:bg-[#6fd3a2] origin-left zp-grow transition-transform duration-500"
        style={{ transform: `scaleX(${Math.max(0, Math.min(1, value))})` }} />
    </div>
  );
}

// Konfetti raz, po zdanym egzaminie próbnym – kilkadziesiąt pasków w kolorach marki, znika po 2,5 s
function Confetti() {
  const [on, setOn] = useState(() => !reducedMotion());
  useEffect(() => { const t = setTimeout(() => setOn(false), 2600); return () => clearTimeout(t); }, []);
  const pieces = useMemo(() => Array.from({ length: 36 }, (_, i) => ({
    left: `${Math.random() * 100}%`,
    color: ['#005130', '#1f7a52', '#6fd3a2', '#cfe9dc', '#e0b84a'][i % 5],
    style: { '--x': `${(Math.random() - 0.5) * 160}px`, '--r': `${Math.round((Math.random() - 0.5) * 720)}deg`, '--d': `${1.4 + Math.random() * 0.9}s`, '--delay': `${Math.random() * 0.35}s` },
  })), []);
  if (!on) return null;
  return (
    <div className="zp-confetti fixed inset-0 pointer-events-none overflow-hidden z-50" aria-hidden>
      {pieces.map((p, i) => <i key={i} style={{ left: p.left, background: p.color, ...(p.style as CSSProperties) }} />)}
    </div>
  );
}

const chip = (active: boolean) => `inline-flex items-center justify-center px-3.5 min-h-[40px] rounded-full text-sm whitespace-nowrap transition-colors ${
  active ? 'bg-[#005130] text-white dark:bg-[#1f7a52]' : 'bg-gray-100 text-gray-700 hover:bg-gray-200 dark:bg-[#1a221e] dark:text-[#c9d1cc] dark:hover:bg-[#222c27]'}`;
// Ten sam wygląd, ale na całą szerokość komórki siatki; długa nazwa na bardzo wąskim ekranie łamie się na dwie linijki
const gridChip = (active: boolean) => chip(active).replace('px-3.5', 'w-full gap-1.5 px-2 text-left leading-tight').replace('text-sm', 'text-[13px] min-[375px]:text-sm').replace('whitespace-nowrap', 'py-1.5');
// Ikonki dziedzin – te same co przy tematach aktów (praca → teczka, administracja → urząd, spółki → sklep, sądy i zawody → waga)
const DOMAIN_ICONS: Record<string, LucideIcon> = {
  all: LayersIcon,
  karne: GavelIcon,
  cywilne: HandshakeIcon,
  gospodarcze: StoreIcon,
  administracyjne: LandmarkIcon,
  pracy: BriefcaseIcon,
  konstytucja: ScrollTextIcon,
  zawody: ScaleIcon,
};
// Krótkie nazwy na przyciskach (nagłówek mówi „Dziedzina prawa”); nad pytaniem zostaje pełna nazwa
const DOMAIN_SHORT: Record<string, string> = {
  karne: 'Karne', cywilne: 'Cywilne', gospodarcze: 'Gospodarcze', administracyjne: 'Administracyjne',
  pracy: 'Prawo pracy', konstytucja: 'Konstytucja i UE', zawody: 'Zawody prawnicze',
};
function DomainChip({ id, label, active, onClick, share }: { id: string; label: string; active: boolean; onClick: () => void; share?: number }) {
  const Icon = DOMAIN_ICONS[id] ?? LayersIcon;
  const pct = share === undefined ? null : Math.round(share * 100);
  return (
    <button onClick={onClick} aria-pressed={active} className={`${gridChip(active)} relative overflow-hidden`}
      aria-label={pct === null ? undefined : `${DOMAIN_SHORT[id] ?? label}, opanowane ${pct}%`}>
      <Icon className="w-4 h-4 flex-shrink-0" aria-hidden />
      <span>{DOMAIN_SHORT[id] ?? label}</span>
      {/* Cienka kreska u dołu: ile pytań z tej dziedziny już opanowane */}
      {pct !== null && (
        <span className={`absolute left-4 right-4 bottom-1 h-[3px] rounded-full overflow-hidden ${active ? 'bg-white/25' : 'bg-gray-200 dark:bg-[#26302b]'}`} aria-hidden>
          <span className={`block h-full w-full rounded-full origin-left zp-grow transition-transform duration-500 ${active ? 'bg-white' : 'bg-[#1f7a52] dark:bg-[#6fd3a2]'}`}
            style={{ transform: `scaleX(${share})` }} />
        </span>
      )}
    </button>
  );
}
const primaryBtn = 'inline-flex items-center justify-center gap-2 px-5 min-h-[48px] rounded-xl font-medium text-white bg-[#005130] hover:bg-[#00633b] disabled:opacity-40 dark:bg-[#1f7a52] dark:hover:bg-[#23885c]';
const secondaryBtn = 'inline-flex items-center justify-center gap-2 px-4 min-h-[44px] rounded-xl text-sm font-medium border border-gray-200 text-gray-700 hover:bg-gray-50 disabled:opacity-40 dark:border-[#26302b] dark:text-[#c9d1cc] dark:hover:bg-[#1a221e]';

export function Learn() {
  const [bank, setBank] = useState<Bank | null>(null);
  const [failed, setFailed] = useState(false);
  const [filters, setFilters] = useState<{ exam: string; domain: string }>(() => {
    const f = load<{ exam?: unknown; domain?: unknown } | null>(FILTER_KEY, null);
    return { exam: typeof f?.exam === 'string' ? f.exam : 'all', domain: typeof f?.domain === 'string' ? f.domain : 'all' };
  });
  const exam = filters.exam, domain = filters.domain;
  const setExam = (v: string) => setFilters(f => { const n = { ...f, exam: v }; save(FILTER_KEY, n); return n; });
  const setDomain = (v: string) => setFilters(f => { const n = { ...f, domain: v }; save(FILTER_KEY, n); return n; });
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

  // Filtry z poprzedniej wizyty mogą wskazywać rok albo dziedzinę, których już nie ma w danych
  const validExam = exam === 'all' || !!bank?.exams.some(x => x.id === exam);
  const validDomain = domain === 'all' || !!bank?.domains.some(x => x.id === domain);
  useEffect(() => { if (bank && (!validExam || !validDomain)) setFilters({ exam: validExam ? exam : 'all', domain: validDomain ? domain : 'all' }); }, [bank, validExam, validDomain]);

  const pool = useMemo<Question[]>(() => (bank?.questions ?? [])
    .filter(q => exam === 'all' || q.e === exam)
    .filter(q => domain === 'all' || q.d === domain), [bank, exam, domain]);
  const wrongQs = useMemo<Question[]>(() => (bank?.questions ?? []).filter(q => progress.wrong.includes(q.id)), [bank, progress.wrong]);
  const examYear = exam === 'all' ? bank?.exams[0]?.id : exam;
  // Opanowane: ogółem i w każdej dziedzinie (w obrębie wybranego roku)
  const masteredSet = useMemo(() => new Set(progress.mastered), [progress.mastered]);
  const masteredAll = useMemo(() => (bank?.questions ?? []).filter(q => masteredSet.has(q.id)).length, [bank, masteredSet]);
  const domainShare = useMemo(() => {
    const m: Record<string, number> = {};
    const inYear = (bank?.questions ?? []).filter(q => exam === 'all' || q.e === exam);
    for (const id of ['all', ...(bank?.domains.map(d => d.id) ?? [])]) {
      const qs = id === 'all' ? inYear : inYear.filter(q => q.d === id);
      m[id] = qs.length ? qs.filter(q => masteredSet.has(q.id)).length / qs.length : 0;
    }
    return m;
  }, [bank, exam, masteredSet]);
  const streak = streakOf(progress.days);
  const today = todayCount(progress);
  const examMeta = (id: string) => bank?.exams.find(x => x.id === id);
  const domainLabel = (id: string) => bank?.domains.find(x => x.id === id)?.label ?? '';

  const start = (mode: Mode) => {
    if (!bank) return;
    const items = mode === 'exam'
      ? bank.questions.filter(q => q.e === examYear).sort((a, b) => a.n - b.n)
      : mode === 'review' ? shuffle(wrongQs).slice(0, SERIES) : shuffle(pool).slice(0, SERIES);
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
    <div className="p-8 text-center">
      <p className="font-medium text-red-600 dark:text-red-400">Nie udało się wczytać pytań</p>
      <p className="text-sm mt-1 text-gray-500 dark:text-[#9aa59f]">Sprawdź połączenie z internetem i spróbuj ponownie.</p>
      <button onClick={fetchBank} className={`${primaryBtn} mt-4`}>Spróbuj ponownie</button>
    </div>
  );
  if (!bank) return (
    <div className="p-4 space-y-3" aria-busy>
      {[0, 1, 2].map(i => <div key={i} className="h-20 rounded-2xl bg-gray-100 dark:bg-[#151d19] animate-pulse" />)}
    </div>
  );

  return (
    <div ref={topRef} className="p-4 sm:p-6 scroll-mt-4">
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
          <div className="flex items-center gap-3">
            <span className="w-11 h-11 rounded-xl grid place-items-center bg-[#e6f4ed] text-[#005130] dark:bg-[#143323] dark:text-[#6fd3a2] shrink-0"><GraduationCapIcon className="w-6 h-6" /></span>
            <div className="min-w-0">
              <h1 className="text-xl sm:text-2xl font-bold tracking-tight">Nauka</h1>
              <p className="text-sm text-gray-600 dark:text-[#9aa59f]">{bank.title}</p>
            </div>
          </div>

          <p className="mt-4 text-sm leading-relaxed text-gray-700 dark:text-[#c9d1cc] text-pretty">
            {bank.questions.length} oficjalnych pytań z egzaminów z lat {bank.exams[bank.exams.length - 1].id}–{bank.exams[0].id}, z poprawną odpowiedzią i podstawą prawną.
            Odpowiedzi uwzględniają stan prawny z dnia egzaminu – część przepisów mogła się od tego czasu zmienić.
          </p>

          {/* Twoje postępy: opanowane pytania, dzienny cel i seria dni – bez punktów i rankingów */}
          <div className="mt-5 rounded-2xl border border-gray-200 dark:border-[#26302b] p-4">
            <div className="flex items-baseline justify-between gap-3">
              <span className="text-sm font-semibold">Opanowane pytania</span>
              <span className="text-sm tabular-nums text-gray-600 dark:text-[#9aa59f]"><b className="text-gray-900 dark:text-[#e8ece9]">{masteredAll}</b> z {bank.questions.length}</span>
            </div>
            <Bar value={masteredAll / bank.questions.length} className="mt-2 h-2" />
            <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-sm text-gray-600 dark:text-[#9aa59f]">
              <span className="inline-flex items-center gap-1.5">
                {today >= DAILY_GOAL
                  ? <CircleCheckIcon className="w-4 h-4 text-[#005130] dark:text-[#6fd3a2]" aria-hidden />
                  : <ListChecksIcon className="w-4 h-4" aria-hidden />}
                {today >= DAILY_GOAL ? <>Dziś <b className="tabular-nums text-gray-900 dark:text-[#e8ece9]">{today}</b> {plural(today, 'pytanie', 'pytania', 'pytań')} – cel osiągnięty</> : <>Dziś <b className="tabular-nums text-gray-900 dark:text-[#e8ece9]">{today}/{DAILY_GOAL}</b> pytań</>}
              </span>
              {streak >= 2 && (
                <span className="inline-flex items-center gap-1.5"><CalendarCheckIcon className="w-4 h-4" aria-hidden /><b className="text-gray-900 dark:text-[#e8ece9]">{streak}</b> {plural(streak, 'dzień', 'dni', 'dni')} z rzędu</span>
              )}
            </div>
            {masteredAll === 0 && (
              <p className="mt-2 text-xs text-gray-500 dark:text-[#7f8a84]">Pytanie trafia do opanowanych, gdy odpowiesz na nie dobrze.</p>
            )}
          </div>

          <div className="mt-5 space-y-3">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wide text-gray-500 dark:text-[#9aa59f] mb-2">Egzamin</p>
              <div className="flex flex-wrap gap-2">
                <button onClick={() => setExam('all')} className={chip(exam === 'all')}>Wszystkie lata</button>
                {bank.exams.map(x => <button key={x.id} onClick={() => setExam(x.id)} className={chip(exam === x.id)}>{x.id}</button>)}
              </div>
            </div>
            <div>
              <p className="text-xs font-semibold uppercase tracking-wide text-gray-500 dark:text-[#9aa59f] mb-2">Dziedzina prawa</p>
              {/* 8 przycisków w równej siatce: 2×4 na telefonie, 4×2 na szerszym ekranie – bez pustego miejsca na końcu */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                <DomainChip id="all" label="Wszystkie" active={domain === 'all'} onClick={() => setDomain('all')} share={masteredAll ? domainShare.all : undefined} />
                {bank.domains.map(x => <DomainChip key={x.id} id={x.id} label={x.label} active={domain === x.id} onClick={() => setDomain(x.id)} share={masteredAll ? domainShare[x.id] : undefined} />)}
              </div>
            </div>
          </div>

          <div className="mt-6 grid gap-3 sm:grid-cols-3">
            <ModeCard icon={ZapIcon} title="Szybka seria" text={`${Math.min(SERIES, pool.length)} losowych pytań z wybranego zakresu. Poprawną odpowiedź widzisz od razu.`}
              meta={`${pool.length} ${plural(pool.length, 'pytanie', 'pytania', 'pytań')} do wyboru`} onClick={() => start('series')} disabled={!pool.length} />
            <ModeCard icon={TimerIcon} title="Egzamin próbny" text={`Wszystkie 150 pytań z egzaminu ${examYear ?? ''}, ${EXAM_MINUTES} minut, wynik na końcu – jak na prawdziwym egzaminie.`}
              meta={domain === 'all' ? `Próg zaliczenia: ${PASS} z 150` : `Wszystkie dziedziny · próg ${PASS} z 150`} onClick={() => start('exam')} />
            <ModeCard icon={RotateCcwIcon} title="Powtórki" text="Pytania z błędną odpowiedzią. Gdy odpowiesz dobrze, znikają z listy."
              meta={wrongQs.length ? `${wrongQs.length} ${plural(wrongQs.length, 'pytanie', 'pytania', 'pytań')} do powtórki` : 'Na razie nic do powtórki'}
              onClick={() => start('review')} disabled={!wrongQs.length} />
          </div>

          {progress.done > 0 && (
            <div className="mt-5 flex flex-wrap items-center justify-between gap-2 text-sm text-gray-600 dark:text-[#9aa59f]">
              <span>
                Wszystkich odpowiedzi: <b className="text-gray-900 dark:text-[#e8ece9]">{progress.done}</b> · poprawnych <b className="text-gray-900 dark:text-[#e8ece9]">{Math.round(progress.correct / progress.done * 100)}%</b>
              </span>
              <button onClick={() => updateProgress(() => EMPTY_PROGRESS)} className="text-xs text-gray-500 underline underline-offset-2 dark:text-[#9aa59f] min-h-[36px]">Wyzeruj postępy</button>
            </div>
          )}

          <p className="mt-6 text-xs leading-relaxed text-gray-500 dark:text-[#7f8a84]">
            Źródło pytań i odpowiedzi: {bank.source}. ZmiennikPrawny nie jest serwisem Ministerstwa Sprawiedliwości.
            Postępy zapisują się tylko w Twojej przeglądarce.
          </p>
        </>
      )}
    </div>
  );
}

// Karty trybów wyglądają tak samo (żadna nie udaje „zaznaczonej” jak przycisk filtra); strzałka mówi, że to start
function ModeCard({ icon: Icon, title, text, meta, onClick, disabled }: {
  icon: typeof ZapIcon; title: string; text: string; meta: string; onClick: () => void; disabled?: boolean;
}) {
  return (
    <button onClick={onClick} disabled={disabled}
      className="group text-left rounded-2xl border border-gray-200 p-4 min-h-[44px] transition-colors hover:border-[#005130] hover:bg-[#f4faf6] disabled:opacity-50 disabled:cursor-not-allowed disabled:hover:border-gray-200 disabled:hover:bg-transparent dark:border-[#26302b] dark:hover:border-[#1f7a52] dark:hover:bg-[#10201a] dark:disabled:hover:border-[#26302b]">
      <span className="flex items-center gap-2 font-semibold"><Icon className="w-5 h-5 text-[#005130] dark:text-[#6fd3a2] shrink-0" aria-hidden /><span className="flex-1">{title}</span>
        {!disabled && <ChevronRightIcon className="w-4 h-4 text-gray-400 group-hover:text-[#005130] group-hover:translate-x-0.5 transition dark:text-[#5f6b65] dark:group-hover:text-[#6fd3a2] shrink-0" aria-hidden />}</span>
      <span className="block mt-1.5 text-sm text-gray-600 dark:text-[#9aa59f] leading-snug">{text}</span>
      <span className="block mt-2 text-xs font-medium text-[#005130] dark:text-[#6fd3a2]">{meta}</span>
    </button>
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
  const rootRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = rootRef.current;
    if (el && el.getBoundingClientRect().top < 0) el.scrollIntoView({ block: 'start' });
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
      if (e.target instanceof HTMLInputElement || e.metaKey || e.ctrlKey || e.altKey) return;
      const k = e.key.toLowerCase();
      const idx = ['a', 'b', 'c'].indexOf(k) >= 0 ? ['a', 'b', 'c'].indexOf(k) : ['1', '2', '3'].indexOf(k);
      if (idx >= 0) choose(idx);
      else if ((e.key === 'Enter' || e.key === 'ArrowRight') && (isExam ? true : revealed)) next();
      else if (e.key === 'ArrowLeft' && run.index > 0) go(-1);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  const meta = examMeta(q.e);
  const ask = encodeURIComponent(
    `Wyjaśnij, dlaczego poprawna jest odpowiedź ${LETTERS[q.a]} w pytaniu z egzaminu wstępnego na aplikację adwokacką i radcowską (${q.e}):\n\n` +
    `${q.q}\n${q.o.map((o, i) => `${LETTERS[i]}. ${o}`).join('\n')}\n\nPodstawa prawna: ${q.b} (stan prawny na ${meta ? fmtDate(meta.date) : q.e}). ` +
    'Napisz też, czy ten przepis zmienił się od tamtego czasu.');

  return (
    <div ref={rootRef} className="scroll-mt-4">
      <div className="flex items-center justify-between gap-3">
        {/* W egzaminie „Zakończ” pokazuje wynik zamiast wyrzucać odpowiedzi */}
        <button onClick={() => (isExam && answeredCount > 0 ? onFinish(run) : onQuit())} className="inline-flex items-center gap-1 min-h-[40px] text-sm text-gray-600 dark:text-[#9aa59f]">
          <XIcon className="w-4 h-4" />Zakończ
        </button>
        <span className="inline-flex items-center gap-1.5 text-sm font-medium leading-none tabular-nums text-gray-700 dark:text-[#c9d1cc]">
          {isExam && <TimerIcon className="w-4 h-4 flex-shrink-0" aria-hidden />}
          <span>{isExam ? `${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}` : run.mode === 'review' ? 'Powtórka' : 'Seria'}</span>
          <span className="text-gray-400 dark:text-[#5f6b65]" aria-hidden>·</span>
          <span>{run.index + 1}/{run.items.length}</span>
        </span>
      </div>
      <div className="mt-2 h-1.5 rounded-full bg-gray-100 dark:bg-[#1a221e] overflow-hidden" aria-hidden>
        <div className="h-full rounded-full bg-[#005130] dark:bg-[#6fd3a2] transition-[width] duration-300"
          style={{ width: `${((isExam ? answeredCount : run.index + (revealed ? 1 : 0)) / run.items.length) * 100}%` }} />
      </div>

      <p className="mt-5 text-xs text-gray-500 dark:text-[#9aa59f]">Egzamin {q.e} · pytanie {q.n} · {domainLabel(q.d)}</p>
      <h2 className="mt-1.5 text-[17px] sm:text-lg font-semibold leading-snug text-pretty">{q.q}</h2>

      <div className="mt-4 space-y-2.5" role="radiogroup" aria-label="Odpowiedzi">
        {q.o.map((o, i) => {
          const isChosen = chosen === i;
          const state = revealed ? (i === q.a ? 'ok' : isChosen ? 'bad' : 'dim') : isChosen ? 'sel' : 'idle';
          return (
            <button key={i} role="radio" aria-checked={isChosen} onClick={() => choose(i)} disabled={revealed}
              className={`w-full flex items-start gap-3 text-left rounded-xl border p-3.5 min-h-[52px] transition-colors ${{
                idle: 'border-gray-200 hover:border-[#005130] hover:bg-[#f4faf6] dark:border-[#26302b] dark:hover:border-[#1f7a52] dark:hover:bg-[#10201a]',
                sel: 'border-[#005130] bg-[#e6f4ed] dark:border-[#6fd3a2] dark:bg-[#143323]',
                ok: 'border-[#1f7a52] bg-[#e6f4ed] dark:border-[#6fd3a2] dark:bg-[#143323]',
                bad: 'border-red-400 bg-red-50 dark:border-red-400/60 dark:bg-red-950/40',
                dim: 'border-gray-200 opacity-60 dark:border-[#26302b]',
              }[state]}`}>
              <span className={`w-7 h-7 shrink-0 grid place-items-center rounded-full text-sm font-semibold ${{
                idle: 'bg-gray-100 text-gray-700 dark:bg-[#1a221e] dark:text-[#c9d1cc]',
                sel: 'bg-[#005130] text-white dark:bg-[#1f7a52]',
                ok: 'bg-[#005130] text-white dark:bg-[#1f7a52]',
                bad: 'bg-red-600 text-white',
                dim: 'bg-gray-100 text-gray-500 dark:bg-[#1a221e]',
              }[state]}`}>
                {state === 'ok' ? <CheckIcon className="w-4 h-4 zp-pop" strokeWidth={3} /> : state === 'bad' ? <XIcon className="w-4 h-4 zp-pop" strokeWidth={3} /> : LETTERS[i]}
              </span>
              <span className="pt-0.5 leading-snug">{o}</span>
            </button>
          );
        })}
      </div>

      {revealed && (
        <div className="mt-4 rounded-2xl border border-[#cfe6da] bg-[#f4faf6] p-4 dark:border-[#1f3a2c] dark:bg-[#10201a]" aria-live="polite">
          <p className={`font-semibold ${chosen === q.a ? 'text-[#005130] dark:text-[#6fd3a2]' : 'text-red-700 dark:text-red-300'}`}>
            {chosen === q.a ? 'Dobrze!' : `Poprawna odpowiedź: ${LETTERS[q.a]}`}
          </p>
          <p className="mt-1.5 text-sm text-gray-700 dark:text-[#c9d1cc]"><span className="text-gray-500 dark:text-[#9aa59f]">Podstawa prawna: </span>{q.b}</p>
          <p className="mt-1 text-xs text-gray-500 dark:text-[#9aa59f]">Stan prawny na dzień egzaminu{meta ? ` (${fmtDate(meta.date)})` : ''}.</p>
          <div className="mt-3 grid grid-cols-1 sm:grid-cols-2 gap-2">
            <a href={`https://chatgpt.com/?q=${ask}`} target="_blank" rel="noopener noreferrer" className={askBtn}>
              Wyjaśnij z ChatGPT<ExternalLinkIcon className="w-4 h-4" aria-hidden />
            </a>
            <a href={`https://www.google.com/search?udm=50&q=${ask}`} target="_blank" rel="noopener noreferrer" className={askBtn}>
              Wyjaśnij z Google AI<ExternalLinkIcon className="w-4 h-4" aria-hidden />
            </a>
          </div>
        </div>
      )}

      <div className="mt-5 flex items-center justify-between gap-3">
        {/* „Poprzednie” w każdym trybie (w serii tylko do podejrzenia – odpowiedzi nie da się zmienić), „Dalej” na resztę szerokości */}
        <button onClick={() => go(-1)} disabled={run.index === 0} aria-label="Poprzednie pytanie" className={`${secondaryBtn} shrink-0 min-h-[48px]`}>
          <ChevronLeftIcon className="w-4 h-4" /><span className="max-[359px]:sr-only">Poprzednie</span>
        </button>
        <button onClick={next} disabled={!isExam && !revealed} className={`${primaryBtn} flex-1`}>
          {last ? (isExam ? 'Zakończ i sprawdź' : 'Zobacz wynik') : 'Dalej'}{!last && <ChevronRightIcon className="w-4 h-4" />}
        </button>
      </div>
      {isExam && !last && (
        <div className="mt-3 text-right">
          <button onClick={() => onFinish(run)} className="text-sm text-gray-500 underline underline-offset-2 dark:text-[#9aa59f] min-h-[40px]">
            Zakończ test teraz ({answeredCount}/{run.items.length} odpowiedzi)
          </button>
        </div>
      )}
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
  const pct = Math.round(correct / total * 100);
  const shown = useCountUp(correct);
  // Co nowego po tej serii: pytania, które doszły do opanowanych, dzienny cel, seria dni
  const nowMastered = new Set(progress.mastered);
  const gained = before ? new Set(run.items.filter(q => nowMastered.has(q.id) && !before.mastered.has(q.id)).map(q => q.id)).size : 0;
  const todayNow = todayCount(progress);
  const goalReached = !!before && before.today < DAILY_GOAL && todayNow >= DAILY_GOAL;
  const streak = streakOf(progress.days);

  return (
    <div>
      <div className="rounded-2xl border border-gray-200 dark:border-[#26302b] p-5 text-center">
        <p className="text-sm text-gray-500 dark:text-[#9aa59f]">{isExam ? `Egzamin próbny ${run.examId}` : run.mode === 'review' ? 'Powtórka' : 'Szybka seria'}</p>
        <p className="mt-1 text-4xl font-bold tracking-tight tabular-nums" aria-label={`${correct} z ${total}`}>{shown}<span className="text-gray-400 dark:text-[#5f6b65]">/{total}</span></p>
        <p className="mt-1 text-sm text-gray-600 dark:text-[#9aa59f]">{pct}% poprawnych odpowiedzi{skipped > 0 ? ` · bez odpowiedzi: ${skipped}` : ''}</p>
        {isExam && (
          <p className={`mt-3 inline-block rounded-full px-3 py-1 text-sm font-medium ${passed ? 'bg-[#e6f4ed] text-[#005130] dark:bg-[#143323] dark:text-[#6fd3a2]' : 'bg-amber-50 text-amber-800 dark:bg-amber-950/40 dark:text-amber-300'}`}>
            {passed ? 'Zdane – próg to 100 punktów' : `Do zaliczenia zabrakło ${PASS - correct} ${plural(PASS - correct, 'punktu', 'punktów', 'punktów')}`}
          </p>
        )}
        {passed && <Confetti />}
        {(gained > 0 || goalReached || streak >= 2) && (
          <ul className="mt-4 flex flex-wrap justify-center gap-2 text-sm">
            {gained > 0 && <li className="zp-pop inline-flex items-center gap-1.5 rounded-full bg-[#e6f4ed] px-3 py-1 text-[#005130] dark:bg-[#143323] dark:text-[#6fd3a2]"><CheckIcon className="w-4 h-4" aria-hidden />+{gained} {plural(gained, 'opanowane pytanie', 'opanowane pytania', 'opanowanych pytań')}</li>}
            {goalReached && <li className="zp-pop inline-flex items-center gap-1.5 rounded-full bg-[#e6f4ed] px-3 py-1 text-[#005130] dark:bg-[#143323] dark:text-[#6fd3a2]"><CircleCheckIcon className="w-4 h-4" aria-hidden />Cel na dziś osiągnięty</li>}
            {streak >= 2 && <li className="zp-pop inline-flex items-center gap-1.5 rounded-full bg-gray-100 px-3 py-1 text-gray-700 dark:bg-[#1a221e] dark:text-[#c9d1cc]"><CalendarCheckIcon className="w-4 h-4" aria-hidden />{streak} {plural(streak, 'dzień', 'dni', 'dni')} z rzędu</li>}
          </ul>
        )}
        <div className="mt-5 flex flex-wrap justify-center gap-2">
          {wrong.length > 0 && <button onClick={() => onRetryWrong(wrong)} className={primaryBtn}><RotateCcwIcon className="w-4 h-4" />Powtórz błędne ({wrong.length})</button>}
          <button onClick={onMenu} className={secondaryBtn}>Wróć do wyboru</button>
        </div>
      </div>

      {wrong.length > 0 && (
        <div className="mt-6">
          <h2 className="font-semibold">Do powtórki</h2>
          <ul className="mt-3 space-y-3">
            {wrong.map(q => {
              const a = run.answers[run.items.indexOf(q)];
              const meta = examMeta(q.e);
              return (
                <li key={q.id} className="rounded-xl border border-gray-200 dark:border-[#26302b] p-4 text-sm">
                  <p className="text-xs text-gray-500 dark:text-[#9aa59f]">Egzamin {q.e} · pytanie {q.n}</p>
                  <p className="mt-1 font-medium leading-snug">{q.q}</p>
                  {a !== null && a !== undefined && <p className="mt-2 text-red-700 dark:text-red-300">Twoja odpowiedź: {LETTERS[a]}. {q.o[a]}</p>}
                  <p className="mt-1 text-[#005130] dark:text-[#6fd3a2]">Poprawna: {LETTERS[q.a]}. {q.o[q.a]}</p>
                  <p className="mt-1 text-gray-600 dark:text-[#9aa59f]">{q.b}{meta ? ` · stan prawny na ${fmtDate(meta.date)}` : ''}</p>
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </div>
  );
}
