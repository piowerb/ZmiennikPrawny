// Obrazki podglądu linku (1200×630) dla stron aktów i projektów – to, co widać po wklejeniu linku
// na LinkedInie, Facebooku czy w Messengerze:
//   /og/akt/2026/1586.png      → tytuł aktu, a na zielonym pasku data wejścia w życie
//   /og/projekt/10/2644.png    → tytuł projektu, a na jasnym pasku etap prac
//   /og/ustawa/pit             → nazwa ustawy i dzień najbliższej zmiany (tak samo /og/ustawa/pit/porownanie)
// Czcionka Hanken Grotesk (licencja SIL OFL, plik api/_og/LICENSE-HankenGrotesk.txt) i logo leżą w api/_og.
// Rysowanie: satori (układ → SVG) i resvg (SVG → PNG). Plik api/_og/resvg.wasm to kopia
// node_modules/@resvg/resvg-wasm/index_bg.wasm – leży obok, żeby na pewno trafił na serwer.

import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import satori from 'satori';
import { Resvg, initWasm } from '@resvg/resvg-wasm';
import { CARD_DAYS, category, daysBetween, fetchAct, fmtDate, isDead, shortTitle, signature } from './_lib.js';
import { fetchProcess } from './_projekty.js';
import { DOMAINS, find, plainQ } from './_egzamin.js';
import { remember } from './_pamiec.js';
import { changesOf } from './_ustawa.js';
import { nearest, withExactDates } from './_terminy.js';
import { projectState } from '../src/shared/etapy.js';
import { lawBySlug } from '../src/shared/ustawy.js';

const asset = name => readFileSync(new URL(`./_og/${name}`, import.meta.url));
let cache = null;
function assets() {
  if (!cache) {
    cache = {
      fonts: ['latin', 'latin-ext'].flatMap(set => [500, 600].map(weight => ({
        name: set === 'latin' ? 'Hanken' : 'HankenExt', data: asset(`hanken-grotesk-${set}-${weight}-normal.woff`), weight, style: 'normal',
      }))),
      logo: `data:image/png;base64,${asset('logo.png').toString('base64')}`,
    };
  }
  return cache;
}

// Małe „JSX bez JSX”: h('div', {style}, ...dzieci)
const h = (type, style, ...children) => {
  const list = children.flat().filter(c => c !== null && c !== false && c !== '');
  return { type, props: { style: { display: 'flex', ...style }, children: list.length === 1 ? list[0] : list } };
};

const titleSize = n => (n <= 60 ? 68 : n <= 100 ? 58 : n <= 150 ? 48 : n <= 210 ? 41 : 36);
const clipTitle = t => (t.length > 260 ? `${t.slice(0, 259).replace(/\s+\S*$/, '')}…` : t);

/** Karta jak ekran aktu: tytuł na białym, a pasek na dole mówi, kiedy (zielony) albo na jakim etapie (jasny). */
export function card({ sig, title, label, value, green = false }) {
  const { logo } = assets();
  const t = clipTitle(title);
  return h('div', { width: '100%', height: '100%', flexDirection: 'column', background: '#ffffff', color: '#14211b', fontFamily: 'Hanken, HankenExt', fontWeight: 600 },
    h('div', { flexDirection: 'column', height: '432px', padding: '48px 64px 0' },
      h('div', { alignItems: 'center', justifyContent: 'space-between' },
        h('div', { alignItems: 'center', gap: '16px', fontSize: '30px', letterSpacing: '-0.01em' },
          { type: 'img', props: { src: logo, width: 52, height: 52, style: { borderRadius: '13px' } } }, 'ZmiennikPrawny'),
        h('div', { fontSize: '28px', fontWeight: 500, color: '#55635b' }, sig)),
      h('div', { marginTop: '40px', fontSize: `${titleSize(t.length)}px`, lineHeight: 1.14, letterSpacing: '-0.025em', maxHeight: '280px', overflow: 'hidden' }, t)),
    h('div', { flexDirection: 'column', justifyContent: 'center', height: '198px', padding: '0 64px 6px', background: green ? '#005130' : '#f3f6f4', color: green ? '#ffffff' : '#14211b' },
      h('div', { fontSize: '30px', fontWeight: 500, color: green ? '#bcdacb' : '#55635b' }, label),
      h('div', { fontSize: value.length > 26 ? '56px' : '84px', lineHeight: 1.1, letterSpacing: '-0.035em' }, value)));
}

let wasmReady = null;
export async function renderPng(element) {
  wasmReady ||= initWasm(asset('resvg.wasm'));
  await wasmReady;
  const svg = await satori(element, { width: 1200, height: 630, fonts: assets().fonts });
  // Bez free() pamięć kończy się po około 700 obrazkach i kolejne się nie rysują
  const drawing = new Resvg(svg, { fitTo: { mode: 'width', value: 1200 } }), image = drawing.render();
  try { return Buffer.from(image.asPng()); } finally { image.free(); drawing.free(); }
}

export async function actCard(year, pos) {
  const a = await fetchAct(year, pos);
  if (!a?.title) return null;
  const cat = category(a.type, a.title);
  const e = isDead(a) ? null : a.entryIntoForce;
  const today = new Date().toISOString().slice(0, 10);
  if (daysBetween(a.promulgation || `${year}-01-01`, today) > CARD_DAYS && !(e >= today)) return null;
  return card({
    sig: signature(a),
    title: shortTitle(a.title).replace(/ - /g, ' – '),
    ...(e ? { label: e >= today ? 'Wchodzi w życie' : 'Obowiązuje od', value: fmtDate(e), green: true } : { label: 'Dziennik Ustaw', value: cat.label }),
  });
}

export async function lawCard(slug, comparison) {
  const law = lawBySlug(slug);
  const a = law && await fetchAct(law.year, law.pos);
  if (!a?.title) return null;
  const changes = await withExactDates(law, changesOf(a));
  const next = nearest(changes), last = changes.find(c => !c.next);
  const sig = comparison ? 'Stare i nowe brzmienie' : 'Historia zmian';
  if (next) return card({ sig, title: law.name, label: next.count > 1 ? 'Najbliższe zmiany' : 'Najbliższa zmiana', value: fmtDate(next.date), green: true });
  return card({ sig, title: law.name, label: last ? 'Ostatnia zmiana' : 'Ustawa', value: last ? fmtDate(last.date) : signature(law) });
}

export async function projectCard(term, number) {
  const p = await fetchProcess(term, number);
  if (!p || p.eli || p.closed) return null;   // zakończone prace mają zwykły obrazek
  return card({
    sig: `Druk nr ${p.number}`,
    title: p.title,
    label: `Projekt ustawy, ${p.term}. kadencja Sejmu`,
    value: projectState(p).label,
  });
}

export default async function handler(req, res) {
  const { type, a, b } = req.query;
  const fallback = () => {
    res.statusCode = 302;
    res.setHeader('Location', '/og-image.png');
    res.setHeader('Cache-Control', 'public, max-age=86400, s-maxage=604800');
    res.end();
  };
  try {
    let el = null;
    if (type === 'akt' && /^\d{4}$/.test(a) && /^\d{1,5}$/.test(b)) el = await actCard(Number(a), Number(b));
    if (type === 'projekt' && /^\d{1,2}$/.test(a) && /^\d{1,5}$/.test(b)) el = await projectCard(Number(a), b);
    if (type === 'egzamin' && /^\d{4}$/.test(a) && /^\d{1,3}$/.test(b)) {
      const q = find(a, b);
      if (q) el = card({ sig: `Pytanie ${q.n}`, title: plainQ(q), label: `Egzamin na aplikację ${q.e}`, value: DOMAINS[q.d]?.label || 'Sprawdź odpowiedź' });
    }
    if (type === 'ustawa' && /^[a-z0-9-]{2,80}$/.test(a)) el = await lawCard(a, b === 'porownanie');
    if (!el) return fallback();
    // Ta sama treść daje ten sam obrazek, a rysowanie zajmuje procesor
    const key = createHash('sha256').update(JSON.stringify(el)).digest('hex');
    const png = Buffer.from(await remember('og', `1|${key}`, 60 * 86400, async () => (await renderPng(el)).toString('base64')), 'base64');
    res.statusCode = 200;
    res.setHeader('Content-Type', 'image/png');
    // Akty się nie zmieniają; projekty zmieniają etap, a ustawy najbliższą datę, więc krócej
    res.setHeader('Cache-Control', `public, max-age=86400, s-maxage=${['projekt', 'ustawa'].includes(type) ? 86400 : 604800}, stale-while-revalidate=${type === 'ustawa' ? 86400 : 604800}`);
    res.setHeader('X-Robots-Tag', 'noindex');
    return res.end(png);
  } catch (e) {
    console.error(e);
    return fallback();
  }
}
