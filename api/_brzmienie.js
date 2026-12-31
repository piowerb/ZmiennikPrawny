import { fetchRetry } from './_lib.js';

// Porównanie „jest / będzie” z tekstu ujednoliconego Kancelarii Sejmu.
// W tym PDF-ie zmiany ogłoszone, ale jeszcze nieobowiązujące, są zaznaczone tak: [dotychczasowe brzmienie] <nowe brzmienie>,
// a na prawym marginesie stoi, czego dotyczy zmiana, od którego dnia działa i z którego aktu pochodzi.

const MARGIN = 470;                       // na prawo od tej linii są tylko dopiski
const SUP = { 0: '⁰', 1: '¹', 2: '²', 3: '³', 4: '⁴', 5: '⁵', 6: '⁶', 7: '⁷', 8: '⁸', 9: '⁹' };
const sup = s => s.replace(/\d/g, d => SUP[d]);
export const plain = s => s.replace(/[⁰¹²³⁴⁵⁶⁷⁸⁹]+/g, m => '^' + [...m].map(c => '⁰¹²³⁴⁵⁶⁷⁸⁹'.indexOf(c)).join(''));

export const mode = list => {
  const n = new Map();
  for (const x of list) n.set(x.h, (n.get(x.h) || 0) + x.s.length);
  return [...n].sort((a, b) => b[1] - a[1])[0]?.[0] || 0;
};

/** Kawałki tekstu z jednej strony → wiersze od góry; indeksy górne trafiają do swojego wiersza jako ¹²³. */
export function linesOf(items, size) {
  const rows = [];
  for (const x of items.filter(i => i.h >= size * .9 && i.h <= size * 1.4)) {
    const row = rows.find(r => Math.abs(r.y - x.y) < size * .3);
    if (row) row.items.push(x); else rows.push({ y: x.y, items: [x] });
  }
  const small = items.filter(i => i.h < size * .9).sort((a, b) => b.y - a.y || a.x - b.x);
  for (const [n, x] of small.entries()) {
    const t = x.s.trim(), next = small[n + 1];
    const near = () => rows.find(r => x.y - r.y > -size * .2 && x.y - r.y < size * .7 && r.items.some(i => Math.abs(i.x + i.w - x.x) < size * .5));
    if (/^\d+$/.test(t) && next && next.y === x.y && next.x - x.x - x.w < 1 && next.s.trim().startsWith(')')) { const r = near(); if (r) (r.refs ??= []).push(t); continue; }
    if (/^\d+\)$/.test(t)) { const r = near(); if (r) (r.refs ??= []).push(t.slice(0, -1)); continue; }
    if (!/^\[?\d+[a-z]?\]?$/.test(t)) continue;   // dłuższy mały tekst to przypis, a „1)” to odnośnik do przypisu
    const row = near();
    if (row) row.items.push({ ...x, s: sup(t.replace(/[[\]]/g, '')), glue: true });
  }
  return rows.sort((a, b) => b.y - a.y).map(r => {
    const list = r.items.sort((a, b) => a.x - b.x);
    let text = '', end = null, gap = false;
    for (const i of list) {
      if (end !== null && !i.glue && (i.x - end > size * .1 || gap) && !/\s$/.test(text) && !/^\s/.test(i.s)) text += ' ';
      text += i.s;
      end = i.x + i.w;
      gap = !!i.sp;
    }
    // Część kodeksów zapisuje indeks górny w nawiasie: „art. 98[1]”, „§ 1[2]”
    text = text.replace(/\s+/g, ' ').replace(/(\d[a-z]?) ?\[(\d{1,2}[a-z]?)\](?!\s*<)/g, (_, a, b) => a + sup(b));
    return { x: list[0].x, y: r.y, text: text.trim(), refs: r.refs };
  }).filter(l => l.text);
}

/** Przypisy: numer → treść (numery nie powtarzają się w całej ustawie). */
function footnotesOf(pages) {
  const out = new Map();
  let last = null;
  for (const items of pages) {
    const rows = [];
    for (const i of items.filter(i => i.x < MARGIN && i.h < 11.5 && i.y > 60 && i.y < 780).sort((a, b) => b.y - a.y || a.x - b.x)) {
      const r = rows.find(r => Math.abs(r.y - i.y) < 4.5);
      if (r) r.items.push(i); else rows.push({ y: i.y, items: [i] });
    }
    for (const r of rows) {
      const t = r.items.sort((a, b) => a.x - b.x).map(i => i.s.trim()).join(' ').replace(/\s+/g, ' ');
      const m = /^(\d{1,3}) ?\) ?(.*)/.exec(t);
      if (m && r.items[0].x < 80) { last = m[1]; out.set(last, m[2]); } else if (last && r.items[0].h >= 8.5) out.set(last, `${out.get(last)} ${t}`);
    }
  }
  return out;
}

export const KEY = String.raw`\d+(?:\^\d+)?[a-z]*`;
const NOTE = /(.+?) wejd\S{0,3}(?: ą)? w życie (?:(?:(?:z )?dn(?:\.|iem) |z )?(\d{1,2})\. ?(\d{2})\. ?(\d{4}) ?r\.(?: ?\((Dz\. ?U\.(?: |,|\d|\.|z|r|i|oraz|poz)*)\)?\.?)?|z dniem określonym w komunikacie.*?\((Dz\. ?U\. [^)]*)\)\.?)/g;

/** „Dz. U. z 2023 r. poz. 1598, z 2024 r. poz. 852 i 1222” → numery aktów */
export const actsOf = (text, year = null) => {
  return [...text.matchAll(/z (\d{4}) ?r|(\d+)(?!\d* ?r)/g)].flatMap(m => (m[1] ? ((year = Number(m[1])), []) : year ? [{ year, pos: Number(m[2]) }] : []));
};

/** Dopiski z marginesu: opis, przepisy, których dotyczą, data i akt. */
function notesOf(pages) {
  const notes = [];
  let stream = '';
  const starts = [];
  pages.forEach((items, p) => {
    const margin = items.filter(i => i.x >= MARGIN && i.y < 780);
    if (!margin.length) return;
    for (const l of linesOf(margin, mode(margin))) { starts.push({ at: stream.length, p, y: l.y }); stream += `${l.text} `; }
  });
  const text = stream;
  for (const m of text.matchAll(NOTE)) {
    const what = plain(m[1]).replace(/^.*Opracowano na podstawie.*?(?=(?:Now|Doda|Zmian|Przepis|Ozn|Ust|Art|Uchyl|Skre)\S* )/, '').trim();
    const from = m.index + m[1].length - 1;
    const line = starts.filter(s => s.at <= from).pop();
    const arts = [];
    for (const a of what.matchAll(new RegExp(String.raw`[Aa]rt\. (${KEY}(?:(?:, | i | oraz | ?[–-] ?)(?:art\. )?${KEY})*)`, 'g'))) {
      for (const part of a[1].replace(/art\. /g, '').split(/, | i | oraz /)) arts.push(part.split(/ ?[–-] ?/));
    }
    notes.push({
      what, arts, p: line.p, y: line.y,
      chapter: plain(what).match(/(?:ro[zd]{2,3}\.|rozdział\S*) (\d+[a-z]*)/i)?.[1] || null,
      date: m[4] ? `${m[4]}-${m[3]}-${m[2].padStart(2, '0')}` : null,
      acts: actsOf(m[5] || m[6] || '', Number(/z dn\. [\d.]*\.(\d{4})/.exec(m[0])?.[1]) || null),
    });
  }
  return notes;
}

export const START = new RegExp(String.raw`^([[<]?\s*)(?:Art\. ?(${KEY})\.(?= |$)|(§ ?${KEY})\.(?= )|(${KEY})\.(?= )|(${KEY})\)(?= )|([a-z]{1,2})\)(?= )|(–) )`);

/**
 * Które nawiasy naprawdę zaznaczają zmianę. Nawias bez pary (literówka w PDF-ie) działa tylko do końca akapitu,
 * a nawias we wzorze, np. „[(P – Po) – K] × 30 %”, zostaje zwykłym znakiem.
 */
function bracketsOf(lines) {
  const marks = new Map(), all = [];
  lines.forEach((l, n) => { for (let k = 0; k < l.text.length; k++) if ('[]<>'.includes(l.text[k])) all.push({ n, k, c: l.text[k] }); });
  for (let i = 0; i < all.length; i++) {
    const { n, k, c } = all[i];
    if (c !== '[' && c !== '<') continue;
    const end = c === '[' ? ']' : '>', kind = c === '[' ? '-' : '+';
    let j = i + 1;
    while (j < all.length && all[j].c !== c && all[j].c !== end) j++;
    const close = all[j]?.c === end ? all[j] : null;
    if (!close) { marks.set(`${n}:${k}`, { kind, loose: true }); continue; }
    if (c === '[' && /^\s*[×·*+/=]/.test(lines[close.n].text.slice(close.k + 1))) continue;
    marks.set(`${n}:${k}`, { kind });
    marks.set(`${close.n}:${close.k}`, { kind: '=' });
    i = j;
  }
  return marks;
}

export const COMMON = 'część wspólna';

/** Akapity tekstu ustawy z zaznaczonymi fragmentami: „=” bez zmian, „-” znika, „+” dochodzi. */
function paragraphsOf(pages) {
  const body = pages.map(items => items.filter(i => i.x < MARGIN && i.y > 65 && i.y < 780));
  const size = mode(body.flat());
  const lines = body.flatMap((items, p) => linesOf(items, size).map(l => ({ ...l, p })));
  const words = new Set(lines.flatMap(l => l.text.toLowerCase().match(/[\p{L}-]+/gu) || []));

  const marks = bracketsOf(lines);
  const out = [];
  let loose = false;
  let region = 0, kind = '=', art = null, unit = null, point = null, letter = null, cur = null, common = '', pointX = 0, letterX = 0;
  for (const [n, l] of lines.entries()) {
    const m = START.exec(plain(l.text));
    const indented = l.x > 70;
    const starts = m && (m[2] || ((m[3] || m[4]) ? indented : true));
    if (/^[[<]?\s*Załącznik(?:i)? (?:nr|do ustawy)/i.test(l.text) && art) break;   // tabel z załączników nie da się porównać słowo po słowie
    const heading = /^[[<]?\s*(?:Rozdział|D ?Z ?I ?A ?Ł|T ?Y ?T ?U ?Ł|KSIĘGA|CZĘŚĆ|Oddział|Załącznik)(?= |$)/.test(l.text);
    if (starts || heading || !cur) {
      if (loose) { kind = '='; loose = false; }
      if (heading) { unit = point = letter = null; }
      if (m?.[2]) {
        art = m[2]; unit = point = letter = null;
        const inner = new RegExp(String.raw`^[[<]?\s*Art\. ?${KEY}\.\s+[[<]?\s*(?:(§ ?${KEY})|(${KEY}))\.(?: |$)`).exec(plain(l.text));
        if (inner) unit = inner[1] || `ust. ${inner[2]}`;
      } else if (starts && (m[3] || m[4])) { unit = m[3] || `ust. ${m[4]}`; point = letter = null; }
      else if (starts && m[5]) { point = `pkt ${m[5]}`; letter = null; pointX = l.x; }
      else if (starts && m[6]) { letter = `lit. ${m[6]}`; letterX = l.x; }
      common = '';
      // Myślnik na wysokości numerów to część wspólna wyliczenia, a głębiej – zwykły tiret
      if (starts && m[7] && point && l.x < pointX + 8) { point = letter = null; common = COMMON; }
      else if (starts && m[7] && letter && l.x < letterX + 8) { letter = null; common = COMMON; }
      cur = { art, path: heading ? l.text.replace(/[[\]<>]/g, '').trim() : [unit, point, letter, common].filter(Boolean).join(' ').replace(/§ ?/, '§ '), heading, p: l.p, y: l.y, parts: [], regions: new Set(), refs: [] };
      out.push(cur);
    }
    if (l.refs) cur.refs.push(...l.refs);
    // Przeniesienie wyrazu: „hodo-/wla” sklejamy, a „badawczo-/rozwojowa” zostaje z łącznikiem
    const last = cur.parts[cur.parts.length - 1];
    let glue = ' ';
    if (last && /[\p{L}]-$/u.test(last.t) && /^[\p{Ll}]/u.test(l.text)) {
      const a = last.t.match(/([\p{L}]+)-$/u)[1].toLowerCase(), b = l.text.match(/^[\p{L}]+/u)[0].toLowerCase();
      glue = '';
      if (!words.has(`${a}-${b}`) && (words.has(a + b) || !a.endsWith('o'))) last.t = last.t.slice(0, -1);
    }
    const push = (t, k) => { if (!t) return; const e = cur.parts[cur.parts.length - 1]; if (e && e.k === k) e.t += t; else cur.parts.push({ k, t }); };
    if (cur.parts.length) push(glue, kind);
    let buf = '';
    for (let k = 0; k < l.text.length; k++) {
      const mark = marks.get(`${n}:${k}`);
      if (!mark) { buf += l.text[k]; continue; }
      push(buf, kind);
      buf = '';
      kind = mark.kind;
      loose = !!mark.loose;
      if (kind !== '=') region++;
      cur.regions.add(region);
      cur.changed = true;
    }
    push(buf, kind);
    if (kind !== '=') { cur.changed = true; cur.regions.add(region); }
  }
  return { list: out, open: kind !== '=' };
}

export const clean = s => s.replace(/\s+/g, ' ').replace(/ ([,.;:)])/g, '$1').replace(/(^| )([wzioau]) \2 /g, '$1$2 ').trim();

/** Różnice słowo po słowie: [{k:'='|'-'|'+', t}] */
export function wordDiff(a, b) {
  const x = a.split(' ').filter(Boolean), y = b.split(' ').filter(Boolean);
  let s = 0;
  while (s < x.length && s < y.length && x[s] === y[s]) s++;
  let e = 0;
  while (e < x.length - s && e < y.length - s && x[x.length - 1 - e] === y[y.length - 1 - e]) e++;
  const p = x.slice(s, x.length - e), q = y.slice(s, y.length - e);
  const out = [];
  const add = (k, w) => { const l = out[out.length - 1]; if (l && l.k === k) l.t += ` ${w}`; else out.push({ k, t: w }); };
  x.slice(0, s).forEach(w => add('=', w));
  if (p.length * q.length > 4e6) { p.forEach(w => add('-', w)); q.forEach(w => add('+', w)); } else {
    const W = q.length + 1, L = new Uint16Array((p.length + 1) * W);
    for (let i = p.length - 1; i >= 0; i--) for (let j = q.length - 1; j >= 0; j--) L[i * W + j] = p[i] === q[j] ? L[(i + 1) * W + j + 1] + 1 : Math.max(L[(i + 1) * W + j], L[i * W + j + 1]);
    let i = 0, j = 0;
    while (i < p.length || j < q.length) {
      if (i < p.length && j < q.length && p[i] === q[j]) { add('=', p[i]); i++; j++; }
      else if (i < p.length && (j >= q.length || L[(i + 1) * W + j] >= L[i * W + j + 1])) add('-', p[i++]);
      else add('+', q[j++]);
    }
  }
  x.slice(x.length - e).forEach(w => add('=', w));
  return out;
}

const same = list => new Set(list.map(n => `${n.date} ${n.acts.map(a => `${a.year}/${a.pos}`)}`)).size <= 1;

/** Dopisek pasujący do zmiany. Gdy pasuje kilka z różnymi datami i nie da się rozstrzygnąć, zwraca wszystkie. */
function pickNotes(change, notes, order) {
  const at = order.get(change.art);
  const covers = n => n.arts.some(([a, b]) => a === change.art || (b && order.get(a) <= at && at <= order.get(b)));
  const pool = notes.filter(covers);
  if (!pool.length || same(pool)) return pool.slice(0, 1);
  const [, sign, key] = /^(§|ust\.) (\S+)/.exec(change.path) || [];
  const point = /pkt (\S+)/.exec(change.path)?.[1];
  const has = (n, label, k) => {
    if (!k) return false;
    const lists = n.what.matchAll(new RegExp(String.raw`${label.replace('.', '\\.')} (${KEY}(?:(?:, | i | oraz | ?[–-] ?)${KEY})*)`, 'gi'));
    return [...lists].some(m => m[1].split(/, | i | oraz /).some(x => { const [a, b] = x.split(/ ?[–-] ?/); return a === k || b === k || (b && parseInt(a) < parseInt(k) && parseInt(k) < parseInt(b)); }));
  };
  const narrow = (list, test) => { if (same(list)) return list; const l = list.filter(test); return l.length ? l : list; };
  let best = narrow(pool, n => has(n, sign || 'ust.', key));
  best = narrow(best, n => has(n, 'pkt', point));
  best = narrow(best, n => n.p === change.p);
  return same(best) ? best.slice(0, 1) : best;
}

/** @param {{s:string,x:number,y:number,w:number,h:number}[][]} pages @param {string} today */
export function compare(pages, today) {
  const notes = notesOf(pages);
  const { list, open } = paragraphsOf(pages);
  const order = new Map();
  for (const p of list) if (p.art && !order.has(p.art)) order.set(p.art, order.size);
  const changes = [];
  for (const p of list) {
    if (!p.changed) continue;
    const prev = p.heading ? null : changes.findLast(c => c.art === p.art && c.path === p.path);
    if (prev) { prev.parts.push({ k: '=', t: ' ' }, ...p.parts); p.regions.forEach(r => prev.regions.add(r)); prev.from.push(p); prev.refs.push(...p.refs); } else changes.push({ ...p, parts: [...p.parts], from: [p], refs: [...p.refs] });
  }
  for (const c of changes) {
    const chapter = c.heading && /^Rozdział (\d+[a-z]*)/.exec(c.path)?.[1];
    c.notes = chapter ? notes.filter(n => n.chapter === chapter && Math.abs(n.p - c.p) <= 1) : pickNotes(c, notes, order);
  }
  // Bez własnego dopisku: ten sam nawias co inna zmiana (np. cały nowy rozdział) albo jedyny termin na tej stronie
  for (const c of changes) if (!c.notes.length) {
    const near = changes.filter(o => o.notes.length === 1 && [...c.regions].some(r => o.regions.has(r))).map(o => o.notes[0]);
    if (near.length && same(near)) c.notes = [near[0]];
  }
  for (const c of changes) if (!c.notes.length) {
    const page = notes.filter(n => n.p === c.p);
    if (page.length && same(page)) c.notes = [page[0]];
  }
  // Termin z przypisu, np. „Wejdzie w życie z dniem wdrożenia rozwiązań technicznych…”, jest dokładniejszy niż dopisek do całego artykułu
  const foot = footnotesOf(pages);
  for (const c of changes) if (c.refs.some(n => /^(?:Wejd|Ze zmianą .*wejd|Dodan\S* .*wejd).* w życie z (?:dniem|dn\.) (?!\d)/.test(foot.get(n) || ''))) c.notes = [{ what: '', date: null, acts: [] }];
  // Kilka dopisków z tą samą datą to jeden termin
  for (const c of changes) if (c.notes.length > 1 && new Set(c.notes.map(n => n.date)).size === 1) c.notes = [{ ...c.notes[0], acts: c.notes.flatMap(n => n.acts) }];
  // Tekst, który obowiązuje dziś: zmiany z minionym terminem są już w nim, przyszłych jeszcze nie ma
  for (const c of changes) for (const p of c.from) p.done = c.notes.length === 1 && !!c.notes[0].date && c.notes[0].date <= today;
  const text = list.filter(p => p.art && !p.heading).map(p => ({ art: p.art, path: p.path, t: clean(p.parts.filter(x => x.k !== (p.done ? '-' : '+')).map(x => x.t).join('')) })).filter(p => p.t);
  // „Opracowano na podstawie: t.j. Dz. U. z 2026 r. poz. 592, 779…” – te akty Kancelaria już uwzględniła
  const side = pages[0].filter(i => i.x >= MARGIN - 40 && i.y < 780 && i.h < 11.5);
  const basis = actsOf(/podstawie:?(.*?)(?:Now|Dodan|Zmian|Przepis|Ust\.|Art\.|$)/.exec(linesOf(side, mode(side)).map(l => l.text).join(' '))?.[1] || '');
  const ready = changes.map(c => ({
    art: c.art, path: c.path, p: c.p, heading: !!c.heading,
    before: clean(c.parts.filter(x => x.k !== '+').map(x => x.t).join('')),
    after: clean(c.parts.filter(x => x.k !== '-').map(x => x.t).join('')),
    notes: c.notes.map(({ what, date, acts }) => ({ what, date, acts })),
  })).filter(c => c.before !== c.after);
  const stamp = pages.flat().map(i => /^(20\d\d-\d\d-\d\d)$/.exec(i.s.trim())?.[1]).find(Boolean) || null;
  return { stamp, notes: notes.map(({ what, date, acts, arts }) => ({ what, date, acts, arts })), changes: ready, open, text, basis };
}

export async function readPdf(url) {
  const res = await fetchRetry(url, { signal: AbortSignal.timeout(90000) });
  if (!res.ok) throw new Error(`PDF: HTTP ${res.status}`);
  return pagesOf(new Uint8Array(await res.arrayBuffer()));
}

export async function pagesOf(data) {
  const { getDocumentProxy } = await import('unpdf');
  const doc = await getDocumentProxy(data);
  const pages = [];
  for (let i = 1; i <= doc.numPages; i++) {
    const page = await doc.getPage(i);
    const { items } = await page.getTextContent();
    const list = [];
    for (const x of items) {
      const y = x.transform[5], prev = list[list.length - 1];
      if (x.str?.trim()) list.push({ s: x.str, x: x.transform[4], y, w: x.width, h: Math.round(Math.hypot(x.transform[2], x.transform[3]) * 10) / 10 });
      else if (x.str && prev && prev.y === y) prev.sp = true;   // sama spacja między kawałkami tekstu
    }
    pages.push(list);
    page.cleanup();
  }
  await doc.loadingTask.destroy(); // inaczej setki PDF-ów zostają w pamięci
  return pages;
}
