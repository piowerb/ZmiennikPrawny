// Obrazki podglądu linku (1200×630) dla stron aktów i projektów – to, co widać po wklejeniu linku
// na LinkedInie, Facebooku czy w Messengerze:
//   /og/akt/2026/1586.png      → zielona karta z tytułem aktu, sygnaturą i datą wejścia w życie
//   /og/projekt/10/2644.png    → zielona karta z tytułem projektu, numerem druku i etapem
// Czcionka Inter (licencja SIL OFL, plik api/_og/LICENSE-Inter.txt) i logo leżą w api/_og.
// Rysowanie: satori (układ → SVG) i resvg (SVG → PNG). Plik api/_og/resvg.wasm to kopia
// node_modules/@resvg/resvg-wasm/index_bg.wasm – leży obok, żeby na pewno trafił na serwer.
// Satori potrzebuje też pliku hb.wasm z harfbuzzjs, którego Vercel sam nie wykrywa – jest dopisany
// w vercel.json (functions → api/og.js → includeFiles). Bez niego funkcja pada przy starcie.

import { readFileSync } from 'node:fs';
import satori from 'satori';
import { Resvg, initWasm } from '@resvg/resvg-wasm';
import { category, fetchAct, fmtDate, isDead, shortTitle, signature } from './_lib.js';
import { PHASES, fetchProcess } from './_projekty.js';
import { DOMAINS, find, plainQ } from './_egzamin.js';

const asset = name => readFileSync(new URL(`./_og/${name}`, import.meta.url));
let cache = null;
function assets() {
  if (!cache) {
    cache = {
      fonts: [
        { name: 'Inter', data: asset('inter-700-latin.woff'), weight: 700, style: 'normal' },
        { name: 'InterExt', data: asset('inter-700-latin-ext.woff'), weight: 700, style: 'normal' },
        { name: 'Inter', data: asset('inter-500-latin.woff'), weight: 500, style: 'normal' },
        { name: 'InterExt', data: asset('inter-500-latin-ext.woff'), weight: 500, style: 'normal' },
      ],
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

function titleSize(t) {
  const n = t.length;
  return n <= 60 ? 64 : n <= 100 ? 56 : n <= 150 ? 48 : n <= 210 ? 42 : 38;
}
const clipTitle = t => (t.length > 260 ? `${t.slice(0, 259).replace(/\s+\S*$/, '')}…` : t);

/** Karta: logo, etykieta, tytuł, na dole dwie informacje. */
export function card({ label, title, left, right }) {
  const { logo } = assets();
  const t = clipTitle(title);
  return h('div', {
    width: '100%', height: '100%', display: 'flex', flexDirection: 'column', justifyContent: 'space-between',
    padding: '56px 64px', background: 'linear-gradient(135deg, #005130 0%, #003d24 100%)', color: '#ffffff', fontFamily: 'Inter, InterExt',
  },
  h('div', { display: 'flex', alignItems: 'center', justifyContent: 'space-between' },
    h('div', { display: 'flex', alignItems: 'center', gap: '18px' },
      { type: 'img', props: { src: logo, width: 64, height: 64, style: { borderRadius: '16px' } } },
      h('div', { fontSize: '34px', fontWeight: 700, letterSpacing: '-0.02em' }, 'ZmiennikPrawny')),
    h('div', { display: 'flex', fontSize: '26px', fontWeight: 500, padding: '10px 22px', borderRadius: '999px', background: 'rgba(255,255,255,0.14)', color: '#e6f4ed' }, label)),
  h('div', { display: 'flex', fontSize: `${titleSize(t)}px`, fontWeight: 700, lineHeight: 1.18, letterSpacing: '-0.015em', maxHeight: '340px', overflow: 'hidden' }, t),
  h('div', { display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '24px' },
    h('div', { display: 'flex', fontSize: '30px', fontWeight: 500, color: '#cfe9dc' }, left),
    right ? h('div', { display: 'flex', fontSize: '28px', fontWeight: 700, padding: '12px 24px', borderRadius: '16px', background: '#e6f4ed', color: '#005130' }, right) : null));
}

let wasmReady = null;
export async function renderPng(element) {
  wasmReady ||= initWasm(asset('resvg.wasm'));
  await wasmReady;
  const svg = await satori(element, { width: 1200, height: 630, fonts: assets().fonts });
  return Buffer.from(new Resvg(svg, { fitTo: { mode: 'width', value: 1200 } }).render().asPng());
}

export async function actCard(year, pos) {
  const a = await fetchAct(year, pos);
  if (!a?.title) return null;
  const cat = category(a.type, a.title);
  const e = isDead(a) ? null : a.entryIntoForce;
  const today = new Date().toISOString().slice(0, 10);
  return card({
    label: cat.label,
    title: shortTitle(a.title),
    left: signature(a),
    right: e ? `${e >= today ? 'Wchodzi w życie' : 'Obowiązuje od'} ${fmtDate(e)} r.` : null,
  });
}

export async function projectCard(term, number) {
  const p = await fetchProcess(term, number);
  if (!p) return null;
  const stage = p.eli ? 'Ustawa ogłoszona' : p.closed ? 'Prace zakończone' : PHASES[p.phase]?.label;
  return card({
    label: 'Projekt ustawy',
    title: p.title,
    left: `Druk nr ${p.number} · ${p.term}. kadencja Sejmu`,
    right: stage,
  });
}

export default async function handler(req, res) {
  const { type, a, b } = req.query;
  const fallback = () => {
    res.statusCode = 302;
    res.setHeader('Location', '/og-image.png');
    res.setHeader('Cache-Control', 'public, max-age=300, s-maxage=3600');
    res.end();
  };
  try {
    let el = null;
    if (type === 'akt' && /^\d{4}$/.test(a) && /^\d{1,5}$/.test(b)) el = await actCard(Number(a), Number(b));
    if (type === 'projekt' && /^\d{1,2}$/.test(a) && /^\d{1,5}$/.test(b)) el = await projectCard(Number(a), b);
    if (type === 'egzamin' && /^\d{4}$/.test(a) && /^\d{1,3}$/.test(b)) {
      const q = find(a, b);
      if (q) el = card({ label: `Aplikacja ${q.e} · pytanie ${q.n}`, title: plainQ(q), left: DOMAINS[q.d]?.label || 'Egzamin na aplikację', right: 'Sprawdź odpowiedź' });
    }
    if (!el) return fallback();
    const png = await renderPng(el);
    res.statusCode = 200;
    res.setHeader('Content-Type', 'image/png');
    // Akty się nie zmieniają; projekty zmieniają etap, więc krócej
    res.setHeader('Cache-Control', `public, max-age=86400, s-maxage=${type === 'projekt' ? 86400 : 604800}, stale-while-revalidate=604800`);
    res.setHeader('X-Robots-Tag', 'noindex');
    return res.end(png);
  } catch (e) {
    console.error(e);
    return fallback();
  }
}
