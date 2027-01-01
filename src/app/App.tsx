import { Suspense, lazy, useEffect, useMemo, useRef, useState } from 'react';
import { Bell, BookOpen, CalendarDays, FileText, Landmark, Search, X, type LucideIcon } from 'lucide-react';
import { fetchActByEli, fetchParts, fetchQuickList, fetchRecentLegalActs, fetchUpcomingActs, parseSignature, searchAllActs } from './services/isapService';
import { LegalAct, LegalActCategory } from './types/LegalAct';
import { ActList } from './components/ActList';
import { DayChart } from './components/DayChart';
import { ActDetail } from './components/ActDetail';
import { LawCard } from './components/LawCard';
import { TopicsPanel } from './components/TopicsPanel';
import { daysFromToday, everydayTerms, fitsTopic, lawForQuery, matches, queryTerms, searchTerms } from './lib/text';
import { load, save } from './lib/storage';
import { Project, ProjectPhase } from './types/Project';
import { fetchProjects, termOf } from './services/projectsService';
import { ProjectList } from './components/ProjectList';
import { ProjectDetail } from './components/ProjectDetail';
import { WatchDialog } from './components/WatchDialog';
import { PRESETS, PRESET_NAMES } from './lib/zestawy';
import { Filters, ListSkeleton, Message, Notice, Toast } from './components/ui';
import { lawIdOf, topicLabel } from '../shared/ustawy.js';
import { PHASE_META, PHASE_ORDER, matchesProject } from './lib/phases';
import { PushState, disablePush, enablePush, getPushState, showWelcome, syncPushTopics } from './services/pushService';

import logo from '../imports/logo_zmiennikprawny_144.webp';

const MAIL = ['kontakt', 'zmiennikprawny.pl'].join('@');

/** „dziś o 19:50”; aplikacja otwarta od wczoraj pokaże dzień */
const whenLoaded = (d: Date) =>
  `${d.toDateString() === new Date().toDateString() ? 'dziś' : d.toLocaleDateString('pl-PL', { day: 'numeric', month: 'long' })} o\u00a0${d.toLocaleTimeString('pl-PL', { hour: '2-digit', minute: '2-digit' })}`;

// Egzamin to osobny plik: lista aktów pokazuje się szybciej, a plik dociąga się w tle zaraz po niej.
// Gdy się nie pobierze (brak sieci albo w międzyczasie wyszła nowa wersja), pomaga odświeżenie.
const loadLearn = () => import('./components/Learn');
const Learn = lazy(() => loadLearn().then(m => ({ default: m.Learn })).catch(() => ({
  default: (_: { onQuiz: (on: boolean) => void }) => <div className="wrap"><Message title="Nie udało się wczytać egzaminu" text="Odśwież stronę i spróbuj ponownie." action={{ label: 'Odśwież', onClick: () => window.location.reload() }} /></div>,
})));

type Tab = 'latest' | 'soon' | 'watch' | 'projects';
type LoadState = 'idle' | 'loading' | 'error' | 'done';
type Refine = { kind: 'tag' | 'body'; value: string } | null;

const FILTERS: { id: 'all' | LegalActCategory; label: string }[] = [
  { id: 'all', label: 'Wszystkie' },
  { id: 'ustawa', label: 'Ustawy' },
  { id: 'rozporzadzenie', label: 'Rozporządzenia' },
  { id: 'ogloszenie', label: 'Obwieszczenia' },
];
// Druga część tytułu jest tylko na komputerze; na telefonie obok tytułu stoi filtr
const HEADINGS: Record<Tab, [string, string?]> = {
  latest: ['Nowe akty'], soon: ['Kalendarz', 'zmian w prawie'], watch: ['Obserwowane tematy'], projects: ['Projekty', 'ustaw'],
};
const CHART_DAYS = 14;
const ELI_HASH = /^#\/(DU\/\d{4}\/\d+)$/;
// #/projekt/10/3400 (kadencja/druk); stare linki #/projekt/3400 nadal działają
const PROJ_HASH = /^#\/projekt\/(?:(\d+)\/)?(\d+)$/;
// #/obserwowane – link z powiadomienia o kilku nowych aktach
const WATCH_HASH = '#/obserwowane';
// #/obserwuj/podatki – przycisk „Obserwuj ten temat” na publicznej stronie tematu
const FOLLOW_HASH = /^#\/obserwuj\/(.+)$/;
// #/dla/pracownik – „Co Cię dotyczy?” na stronie głównej: okno z wyborem tematów, nic nie zapisuje się samo
const PRESET_HASH = /^#\/dla\/([a-z]+)$/;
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

/** Zakładka z adresu od pierwszej klatki, żeby pod linkiem do „Tematów” nie mignęła lista aktów. */
const tabFromUrl = (): Tab => {
  const { hash } = window.location;
  return hash === WATCH_HASH || FOLLOW_HASH.test(hash) || PRESET_HASH.test(hash) ? 'watch' : hash === PROJECTS_HASH || PROJ_HASH.test(hash) ? 'projects' : 'latest';
};

export default function App() {
  const [acts, setActs] = useState<LegalAct[]>([]);
  const [loadedAt, setLoadedAt] = useState<Date | null>(null); // ostatnie udane pobranie z API Sejmu
  // Akty wchodzące w życie, opublikowane także dawniej niż 30 dni temu – tylko do „Kalendarza”
  const [upcoming, setUpcoming] = useState<LegalAct[]>([]);
  const [parts, setParts] = useState<LegalAct[]>([]); // części przepisów z własnym terminem, też do „Kalendarza”
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [search, setSearch] = useState(queryFromUrl);
  const [filter, setFilter] = useState<'all' | LegalActCategory>('all');
  const [tab, setTab] = useState<Tab>(tabFromUrl);
  const [refine, setRefine] = useState<Refine>(null);
  const [selected, setSelected] = useState<LegalAct | null>(null);
  const openedAct = useRef<string | null>(null);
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
  const [learn, setLearn] = useState(() => window.location.hash === LEARN_HASH);
  const [quiz, setQuiz] = useState(false);
  const [topics, setTopics] = useState<string[]>(() => load('zp:topics', [] as string[]));
  // Potwierdzenia mogą zadziałać po zmianie tematów, więc czytają zawsze aktualną listę
  const topicsNow = useRef(topics);
  const [notice, setNotice] = useState<{ text: string; undo?: string[]; offerPush?: boolean } | null>(null);
  const [push, setPush] = useState<PushState | 'loading'>('loading');
  const [pushBusy, setPushBusy] = useState(false);
  const [pushError, setPushError] = useState(false);
  // Podsumowanie tygodnia w poniedziałek rano (tylko przy włączonych powiadomieniach)
  const [weekly, setWeekly] = useState<boolean>(() => load('zp:weekly', false));
  const pushKey = (t: string[], w: boolean) => JSON.stringify({ t, w });
  const pushSynced = useRef(pushKey(topics, weekly));
  const lastVisit = useRef<number>(load('zp:lastVisit', 0));
  const mainRef = useRef<HTMLDivElement>(null);
  const [preset, setPreset] = useState<(typeof PRESETS)[number] | null>(null);
  const listScroll = useRef(0);
  const openedFromList = useRef(false);

  const projPrefetched = useRef(false);

  const loadData = async (start = false) => {
    setLoading(true);
    setError(false);
    // Na start szybka lista z pamięci CDN, a zaraz po niej świeża z API Sejmu. Czekamy na szybką najwyżej 1,5 s.
    let shown = false;
    let fresh = false;
    const quick = start
      ? fetchQuickList().then(list => { if (list.length && !fresh) { setActs(list); setLoading(false); shown = true; } }).catch(() => {})
      : Promise.resolve();
    await Promise.race([quick, new Promise(r => setTimeout(r, 1500))]);
    // Gdy lista już jest na ekranie, reszta pobiera się chwilę później i nie zabiera jej łącza
    if (shown) await new Promise(r => setTimeout(r, 1000));
    // W tle, bez czekania – gdy nikt nie odpowie, „Kalendarz” korzysta z aktów z ostatnich 30 dni.
    fetchUpcomingActs().then(setUpcoming).catch(e => console.warn('Kalendarz: brak listy', e));
    fetchParts().then(setParts).catch(e => console.warn('Kalendarz: brak części przepisów', e));
    try {
      const list = await fetchRecentLegalActs();
      fresh = true;
      setActs(prev => (JSON.stringify(prev) === JSON.stringify(list) ? prev : list));
      setLoadedAt(new Date());
      save('zp:lastVisit', Date.now());
    } catch (e) {
      console.error(e);
      await quick;
      if (!shown) setError(true);
    }
    setLoading(false);
  };
  useEffect(() => {
    loadData(true);
    // Aplikacja zostawiona w tle sama pobiera świeże dane po powrocie, jeśli minęła ponad godzina
    let last = Date.now();
    const onReturn = () => {
      if (document.hidden || Date.now() - last < 3600_000) return;
      last = Date.now();
      loadData(true);
      setProjState(st => (st === 'done' ? 'idle' : st));
      projPrefetched.current = false;
    };
    document.addEventListener('visibilitychange', onReturn);
    return () => document.removeEventListener('visibilitychange', onReturn);
  }, []);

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
      const next = push === 'on' ? await disablePush() : await enablePush(topicsNow.current, weekly);
      if (next === 'on') { pushSynced.current = pushKey(topicsNow.current, weekly); showWelcome(topicsNow.current); }
      setPush(next);
      if (next === 'denied') setNotice({ text: 'Powiadomienia są zablokowane w ustawieniach przeglądarki. Zezwól na nie tej stronie i spróbuj ponownie.' });
    } catch (e) {
      console.error(e);
      setPushError(true);
      setNotice({ text: 'Nie udało się zmienić powiadomień. Spróbuj ponownie za chwilę.' });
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
  useEffect(() => {
    if (loading || projPrefetched.current || projState !== 'idle') return;
    const run = () => {
      projPrefetched.current = true;
      loadLearn().catch(() => {});
      setProjState(s => (s === 'idle' ? 'loading' : s));
      fetchProjects()
        .then(data => { setProjects(data.projects); setProjUpdated(data.updated); setProjState('done'); })
        .catch(() => setProjState(s => (s === 'loading' ? 'idle' : s)));
    };
    // Safari nie ma requestIdleCallback
    const idle = 'requestIdleCallback' in window;
    const id = idle ? requestIdleCallback(run, { timeout: 3000 }) : setTimeout(run, 1500);
    return () => (idle ? cancelIdleCallback(id) : clearTimeout(id));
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
    // Przewijamy tylko po zmianie adresu. Doładowanie danych nie może cofać listy, którą ktoś już czyta
    const sync = async (moved = false) => {
      const act = window.location.hash.match(ELI_HASH)?.[1] ?? null;
      // Doładowanie list nie otwiera ponownie aktu, który ktoś już czyta
      if (act && act === openedAct.current) return;
      openedAct.current = null;
      setLearn(window.location.hash === LEARN_HASH);
      if (window.location.hash === LEARN_HASH) {
        setSelected(null);
        setSelectedProject(null);
        if (moved) mainRef.current?.scrollTo(0, 0);
        return;
      }
      if (window.location.hash === WATCH_HASH || window.location.hash === PROJECTS_HASH) {
        setSelected(null);
        setSelectedProject(null);
        setTab(window.location.hash === WATCH_HASH ? 'watch' : 'projects');
        window.history.replaceState(null, '', window.location.pathname + window.location.search);
        return;
      }
      const chosenPreset = window.location.hash.match(PRESET_HASH)?.[1];
      if (chosenPreset) {
        window.history.replaceState(null, '', window.location.pathname + window.location.search);
        setSelected(null);
        setSelectedProject(null);
        setTab('watch');
        setPreset(PRESETS.find(p => p.id === chosenPreset) ?? null);
        return;
      }
      const followed = window.location.hash.match(FOLLOW_HASH)?.[1];
      if (followed) {
        window.history.replaceState(null, '', window.location.pathname + window.location.search);
        setSelected(null);
        setSelectedProject(null);
        setTab('watch');
        try { follow(decodeURIComponent(followed).slice(0, 80)); } catch { /* uszkodzony adres */ }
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
        if (moved) mainRef.current?.scrollTo(0, 0);
        return;
      }
      setSelectedProject(null);
      if (!act) {
        setSelected(null);
        if (moved) requestAnimationFrame(() => mainRef.current?.scrollTo(0, listScroll.current));
        return;
      }
      let found = [...acts, ...upcoming, ...(archive?.acts ?? [])].find(a => a.id === act);
      if (!found) {
        if (loading) return;
        const here = window.location.hash;
        try { found = await fetchActByEli(act); } catch { /* komunikat niżej */ }
        if (window.location.hash !== here || openedAct.current === act) return;
        if (!found) {
          setSelected(null);
          const [, y, pos] = act.split('/');
          setMissingAct(`Dz.U. ${y} poz. ${pos}`);
          window.history.replaceState(null, '', window.location.pathname + window.location.search);
          return;
        }
      }
      openedAct.current = act;
      setSelected(found);
      mainRef.current?.scrollTo(0, 0);
    };
    sync();
    // Komunikat o nieistniejącym akcie znika dopiero przy zmianie adresu, a nie przy doładowaniu danych
    const onHash = () => { setMissingAct(null); sync(true); };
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
  /** Menu: zakładka albo egzamin. Otwarte szczegóły się zamykają, a lista zaczyna się od góry. */
  const go = (id: Tab | 'learn') => {
    openedFromList.current = false;
    listScroll.current = 0;
    if (id === 'learn') { window.location.hash = '/nauka'; return; }
    setTab(id);
    if (window.location.hash) window.location.hash = '';
    else mainRef.current?.scrollTo(0, 0);
  };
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

  const updateTopics = (next: string[]) => { topicsNow.current = next; setTopics(next); save('zp:topics', next); };
  /** Zmiana tematów z potwierdzeniem na dole ekranu; „Cofnij” przywraca poprzednią listę. */
  const changeTopics = (next: string[], text: string, offerPush = false) => {
    const before = topicsNow.current;
    updateTopics(next);
    setNotice({ text, undo: before, offerPush });
  };
  const named = (t: string) => `${lawIdOf(t) ? '' : 'temat '}„${topicLabel(t)}”`;
  const follow = (topic: string) => {
    const t = topic.trim().toLowerCase();
    const now = topicsNow.current;
    if (t.length < 2) return;
    if (now.includes(t)) setNotice({ text: `Już obserwujesz ${named(t)}.` });
    else changeTopics([...now, t], `Obserwujesz ${named(t)}.`, true);
  };
  const unfollow = (topic: string) => changeTopics(topicsNow.current.filter(x => x !== topic), `Nie obserwujesz już: „${topicLabel(topic)}”.`);
  const toggleTopic = (topic: string, quiet = false) => {
    const t = topic.toLowerCase();
    const on = topicsNow.current.includes(t);
    if (quiet) updateTopics(on ? topicsNow.current.filter(x => x !== t) : [...topicsNow.current, t]);
    else if (on) unfollow(t);
    else follow(t);
  };
  // Wspólne filtry: kategoria, wyszukiwarka, kliknięty tag/organ
  const narrow = (list: LegalAct[]) => list
    .filter(a => filter === 'all' || a.category === filter)
    .filter(a => matches(a, search, queryTerms(search)))
    .filter(a => !refine || (refine.kind === 'tag' ? a.tags.includes(refine.value) : a.issuingBody === refine.value));
  const base = useMemo(() => narrow(acts), [acts, filter, search, refine]);

  // Szukanie w całym Dzienniku Ustaw: od 3 znaków, znany skrót (kp, ksh) albo sygnatura
  const query = search.trim();
  const archiveEligible = tab === 'latest' && !refine && query !== '' &&
    (query.length >= 3 || queryTerms(query)[0] !== query.toLowerCase() || !!parseSignature(query));
  const askedLaw = useMemo(() => (archiveEligible && (filter === 'all' || filter === 'ustawa') ? lawForQuery(query) : undefined), [archiveEligible, filter, query]);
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
  const noPolishLetters = /[a-z]{3}/i.test(query) && !/[ąćęłńóśźż]/i.test(query) && !everydayTerms(query) && searchTerms(query)[0] === query.toLowerCase().replace(/\s+/g, ' ');
  // Czy na liście z 30 dni są trafienia tylko dzięki pominięciu ogonków (wpisano „sprawiedliwosci”)
  const typedWithoutDiacritics = useMemo(() => {
    if (!noPolishLetters) return false;
    const q = query.toLowerCase().replace(/\s+/g, ' ');
    return base.some(a => !`${a.title} ${a.issuingBody} ${a.tags.join(' ')}`.toLowerCase().includes(q));
  }, [base, query, noPolishLetters]);
  const archivePending = archiveEligible && (!archive || archive.q !== query || archive.state === 'loading');

  // Kalendarz: akty z ostatnich 30 dni i wszystkie ogłoszone wcześniej, które jeszcze czekają. Ustawy są na początku dnia
  const soon = useMemo(() => {
    const ids = new Set(acts.map(a => a.id));
    return narrow([...acts, ...upcoming.filter(a => !ids.has(a.id)), ...parts])
      .filter(a => a.effectiveDate && daysFromToday(a.effectiveDate) >= 0)
      .sort((a, b) => a.effectiveDate!.localeCompare(b.effectiveDate!) || Number(b.category === 'ustawa') - Number(a.category === 'ustawa') || Number(!!a.part) - Number(!!b.part) || b.year - a.year || b.position - a.position);
  }, [acts, upcoming, parts, filter, search, refine]);

  const topicCounts = useMemo(() => Object.fromEntries(topics.map(t => [t, acts.filter(a => fitsTopic(a, t)).length])), [acts, topics]);
  const watched = useMemo(() => base.filter(a => topics.some(t => fitsTopic(a, t))), [base, topics]);
  const watchedNew = useMemo(() => acts.filter(a => topics.some(t => fitsTopic(a, t)) &&
    (lastVisit.current ? new Date(a.publicationDate).getTime() > lastVisit.current - 86400000 : a.isNew)).length, [acts, topics]);

  const projSearched = useMemo(() => projects.filter(p => matchesProject(p, search)), [projects, search]);
  const projShown = useMemo(() => projSearched.filter(p => phase === 'all' || p.phase === phase)
    .sort((a, b) => (b.lastDate ?? '').localeCompare(a.lastDate ?? '')), [projSearched, phase]);
  const phaseFilters = [
    { id: 'all' as const, label: 'Wszystkie', count: projSearched.length },
    ...PHASE_ORDER.filter(ph => projects.some(p => p.phase === ph))
      .map(ph => ({ id: ph, label: PHASE_META[ph].filter, count: projSearched.filter(p => p.phase === ph).length })),
  ];
  const undo = notice?.undo;
  const shown = useMemo<Notice | null>(() => notice && {
    text: notice.text,
    action: notice.offerPush && push === 'off' ? { label: 'Włącz powiadomienia', onClick: togglePush }
      : undo && { label: 'Cofnij', onClick: () => updateTopics(undo) },
  }, [notice, push]);
  const isDetail = !!(selected || selectedProject);
  const clearFilters = () => { setSearch(''); setRefine(null); setFilter('all'); };

  // Na telefonie menu jest dolnym paskiem z ikonami i krótszymi nazwami
  // To samo menu mają publiczne strony (api/_lib.js); „Ustawy” to jedna z nich
  const menu: { id: Tab | 'learn' | 'laws'; label: string; short: string; icon?: LucideIcon; dot?: boolean; href?: string }[] = [
    { id: 'latest', label: 'Nowe akty', short: 'Nowe', icon: FileText },
    { id: 'soon', label: 'Kalendarz', short: 'Kalendarz', icon: CalendarDays },
    { id: 'laws', label: 'Ustawy', short: 'Ustawy', icon: BookOpen, href: '/ustawy' },
    { id: 'watch', label: 'Tematy', short: 'Tematy', icon: Bell, dot: watchedNew > 0 },
    { id: 'projects', label: 'Projekty', short: 'Projekty', icon: Landmark },
    { id: 'learn', label: 'Egzamin', short: 'Egzamin' }, // bez ikony, czyli bez miejsca na dolnym pasku; na telefonie wejście jest w „Ustawach”
  ];
  // Akt otwarty z linku w zakładce „Projekty” należy do aktów, nie do projektów
  const current = learn ? 'learn' : selected && tab === 'projects' ? 'latest' : tab;
  // W szczegółach i w trakcie testu telefon pokazuje tylko treść z paskiem „Wróć” albo „Zakończ”
  const bare = isDetail || quiz ? 'max-lg:hidden' : '';
  const view = { search, onOpen: openAct };
  const searchLabel = current === 'projects' ? 'Tytuł albo numer druku' : 'Tytuł, temat albo numer';
  const dot = <span className="size-2 rounded-full bg-red"><span className="sr-only"> – nowe akty</span></span>;

  return (
    <>
    <div ref={mainRef} className={`h-full overflow-y-auto overflow-x-hidden overscroll-none ${quiz ? '' : 'nad-paskiem'}`}>
      <header className={`${bare} naglowek`}>
        <div className="wrap flex items-center gap-3 py-2 lg:min-h-[64px] lg:gap-10">
          <a href="https://zmiennikprawny.pl" className="flex shrink-0 items-center gap-3 text-[19px] font-semibold tracking-[-.015em] lg:text-xl">
            <img src={logo} alt="" className="size-11 lg:size-10" /><span className={learn ? 'py-2.5' : 'sr-only lg:not-sr-only'}>ZmiennikPrawny</span>
          </a>
          <nav aria-label="Menu" className="hidden gap-7 text-[15px] lg:flex">
            {menu.map(m => {
              const look = `flex min-h-[44px] items-center gap-1.5 whitespace-nowrap border-b-2 hover:text-green ${current === m.id ? 'border-green font-semibold' : 'border-transparent'}`;
              return m.href ? <a key={m.id} href={m.href} className={look}>{m.label}</a>
                : <button key={m.id} type="button" onClick={() => go(m.id as Tab | 'learn')} aria-current={current === m.id ? 'page' : undefined} className={look}>{m.label}{m.dot && dot}</button>;
            })}
          </nav>
          {!learn && (
            <form role="search" className="relative min-w-0 flex-1 lg:ml-auto lg:max-w-[340px]" onSubmit={e => { e.preventDefault(); (document.activeElement as HTMLElement | null)?.blur(); }}>
              <Search size={20} aria-hidden className="pointer-events-none absolute left-3.5 top-[13px] text-muted" />
              <input type="search" enterKeyHint="search" value={search} aria-label={searchLabel} placeholder={searchLabel}
                onChange={e => { setSearch(e.target.value); if (isDetail) go(current); else mainRef.current?.scrollTo(0, 0); }} className="field w-full !pl-[42px] !pr-11" />
              {search && <button type="button" onClick={() => setSearch('')} aria-label="Wyczyść wyszukiwanie" className="absolute right-0 top-0 grid size-12 place-items-center text-muted hover:text-ink"><X size={20} aria-hidden /></button>}
            </form>
          )}
        </div>
      </header>

      <main className={learn ? '' : `wrap pb-14 lg:pb-20 ${isDetail ? 'lg:pt-6' : 'pt-3 lg:pt-14'}`}>
        {learn ? <Suspense fallback={<div className="wrap py-6"><ListSkeleton /></div>}><Learn onQuiz={setQuiz} /></Suspense> : selected ? (
          <ActDetail act={selected} recent={acts} search={search} topics={topics} push={push} pushBusy={pushBusy} pushError={pushError} onPush={togglePush} onBack={closeAct} onToggleTopic={toggleTopic}
            onTag={t => applyRefine('tag', t)} onBody={b => applyRefine('body', b)} />
        ) : selectedProject ? (
          <ProjectDetail project={selectedProject} search={search} onBack={closeAct} />
        ) : (
          <>
            <div className="mb-3 flex min-h-[44px] items-center justify-between gap-x-4 gap-y-3 min-[500px]:mb-6 min-[500px]:flex-wrap lg:mb-10 lg:gap-x-8">
              <h1 className="h1 shrink-0 max-w-full">{tab === 'latest' && query ? 'Wyniki' : HEADINGS[tab][0]}{HEADINGS[tab][1] && <span className="max-lg:hidden"> {HEADINGS[tab][1]}</span>}</h1>
              {tab === 'projects' ? <Filters label="Etap prac" items={phaseFilters} value={phase} onChange={setPhase} />
                : tab !== 'watch' && <Filters label="Rodzaj aktu" items={FILTERS} value={filter} onChange={setFilter} />}
            </div>

            {refine && tab !== 'projects' && (
              <p className="mb-6">{refine.kind === 'tag' ? 'Temat' : 'Organ'}: <b>{refine.value}</b>. <button type="button" onClick={() => setRefine(null)} className="link">Pokaż wszystkie</button></p>
            )}
            {missingAct && (
              <p role="alert" className="mb-6 rounded-[10px] bg-[#fbeceb] px-5 py-4">
                Nie udało się otworzyć aktu {missingAct}. Sprawdź numer pozycji albo wpisz sygnaturę w wyszukiwarkę. <button type="button" onClick={() => setMissingAct(null)} className="link">Zamknij</button>
              </p>
            )}

            {tab === 'watch' && (
              <TopicsPanel topics={topics} counts={topicCounts}
                onAdd={follow} onAddMany={(label, ts) => changeTopics([...topics, ...ts.filter(t => !topics.includes(t))], `Dodano zestaw „${label}”.`, true)}
                onRemove={unfollow}
                push={push} pushBusy={pushBusy} pushError={pushError} onPushToggle={togglePush}
                weekly={weekly} onWeeklyToggle={toggleWeekly} />
            )}

            {tab === 'projects' ? (
              projState === 'error' ? (
                <Message title="Nie udało się pobrać projektów ustaw" text="Sprawdź połączenie z internetem i spróbuj ponownie." action={{ label: 'Spróbuj ponownie', onClick: loadProjects }} />
              ) : projState !== 'done' ? <ListSkeleton /> : (
                <>
                  {phase !== 'all' && <p className="mb-5 text-muted">{PHASE_META[phase].hint}.</p>}
                  <ProjectList projects={projShown} search={search} onOpen={openProject}
                    empty={{ title: 'Brak pasujących projektów', text: 'Lista obejmuje projekty z ruchem w ostatnich 120 dniach. Spróbuj zmienić etap lub frazę.', action: query || phase !== 'all' ? { label: 'Wyczyść filtry', onClick: () => { setSearch(''); setPhase('all'); } } : undefined }} />
                  <p className="small mt-6">
                    Projekty, nad którymi trwały prace w ostatnich 120 dniach.{projUpdated && ` Aktualizacja: ${new Date(projUpdated).toLocaleString('pl-PL', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' })}.`}
                  </p>
                </>
              )
            ) : loading ? <ListSkeleton /> : error ? (
              <Message title="Nie udało się pobrać aktów" text="Sprawdź połączenie z internetem i spróbuj ponownie." action={{ label: 'Spróbuj ponownie', onClick: () => loadData() }} />
            ) : tab === 'latest' ? (
              !archiveEligible ? (
                <ActList {...view} acts={base} groupBy="published" foldTexts={filter === 'all' && !query && !refine}
                  empty={{ title: 'Brak wyników', text: 'Spróbuj zmienić filtry lub wyszukiwaną frazę.', action: query || refine || filter !== 'all' ? { label: 'Wyczyść filtry', onClick: clearFilters } : undefined }} />
              ) : (
                <>
                  {everydayTerms(query) && !askedLaw && <p className="mb-6">Pokazuję akty, które dotyczą hasła „{query}”.</p>}
                  {askedLaw && <LawCard law={askedLaw} topics={topics} onToggleTopic={toggleTopic} />}
                  <ActList {...view} acts={base} groupBy="published" />
                  {archivePending ? (
                    <>
                      <p className="mb-3">{base.length === 0 && 'W ostatnich 30 dniach nic nie pasuje. '}Szukam w całym Dzienniku Ustaw…</p>
                      {base.length === 0 && <ListSkeleton />}
                    </>
                  ) : archive?.state === 'error' ? (
                    <p>Nie udało się przeszukać starszych aktów. <button type="button" onClick={() => setArchiveRetry(n => n + 1)} className="link">Spróbuj ponownie</button></p>
                  ) : archiveShown.length > 0 ? (
                    <>
                      <ActList {...view} acts={archiveShown} groupBy="none" heading="W całym Dzienniku Ustaw" />
                      {archive && archive.total > archive.acts.length && (
                        <p className="small -mt-4">Pokazuję {archive.acts.length} najnowszych z {archive.total}. Dopisz więcej słów z tytułu albo wpisz sygnaturę, np. „2024 poz. 1061”.</p>
                      )}
                    </>
                  ) : base.length === 0 ? !askedLaw && (
                    <Message title="Brak wyników"
                      text={parseSignature(query) ? 'Nie ma aktu o takiej sygnaturze w Dzienniku Ustaw.'
                        : `Żaden akt nie ma tej frazy w tytule. Spróbuj słowa z nazwy ustawy${noPolishLetters ? ' i wpisz je z polskimi znakami (np. „świadczenia”)' : ''}.`}
                      action={{ label: 'Wyczyść wyszukiwanie', onClick: () => setSearch('') }} />
                  ) : typedWithoutDiacritics && archive?.acts.length === 0 && (
                    <p>Starsze akty wyszukuję dokładnie tak, jak wpisujesz. Wpisz frazę z polskimi znakami, a znajdę też starsze.</p>
                  )}
                </>
              )
            ) : tab === 'soon' ? (
              <>
                {soon.length > 0 && <DayChart acts={soon} days={CHART_DAYS} />}
                <ActList {...view} acts={soon} groupBy="effective" foldLong={!query && !refine}
                  empty={query || refine || filter !== 'all'
                    ? { title: 'Żaden nadchodzący akt nie pasuje', text: query ? 'Możesz poszukać tej frazy w całym Dzienniku Ustaw.' : 'Spróbuj zmienić filtry.', action: query ? { label: 'Szukaj wszędzie', onClick: () => setTab('latest') } : { label: 'Wyczyść filtry', onClick: clearFilters } }
                    : { title: 'Żaden akt nie czeka na wejście w życie', text: 'Gdy pojawi się taki akt, zobaczysz go tutaj.' }} />
                {parts.length > 0 && soon.length > 0 && <p className="small mb-2">Dopisek „tylko” znaczy, że tego dnia zaczynają obowiązywać wymienione przepisy, a nie cały akt.</p>}
                {soon.length > 0 && <p>Te daty możesz mieć w swoim kalendarzu. <a href="/kalendarz" className="link">Dodaj kalendarz</a> do Google, Apple albo Outlooka.</p>}
              </>
            ) : topics.length > 0 && (
              <ActList {...view} acts={watched} groupBy="published"
                empty={{ title: 'Brak pasujących aktów', text: 'W ostatnich 30 dniach nie pojawiło się nic na obserwowane tematy.' }} />
            )}
          </>
        )}
      </main>

      {!quiz && !learn && !isDetail && tab === 'latest' && acts.some(a => a.note) && <p className="small wrap -mt-6 pb-10">Zdania przy ustawach przygotowało AI na podstawie tekstu aktu.</p>}
      {!quiz && (
        <footer className="small bg-soft">
          <div className="wrap flex flex-wrap justify-between gap-x-16 gap-y-8 py-12">
            <div className="max-w-[520px]">
              <p><b className="text-ink">ZmiennikPrawny</b> to niezależny serwis, niezwiązany z Sejmem ani rządem. Dane o aktach pochodzą z API Sejmu{loadedAt && `, ostatnio pobrane ${whenLoaded(loadedAt)}`}.</p>
              <p className="mt-2">Informacje nie są poradą prawną. Moc prawną ma wyłącznie tekst ogłoszony w Dzienniku Ustaw.</p>
            </div>
            <div className="flex flex-wrap gap-x-[clamp(20px,8vw,64px)] [&_a]:inline-block [&_a]:py-1 [&_a:hover]:text-ink [&_a:hover]:underline">
              <ul>
                <li><a href="https://zmiennikprawny.pl/jak-powstal">Jak powstał</a></li>
                <li><a href="/vacatio-legis">Vacatio legis</a></li>
                <li><a href="/dla-stron">Widżet i RSS</a></li>
                <li><a href="https://github.com/piowerb/ZmiennikPrawny" target="_blank" rel="noopener noreferrer">GitHub</a></li>
              </ul>
              <ul>
                <li><a href={`mailto:${MAIL}`}>{MAIL}</a></li>
                <li><a href="https://zmiennikprawny.pl/prywatnosc">Prywatność</a></li>
                <li><a href="https://zmiennikprawny.pl/regulamin">Regulamin</a></li>
                <li><a href="https://www.linkedin.com/company/zmiennikprawny-pl/" target="_blank" rel="noopener noreferrer">LinkedIn</a></li>
              </ul>
            </div>
          </div>
        </footer>
      )}
    </div>

    {preset && <WatchDialog intro={`Jako ${preset.label} możesz śledzić nowe akty dotyczące:`} nameOf={t => PRESET_NAMES[t] ?? t} options={preset.topics} recent={acts} topics={topics} push={push} pushBusy={pushBusy} pushError={pushError} onToggle={t => toggleTopic(t, true)} onPush={togglePush} onClose={() => setPreset(null)} />}
    {!quiz && (
      <nav aria-label="Menu" className="pasek">
        {menu.map(m => {
          if (!m.icon) return null;
          const inside = <><span className="relative"><m.icon size={24} strokeWidth={current === m.id ? 2.1 : 1.7} aria-hidden />{m.dot && <span className="absolute -right-0.5 -top-0.5 flex">{dot}</span>}</span>{m.short}</>;
          return m.href ? <a key={m.id} href={m.href}>{inside}</a>
            : <button key={m.id} type="button" onClick={() => go(m.id as Tab | 'learn')} aria-current={current === m.id ? 'page' : undefined}>{inside}</button>;
        })}
      </nav>
    )}
    <Toast notice={shown} onClose={() => setNotice(null)} />
    </>
  );
}
