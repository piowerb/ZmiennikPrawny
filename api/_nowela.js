// Zmiany z samego aktu zmieniającego, zanim Kancelaria Sejmu naniesie je na tekst ujednolicony.
// Ustawy zmieniające piszą stałym językiem: „w art. 21 ust. 49 otrzymuje brzmienie: „…””, „wyrazy „…” zastępuje się wyrazami „…””.
// Takie polecenia nanosimy na obowiązujący tekst. Gdy polecenia nie da się wykonać z całą pewnością, pokazujemy je dosłownie.

import { COMMON, KEY, START, clean, linesOf, mode, plain } from './_brzmienie.js';

const MONTHS = ['stycznia', 'lutego', 'marca', 'kwietnia', 'maja', 'czerwca', 'lipca', 'sierpnia', 'września', 'października', 'listopada', 'grudnia'];
const longDate = iso => { const [y, m, d] = iso.split('-').map(Number); return `${d} ${MONTHS[m - 1]} ${y}`; };
const DAY = String.raw`(\d{1,2}) (${MONTHS.join('|')}) (\d{4}) ?r\.`;
const isoOf = m => `${m[3]}-${String(MONTHS.indexOf(m[2]) + 1).padStart(2, '0')}-${m[1].padStart(2, '0')}`;
const letters = s => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();

/** Wiersze aktu bez nagłówków stron i przypisów. */
function actLines(pages) {
  const size = mode(pages.flat());
  // Przypisy mają trochę mniejszy krój; naprawdę małe kawałki to indeksy górne
  return pages.flatMap(items => linesOf(items.filter(i => i.y < 780 && i.y > 45 && (i.h > size * .95 || i.h < size * .75)), size)).map(({ x, text }) => ({ x, t: text }));
}

/** Nagłówek „Warszawa, dnia 30 listopada 2026 r.” – dzień ogłoszenia. */
const actHead = items => linesOf(items.filter(i => i.h > 12 && i.h < 20), 14).map(({ x, text }) => ({ x, t: text }));

/** Skleja wiersze; przeniesiony wyraz łączy, a łącznik w „badawczo-rozwojowy” zostawia. */
function joinLines(list) {
  let out = '';
  for (const { t } of list) {
    if (/\p{L}-$/u.test(out) && /^\p{Ll}/u.test(t)) out = (/o-$/.test(out) && /^(rozwoj|praw|gospod|finans|księg|ekonom|techn|bud|społ|wychow)/.test(t) ? out : out.slice(0, -1)) + t;
    else if (/\p{L}-$/u.test(out) && /^-\p{Ll}/u.test(t)) out += t.slice(1);   // łącznik powtórzony na początku wiersza
    else out += (out ? ' ' : '') + t;
  }
  return clean(out);
}

/** Cały akt jako zwykły tekst: każda jednostka w osobnym wierszu, indeksy górne jako ¹²³, mniejszy druk (przypisy, tabele) pod tekstem strony. */
export function plainText(pages) {
  const size = mode(pages.flat());
  const blocks = lines => {
    const out = [];
    for (const l of lines) {
      if (!out.length || START.test(plain(l.t).replace(/^„/, ''))) out.push([l]); else out[out.length - 1].push(l);
    }
    return out.map(joinLines).join('\n');
  };
  const small = items => {
    const list = items.filter(i => i.h < size * .95 && i.h > size * .5 && !/^\s*\[?\d{1,3}[a-z]?\]?\)?\s*$/.test(i.s));
    return list.length ? linesOf(list, mode(list)).map(({ x, text }) => ({ x, t: text })) : [];
  };
  return pages.map(items => {
    const inside = items.filter(i => i.y < 780 && i.y > 45);
    const main = linesOf(inside.filter(i => i.h > size * .95 || i.h < size * .75), size).map(({ x, text }) => ({ x, t: text }));
    return [blocks(main), blocks(small(inside))].filter(Boolean).join('\n');
  }).join('\n').trim();
}

/** Artykuły aktu: [{n:'1', lines}] – artykuły cytowane w cudzysłowie to treść zmienianej ustawy, więc ich nie liczymy. */
function articlesOf(lines) {
  const arts = [];
  let depth = 0;
  for (const { x, t } of lines) {
    const m = depth <= 0 && /^Art\. ?(\d+[a-z]*)\. /.exec(t);
    if (m) { arts.push({ n: m[1], lines: [{ x, t: t.slice(m[0].length) }] }); depth = 0; } else arts[arts.length - 1]?.lines.push({ x, t });
    for (const c of t) depth += c === '„' ? 1 : c === '”' ? -1 : 0;
  }
  return arts;
}

/** Polecenia jako drzewo: 1) → a) → – → – –; zwraca liście z pełnym kontekstem i numerem jednostki. */
function leavesOf(lines) {
  const root = { level: 0, text: [], kids: [], key: null };
  const stack = [root];
  let depth = 0;
  for (const { x, t } of lines) {
    const m = depth <= 0 && /^(?:(\d+[a-z]*)\)|([a-z]{1,2})\)|(– –)|(–)) (?=\S)/.exec(t);
    const level = !m ? 0 : m[1] ? 1 : m[2] ? 2 : m[4] ? 3 : 4;
    if (m && (level < 3 || stack.length > 1)) {
      while (stack[stack.length - 1].level >= level) stack.pop();
      const node = { level, key: m[1] || m[2] || '–', text: [{ x, t: t.slice(m[0].length) }], kids: [], up: stack[stack.length - 1] };
      stack[stack.length - 1].kids.push(node);
      stack.push(node);
      depth = 0;
    } else stack[stack.length - 1].text.push({ x, t });
    for (const c of t) depth += c === '„' ? 1 : c === '”' ? -1 : 0;
  }
  const out = [];
  (function walk(node, context, place) {
    if (node.kids.length) node.kids.forEach(k => walk(k, [...context, joinLines(node.text)], { ...place, ...(k.level === 1 ? { pkt: k.key } : k.level === 2 ? { lit: k.key } : k.level === 3 ? { tir: node.kids.filter(x => x.level === 3).indexOf(k) } : {}) }));
    else out.push({ context, lines: node.text, place });
  })(root, [], {});
  return out;
}

const LIST = String.raw`${KEY}(?:(?:, | i | oraz | ?[–-] ?)${KEY})*`;
const LETTERS = '[a-z]{1,2}(?![a-ząćęłńóśźż])(?:(?:, | i | oraz | ?[–-] ?)[a-z]{1,2}(?![a-ząćęłńóśźż]))*';
const UNIT = new RegExp(String.raw`(art\.|§|ust\.|pkt|lit\.) ?(${LIST}|(?<=lit\. ?)${LETTERS})`, 'g');
const RANK = { 'art.': 0, '§': 1, 'ust.': 1, pkt: 2, 'lit.': 3 };

/** „w art. 26 w ust. 1 pkt 9 lit. c” → miejsce; dalsza jednostka tego samego stopnia zastępuje poprzednią. */
function locate(text, start = {}) {
  const at = { ...start };
  for (const m of plain(text).matchAll(UNIT)) {
    const rank = RANK[m[1]];
    delete at.common;
    if (rank === 0) { delete at.unit; delete at.point; delete at.letter; at.art = m[2]; }
    if (rank === 1) { delete at.point; delete at.letter; at.unit = m[1] === '§' ? `§ ${m[2]}` : `ust. ${m[2]}`; }
    if (rank === 2) { delete at.letter; at.point = `pkt ${m[2]}`; }
    if (rank === 3) at.letter = `lit. ${m[2]}`;
  }
  if (/częś(?:ć|ci) wspóln/.test(text)) at.common = COMMON;
  return at;
}
const PLACE = ['art', 'unit', 'point', 'letter'];
const isList = k => /, | i | oraz |[–-]/.test(k || '');
const pathOf = at => [at.unit, at.point, at.letter, at.common].filter(Boolean).join(' ');

/** Rozwija „5 i 6” oraz „1–4” do listy; litery i dopiski („1a–1c”) rozwija po ostatnim znaku. */
export function expand(list) {
  return list.split(/, | i | oraz /).flatMap(x => {
    const [a, b] = x.split(/ ?[–-] ?/);
    if (!b) return [a];
    if (/^\d+$/.test(a) && /^\d+$/.test(b)) return Array.from({ length: Math.min(200, Number(b) - Number(a) + 1) }, (_, i) => String(Number(a) + i));
    const p = a.slice(0, -1);
    if (/[a-z]$/.test(a) && /[a-z]$/.test(b) && (b.startsWith(p) || !p)) {
      const out = [];
      for (let c = a.charCodeAt(a.length - 1); c <= b.charCodeAt(b.length - 1); c++) out.push(p + String.fromCharCode(c));
      return out;
    }
    return [a, b];
  });
}

/** Miejsce z listą jednostek („pkt 5 i 6”) → osobne miejsca. */
function spread(at) {
  for (const [k, pre] of [['letter', 'lit. '], ['point', 'pkt '], ['unit', null], ['art', '']]) {
    if (!isList(at[k])) continue;
    const prefix = pre ?? /^(§|ust\.) /.exec(at[k])[0];
    return expand(at[k].slice(prefix.length)).map(x => ({ ...at, [k]: prefix + x }));
  }
  return [at];
}

/** Nowe brzmienie z cudzysłowu → akapity z miejscem, tak samo jak w tekście ustawy. Nagłówki rozdziałów pomija. */
function quoted(lines, at) {
  const out = [];
  let { art, unit, point, letter, common } = at;
  let cur = null, pointX = 0, letterX = 0, title = false;
  for (const { x, t } of lines) {
    const m = START.exec(plain(t));
    if (/^(?:Rozdział|Oddział|Dział|DZIAŁ|TYTUŁ|Tytuł)(?= |$)/.test(t)) { title = true; continue; }
    if (title && !m?.[2]) continue;
    title = false;
    if (m || !cur) {
      if (m) common = undefined;
      if (m?.[2]) {
        art = m[2]; unit = point = letter = undefined;
        const inner = new RegExp(String.raw`^Art\. ?${KEY}\.\s+(?:(§ ?${KEY})|(${KEY}))\.(?: |$)`).exec(plain(t));
        if (inner) unit = inner[1] ? inner[1].replace(/§ ?/, '§ ') : `ust. ${inner[2]}`;
      } else if (m && (m[3] || m[4])) { unit = m[3] ? m[3].replace(/§ ?/, '§ ') : `ust. ${m[4]}`; point = letter = undefined; }
      else if (m?.[5]) { point = `pkt ${m[5]}`; letter = undefined; pointX = x; }
      else if (m?.[6]) { letter = `lit. ${m[6]}`; letterX = x; }
      else if (m?.[7] && cur && point && pointX && x < pointX + 8) { point = letter = undefined; common = COMMON; }
      else if (m?.[7] && cur && letter && letterX && x < letterX + 8) { letter = undefined; common = COMMON; }
      else if (m?.[7] && at.common) common = COMMON;
      cur = { art, path: pathOf({ unit, point, letter, common }), lines: [] };
      out.push(cur);
    }
    cur.lines.push({ x, t });
  }
  const merged = [];
  for (const p of out) {
    const same = merged.find(x => x.art === p.art && x.path === p.path);
    if (same) same.t += ` ${joinLines(p.lines)}`; else merged.push({ art: p.art, path: p.path, t: joinLines(p.lines) });
  }
  return merged;
}

/** Wiersze między pierwszym „ a ostatnim ”. */
function quoteLines(lines) {
  const from = lines.findIndex(l => l.t.includes('„')), to = lines.findLastIndex(l => l.t.includes('”'));
  if (from < 0 || to < from) return [];
  return lines.slice(from, to + 1).map((l, i, all) => {
    let t = l.t;
    if (i === all.length - 1) t = t.slice(0, t.lastIndexOf('”'));
    if (i === 0) t = t.slice(t.indexOf('„') + 1);
    return { x: l.x, t: t.trim() };
  }).filter(l => l.t);
}

/** Cudzysłowy najwyższego poziomu: [{from, to, t}] */
function quotesOf(text) {
  const out = [];
  let depth = 0, from = 0;
  for (let i = 0; i < text.length; i++) {
    if (text[i] === '„' && depth++ === 0) from = i;
    if (text[i] === '”' && --depth === 0) out.push({ from, to: i + 1, t: text.slice(from + 1, i).trim() });
    if (depth < 0) depth = 0;
  }
  return out;
}

/** Podział na zdania; skróty („art.”, „(Dz. U.”, „r. poz.”) ani kropka w nawiasie nie kończą zdania. */
function sentencesOf(text) {
  const out = [];
  let rest = text, from = 0;
  for (const m of text.matchAll(/([^\s.]*)\. (?=[A-ZĄĆĘŁŃÓŚŹŻ])/g)) {
    if (/^(?:Dz|U|Urz|art|Art|ust|pkt|lit|poz|nr|tzw|np|tj|m\.in|[A-Z]|\d{1,3}[a-z]*|§)$/.test(m[1].replace(/^[(„]+/, '')) || /(?:^|\s)§ ?\S*$|\([^()]*$/.test(text.slice(from, m.index + m[1].length))) continue;
    out.push(text.slice(from, m.index + m[0].length - 1));
    from = m.index + m[0].length;
  }
  rest = text.slice(from);
  if (rest) out.push(rest);
  return out;
}
/** Oznaczenie na początku przepisu: „Art. 5. 1. ”, „§ 3. ”, „2a. ”, „1) ” */
const labelOf = t => /^(?:Art\. \S+ )?(?:§ \S+\. |\d+[a-z]*\. |\d+[a-z]*\) |[a-z]{1,2}\) )?/.exec(t)[0];

/** Miejsca, w których `part` stoi jako osobne wyrazy: „100 zł” nie pasuje do „1100 zł”, a „5%” do „15%”. */
function placesOf(text, part) {
  const out = [];
  if (!part) return out;
  const inside = (a, b) => /[\p{L}\p{N}]/u.test(a) && /[\p{L}\p{N}]/u.test(b);
  for (let i = text.indexOf(part); i >= 0; i = text.indexOf(part, i + part.length)) {
    const end = i + part.length;
    if (!inside(text[i - 1] ?? '', part[0]) && !inside(part.at(-1), text[end] ?? '')) out.push(i);
  }
  return out;
}

/** Zamiany wyrazów. Zwraca [{find, put}] albo null, gdy polecenie zawiera coś jeszcze. */
function wordOps(text) {
  const q = quotesOf(text);
  let bare = '', last = 0;
  q.forEach((x, i) => { bare += `${text.slice(last, x.from)}#${i}#`; last = x.to; });
  bare = (bare + text.slice(last)).replace(/\s+/g, ' ');
  const ops = [];
  const used = new Set();
  const take = (re, make) => { bare = bare.replace(re, (...m) => { const a = q[m[1]]?.t, b = m[2] !== undefined ? q[m[2]]?.t : undefined; ops.push(make(a, b)); used.add(m[1]); if (b !== undefined) used.add(m[2]); return '@'; }); };
  take(/(?:wyraz|wyrazy|liczbę|kwotę|cyfrę|oznaczenie) #(\d+)# zastępuje się (?:wyrazem|wyrazami|liczbą|kwotą|cyfrą|oznaczeniem) #(\d+)#/g, (a, b) => ({ find: a, put: b }));
  take(/skreśla się (?:wyraz|wyrazy) #(\d+)#/g, a => ({ find: a, put: '' }));
  take(/po (?:wyrazie|wyrazach) #(\d+)# dodaje się (?:wyraz|wyrazy) #(\d+)#/g, (a, b) => ({ find: a, put: `${a} ${b}` }));
  take(/po (?:wyrazie|wyrazach) #(\d+)# dodaje się przecinek i (?:wyraz|wyrazy) #(\d+)#/g, (a, b) => ({ find: a, put: `${a}, ${b}` }));
  const rest = bare.replace(/@/g, '').replace(UNIT, '').replace(/\b(?:w|we|a|i|oraz|zdaniu|zdanie|pierwszym|drugim|trzecim|wprowadzeniu|do|wyliczenia|części|wspólnej|tiret|pierwsze|drugie|trzecie|użyty|użyte|użytych)\b/g, '').replace(/[\s,.;:–]/g, '');
  return ops.length && used.size === q.length && !rest ? ops : null;
}

/**
 * Wykonuje jedno polecenie na obowiązującym tekście.
 * @returns {{art:string|null,path:string,before:string,after:string,literal?:string}[]}
 */
function run(leaf, law, base) {
  const own = joinLines(leaf.lines).replace(/[;,.]$/, '');
  const quoteAt = own.indexOf('„');
  const command = quoteAt < 0 ? own : own.slice(0, quoteAt);
  const ctx = leaf.context.reduce((at, t) => locate(t, at), base);
  const literal = () => { const at = locate(command.replace(/\b(?:po|przed) (?:art\.|§|ust\.|pkt|lit\.) ?\S+/g, ''), ctx); return [{ art: isList(at.art) ? expand(at.art)[0] : at.art || null, path: pathOf(at), before: '', after: '', literal: own }]; };
  const under = at => law.filter(p => p.art === at.art && (pathOf(at) === '' || p.path === pathOf(at) || p.path.startsWith(`${pathOf(at)} `)));
  const byPath = list => { const m = new Map(); for (const p of list) { const k = `${p.art}|${p.path}`; m.set(k, m.has(k) ? { ...p, t: `${m.get(k).t} ${p.t}` } : { ...p }); } return m; };
  const pair = (olds, news) => {
    const a = byPath(olds), b = byPath(news);
    // „§ 1 otrzymuje brzmienie” nie powtarza oznaczenia „Art. 351.”, które stoi przed § 1
    for (const [k, x] of a) { const y = b.get(k), label = /^Art\. \S+ /.exec(x.t)?.[0]; if (y && label && !/^Art\. /.test(y.t)) y.t = label + y.t; }
    return [...new Set([...a.keys(), ...b.keys()])].map(k => { const x = a.get(k), y = b.get(k); return { art: (x || y).art, path: (x || y).path, before: x?.t || '', after: y?.t || '' }; }).filter(c => c.before !== c.after);
  };

  // Dodanie: „po ust. 2 dodaje się ust. 2a w brzmieniu: „…””
  const add = /^(.*?)dodaje się (.+?) w brzmieniu:? ?$/.exec(command);
  if (add && /^(?:rozdział|oddział|dział)y? /.test(add[2])) {
    const news = quoted(quoteLines(leaf.lines), {});
    return news.length && news.every(p => p.art) ? pair([], news) : literal();
  }

  // Zdania: „zdanie drugie otrzymuje brzmienie”, „dodaje się zdanie drugie”, „skreśla się zdanie drugie”
  const sentence = /^(.*?)(?:dodaje się )?zdani[ea] (pierwsze|drugie|trzecie|czwarte)( otrzymuje)?(?: w)?(?: brzmieni[eu])?:? ?$/.exec(command.replace(/(uchyla|skreśla) się /, ''));
  if (sentence && !/wyraz|tiret/.test(own)) {
    const n = ['pierwsze', 'drugie', 'trzecie', 'czwarte'].indexOf(sentence[2]);
    const at = locate(sentence[1], ctx);
    const old = at.art && law.filter(p => p.art === at.art && p.path === pathOf(at));
    if (old?.length !== 1) return literal();
    const list = sentencesOf(old[0].t), put = joinLines(quoteLines(leaf.lines));
    if (/dodaje się/.test(command)) { if (list.length !== n || !put) return literal(); list.push(put); }
    else if (/otrzymuje/.test(command)) { if (list.length <= n || !put) return literal(); list[n] = n === 0 ? labelOf(list[0]) + put : put; }
    else if (/(?:uchyla|skreśla) się/.test(command) && list.length > n && n > 0) list.splice(n, 1);
    else return literal();
    return [{ art: at.art, path: pathOf(at), before: old[0].t, after: clean(list.join(' ')) }];
  }

  if (add && !/zdani|tiret|wyraz|załącznik/.test(add[2])) {
    const at = locate(add[2], locate(add[1].replace(/\b(?:po|przed) (?:art\.|§|ust\.|pkt|lit\.) ?\S+/g, ''), ctx));
    const news = quoted(quoteLines(leaf.lines), { ...at, ...Object.fromEntries(PLACE.filter(k => isList(at[k])).map(k => [k, undefined])) });
    if (news.length && news.every(p => p.art)) return pair([], news);
    return literal();
  }

  // Nowe brzmienie całej jednostki
  const whole = /^(.*?)otrzymuj[eą] brzmienie:? ?$/.exec(command);
  if (whole && !/zdani|tiret|wyraz|załącznik|tytuł|oznaczeni|odnośnik/.test(whole[1])) {
    const intro = /wprowadzeni[ea] do wyliczenia/.test(whole[1]);
    const at = locate(whole[1], ctx);
    if (!at.art) return literal();
    const places = spread(at);
    const news = quoted(quoteLines(leaf.lines), intro || places.length === 1 ? places[0] : { ...at, ...Object.fromEntries(PLACE.filter(k => isList(at[k])).map(k => [k, undefined])) });
    const olds = intro || at.common ? law.filter(p => p.art === at.art && p.path === pathOf(at)) : places.flatMap(under);
    if (!news.length || !olds.length || news.some(p => !p.art)) return literal();
    if (intro && !labelOf(news[0].t)) news[0].t = labelOf(olds[0].t) + news[0].t;
    return pair(olds, news);
  }

  // Uchylenie
  const gone = /^(.*?)uchyla się (.+)$/.exec(own);
  if (gone && quoteAt < 0 && !/zdani|tiret|rozdział|dział|oddział|załącznik|wyraz|tytuł/.test(own)) {
    const places = spread(locate(gone[2], locate(gone[1], ctx)));
    const olds = places.flatMap(under);
    return olds.length && places.every(p => under(p).length) ? pair(olds, []) : literal();
  }

  // Zamiana wyrazów
  const ops = quoteAt >= 0 && wordOps(own);
  if (ops) {
    const at = locate(plain(own).slice(0, plain(own).search(/(?:po )?(?:wyraz|liczb|kwot|cyfr|oznaczeni|skreśla)/)), ctx);
    const places = spread(at);
    const out = [];
    for (const place of places) {
      const texts = [...byPath(under(place)).values()].map(p => ({ ...p, now: p.t }));
      for (const op of ops) {
        const hits = texts.flatMap(p => placesOf(p.now, op.find).map(at => ({ p, at })));
        if (hits.length !== 1) return literal();
        const [{ p, at }] = hits;
        p.now = clean(p.now.slice(0, at) + op.put + p.now.slice(at + op.find.length));
      }
      out.push(...texts.filter(p => p.now !== p.t).map(p => ({ art: p.art, path: p.path, before: p.t, after: p.now })));
    }
    return out.length ? out : literal();
  }
  return literal();
}

const isoDay = d => d.toISOString().slice(0, 10);
const COUNT = { 'dwóch': 2, 'trzech': 3, 'czterech': 4, 'pięciu': 5, 'sześciu': 6 };
/** Dzień wejścia w życie ze zdania: data wprost albo „po upływie 14 dni od dnia ogłoszenia”. */
function whenOf(text, issued) {
  const d = [...text.matchAll(new RegExp(`(?:z dniem|od dnia) ${DAY}`, 'g'))].pop();
  if (d) return isoOf(d);
  if (!issued) return null;
  const [y, m, day] = issued.split('-').map(Number);
  if (/z dniem następującym po dniu ogłoszenia/.test(text)) return isoDay(new Date(Date.UTC(y, m - 1, day + 1)));
  if (/z dniem ogłoszenia/.test(text)) return issued;
  const x = /po upływie (?:(\d+|dwóch|trzech|czterech|pięciu|sześciu) )?(dni|miesiąca|miesięcy|roku|lat) od dnia ogłoszenia/.exec(text);
  if (!x) return null;
  const n = x[1] ? Number(x[1]) || COUNT[x[1]] : 1;
  const months = /^mies/.test(x[2]) ? n : /^(?:roku|lat)/.test(x[2]) ? 12 * n : 0;
  if (/pierwszego dnia miesiąca następującego/.test(text)) return isoDay(new Date(Date.UTC(y, m - 1 + months + 1, 1)));
  if (!months) return isoDay(new Date(Date.UTC(y, m - 1, day + n + 1)));
  const last = new Date(Date.UTC(y, m + months, 0)).getUTCDate();
  return isoDay(new Date(Date.UTC(y, m - 1 + months, Math.min(day, last) + 1)));
}

/** Terminy: podstawowy i wyjątki „z wyjątkiem art. 1 pkt 4 lit. b, który wchodzi w życie z dniem …”. */
function entryOf(arts, issued) {
  const art = [...arts].reverse().find(a => /^(?:Niniejsza )?ustawa wchodzi w życie/i.test(joinLines(a.lines)));
  if (!art) return null;
  const text = plain(joinLines(art.lines));
  const [head, tail = ''] = text.split(/z wyjątkiem:?/);
  const parts = tail ? tail.split(/(?<=\d{4} ?r\.|ogłoszenia|poprzedzającym\S*)[;,.]?(?: \d+\)| i | oraz |$)/).filter(s => /art\./.test(s)) : [];
  return {
    date: whenOf(head, issued),
    except: parts.map(s => {
      const end = s.search(/,? ?któr[eya]\S* wchodz/);
      return { date: whenOf(end < 0 ? s : s.slice(end), issued), vague: /w zakresie,? w jakim/.test(s), refs: refsOf(end < 0 ? s : s.slice(0, end)) };
    }),
  };
}

const ORDINAL = ['pierwsze', 'drugie', 'trzecie', 'czwarte', 'piąte', 'szóste', 'siódme', 'ósme'];
const ORD = `(?:${ORDINAL.join('|')})`;
const REF = new RegExp(String.raw`(, | i | oraz |,? a także | |^)?(?:(w zakresie)(?: dodawan\S+)?|(art\.|§|ust\.|pkt|lit\.|tiret) ?(${LIST}|(?<=lit\. ?)${LETTERS}|${ORD}(?:(?:, | i )${ORD})*))`, 'g');

/**
 * Wyliczenie z wyjątku od terminu → lista miejsc aktu. „art. 1 pkt 9 w zakresie art. 85a ust. 1” daje pkt 9 z zakresem:
 * wyjątek dotyczy wtedy tylko tych przepisów zmienianej ustawy.
 */
function refsOf(text) {
  const out = [];
  let cur = null, scope = null;
  const next = add => { cur = { art: cur?.art, ...add }; out.push(cur); };
  for (const [, sep = '', limits, kind, raw] of text.matchAll(REF)) {
    if (limits) {
      if (!cur) continue;
      // Zakres odnosi się do ostatniej jednostki z wyliczenia: „pkt 5, 6 i 9 w zakresie…” ogranicza tylko pkt 9
      for (const k of ['tir', 'lit', 'pkt', 'art']) if (cur[k]) { if (cur[k].length > 1) { const all = cur[k]; const one = { ...cur, [k]: all.slice(-1) }; cur[k] = all.slice(0, -1); cur = one; out.push(cur); } break; }
      scope = cur.scope = [];
      continue;
    }
    if (scope) {
      const last = scope[scope.length - 1];
      const joined = !scope.length || sep === ' ' || ((sep === ' i ' || sep === ' oraz ') && /^(?:art\.|§|ust\.)$/.test(kind) && !(kind === 'art.' && cur.art?.includes(raw)));
      if (joined) {
        if (!last || sep !== ' ') scope.push({ ...(kind !== 'art.' && last?.art ? { art: last.art } : {}), [kind]: raw }); else last[kind] = raw;
        if (kind === 'art.') scope[scope.length - 1].art = expand(raw);
        continue;
      }
      scope = null;
      if (kind !== 'art.') { const { scope: _, ...rest } = cur; cur = { ...rest, stale: true }; }
    }
    const list = kind === 'tiret' ? raw.split(/, | i /).map(x => ORDINAL.indexOf(x)) : expand(raw);
    if (kind === 'art.') { cur = null; next({ art: list }); }
    else if (!cur) continue;
    else if (kind === 'pkt') { if (cur.pkt || cur.stale) next({ pkt: list }); else cur.pkt = list; }
    else if (kind === 'lit.') {
      const point = cur.pkt?.[cur.pkt.length - 1];
      if (cur.lit || cur.stale) next({ pkt: [point], lit: list });
      else if (cur.pkt?.length > 1) { cur.pkt = cur.pkt.slice(0, -1); next({ pkt: [point], lit: list }); } else cur.lit = list;
    } else if (kind === 'tiret') {
      const letter = cur.lit?.[cur.lit.length - 1];
      if (cur.lit?.length > 1) { cur.lit = cur.lit.slice(0, -1); next({ pkt: cur.pkt, lit: [letter], tir: list }); } else cur.tir = list;
    } else cur.other = true;   // ustęp przepisu przejściowego, nie polecenie zmiany
  }
  return out.filter(r => !r.stale && !r.other);
}

const inScope = (c, scope) => scope.some(s => {
  if (s.art && !s.art.includes(c.art)) return false;
  const unit = s['§'] ? expand(s['§']).map(x => `§ ${x}`) : s['ust.'] ? expand(s['ust.']).map(x => `ust. ${x}`) : null;
  const parts = [unit, s.pkt && expand(s.pkt).map(x => `pkt ${x}`), s['lit.'] && expand(s['lit.']).map(x => `lit. ${x}`)].filter(Boolean);
  return parts.every(list => list.some(x => c.path === x || c.path.startsWith(`${x} `) || c.path.includes(` ${x} `) || c.path.endsWith(` ${x}`)));
});

/** @returns {string|null|undefined} data, null gdy niepewna, undefined gdy obowiązuje termin podstawowy */
function exceptionFor(place, c, except) {
  for (const e of except) for (const r of e.refs) {
    if (!r.art?.includes(place.art) || (r.pkt && !r.pkt.includes(place.pkt)) || (r.lit && !r.lit.includes(place.lit))) continue;
    if (r.tir && !r.tir.includes(place.tir)) continue;
    if (r.scope?.length && !inScope(c, r.scope)) continue;
    return e.vague ? null : e.date;
  }
  return undefined;
}

/**
 * Zmiany jednej ustawy zapisane w akcie zmieniającym.
 * @param {{s:string,x:number,y:number,w:number,h:number}[][]} pages strony aktu
 * @param {{title:string,announcementDate:string}} target zmieniana ustawa
 * @param {{art:string,path:string,t:string}[]} law jej obowiązujący tekst
 * @param {string} fallback dzień wejścia w życie z ISAP
 * @returns {null | {date:string|null,art:string|null,path:string,before:string,after:string,literal?:string}[]} null, gdy akt nie ma części o tej ustawie
 */
export function readAmendment(pages, target, law, fallback) {
  const arts = articlesOf(actLines(pages));
  const day = longDate(target.announcementDate);
  const name = letters(target.title.replace(/^.*?\d{4} r\.\s*/, '')).slice(0, 40);
  const issued = new RegExp(`dnia ${DAY}`).exec(joinLines(actHead(pages[0])));
  const entry = entryOf(arts, issued && isoOf(issued));
  // Termin z aktu mógł później zmienić inny akt; wtedy ISAP podaje dzień, którego w tym akcie nie ma
  const moved = !!fallback && !!entry && ![entry.date, ...entry.except.map(e => e.date)].includes(fallback);
  const out = [];
  let found = false;
  for (const a of arts) {
    const intro = joinLines(a.lines.slice(0, 6));
    if (!/^W ustawie /.test(intro) || !intro.startsWith(`W ustawie z dnia ${day}`)) continue;
    if (!letters(intro.slice(intro.indexOf(day) + day.length + 3)).startsWith(name.slice(0, 25))) continue;
    found = true;
    // „(Dz. U. z 2026 r. poz. 592, z późn. zm.) w art. 21:” – numery publikatora nie są miejscem zmiany
    const rows = a.lines.map(l => ({ ...l }));
    // „(Dz. U. z 2026 r. poz. 592, z późn. zm.) w art. 21:” – numery publikatora nie są miejscem zmiany
    let head = 0;
    while (head < rows.length - 1 && !/^\(?Dz\.|\(Dz\./.test(rows[head].t)) head++;
    let joined = rows.slice(0, head + 1).map(l => l.t).join(' ');
    while (!/\(Dz\.[^()]*\)/.test(joined) && head < rows.length - 1 && head < 12) joined += ` ${rows[++head].t}`;
    const cut = /\(Dz\.[^()]*\)/.exec(joined);
    const body = cut ? [{ x: 0, t: joined.slice(cut.index + cut[0].length).trim() }, ...rows.slice(head + 1)] : rows;
    for (const leaf of leavesOf(body.filter(l => l.t))) {
      for (const c of run(leaf, law, {})) {
        const special = moved ? fallback : entry ? exceptionFor({ art: a.n, ...leaf.place }, c, entry.except) : undefined;
        out.push({ ...c, date: special === undefined ? entry?.date || fallback : special });
      }
    }
  }
  return found ? out : null;
}
