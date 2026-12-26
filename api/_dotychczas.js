// Dotychczasowe brzmienie przepisów, które akt zmienia: /stare/DU/2026/1541 (czyta to tylko worker/zp-ai-worker.js).
// Ustawa zmieniająca mówi „uchyla się pkt 6a”, więc bez starego tekstu AI nie wie, że znika ulga na internet.

import { fetchAct, send, todayPl } from './_lib.js';
import { compare, plain, readPdf } from './_brzmienie.js';
import { plainText, readAmendment } from './_nowela.js';
import { remember } from './_pamiec.js';

const SEJM = 'https://api.sejm.gov.pl/eli/acts';
const VERSION = 1;         // zmień, gdy zmieni się sposób odczytu
const MAX_LAWS = 6;
const MAX_CHARS = 14000;   // tyle jeszcze mieści się w darmowym limicie modelu razem z tekstem aktu
const REPEALED = 700, CHANGED = 420, INTRO = 220;

const cut = (s, n) => (s.length > n ? `${s.slice(0, n).replace(/\s+\S*$/, '')}…` : s);
const nameOf = a => a.title.replace(/^(Ustawa|Rozporządzenie .*?) z dnia \d{1,2} \S+ \d{4} r\.\s*/, '$1 ').replace(/^Ustawa - /, 'Ustawa – ').replace(/\.$/, '');
const SUP = '⁰¹²³⁴⁵⁶⁷⁸⁹';
const raised = s => s.replace(/\^(\d+)/g, (_, n) => [...n].map(d => SUP[d]).join(''));

const bare = s => plain(s).toLowerCase().replace(/[^\p{L}\d]+/gu, '');
/** Nowe brzmienia przytoczone w akcie: „otrzymuje brzmienie: „…””, „zastępuje się wyrazami „…””. @param {string} act */
export const newWordings = act => [...act.matchAll(/(?:brzmieni[eu]|wyraz(?:ami|em|y)):?\s*„([^”]+)”/g)].map(m => bare(m[1]));

/** Zmieniane miejsca jednej ustawy: przepis, jego stare brzmienie i początek wyliczenia, do którego należy.
 *  Gdy ustawa już obowiązuje, tekst jednolity bywa po zmianie. Takie miejsce pomijamy, bo AI uznałoby, że nic się nie zmieniło. */
export function lines(found, law, wordings = []) {
  const already = t => wordings.some(w => w.length >= 40 && bare(t).includes(w));
  const applied = c => c.after && (bare(c.before) === bare(c.after) || (already(c.before) && bare(c.after).length >= bare(c.before).length));
  const out = [], intros = new Set(), arts = new Map(), whole = new Set(found.map(c => `${c.art}|${c.path}`));
  for (const c of found) {
    if (!c.art) continue;
    if (c.literal) {   // polecenia nie udało się wykonać, ale wiadomo, którego przepisu dotyczy
      const old = law.filter(p => p.art === c.art && (!c.path || p.path === c.path || p.path.startsWith(`${c.path} `))).map(p => p.t).join(' ');
      if (old && !already(old)) out.push({ key: `${c.art}|${c.path}`, text: `art. ${c.art} ${c.path}: ${cut(old, CHANGED)}` });
      continue;
    }
    if (!c.before || applied(c)) continue;
    const gone = !c.after, unit = c.path.match(/^(?:§|ust\.) \S+/)?.[0] || '';
    // Uchylony cały artykuł to jeden wpis, a nie osobny dla każdego ustępu
    if (gone && found.every(x => x.art !== c.art || !x.after)) {
      const kept = arts.get(c.art);
      if (kept) { kept.text = cut(`${kept.text} ${c.before}`, REPEALED); continue; }
      const entry = { key: c.art, text: `art. ${c.art} (uchylane): ${cut(c.before, REPEALED)}` };
      arts.set(c.art, entry);
      if (/pkt|lit\./.test(c.path)) addIntro(c.art, unit);
      out.push(entry);
      continue;
    }
    if (/pkt|lit\./.test(c.path)) addIntro(c.art, unit);
    out.push({ key: `${c.art}|${c.path}`, text: `art. ${c.art} ${c.path}${gone ? ' (uchylane)' : ''}: ${cut(c.before, gone ? REPEALED : CHANGED)}` });
  }
  return [...new Map(out.map(x => [x.key, x])).values()].map(x => raised(x.text).replace(/ {2,}/g, ' ').replace(/ (?=:)/, ''));

  function addIntro(art, unit) {
    const key = `${art}|${unit}`, p = law.find(x => x.art === art && x.path === unit);
    if (!p || intros.has(key) || whole.has(key)) return;
    intros.add(key);
    out.push({ key: `${key}|wstęp`, text: `art. ${art} ${unit} (początek): ${cut(p.t, INTRO)}` });
  }
}

/** Ustawa bez tekstu ujednoliconego to zwykle sama ustawa zmieniająca. Wystarczą początki artykułów, na które powołuje się akt. */
function cited(act, target) {
  const wanted = new Set([...plain(act).matchAll(/art\. (\d+(?:\^\d+)?[a-z]+)/g)].map(m => m[1]));
  return plain(target).split('\n').flatMap((l, i, all) => {
    const m = /^„?Art\. ?(\S+?)\. /.exec(l);
    return m && wanted.has(m[1]) ? [`art. ${raised(m[1])}: ${cut([l, ...all.slice(i + 1, i + 6)].join(' ').replace(/^„/, ''), REPEALED)}`] : [];
  });
}

/** @param {string} eli np. „DU/2026/1541” @returns {Promise<{text:string, full:boolean}>} full: false, gdy części tekstów nie dało się pobrać */
export async function previousText(eli) {
  let full = true;
  const [, year, pos] = eli.split('/').map(Number);
  const act = await fetchAct(year, pos);
  if (!act?.title) return { text: '', full: false };
  const ids = (act.references?.['Akty zmienione'] || []).map(r => /^DU\/(\d{4})\/(\d{1,5})$/.exec(r?.id || '')).filter(Boolean).slice(0, MAX_LAWS);
  if (!ids.length) return { text: '', full };
  const pages = await readPdf(`${SEJM}/${eli}/text.pdf`), today = todayPl(), wordings = newWordings(plainText(pages));
  const parts = await Promise.all(ids.map(async ([, y, p]) => {
    try {
      const target = await fetchAct(Number(y), Number(p));
      const file = (target.texts || []).find(t => t.type === 'U')?.fileName;
      if (!file) {
        const old = cited(plainText(pages), plainText(await readPdf(`${SEJM}/DU/${y}/${p}/text.pdf`)));
        return old.length ? `${nameOf(target)}:\n${old.slice(0, 8).join('\n')}` : '';
      }
      const law = compare(await readPdf(`${SEJM}/DU/${y}/${p}/text/U/${file}`), today).text;
      const old = lines(readAmendment(pages, target, law, act.entryIntoForce) || [], law, wordings);
      return old.length ? `${nameOf(target)}:\n${old.join('\n')}` : '';
    } catch (e) { console.error('dotychczas', eli, `${y}/${p}`, e?.message); full = false; return ''; }
  }));
  // Każda ustawa dostaje sprawiedliwą część miejsca, żeby pierwsza nie wypchnęła pozostałych
  const laws = parts.filter(Boolean);
  let left = MAX_CHARS;
  const text = laws.sort((a, b) => a.length - b.length).map((t, i) => { const s = t.length > left / (laws.length - i) ? t.slice(0, left / (laws.length - i)).replace(/\n[^\n]*$/, '') : t; left -= s.length; return s; }).join('\n\n');
  return { text, full };
}

export async function previousHandler(res, eli) {
  const headers = { 'X-Robots-Tag': 'noindex' };
  try {
    const { text, full } = await remember('dotychczas', `${VERSION}|${eli}`, 30 * 86400, () => previousText(eli), v => v.full);
    return send(res, 200, text, 'text/plain', full ? 86400 : 600, headers);
  }
  catch (e) {
    console.error('dotychczas', eli, e);
    return send(res, 502, '', 'text/plain', 0, headers);
  }
}
