// Kontrola numerów przepisów w wyjaśnieniach AI. Model zwykle dobrze opisuje treść, ale myli „ust.” z „pkt”
// albo podaje artykuł ustawy zmienianej tak, jakby był w tym akcie. Tu każdy numer sprawdzamy w tekście aktu:
// poprawny zostaje, pomylony poprawiamy, a zbyt szczegółowy skracamy do tego, co na pewno się zgadza.

const UNIT = '(?:§|ust\\.|pkt|lit\\.)';
const NR = '\\d+[a-z]*(?:\\[\\w+\\])?';
export const REF = new RegExp(`(art\\.|§)\\s*(${NR})((?:\\s*${UNIT}\\s*(?:\\d+[a-z]*(?:\\[\\w+\\])?|[a-z]{1,2})(?![\\p{L}\\d])(?:\\s*[–-]\\s*\\d+[a-z]*)?(?:(?:,\\s*|\\s+i\\s+|\\s+oraz\\s+)\\d+[a-z]*(?![\\p{L}\\d]))*)*)`, 'giu');
const SUB = new RegExp(`(§|ust\\.|pkt|lit\\.)\\s*(\\d+[a-z]*(?:\\[\\w+\\])?|[a-z]{1,2})`, 'giu');

const bare = n => n.replace(/\[\w+\]/, '');   // indeks górny jest w PDF-ie w osobnym wierszu, więc szukamy samego numeru
const MARK = {
  'ust.': n => new RegExp(`(?:^|\\. ?|„)${bare(n)}\\. `), '§': n => new RegExp(`(?:^|\\. ?|„)§ ?${bare(n)}\\. `),
  pkt: n => new RegExp(`(?:^|[ „])${bare(n)}\\)`), 'lit.': n => new RegExp(`(?:^|[ „])${n}\\)`),
};

/** Tekst aktu z PDF-u wiersz po wierszu. @param {{s:string,x:number,y:number,sp?:boolean}[][]} pages */
export function linesOf(pages) {
  return pages.flatMap(items => {
    const rows = [];
    for (const i of [...items].sort((a, b) => b.y - a.y || a.x - b.x)) {
      const row = rows.find(r => Math.abs(r.y - i.y) < 3);
      if (row) row.items.push(i); else rows.push({ y: i.y, items: [i] });
    }
    return rows.map(r => r.items.sort((a, b) => a.x - b.x).map(i => i.s + (i.sp ? ' ' : '')).join('').replace(/\s+/g, ' ').trim());
  }).filter(Boolean);
}

/** Ile kolejnych jednostek („ust. 3 pkt 2”) da się znaleźć we fragmencie. */
function depth(part, subs) {
  for (let i = 0; i < subs.length; i++) {
    const at = part.findIndex(l => MARK[subs[i][0]](subs[i][1]).test(l));
    if (at < 0) return i;
    part = part.slice(at);
  }
  return subs.length;
}

/** Wiersz, w którym kończy się szukanie kolejnych jednostek; -1, gdy którejś nie ma. */
function lineOf(part, subs) {
  let from = 0;
  for (const [unit, n] of subs) {
    const at = part.findIndex((l, i) => i >= from && MARK[unit](n).test(l));
    if (at < 0) return -1;
    from = at;
  }
  return from;
}

/** Artykuł albo paragraf tego aktu. Własne artykuły idą po kolei (1, 2, 3…), a przytoczone z innych ustaw wypadają z tej kolejności. */
function own(lines, kind, n) {
  if (!/^\d+$/.test(n)) return null;
  let from = -1;
  for (let k = 1; k <= Number(n) + 1; k++) {
    const head = new RegExp(kind === '§' ? `^§ ?${k}\\.` : `^Art\\. ?${k}\\.`);
    const at = lines.findIndex((l, i) => i > from && head.test(l));
    if (at < 0) return k === Number(n) + 1 ? lines.slice(from) : null;
    if (k === Number(n) + 1) return lines.slice(from, at);
    from = at;
  }
  return null;
}

/** Miejsca, w których akt wprowadza albo zmienia artykuł innej ustawy: „w art. 14 w ust. 1…”, „Art. 77a. 1. …”. */
function amended(lines, kind, n) {
  const word = kind === '§' ? '§' : 'art\\.', id = `${bare(n)}(?![\\w\\[])`;
  const here = new RegExp(`(?:^|[ \\d)„])(?:„${word} ?${id}\\.|(?:w|po|dodaje się|uchyla się|skreśla się|i|,) ${word} ?${id}|art\\. ?\\d+[a-z]*[–-]\\d+[a-z]*)`, 'i');
  const next = /^(?:\d+[a-z]*\) (?:(?:w|po) (?:art|§|tytule|dziale|rozdziale|załącz)|uchyla|skreśla|dodaje|art\.)|„?Art\. ?\d)/;
  return lines.flatMap((l, i) => {
    if (!here.test(l)) return [];
    const to = lines.findIndex((x, k) => k > i && next.test(x));
    return [lines.slice(i, to < 0 ? undefined : to)];
  });
}
const mentions = (part, subs) => subs.every(([unit, n]) => {
  const flat = part.join(' ');
  return MARK[unit](n).test(flat) || new RegExp(`${unit.replace('.', '\\.')} ?${bare(n)}(?![\\w])`, 'i').test(flat) || part.some(l => MARK[unit](n).test(l));
});

/** Ustawa zmienia ustawę, a rozporządzenie (pisane paragrafami) – rozporządzenie. */
/** Nowe rozporządzenie też cytuje przepisy z załącznika, ale nikogo nie zmienia. */
const amends = lines => lines.some(l => /wprowadza się|otrzymuj[eą] brzmienie|zastępuje się|dodaje się|uchyla się|skreśla się/.test(l));
const changed = lines => (lines.some(l => /^Art\. ?1\./.test(l)) ? 'zmienianej ustawy' : 'zmienianego rozporządzenia');

/** Sprawdzony numer przepisu; `null`, gdy takiego przepisu nie ma nigdzie w akcie. */
export function checkRef(lines, whole, kind, n, tail) {
  kind = kind.toLowerCase();
  const subs = [...tail.matchAll(SUB)].map(m => [m[1].toLowerCase(), m[2]]);
  const mine = own(lines, kind, n);
  // „Art. 2. W ustawie … wprowadza się zmiany: 1) …” nie ma własnych ustępów; ustęp znaleziony niżej należy do ustawy zmienianej
  const noUst = kind === 'art.' && subs[0]?.[0] === 'ust.' && mine && /^Art\. ?\d+\. W ustawie /.test(mine[0]);
  if (mine && !noUst && depth(mine, subs) === subs.length) return whole;
  // Zamienione „ust.” i „pkt”: „art. 1 ust. 2 lit. a” to „art. 1 pkt 2 lit. a”, a „art. 2 ust. 1 pkt 5” to „art. 2 pkt 1 ust. 5”
  const flip = { 'ust.': 'pkt', pkt: 'ust.' };
  const flipped = subs.length > 1 && subs[0][0] === 'ust.' && subs.map(([u, v]) => [flip[u] || u, v]);
  const first = subs.length > 1 && subs[0][0] === 'ust.' && subs[1][0] === 'lit.' && [['pkt', subs[0][1]], ...subs.slice(1)];
  if (first && mine && depth(mine, first) === first.length) return whole.replace('ust.', 'pkt');
  const flips = flipped && mine && depth(mine, flipped) === flipped.length && whole.replace(/ust\.|pkt/g, u => flip[u]);
  const other = amended(lines, kind, n).filter(p => mentions(p, subs));
  if (other.length) return amends(lines) ? `${whole} ${changed(lines)}` : whole;
  if (flips) return flips;
  if (noUst) {
    const at = lineOf(mine, subs), point = at < 0 ? null : mine.slice(0, at + 1).reverse().map(l => l.match(/^(\d+[a-z]*)\) (?:w |po |uchyla|dodaje|art\. |tytuł)/)?.[1]).find(Boolean);
    return point ? `art. ${n} pkt ${point}` : `art. ${n}`;
  }
  if (mine) {
    const single = subs.length === 1 && flip[subs[0][0]];
    if (single && depth(mine, [[single, subs[0][1]]]) === 1) return whole.replace(subs[0][0], single);
    const good = subs.slice(0, depth(mine, subs));
    return [`${kind} ${n}`, ...good.map(([u, v]) => `${u} ${v}`)].join(' ');
  }
  return amended(lines, kind, n).length ? `${kind} ${n}${amends(lines) ? ` ${changed(lines)}` : ''}` : null;
}

const SUP = { 0: '⁰', 1: '¹', 2: '²', 3: '³', 4: '⁴', 5: '⁵', 6: '⁶', 7: '⁷', 8: '⁸', 9: '⁹', a: 'ᵃ', b: 'ᵇ', c: 'ᶜ', d: 'ᵈ', e: 'ᵉ', f: 'ᶠ', g: 'ᵍ' };
const UNSUP = Object.fromEntries(Object.entries(SUP).map(([a, b]) => [b, a]));
const sup = s => s.replace(/(\d)\[(\w+)\]/g, (all, d, i) => (/^[0-9a-g]+$/.test(i) ? d + [...i].map(c => SUP[c]).join('') : all));

/** Zdanie ze sprawdzonymi numerami albo '', gdy powołuje się na przepis, którego nie ma. */
export function checkText(lines, text) {
  let lost = false;
  text = text.replace(/(\d)([⁰¹²³⁴⁵⁶⁷⁸⁹ᵃ-ᵍ]+)/g, (_, d, i) => `${d}[${[...i].map(c => UNSUP[c] ?? c).join('')}]`);
  const out = text.replace(/\(([^()]*(?:art\.|§)[^()]*)\)/gi, (_, inside) => {
    let good = 0, bad = 0;
    const done = inside.replace(REF, (whole, kind, n, tail) => {
      const ref = checkRef(lines, whole, kind, n, tail);
      if (ref === null) bad++; else good++;
      return ref ?? '';
    });
    if (bad && !good) lost = true;
    const parts = done.split(/;\s*/).map(p => p.replace(/^[\s,]+|[\s,]+$/g, '')).filter(Boolean);
    // dwa odwołania do tej samej ustawy: dopisek raz, na końcu
    const short = [...new Set(parts)].join('; ').replace(/ (zmienianej ustawy|zmienianego rozporządzenia)(?=(?:, | i |; )[^;]*\1)/g, '');
    return `(${short})`;
  });
  return lost ? '' : sup(out);
}

/** Całe wyjaśnienie po kontroli; zdania z nieistniejącym przepisem znikają. */
export const checkSummary = (lines, s) => ({
  ...s,
  czego: checkText(lines, s.czego) || s.czego,
  zmiany: (s.zmiany || []).map(z => checkText(lines, z)).filter(Boolean),
  pytania: (s.pytania || []).map(p => ({ q: p.q, a: checkText(lines, p.a) })).filter(p => p.a),
});
