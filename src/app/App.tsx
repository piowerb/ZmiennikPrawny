import { useEffect, useMemo, useRef, useState, type ComponentProps } from 'react';
import { ArrowLeftIcon, BanIcon, Building2Icon, CircleCheckIcon, FileTextIcon, GavelIcon, GithubIcon, GraduationCapIcon, LandmarkIcon, LayersIcon, MegaphoneIcon, MoonIcon, RefreshCwIcon, ScaleIcon, SearchIcon, ShieldIcon, FilePenLineIcon, SunIcon, XIcon } from 'lucide-react';
import { fetchActByEli, fetchRecentLegalActs, fetchUpcomingActs, parseSignature, searchAllActs } from './services/isapService';
import { LegalAct, LegalActCategory } from './types/LegalAct';
import { ActList, EmptyState, ListSkeleton } from './components/ActList';
import { ActTable } from './components/ActTable';
import { ActDetail } from './components/ActDetail';
import { TopicsPanel } from './components/TopicsPanel';
import { daysFromToday, matches, searchTerms } from './lib/text';
import { load, save } from './lib/storage';
import { TopicIcon } from './lib/topicIcon';
import { Project, ProjectPhase } from './types/Project';
import { fetchProjects, termOf } from './services/projectsService';
import { ProjectList } from './components/ProjectList';
import { ProjectDetail } from './components/ProjectDetail';
import { Learn } from './components/Learn';
import { LearnEgg } from './components/LearnEgg';
import { InstallButton } from './components/InstallButton';
import { PHASE_META, PHASE_ORDER, matchesProject } from './lib/phases';
import { PushState, disablePush, enablePush, getPushState, syncPushTopics } from './services/pushService';

// @ts-ignore
import logo from '../imports/logo_zmiennikprawny_96.png';

type Tab = 'latest' | 'soon' | 'watch' | 'projects';
type LoadState = 'idle' | 'loading' | 'error' | 'done';
type Refine = { kind: 'tag' | 'body'; value: string } | null;

// Ikony w kolorach etykiet z listy (Ustawa – bursztyn, Rozporządzenie – błękit, Obwieszczenie – fiolet)
const FILTERS: { id: 'all' | LegalActCategory; label: string; icon: typeof ScaleIcon; iconCls: string }[] = [
  { id: 'all', label: 'Wszystkie', icon: LayersIcon, iconCls: 'text-gray-500 dark:text-[#9aa59f]' },
  { id: 'ustawa', label: 'Ustawy', icon: ScaleIcon, iconCls: 'text-amber-700 dark:text-amber-300' },
  { id: 'rozporzadzenie', label: 'Rozporządzenia', icon: FileTextIcon, iconCls: 'text-sky-700 dark:text-sky-300' },
  { id: 'ogloszenie', label: 'Obwieszczenia', icon: MegaphoneIcon, iconCls: 'text-violet-700 dark:text-violet-300' },
];

// Ikony etapów projektów w kolorach etykiet etapów z listy
const ALL_ICON = { icon: LayersIcon, cls: 'text-gray-500 dark:text-[#9aa59f]' };
const PHASE_ICON: Record<ProjectPhase, { icon: typeof ScaleIcon; cls: string }> = {
  signed: { icon: CircleCheckIcon, cls: 'text-[#005130] dark:text-[#6fd3a2]' },
  president: { icon: FilePenLineIcon, cls: 'text-amber-700 dark:text-amber-300' },
  senate: { icon: Building2Icon, cls: 'text-violet-700 dark:text-violet-300' },
  sejm: { icon: LandmarkIcon, cls: 'text-sky-700 dark:text-sky-300' },
  veto: { icon: BanIcon, cls: 'text-red-700 dark:text-red-300' },
  tribunal: { icon: GavelIcon, cls: 'text-gray-500 dark:text-[#9aa59f]' },
};
const SOON_DAYS = 14;
const ELI_HASH = /^#\/(DU\/\d{4}\/\d+)$/;
// #/projekt/10/3400 (kadencja/druk); stare linki #/projekt/3400 nadal działają
const PROJ_HASH = /^#\/projekt\/(?:(\d+)\/)?(\d+)$/;
// #/obserwowane – link z powiadomienia o kilku nowych aktach
const WATCH_HASH = '#/obserwowane';
// #/projekty – link ze strony głównej prosto do zakładki „Projekty”
const PROJECTS_HASH = '#/projekty';
// #/nauka – pytania z egzaminów na aplikację
const LEARN_HASH = '#/nauka';
// Wyszukiwarka na zmiennikprawny.pl: /#/szukaj/fraza (fraza po # nie trafia na serwer) albo ?q=fraza bez JavaScriptu
const SEARCH_HASH = /^#\/szukaj\/(.+)$/;
const queryFromUrl = () => {
  try {
    const m = window.location.hash.match(SEARCH_HASH);
    const q = m ? decodeURIComponent(m[1]) : new URLSearchParams(window.location.search).get('q') || '';
    return q.replace(/\s+/g, ' ').trim().slice(0, 120);
  } catch {
    return '';
  }
};

export default function App() {
  const [acts, setActs] = useState<LegalAct[]>([]);
  // Akty wchodzące w życie, opublikowane także dawniej niż 30 dni temu (z Workera) – tylko do „Wkrótce”
  const [upcoming, setUpcoming] = useState<LegalAct[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [search, setSearch] = useState(queryFromUrl);
  const [filter, setFilter] = useState<'all' | LegalActCategory>('all');
  const [tab, setTab] = useState<Tab>('latest');
  const [refine, setRefine] = useState<Refine>(null);
  const [selected, setSelected] = useState<LegalAct | null>(null);
  // Link do aktu, którego nie udało się otworzyć (np. literówka w numerze pozycji)
  const [missingAct, setMissingAct] = useState<string | null>(null);
  // Wyniki z całego Dziennika Ustaw – lista „Najnowsze” obejmuje tylko ostatnie 30 dni
  const [archive, setArchive] = useState<{ q: string; state: 'loading' | 'done' | 'error'; acts: LegalAct[]; total: number } | null>(null);
  const [archiveRetry, setArchiveRetry] = useState(0);
  const [projects, setProjects] = useState<Project[]>([]);
  const [projState, setProjState] = useState<LoadState>('idle');
  const [projUpdated, setProjUpdated] = useState<string | null>(null);
  const [phase, setPhase] = useState<'all' | ProjectPhase>('all');
  const [selectedProject, setSelectedProject] = useState<Project | null>(null);
  const [learn, setLearn] = useState(false);
  const [egg, setEgg] = useState(false);
  const eggDismissed = useRef(false);
  const [topics, setTopics] = useState<string[]>(() => load('zp:topics', [] as string[]));
  const [dark, setDark] = useState<boolean>(() =>
    load('zp:theme', typeof matchMedia !== 'undefined' && matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light') === 'dark',
  );
  // Wygląd nowoczesny/klasyczny (wybór zapisuje też /wyglad.js z adresu ?motyw=). Klasyczny tylko na komputerze:
  // na węższym ekranie zawsze nowoczesny i bez przełącznika.
  const [classic, setClassic] = useState<boolean>(() => load('zp:wyglad', 'nowoczesny') === 'klasyczny');
  const [wide, setWide] = useState<boolean>(() => typeof matchMedia === 'undefined' || matchMedia('(min-width: 900px)').matches);
  // Lista albo tabela (tabela tylko na szerokim ekranie) – wybór zostaje w przeglądarce
  const [tableView, setTableView] = useState<boolean>(() => load('zp:widok', 'lista') === 'tabela');
  const chooseView = (t: boolean) => { save('zp:widok', t ? 'tabela' : 'lista'); setTableView(t); };
  // Na razie ukryte: tylko przeglądarka otwarta z ?motyw-test=1 (flagę zapisuje /wyglad.js)
  const lookTest = load('zp:wyglad-test', false) === true;
  const [push, setPush] = useState<PushState | 'loading'>('loading');
  const [pushBusy, setPushBusy] = useState(false);
  const [pushError, setPushError] = useState(false);
  // Podsumowanie tygodnia w poniedziałek rano (tylko przy włączonych powiadomieniach)
  const [weekly, setWeekly] = useState<boolean>(() => load('zp:weekly', false));
  const pushKey = (t: string[], w: boolean) => JSON.stringify({ t, w });
  const pushSynced = useRef(pushKey(topics, weekly));
  const lastVisit = useRef<number>(load('zp:lastVisit', 0));
  const mainRef = useRef<HTMLElement>(null);
  const listScroll = useRef(0);
  const openedFromList = useRef(false);

  useEffect(() => {
    if (typeof matchMedia === 'undefined') return;
    const mq = matchMedia('(min-width: 900px)');
    const onChange = () => setWide(mq.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);
  useEffect(() => {
    document.documentElement.classList.toggle('klasyczny', lookTest && classic && wide);
  }, [lookTest, classic, wide]);
  const setLook = (c: boolean) => {
    save('zp:wyglad', c ? 'klasyczny' : 'nowoczesny');
    setClassic(c);
    // Przełącznik jest w stopce, a nowy wygląd najlepiej widać od góry
    requestAnimationFrame(() => { mainRef.current?.scrollTo({ top: 0, behavior: 'instant' }); window.scrollTo({ top: 0, behavior: 'instant' }); });
  };

  // Motyw jasny/ciemny
  useEffect(() => {
    document.documentElement.classList.toggle('dark', dark);
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', dark ? '#0e1311' : '#005130');
  }, [dark]);

  const loadData = async () => {
    setLoading(true);
    setError(false);
    // W tle, bez czekania – gdy Worker nie odpowie, „Wkrótce” korzysta z aktów z ostatnich 30 dni.
    fetchUpcomingActs().then(setUpcoming).catch(e => console.warn('Wkrótce: brak listy z Workera', e));
    try {
      setActs(await fetchRecentLegalActs());
      save('zp:lastVisit', Date.now());
    } catch (e) {
      console.error(e);
      setError(true);
    }
    setLoading(false);
  };
  useEffect(() => { loadData(); }, []);

  // Powiadomienia push: stan przy starcie i wysyłanie zmienionych tematów na serwer
  useEffect(() => { getPushState().then(setPush).catch(() => setPush('unsupported')); }, []);
  useEffect(() => {
    if (push !== 'on') return;
    const next = pushKey(topics, weekly);
    if (next === pushSynced.current) return;
    const t = setTimeout(() => {
      syncPushTopics(topics, weekly).then(() => { pushSynced.current = next; }).catch(e => console.error(e));
    }, 800);
    return () => clearTimeout(t);
  }, [topics, weekly, push]);
  const toggleWeekly = () => setWeekly(w => { save('zp:weekly', !w); return !w; });
  const togglePush = async () => {
    setPushBusy(true);
    setPushError(false);
    try {
      const next = push === 'on' ? await disablePush() : await enablePush(topics, weekly);
      if (next === 'on') pushSynced.current = pushKey(topics, weekly);
      setPush(next);
    } catch (e) {
      console.error(e);
      setPushError(true);
      setPush(await getPushState());
    }
    setPushBusy(false);
  };

  // Projekty ustaw – pobierane dopiero przy pierwszym otwarciu zakładki
  const loadProjects = async () => {
    setProjState('loading');
    try {
      const data = await fetchProjects();
      setProjects(data.projects);
      setProjUpdated(data.updated);
      setProjState('done');
    } catch (e) {
      console.error(e);
      setProjState('error');
    }
  };
  useEffect(() => { if (tab === 'projects' && projState === 'idle') loadProjects(); }, [tab, projState]);

  // Po załadowaniu aktów pobieramy projekty w tle, żeby zakładka od razu pokazywała liczbę.
  // Jeśli to się nie uda, nic nie pokazujemy – zakładka spróbuje ponownie przy otwarciu.
  const projPrefetched = useRef(false);
  useEffect(() => {
    if (loading || projPrefetched.current || projState !== 'idle') return;
    const run = () => {
      projPrefetched.current = true;
      setProjState(s => (s === 'idle' ? 'loading' : s));
      fetchProjects()
        .then(data => { setProjects(data.projects); setProjUpdated(data.updated); setProjState('done'); })
        .catch(() => setProjState(s => (s === 'loading' ? 'idle' : s)));
    };
    const ric = (window as any).requestIdleCallback as ((cb: () => void, o?: { timeout: number }) => number) | undefined;
    const id = ric ? ric(run, { timeout: 3000 }) : window.setTimeout(run, 1500);
    return () => { if (ric) (window as any).cancelIdleCallback?.(id); else clearTimeout(id); };
  }, [loading, projState]);

  // Fraza z ?q= jest już w polu wyszukiwania – adres wraca do zwykłej postaci
  useEffect(() => {
    const url = new URL(window.location.href);
    if (!url.searchParams.has('q')) return;
    url.searchParams.delete('q');
    window.history.replaceState(null, '', url.pathname + url.search + url.hash);
  }, []);

  // Linki do aktów (#/DU/2026/1539) i przycisk „wstecz” w przeglądarce
  useEffect(() => {
    const sync = async () => {
      setLearn(window.location.hash === LEARN_HASH);
      if (window.location.hash === LEARN_HASH) {
        setSelected(null);
        setSelectedProject(null);
        mainRef.current?.scrollTo(0, 0);
        return;
      }
      if (window.location.hash === WATCH_HASH || window.location.hash === PROJECTS_HASH) {
        setSelected(null);
        setSelectedProject(null);
        setTab(window.location.hash === WATCH_HASH ? 'watch' : 'projects');
        window.history.replaceState(null, '', window.location.pathname + window.location.search);
        return;
      }
      if (SEARCH_HASH.test(window.location.hash)) {
        setSelected(null);
        setSelectedProject(null);
        setTab('latest');
        setSearch(queryFromUrl());
        window.history.replaceState(null, '', window.location.pathname + window.location.search);
        return;
      }
      const pm = window.location.hash.match(PROJ_HASH);
      if (pm) {
        setSelected(null);
        setTab('projects');
        const term = pm[1] ? Number(pm[1]) : null;
        setSelectedProject(projects.find(p => p.number === pm[2] && (term === null || termOf(p) === term)) ?? null);
        mainRef.current?.scrollTo(0, 0);
        return;
      }
      setSelectedProject(null);
      const m = window.location.hash.match(ELI_HASH);
      if (!m) {
        setSelected(null);
        requestAnimationFrame(() => mainRef.current?.scrollTo(0, listScroll.current));
        return;
      }
      const found = acts.find(a => a.id === m[1]) ?? upcoming.find(a => a.id === m[1]) ?? archive?.acts.find(a => a.id === m[1]);
      if (found) setSelected(found);
      else if (!loading) {
        try { setSelected(await fetchActByEli(m[1])); } catch {
          setSelected(null);
          const [, y, pos] = m[1].split('/');
          setMissingAct(`Dz.U. ${y} poz. ${pos}`);
          window.history.replaceState(null, '', window.location.pathname + window.location.search);
        }
      }
      mainRef.current?.scrollTo(0, 0);
    };
    sync();
    // Komunikat o nieistniejącym akcie znika dopiero przy zmianie adresu, a nie przy doładowaniu danych
    const onHash = () => { setMissingAct(null); sync(); };
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, [acts, upcoming, loading, projects, archive]);

  const openAct = (a: LegalAct) => {
    listScroll.current = mainRef.current?.scrollTop ?? 0;
    openedFromList.current = true;
    window.location.hash = `/${a.id}`;
  };
  const openProject = (p: Project) => {
    listScroll.current = mainRef.current?.scrollTop ?? 0;
    openedFromList.current = true;
    window.location.hash = `/projekt/${termOf(p)}/${p.number}`;
  };
  const openLearn = () => {
    if (!isDetail) listScroll.current = mainRef.current?.scrollTop ?? 0;
    openedFromList.current = true;
    window.location.hash = '/nauka';
  };
  // Easter egg: „nauka” w wyszukiwarce po chwili otwiera zaproszenie do ukrytej Nauki
  const isEggWord = search.trim().toLowerCase() === 'nauka';
  useEffect(() => {
    if (!isEggWord) { eggDismissed.current = false; return; }
    if (eggDismissed.current || learn) return;
    const t = window.setTimeout(() => setEgg(true), 450);
    return () => window.clearTimeout(t);
  }, [isEggWord, learn]);
  const eggYes = () => { setEgg(false); eggDismissed.current = false; setSearch(''); openLearn(); };
  const eggNo = () => { setEgg(false); eggDismissed.current = true; };
  const closeAct = () => {
    if (openedFromList.current) { openedFromList.current = false; window.history.back(); }
    else window.location.hash = '';
  };
  const applyRefine = (kind: 'tag' | 'body', value: string) => {
    setRefine({ kind, value });
    setTab('latest');
    setFilter('all');
    closeAct();
  };

  const updateTopics = (next: string[]) => { setTopics(next); save('zp:topics', next); };
  const toggleDark = () => { setDark(d => { save('zp:theme', d ? 'light' : 'dark'); return !d; }); };

  // Wspólne filtry: kategoria, wyszukiwarka, kliknięty tag/organ
  const narrow = (list: LegalAct[]) => list
    .filter(a => filter === 'all' || a.category === filter)
    .filter(a => matches(a, search))
    .filter(a => !refine || (refine.kind === 'tag' ? a.tags.includes(refine.value) : a.issuingBody === refine.value));
  const base = useMemo(() => narrow(acts), [acts, filter, search, refine]);

  // Szukanie w całym Dzienniku Ustaw: od 3 znaków, znany skrót (kp, ksh) albo sygnatura
  const query = search.trim();
  const archiveEligible = tab === 'latest' && !refine && !isEggWord && query !== '' &&
    (query.length >= 3 || searchTerms(query)[0] !== query.toLowerCase() || !!parseSignature(query));
  useEffect(() => {
    if (!archiveEligible) { setArchive(null); return; }
    const ctrl = new AbortController();
    const t = window.setTimeout(() => {
      setArchive({ q: query, state: 'loading', acts: [], total: 0 });
      searchAllActs(query, ctrl.signal)
        .then(r => setArchive({ q: query, state: 'done', ...r }))
        .catch(e => { if (!ctrl.signal.aborted) { console.error(e); setArchive({ q: query, state: 'error', acts: [], total: 0 }); } });
    }, 450);
    return () => { window.clearTimeout(t); ctrl.abort(); };
  }, [query, archiveEligible, archiveRetry]);
  const archiveShown = useMemo(() => {
    if (!archive || archive.q !== query) return [];
    // Bez powtórzeń z listy powyżej; akt z ostatnich 30 dni znaleziony po sygnaturze („2026/1680”) też się pokaże
    const shown = new Set(base.map(a => a.id));
    return archive.acts.filter(a => !shown.has(a.id) && (filter === 'all' || a.category === filter));
  }, [archive, base, query, filter]);
  // API Sejmu szuka w tytułach dokładnie – „swiadczenia” bez ogonków nic nie znajdzie
  const noPolishLetters = /[a-z]{3}/i.test(query) && !/[ąćęłńóśźż]/i.test(query) && searchTerms(query)[0] === query.toLowerCase().replace(/\s+/g, ' ');
  // Czy na liście z 30 dni są trafienia tylko dzięki pominięciu ogonków (wpisano „sprawiedliwosci”)
  const typedWithoutDiacritics = useMemo(() => {
    if (!noPolishLetters) return false;
    const q = query.toLowerCase().replace(/\s+/g, ' ');
    return base.some(a => !`${a.title} ${a.issuingBody} ${a.tags.join(' ')}`.toLowerCase().includes(q));
  }, [base, query, noPolishLetters]);
  const archivePending = archiveEligible && (!archive || archive.q !== query || archive.state === 'loading');

  // „Wkrótce”: akty z ostatnich 30 dni + starsze z Workera (bez powtórzeń)
  const soon = useMemo(() => {
    const ids = new Set(acts.map(a => a.id));
    return narrow([...acts, ...upcoming.filter(a => !ids.has(a.id))])
      .filter(a => a.effectiveDate && daysFromToday(a.effectiveDate) >= 0 && daysFromToday(a.effectiveDate) <= SOON_DAYS)
      .sort((a, b) => a.effectiveDate!.localeCompare(b.effectiveDate!) || b.position - a.position);
  }, [acts, upcoming, filter, search, refine]);

  const topicCounts = useMemo(() => Object.fromEntries(topics.map(t => [t, acts.filter(a => matches(a, t)).length])), [acts, topics]);
  const watched = useMemo(() => base.filter(a => topics.some(t => matches(a, t))), [base, topics]);
  const watchedNew = useMemo(() => acts.filter(a => topics.some(t => matches(a, t)) &&
    (lastVisit.current ? new Date(a.publicationDate).getTime() > lastVisit.current - 86400000 : a.isNew)).length, [acts, topics]);

  const projSearched = useMemo(() => projects.filter(p => matchesProject(p, search)), [projects, search]);
  const projShown = useMemo(() => projSearched.filter(p => phase === 'all' || p.phase === phase), [projSearched, phase]);
  const phaseFilters = [
    { id: 'all' as const, label: 'Wszystkie' },
    ...PHASE_ORDER.filter(ph => projects.some(p => p.phase === ph)).map(ph => ({ id: ph, label: PHASE_META[ph].filter })),
  ];
  const isDetail = !!(selected || selectedProject || learn);
  const busy = tab === 'projects' ? projState === 'loading' : loading;

  const tabs: { id: Tab; label: string; count?: number; dot?: boolean }[] = [
    { id: 'latest', label: 'Najnowsze', count: base.length },
    { id: 'soon', label: 'Wkrótce', count: soon.length },
    { id: 'watch', label: 'Obserwowane', count: topics.length ? watched.length : undefined, dot: watchedNew > 0 },
    { id: 'projects', label: 'Projekty', count: projState === 'done' ? projShown.length : undefined },
  ];

  const pill = (active: boolean) => `inline-flex items-center justify-center gap-1.5 px-3.5 sm:px-4 min-h-[40px] rounded-full text-sm whitespace-nowrap transition-colors ${
    active ? 'bg-[#005130] text-white dark:bg-[#1f7a52]' : 'bg-gray-100 text-gray-700 hover:bg-gray-200 dark:bg-[#1a221e] dark:text-[#c9d1cc] dark:hover:bg-[#222c27]'}`;

  // Tabela potrzebuje więcej miejsca niż lista; szczegóły aktu i projekty zostają w wąskiej kolumnie
  const table = tableView && wide && tab !== 'projects' && !learn && !selected && !selectedProject;
  const contentWidth = table ? 'max-w-6xl' : 'max-w-3xl';
  const view = { table, search, onOpen: openAct };

  return (
    <div className="h-screen flex flex-col bg-white text-gray-900 dark:bg-[#0e1311] dark:text-[#e8ece9]">
      <header className="border-b border-gray-200 dark:border-[#26302b] safe-area-top">
        <div className={`${contentWidth} mx-auto w-full flex items-center justify-between gap-2 px-4 pb-3`}>
          <div className="flex items-center gap-2 sm:gap-3 min-w-0">
            {isDetail && (
              <button onClick={closeAct} aria-label="Wstecz" className="flex items-center gap-1.5 min-h-[44px] min-w-[44px] pr-2 sm:pr-3 sm:mr-1 border-r border-gray-200 dark:border-[#26302b] text-[#005130] dark:text-[#6fd3a2] font-medium">
                <ArrowLeftIcon className="w-5 h-5 shrink-0" /><span className="hidden min-[360px]:inline">Wstecz</span>
              </button>
            )}
            {/* Nazwa zawsze obok logo – w szczegółach aktu na telefonie mniejsza, żeby zmieściła się obok „Wstecz” */}
            <a href="https://zmiennikprawny.pl" className={`zp-brand flex items-center min-w-0 rounded-xl ${isDetail ? 'gap-2 sm:gap-3' : 'gap-1.5 min-[360px]:gap-2 min-[390px]:gap-3'}`} aria-label="ZmiennikPrawny – strona projektu" title="Strona projektu zmiennikprawny.pl">
              <img src={logo} alt="" className={`rounded-xl shadow-sm flex-shrink-0 ${isDetail ? 'w-8 h-8 sm:w-10 sm:h-10' : 'w-8 h-8 min-[360px]:w-9 min-[360px]:h-9 min-[390px]:w-10 min-[390px]:h-10'}`} />
              <span className={`font-bold tracking-tight truncate ${isDetail ? 'text-base sm:text-xl' : 'text-[15px] min-[340px]:text-base min-[360px]:text-lg min-[390px]:text-xl'}`}>ZmiennikPrawny</span>
            </a>
          </div>
          {/* Na liście dwa przyciski (motyw, odśwież); Nauka jest ukryta: #/nauka albo wpisanie „nauka” w wyszukiwarce */}
          <div className="flex items-center min-[390px]:gap-1">
            <button onClick={toggleDark} aria-label={dark ? 'Włącz jasny motyw' : 'Włącz ciemny motyw'} className="w-10 h-10 min-[390px]:w-11 min-[390px]:h-11 grid place-items-center rounded-full text-gray-600 hover:bg-gray-100 dark:text-[#9aa59f] dark:hover:bg-[#1a221e]">
              {dark ? <SunIcon className="w-5 h-5" /> : <MoonIcon className="w-5 h-5" />}
            </button>
            {!isDetail && (
              <button onClick={tab === 'projects' ? loadProjects : loadData} disabled={busy} aria-label="Odśwież" className="w-10 h-10 min-[390px]:w-11 min-[390px]:h-11 grid place-items-center rounded-full text-gray-600 hover:bg-gray-100 dark:text-[#9aa59f] dark:hover:bg-[#1a221e]">
                <RefreshCwIcon className={`w-5 h-5 ${busy ? 'animate-spin' : ''}`} />
              </button>
            )}
          </div>
        </div>
      </header>

      <main ref={mainRef} className="flex-1 overflow-y-auto">
        <div className={`${contentWidth} mx-auto w-full`}>
          {learn ? (
            <Learn />
          ) : selected ? (
            <ActDetail act={selected} search={search} onTag={t => applyRefine('tag', t)} onBody={b => applyRefine('body', b)} />
          ) : selectedProject ? (
            <ProjectDetail project={selectedProject} search={search} />
          ) : (
            <>
              <h1 className="sr-only">Nowe akty prawne z Dziennika Ustaw RP</h1>
              <div className="p-4 space-y-3">
                <div className="relative">
                  <SearchIcon className="absolute left-3 top-1/2 -translate-y-1/2 w-5 h-5 text-gray-400" />
                  <input
                    type="search"
                    placeholder={tab === 'projects' ? 'Szukaj projektów i druków…' : 'Szukaj aktów i tematów…'}
                    value={search}
                    onChange={e => setSearch(e.target.value)}
                    onKeyDown={e => { if (e.key === 'Enter' && isEggWord) { e.preventDefault(); eggDismissed.current = false; setEgg(true); } }}
                    className="w-full pl-10 pr-4 py-3 rounded-xl border border-gray-200 bg-white placeholder:text-gray-400 focus:outline-none focus:ring-2 focus:ring-[#005130] dark:bg-[#121916] dark:border-[#26302b] dark:focus:ring-[#6fd3a2]"
                  />
                </div>
                <div role="tablist" className="zp-tabs grid grid-cols-2 min-[360px]:flex gap-1 p-1 rounded-xl bg-gray-100 dark:bg-[#151d19]">
                  {tabs.map(t => (
                    <button key={t.id} role="tab" aria-selected={tab === t.id} onClick={() => setTab(t.id)}
                      className={`relative flex-auto min-h-[40px] px-2 rounded-lg text-[13px] sm:text-sm font-medium whitespace-nowrap transition-colors ${tab === t.id ? 'bg-white shadow-sm text-[#005130] dark:bg-[#0e1311] dark:text-[#6fd3a2]' : 'text-gray-600 dark:text-[#9aa59f]'}`}>
                      {t.label}{t.count !== undefined && <span className="ml-1 opacity-90 hidden sm:inline">{t.count}</span>}
                      {t.dot && <span className="absolute top-1.5 right-2 w-2 h-2 rounded-full bg-red-500" aria-label="nowe akty" />}
                    </button>
                  ))}
                </div>
                {/* Na telefonie filtry w dwóch kolumnach (bez pustych miejsc), od sm w jednym rzędzie.
                    Przy nieparzystej liczbie etapów „Wszystkie” zajmuje cały pierwszy rząd. */}
                <div className="zp-filters grid grid-cols-2 gap-2 sm:flex sm:flex-wrap">
                  {tab === 'projects'
                    ? phaseFilters.map((f, i) => {
                      const ic = f.id === 'all' ? ALL_ICON : PHASE_ICON[f.id];
                      return (
                        <button key={f.id} onClick={() => setPhase(f.id)}
                          className={`${pill(phase === f.id)} ${i === 0 && phaseFilters.length % 2 === 1 ? 'col-span-2 sm:col-auto' : ''}`}>
                          <ic.icon className={`w-4 h-4 shrink-0 ${phase === f.id ? '' : ic.cls}`} aria-hidden />
                          {f.label}
                        </button>
                      );
                    })
                    : FILTERS.map(f => (
                      <button key={f.id} onClick={() => setFilter(f.id)} className={pill(filter === f.id)}>
                        <f.icon className={`w-4 h-4 shrink-0 ${filter === f.id ? '' : f.iconCls}`} aria-hidden />
                        {f.label}
                      </button>
                    ))}
                  {wide && tab !== 'projects' && (
                    <div role="group" aria-label="Widok aktów" className="ml-auto flex gap-1 p-1 rounded-full bg-gray-100 dark:bg-[#151d19]">
                      {([[false, 'Lista'], [true, 'Tabela']] as const).map(([t, label]) => (
                        <button key={label} type="button" aria-pressed={tableView === t} onClick={() => chooseView(t)}
                          className={`min-h-[32px] px-3 rounded-full text-sm transition-colors ${tableView === t ? 'bg-white shadow-sm font-medium text-[#005130] dark:bg-[#0e1311] dark:text-[#6fd3a2]' : 'text-gray-600 dark:text-[#9aa59f]'}`}>
                          {label}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
                {refine && tab !== 'projects' && (
                  <div className="flex items-center gap-2 text-sm">
                    <span className="text-gray-500 dark:text-[#9aa59f]">{refine.kind === 'tag' ? 'Temat:' : 'Organ:'}</span>
                    <span className="inline-flex items-center gap-1.5 pl-3 pr-1 min-h-[36px] rounded-full bg-[#e6f4ed] text-[#005130] dark:bg-[#143323] dark:text-[#6fd3a2]">
                      {refine.kind === 'tag' && <TopicIcon topic={refine.value} />}
                      {refine.value}
                      <button onClick={() => setRefine(null)} aria-label="Usuń filtr" className="w-8 h-8 grid place-items-center rounded-full hover:bg-black/5 dark:hover:bg-white/10"><XIcon className="w-3.5 h-3.5" /></button>
                    </span>
                  </div>
                )}
              </div>

              {missingAct && (
                <div role="alert" className="mx-4 mb-3 flex items-start gap-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900 dark:border-amber-900/60 dark:bg-amber-950/40 dark:text-amber-200">
                  <p className="flex-1">Nie udało się otworzyć aktu {missingAct}. Sprawdź numer pozycji albo wpisz sygnaturę w wyszukiwarkę.</p>
                  <button onClick={() => setMissingAct(null)} aria-label="Zamknij" className="-mr-1 w-8 h-8 shrink-0 grid place-items-center rounded-full hover:bg-black/5 dark:hover:bg-white/10"><XIcon className="w-4 h-4" /></button>
                </div>
              )}

              {tab === 'watch' && (
                <TopicsPanel topics={topics} counts={topicCounts}
                  onAdd={t => updateTopics([...topics, t])} onAddMany={ts => updateTopics([...topics, ...ts.filter(t => !topics.includes(t))])}
                  onRemove={t => updateTopics(topics.filter(x => x !== t))}
                  push={push} pushBusy={pushBusy} pushError={pushError} onPushToggle={togglePush}
                  weekly={weekly} onWeeklyToggle={toggleWeekly} />
              )}

              {tab === 'projects' ? (
                <>
                  <p className="px-4 pb-3 text-xs text-gray-500 dark:text-[#9aa59f]">
                    Projekty ustaw, nad którymi trwają prace (ruch w ostatnich 120 dniach). Dane: API Sejmu RP
                    {projUpdated ? `, aktualizacja ${new Date(projUpdated).toLocaleString('pl-PL', { day: 'numeric', month: 'numeric', hour: '2-digit', minute: '2-digit' })}` : ''}.
                  </p>
                  {projState === 'error' ? (
                    <div className="p-8 text-center">
                      <p className="font-medium text-red-600 dark:text-red-400">Nie udało się pobrać projektów ustaw</p>
                      <p className="text-sm mt-1 text-gray-500 dark:text-[#9aa59f]">Sprawdź połączenie z internetem i spróbuj ponownie.</p>
                      <button onClick={loadProjects} className="mt-4 px-4 min-h-[44px] rounded-xl text-sm text-white bg-[#005130] dark:bg-[#1f7a52]">Spróbuj ponownie</button>
                    </div>
                  ) : projState !== 'done' ? <ListSkeleton /> : (
                    <ProjectList projects={projShown} search={search} onOpen={openProject}
                      empty={{ title: 'Brak pasujących projektów', text: 'Lista obejmuje projekty z ruchem w ostatnich 120 dniach. Spróbuj zmienić etap lub frazę.', action: query || phase !== 'all' ? { label: 'Wyczyść filtry', onClick: () => { setSearch(''); setPhase('all'); } } : undefined }} />
                  )}
                </>
              ) : loading ? <ListSkeleton /> : error ? (
                <div className="p-8 text-center">
                  <p className="font-medium text-red-600 dark:text-red-400">Błąd pobierania danych</p>
                  <p className="text-sm mt-1 text-gray-500 dark:text-[#9aa59f]">Sprawdź połączenie z internetem i spróbuj ponownie.</p>
                  <button onClick={loadData} className="mt-4 px-4 min-h-[44px] rounded-xl text-sm text-white bg-[#005130] dark:bg-[#1f7a52]">Spróbuj ponownie</button>
                </div>
              ) : tab === 'latest' ? (
                !archiveEligible ? (
                  <ActsView {...view} acts={base} groupBy="published"
                    empty={{ title: 'Brak wyników', text: 'Spróbuj zmienić filtry lub wyszukiwaną frazę.', action: query || refine || filter !== 'all' ? { label: 'Wyczyść filtry', onClick: () => { setSearch(''); setRefine(null); setFilter('all'); } } : undefined }} />
                ) : (
                  <>
                    {base.length > 0 && <ActsView {...view} acts={base} groupBy="published" heading="Z ostatnich 30 dni" empty={{ title: '', text: '' }} />}
                    {archivePending ? (
                      <>
                        <p className="px-4 py-3 text-sm text-gray-500 dark:text-[#9aa59f]">
                          {base.length === 0 && <>W ostatnich 30 dniach nic nie pasuje. </>}Szukam w całym Dzienniku Ustaw…
                        </p>
                        {base.length === 0 && <ListSkeleton />}
                      </>
                    ) : archive?.state === 'error' ? (
                      <div className="px-4 py-6 text-center text-sm text-gray-500 dark:text-[#9aa59f]">
                        Nie udało się przeszukać starszych aktów.{' '}
                        <button onClick={() => setArchiveRetry(n => n + 1)} className="font-medium text-[#005130] underline underline-offset-2 dark:text-[#6fd3a2]">Spróbuj ponownie</button>
                      </div>
                    ) : archiveShown.length > 0 ? (
                      <>
                        <ActsView {...view} acts={archiveShown} groupBy="none" heading="W całym Dzienniku Ustaw" empty={{ title: '', text: '' }} />
                        {archive && archive.total > archive.acts.length && (
                          <p className="px-4 py-4 text-sm text-gray-500 dark:text-[#9aa59f] border-t border-gray-200 dark:border-[#26302b]">
                            Pokazuję {archive.acts.length} najnowszych z {archive.total}. Dopisz więcej słów z tytułu albo wpisz sygnaturę, np. „2024 poz. 1061”.
                          </p>
                        )}
                      </>
                    ) : base.length === 0 ? (
                      <EmptyState title="Brak wyników"
                        text={parseSignature(query) ? 'Nie ma aktu o takiej sygnaturze w Dzienniku Ustaw.'
                          : noPolishLetters && archive?.acts.length === 0 ? 'Żaden akt nie ma tej frazy w tytule. Jeśli pisałeś bez polskich znaków, spróbuj z nimi (np. „świadczenia”).'
                          : 'Żaden akt w Dzienniku Ustaw nie ma tej frazy w tytule. Spróbuj krótszej albo innej frazy.'}
                        action={{ label: 'Wyczyść wyszukiwanie', onClick: () => setSearch('') }} />
                    ) : typedWithoutDiacritics && archive?.acts.length === 0 && (
                      <p className="px-4 py-4 text-sm text-gray-500 dark:text-[#9aa59f] border-t border-gray-200 dark:border-[#26302b]">
                        Starsze akty wyszukuję dokładnie tak, jak wpisujesz. Wpisz frazę z polskimi znakami, a znajdę też starsze.
                      </p>
                    )}
                  </>
                )
              ) : tab === 'soon' ? (
                <>
                <ActsView {...view} acts={soon} groupBy="effective"
                  empty={query || refine || filter !== 'all'
                    ? { title: 'Nic pasującego nie wchodzi w życie w ciągu 14 dni', text: query ? `Starsze akty z frazą „${query}” znajdziesz w zakładce Najnowsze.` : 'Spróbuj zmienić filtry.', action: query ? { label: 'Szukaj w Najnowszych', onClick: () => setTab('latest') } : { label: 'Wyczyść filtry', onClick: () => { setRefine(null); setFilter('all'); } } }
                    : { title: 'Nic nie wchodzi w życie w ciągu 14 dni', text: 'Gdy pojawi się taki akt, zobaczysz go tutaj.' }} />
                {soon.length > 0 && (
                  <p className="px-4 py-4 text-sm text-gray-500 dark:text-[#9aa59f] border-t border-gray-200 dark:border-[#26302b]">
                    Chcesz to mieć w swoim kalendarzu? <a href="/kalendarz" className="font-medium text-[#005130] dark:text-[#6fd3a2] underline-offset-2 hover:underline">Dodaj kalendarz wejść w życie</a> do Google, Apple albo Outlooka.
                  </p>
                )}
                </>
              ) : (
                <ActsView {...view} acts={topics.length ? watched : []} groupBy="published"
                  empty={topics.length
                    ? { title: 'Brak pasujących aktów', text: 'W ostatnich 30 dniach nie pojawiło się nic na obserwowane tematy.' }
                    : { title: 'Nie obserwujesz jeszcze żadnych tematów', text: 'Dodaj pierwszy temat powyżej.' }} />
              )}
            </>
          )}

          {/* Stopka: dwie etykiety, jedno zdanie zastrzeżenia i rząd linków – wszystko wyśrodkowane */}
          <footer className="mt-8 border-t border-gray-200 dark:border-[#26302b] px-4 pt-7 pb-[calc(2.5rem+env(safe-area-inset-bottom))] text-center text-xs text-gray-500 dark:text-[#7f8a84]">
            <div className="flex flex-wrap justify-center gap-2">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-gray-100 dark:bg-[#1a221e] px-3 py-1.5 font-medium text-gray-600 dark:text-[#9aa59f]">
                {learn
                  ? <><GraduationCapIcon className="w-3.5 h-3.5" aria-hidden />Oficjalne pytania z gov.pl</>
                  : <><LandmarkIcon className="w-3.5 h-3.5" aria-hidden />Oficjalne dane z API Sejmu RP</>}
              </span>
              <span className="inline-flex items-center gap-1.5 rounded-full bg-gray-100 dark:bg-[#1a221e] px-3 py-1.5 font-medium text-gray-600 dark:text-[#9aa59f]">
                <ShieldIcon className="w-3.5 h-3.5" aria-hidden />Bez konta i ciasteczek
              </span>
            </div>
            <InstallButton />
            <p className="mt-4 mx-auto max-w-lg leading-relaxed text-balance">
              ZmiennikPrawny jest niezależną aplikacją, a nie serwisem Sejmu RP. Informacje w aplikacji nie są poradą prawną – moc prawną ma wyłącznie tekst w Dzienniku Ustaw.
            </p>
            <nav aria-label="Więcej w ZmiennikuPrawnym" className="mt-3 flex flex-wrap justify-center items-center gap-x-3 font-medium text-[#005130] dark:text-[#6fd3a2]">
              <a href="/egzamin" className="inline-flex items-center min-h-[40px] px-2 hover:underline underline-offset-2">Egzamin na aplikację</a>
              <a href="/kalendarz" className="inline-flex items-center min-h-[40px] px-2 hover:underline underline-offset-2">Kalendarz</a>
              <a href="/vacatio-legis" className="inline-flex items-center min-h-[40px] px-2 hover:underline underline-offset-2">Vacatio legis</a>
            </nav>
            <div className="mt-1 flex flex-wrap justify-center items-center gap-x-3">
              <a href="https://zmiennikprawny.pl/prywatnosc" target="_blank" rel="noopener noreferrer" className="inline-flex items-center min-h-[36px] px-2 rounded-full hover:text-gray-900 dark:hover:text-[#e8ece9]">Prywatność</a>
              <a href="https://zmiennikprawny.pl/regulamin" target="_blank" rel="noopener noreferrer" className="inline-flex items-center min-h-[36px] px-2 rounded-full hover:text-gray-900 dark:hover:text-[#e8ece9]">Regulamin</a>
              <a href="https://zmiennikprawny.pl" target="_blank" rel="noopener noreferrer" className="inline-flex items-center min-h-[36px] px-2 rounded-full hover:text-gray-900 dark:hover:text-[#e8ece9]">zmiennikprawny.pl</a>
              <a href="https://github.com/piowerb/ZmiennikPrawny" target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1.5 min-h-[36px] px-2 rounded-full hover:text-gray-900 dark:hover:text-[#e8ece9]">
                <GithubIcon className="w-3.5 h-3.5" aria-hidden />Kod na GitHubie
              </a>
            </div>
            {lookTest && wide && <div className="wyglad-row">
              <span id="wyglad-l">Wygląd:</span>
              <div className="wyglad-sw" role="group" aria-labelledby="wyglad-l">
                <button type="button" aria-pressed={!classic} onClick={() => setLook(false)}>Nowoczesny</button>
                <button type="button" aria-pressed={classic} onClick={() => setLook(true)}>Klasyczny</button>
              </div>
            </div>}
          </footer>
        </div>
      </main>
      {egg && !learn && <LearnEgg onYes={eggYes} onNo={eggNo} />}
    </div>
  );
}

/** Akty jako lista albo – na szerokim ekranie, gdy tak wybrano – jako tabela. */
function ActsView({ table, ...props }: ComponentProps<typeof ActList> & { table: boolean }) {
  if (!table || props.acts.length === 0) return <ActList {...props} />;
  const order = props.groupBy === 'effective' ? 'effective' : 'published';
  return <ActTable key={order} acts={props.acts} search={props.search} order={order} heading={props.heading} onOpen={props.onOpen} />;
}
