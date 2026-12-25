// Projekty ustaw – wspólne dla /projekty, /projekt/10/3157 i mapy witryny.
// Etapy liczone tak samo jak w Workerze (worker/zp-ai-worker.js: phaseOf, slimProject),
// a nazwy etapów takie same jak w aplikacji (src/app/lib/phases.ts).

import { WORKER } from './_lib.js';

const SEJM_API = 'https://api.sejm.gov.pl/sejm';

export const PHASES = {
  signed: { label: 'Podpisana przez Prezydenta', chip: 'Podpisana', hint: 'Czeka na ogłoszenie w Dzienniku Ustaw.', cls: 'n' },
  president: { label: 'U Prezydenta', chip: 'U Prezydenta', hint: 'Prezydent ma 21 dni (przy ustawie pilnej i budżetowej 7) na podpis, weto albo skierowanie ustawy do Trybunału Konstytucyjnego.', cls: 'u' },
  senate: { label: 'W Senacie', chip: 'W Senacie', hint: 'Ustawa uchwalona przez Sejm. Senat ma 30 dni (przy pilnej 14, przy budżetowej 20), żeby ją przyjąć, wprowadzić poprawki albo odrzucić.', cls: 'o' },
  sejm: { label: 'W Sejmie', chip: 'W Sejmie', hint: 'Trwają czytania i prace w komisjach sejmowych.', cls: 'r' },
  veto: { label: 'Weto Prezydenta', chip: 'Weto', hint: 'Sejm może odrzucić weto większością 3/5 głosów w obecności co najmniej połowy posłów.', cls: 'i' },
  tribunal: { label: 'W Trybunale Konstytucyjnym', chip: 'W TK', hint: 'Prezydent skierował ustawę do Trybunału Konstytucyjnego przed podpisaniem.', cls: 'i' },
};
export const PHASE_ORDER = ['signed', 'president', 'senate', 'sejm', 'veto', 'tribunal'];

function phaseOf(stages) {
  const real = (stages || []).filter(s => s.stageType !== 'End');
  const types = real.map(s => s.stageType);
  const at = t => types.lastIndexOf(t);
  if (at('PresidentToTribunal') >= 0 && at('PresidentToTribunal') > at('PresidentSignature')) return 'tribunal';
  if (at('PresidentSignature') > at('Veto')) return 'signed';
  if (at('Veto') >= 0) return 'veto';
  if (at('ToPresident') >= 0) return 'president';
  if (real.some(s => /uchwalono/i.test(s.decision || ''))) return 'senate';
  return 'sejm';
}

const AUTHOR = /^(Rządowy|Poselski|Senacki|Obywatelski|Prezydencki|Komisyjny)\s+projekt\s+ustawy\s*/i;
const AUTHOR_PRESIDENT = /^Przedstawiony przez Prezydenta Rzeczypospolitej Polskiej projekt ustawy\s*/i;

/** Szczegóły procesu z API Sejmu → to, czego potrzebuje strona. Także dla zakończonych. */
function readProcess(d, term) {
  // Tylko etapy główne (jak w aplikacji) – podetapy są zbyt szczegółowe
  const flat = (d.stages || [])
    .filter(s => s.stageType !== 'End' && s.stageName)
    .map(s => ({ name: String(s.stageName).trim(), type: s.stageType || null, date: s.date || null, decision: s.decision ? String(s.decision).trim() : null }));
  const title = String(d.title || '').replace(/\s+/g, ' ').trim();
  const am = title.match(AUTHOR);
  const pm = !am && title.match(AUTHOR_PRESIDENT);
  const cut = am ? am[0].length : pm ? pm[0].length : 0;
  const dated = flat.filter(s => s.date);
  const last = dated[dated.length - 1] || flat[flat.length - 1] || null;
  const eli = typeof d.ELI === 'string' && /^DU\/\d{4}\/\d+$/.test(d.ELI) ? d.ELI : null;
  return {
    term: Number(d.term) || term,
    number: String(d.number),
    title: cut ? `Projekt ustawy ${title.slice(cut)}` : title,
    author: am ? am[1][0].toUpperCase() + am[1].slice(1).toLowerCase() : pm ? 'Prezydencki' : null,
    description: d.description ? String(d.description).trim().slice(0, 3000) : null,
    phase: phaseOf(d.stages),
    lastStage: last ? last.name : null,
    lastDate: last ? last.date : (d.processStartDate || null),
    started: d.processStartDate || null,
    changeDate: d.changeDate || null,
    urgent: d.urgencyStatus === 'URGENT',
    eu: !!d.UE && d.UE !== 'NO',
    rcl: typeof d.rclLink === 'string' && /^https:\/\/legislacja\.(rcl\.)?gov\.pl\//.test(d.rclLink) ? d.rclLink : null,
    eli,                                  // ustawa już ogłoszona → link do strony aktu
    closed: !!d.closureDate && !d.passed, // odrzucony, wycofany albo wygasły
    closureDate: d.closureDate || null,
    passed: !!d.passed,
    stages: flat,
  };
}

async function getJson(url, ms) {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), ms);
  try {
    const r = await fetch(url, { signal: ctrl.signal, headers: { Accept: 'application/json' } });
    if (r.status === 404) return null;
    if (!r.ok) throw new Error(`HTTP ${r.status} ${url}`);
    return await r.json();
  } finally {
    clearTimeout(t);
  }
}

/** Jeden projekt prosto z API Sejmu (działa też dla starych i zakończonych). */
export async function fetchProcess(term, number) {
  const d = await getJson(`${SEJM_API}/term${term}/processes/${encodeURIComponent(number)}`, 9000);
  if (!d || !d.number) return null;
  // Tylko projekty ustaw – inne procesy (np. uchwały) nie mają tu strony
  if (d.documentType && !/projekt ustawy/i.test(d.documentType)) return null;
  return readProcess(d, term);
}

/** Bieżąca lista projektów w toku – z Workera (ta sama, co zakładka „Projekty” w aplikacji). */
export async function fetchProjectList() {
  const d = await getJson(`${WORKER}/projects`, 12000);
  return Array.isArray(d?.projects) ? d : { updated: null, projects: [] };
}

export const projectPath = p => `/projekt/${p.term || 10}/${p.number}`;
export const sejmUrl = p => `https://www.sejm.gov.pl/Sejm${p.term || 10}.nsf/PrzebiegProc.xsp?nr=${encodeURIComponent(p.number)}`;
export const appProjectUrl = p => `https://app.zmiennikprawny.pl/#/projekt/${p.term || 10}/${p.number}`;

/** Pierwsze zdanie opisu Kancelarii Sejmu – odróżnia projekty o identycznych tytułach. */
export function firstSentence(text, max = 170) {
  if (!text) return '';
  const t = String(text).replace(/\s+/g, ' ').trim();
  const m = t.match(/^(.{40,}?[.;])\s/);
  const s = m ? m[1] : t;
  return s.length > max ? `${s.slice(0, max - 1).replace(/\s+\S*$/, '')}…` : s;
}
