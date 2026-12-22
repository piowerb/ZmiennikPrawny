// Publiczna baza pytań z egzaminów wstępnych na aplikację adwokacką i radcowską – w wyglądzie Nauki z aplikacji:
//   /egzamin                         – start: egzaminy, dziedziny, tryby ćwiczeń
//   /egzamin/2026                    – 150 pytań z danego egzaminu
//   /egzamin/dziedzina/prawo-karne   – pytania z jednej dziedziny
//   /egzamin/2026/1                  – jedno pytanie jak w quizie: klikasz odpowiedź, widzisz wynik i podstawę prawną
// Ćwiczenia z zapisem postępów są w aplikacji (#/nauka); te strony do nich prowadzą („Ćwicz w aplikacji”).

import { LANDING, SITE, clip, esc, notFound, page, plural, send } from './_lib.js';
import { svg } from './_icons.js';
import {
  APP_LEARN, DOMAINS, LETTERS, LICENSE_URL, bank, byDomain, byYear, domainBySlug, find, plainQ, questionPath, years,
} from './_egzamin.js';

export default async function handler(req, res) {
  const { rok, nr, dziedzina } = req.query;
  if (dziedzina) return domainPage(res, String(dziedzina));
  if (rok && nr) return questionPage(res, String(rok), String(nr));
  if (rok) return yearPage(res, String(rok));
  return hubPage(res);
}

const DOMAIN_ICON = { karne: 'gavel', cywilne: 'handshake', gospodarcze: 'store', administracyjne: 'landmark', pracy: 'briefcase', konstytucja: 'scroll-text', zawody: 'scale' };

// Wygląd jak w Nauce (src/app/components/Learn.tsx): miętowa karta startowa, przełącznik egzaminów,
// siatka dziedzin, karty trybów, pytanie z dużymi przyciskami odpowiedzi.
const CSS = `
main .wrap>*+*{margin-top:24px}
.sec{font-size:12px;font-weight:600;letter-spacing:.05em;text-transform:uppercase;color:var(--muted);margin-bottom:8px}
.hero{border:1px solid var(--ai-line);background:var(--ai-bg);border-radius:24px;padding:20px}
.badge{display:inline-flex;align-items:center;gap:6px;border-radius:999px;background:var(--mint);color:var(--green);padding:4px 10px;font-size:12px;font-weight:600}
.hero h1{font-size:22px;line-height:1.25;letter-spacing:-.01em;margin-top:12px;text-wrap:balance}
.hero .sub{margin-top:6px;font-size:14px;color:var(--muted);text-wrap:pretty}
.stats{display:flex;flex-wrap:wrap;gap:6px;margin-top:14px}
.stats span{display:inline-flex;align-items:center;gap:6px;border-radius:999px;background:var(--bg);border:1px solid var(--ai-line);padding:4px 10px;font-size:13px;color:var(--ink2)}
.stats b{color:var(--ink)}
.go{margin-top:18px;display:flex;align-items:center;gap:12px;border-radius:16px;background:#005130;color:#fff;padding:14px 16px;text-decoration:none;box-shadow:0 10px 24px -14px rgba(0,81,48,.8)}
.go:hover{background:#00633b}
@media (prefers-color-scheme:dark){.go{background:#1f7a52}.go:hover{background:#23885c}}
.go .ic{width:40px;height:40px;flex:none;display:grid;place-items:center;border-radius:12px;background:rgba(255,255,255,.15)}
.go .tx{flex:1;min-width:0}.go b{display:block;font-weight:600}.go small{display:block;font-size:13px;color:#fff}
.seg{display:grid;grid-auto-flow:column;grid-auto-columns:1fr;gap:4px;border-radius:12px;background:#f3f4f6;padding:4px}
@media (prefers-color-scheme:dark){.seg{background:var(--soft)}}
.seg a{display:grid;place-items:center;min-height:38px;border-radius:8px;font-size:14px;font-weight:500;color:#4b5563;text-decoration:none}
.seg a:hover{color:var(--ink)}
@media (prefers-color-scheme:dark){.seg a{color:var(--muted)}}
.seg a[aria-current]{background:var(--bg);color:var(--green);box-shadow:0 1px 2px rgba(0,0,0,.08)}
@media (prefers-color-scheme:dark){.seg a[aria-current]{background:#26302b}}
.dgrid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px}
@media (min-width:640px){.dgrid{grid-template-columns:repeat(4,minmax(0,1fr))}}
.dch{display:flex;align-items:center;gap:8px;min-height:52px;padding:10px 12px;border-radius:12px;border:1px solid var(--line);text-decoration:none;color:var(--ink2);font-size:14px;font-weight:500;line-height:1.25}
.dch:hover{border-color:var(--green);background:var(--ai-bg)}
.dch[aria-current]{border-color:var(--green);background:var(--mint);color:var(--green)}
.dch svg{flex:none;color:var(--green)}
@media (max-width:359px){.dch svg{display:none}.dch{padding:10px;overflow-wrap:anywhere}}
.dch small{display:block;font-size:12px;font-weight:400;color:var(--muted)}
@media (prefers-color-scheme:light){.dch[aria-current] small{color:#4b5563}}
.modes{display:grid;gap:10px}
@media (min-width:640px){.modes{grid-template-columns:1fr 1fr}}
.mode{display:flex;align-items:center;gap:12px;border-radius:16px;border:1px solid var(--line);padding:14px;text-decoration:none;color:var(--ink)}
.mode:hover{border-color:var(--green);background:var(--ai-bg)}
.mode .ic{width:44px;height:44px;flex:none;display:grid;place-items:center;border-radius:12px;background:var(--mint);color:var(--green)}
.mode .tx{flex:1;min-width:0}.mode b{display:block;font-weight:600;line-height:1.3}
.mode span.d{display:block;font-size:13px;color:var(--muted);line-height:1.35}
.mode span.m{display:block;margin-top:2px;font-size:12px;font-weight:500;color:var(--green)}
.mode .chev{color:var(--chev)}
.qlist{list-style:none;margin:0 -20px}
.qlist li+li{border-top:1px solid var(--line)}
.qlist a{display:flex;align-items:flex-start;gap:12px;padding:14px 20px;text-decoration:none;color:var(--ink)}
.qlist a:hover{background:var(--soft)}
.num{width:30px;height:30px;flex:none;display:grid;place-items:center;border-radius:999px;background:#f3f4f6;color:#374151;font-size:13px;font-weight:600;font-variant-numeric:tabular-nums}
@media (prefers-color-scheme:dark){.num{background:#1a221e;color:#c9d1cc}}
.qlist .t{flex:1;min-width:0}
.qlist .t span{display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;font-size:15px;line-height:1.4}
.qlist .t small{display:block;margin-top:4px;font-size:12px;color:var(--muted)}
.qlist .chev{color:var(--chev);margin-top:5px}
.top{display:flex;align-items:center;justify-content:space-between;gap:12px;font-size:14px;color:var(--muted)}
.top a{display:inline-flex;align-items:center;gap:4px;min-height:40px;text-decoration:none;color:var(--muted)}
.top a:hover{color:var(--green)}
.top b{font-weight:500;color:var(--ink2);font-variant-numeric:tabular-nums}
.bar{height:6px;border-radius:999px;background:#f3f4f6;overflow:hidden}
@media (prefers-color-scheme:dark){.bar{background:#1a221e}}
.bar i{display:block;height:100%;border-radius:999px;background:var(--green)}
main .wrap>.bar{margin-top:6px}
.qmeta{font-size:12px;color:var(--muted)}
main .wrap>.qmeta+h1{margin-top:6px}
h1.q{font-size:18px;font-weight:600;line-height:1.4;text-wrap:pretty}
.opts{display:grid;gap:10px;list-style:none}
main .wrap>h1.q+.opts{margin-top:16px}
.opt{width:100%;display:flex;align-items:flex-start;gap:12px;text-align:left;border-radius:12px;border:1px solid var(--line);background:transparent;padding:14px;min-height:52px;font:inherit;color:var(--ink);cursor:pointer;line-height:1.4}
.opt:hover{border-color:var(--green);background:var(--ai-bg)}
.vh{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%);white-space:nowrap}
.opt .l{width:28px;height:28px;flex:none;display:grid;place-items:center;border-radius:999px;background:#f3f4f6;color:#374151;font-size:14px;font-weight:600}
@media (prefers-color-scheme:dark){.opt .l{background:#1a221e;color:#c9d1cc}}
.opt .o{padding-top:3px}
.opt.ok{border-color:#1f7a52;background:var(--mint)}
.opt.ok .l{background:#005130;color:#fff}
.opt.bad{border-color:#f87171;background:#fef2f2}
.opt.bad .l{background:#dc2626;color:#fff}
.opt.dim{opacity:.6}
@media (prefers-color-scheme:dark){.opt.bad{background:rgba(69,10,10,.4);border-color:rgba(248,113,113,.6)}.opt.ok .l{background:#1f7a52}}
.opts.done .opt{cursor:default}
.opts.done .opt:hover{background:inherit}
.res{border-radius:16px;border:1px solid var(--ai-line);background:var(--ai-bg);padding:14px 16px}
.res summary{cursor:pointer;font-weight:600;color:var(--green);min-height:40px;display:flex;align-items:center;list-style:none}
.res summary::-webkit-details-marker{display:none}
.res[open] summary{display:none}
.res .verdict{font-weight:600;color:var(--green)}
.res .verdict.no{color:#b91c1c}
@media (prefers-color-scheme:dark){.res .verdict.no{color:#fca5a5}}
.res p+p{margin-top:6px}
.res .lb{font-size:14px;color:var(--ink2)}.res .lb span{color:var(--muted)}
.res .st{font-size:12px;color:var(--muted)}
.ask{display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-top:12px}
@media (max-width:480px){.ask{grid-template-columns:1fr}}
.ask a{display:flex;align-items:center;justify-content:center;gap:8px;min-height:44px;border-radius:12px;border:1px solid var(--line);background:var(--bg);font-size:14px;font-weight:500;text-decoration:none;color:var(--ink2)}
.ask a:hover{border-color:var(--green);color:var(--green)}
.nav2{display:flex;gap:12px}
.nav2 a{display:flex;align-items:center;justify-content:center;gap:6px;min-height:48px;border-radius:12px;text-decoration:none;font-weight:500}
.nav2 .prev{padding:0 16px;border:1px solid var(--line);color:var(--ink2)}
.nav2 .prev:hover{border-color:var(--green);color:var(--green)}
.nav2 .next{flex:1;background:#005130;color:#fff}
.nav2 .next:hover{background:#00633b}
@media (prefers-color-scheme:dark){.nav2 .next{background:#1f7a52}}
@media (max-width:359px){.nav2 .prev span{display:none}}
.src{font-size:12px;line-height:1.55;color:var(--muted);border-top:1px solid var(--line);padding-top:14px}
.src a{color:inherit}
.src p+p{margin-top:6px}
`;

const breadcrumbLd = items => ({
  '@context': 'https://schema.org',
  '@type': 'BreadcrumbList',
  itemListElement: items.map(([name, item], i) => ({ '@type': 'ListItem', position: i + 1, name, item })),
});

const source = y => `<div class="src"><p>Odpowiedzi uwzględniają stan prawny z dnia egzaminu – część przepisów mogła się od tego czasu zmienić.</p><p>Źródło pytań i odpowiedzi: Ministerstwo Sprawiedliwości, zestaw pytań testowych na egzamin wstępny na aplikację adwokacką i radcowską${y ? ` ${esc(y)}` : ''} (gov.pl), licencja <a href="${LICENSE_URL}" rel="license noopener">CC BY-SA 4.0</a>. Treść pytań udostępniamy na tej samej licencji. ZmiennikPrawny nie jest serwisem Ministerstwa Sprawiedliwości.</p></div>`;

const chev = () => svg('chevron-right', 16, 'class="chev"');
const modes = () => `<section><p class="sec">Ćwicz w aplikacji</p><div class="modes">
<a class="mode" href="${APP_LEARN}"><span class="ic">${svg('zap')}</span><span class="tx"><b>Szybka seria</b><span class="d">20 pytań, najpierw te jeszcze nierozwiązane</span><span class="m">Postępy zapisują się w przeglądarce</span></span>${chev()}</a>
<a class="mode" href="${APP_LEARN}"><span class="ic">${svg('timer')}</span><span class="tx"><b>Egzamin próbny</b><span class="d">150 pytań na czas, wynik na końcu</span><span class="m">Jak na prawdziwym egzaminie</span></span>${chev()}</a>
</div></section>`;

function segYears(current) {
  return `<nav class="seg" aria-label="Egzamin"><a href="/egzamin"${current === 'all' ? ' aria-current="page"' : ''}>Wszystkie</a>${years().map(y => `<a href="/egzamin/${y}"${current === y ? ' aria-current="page"' : ''}>${y}</a>`).join('')}</nav>`;
}

// Pierwszy kafelek „Wszystkie” jak w Nauce – siatka 2×4 jest wtedy pełna
function domainGrid(current, countOf, all) {
  const allTile = `<a class="dch" href="${all.href}"${current === 'all' ? ' aria-current="page"' : ''}>${svg('layers', 18)}<span>${esc(all.label)}<small>${all.n} ${plural(all.n, 'pytanie', 'pytania', 'pytań')}</small></span></a>`;
  return `<div class="dgrid">${allTile}${Object.entries(DOMAINS).map(([d, m]) => {
    const n = countOf(d);
    return n ? `<a class="dch" href="/egzamin/dziedzina/${m.slug}"${current === d ? ' aria-current="page"' : ''}>${svg(DOMAIN_ICON[d], 18)}<span>${esc(m.label)}<small>${n} ${plural(n, 'pytanie', 'pytania', 'pytań')}</small></span></a>` : '';
  }).join('')}</div>`;
}

function qRow(q, { showYear = false } = {}) {
  const meta = [showYear ? `Egzamin ${q.e}` : null, DOMAINS[q.d]?.label].filter(Boolean).join(' · ');
  return `<li><a href="${questionPath(q)}"><span class="num">${q.n}</span><span class="t"><span>${esc(plainQ(q))}</span><small>${esc(meta)}</small></span>${chev()}</a></li>`;
}

function hubPage(res) {
  const all = bank().questions;
  const ys = years();
  const body = `
<section class="hero">
<span class="badge">${svg('graduation-cap', 14)}Egzamin na aplikację</span>
<h1>Testy na aplikację adwokacką i radcowską</h1>
<p class="sub">${all.length} oficjalnych pytań z egzaminów ${ys[ys.length - 1]}–${ys[0]}, z poprawną odpowiedzią i podstawą prawną. Za darmo, bez konta.</p>
<div class="stats"><span><b>${all.length}</b> pytań</span><span><b>${ys.length}</b> egzaminy</span><span><b>${Object.keys(DOMAINS).length}</b> dziedzin prawa</span></div>
<a class="go" href="/egzamin/${ys[0]}/1"><span class="ic">${svg('zap')}</span><span class="tx"><b>Zacznij od pierwszego pytania</b><small>Egzamin ${ys[0]} · pytanie 1 z ${byYear(ys[0]).length}</small></span>${svg('chevron-right')}</a>
</section>
<section><p class="sec">Egzamin</p>${segYears('all')}</section>
<section><p class="sec">Dziedziny prawa</p>${domainGrid('all', d => all.filter(q => q.d === d).length, { href: '/egzamin', label: 'Wszystkie', n: all.length })}</section>
${modes()}
${source('')}`;
  return send(res, 200, page({
    title: `Pytania na aplikację adwokacką i radcowską z odpowiedziami (${ys[ys.length - 1]}–${ys[0]}) | ZmiennikPrawny`,
    description: `${all.length} oficjalnych pytań z egzaminu wstępnego na aplikację adwokacką i radcowską z lat ${ys[ys.length - 1]}–${ys[0]}: poprawne odpowiedzi i podstawa prawna. Za darmo, bez konta. Ćwicz testy online.`,
    path: '/egzamin',
    body,
    css: CSS,
    back: { href: '/akty', label: 'Nowe akty' },
    jsonLd: [breadcrumbLd([['ZmiennikPrawny', `${LANDING}/`], ['Egzamin na aplikację', `${SITE}/egzamin`]])],
  }), 'text/html', 86400);
}

function yearPage(res, y) {
  const list = byYear(y);
  if (!list.length) return notFound(res, 'Nie ma takiego egzaminu w bazie');
  const body = `
<section class="hero">
<span class="badge">${svg('graduation-cap', 14)}Egzamin ${esc(y)}</span>
<h1>Egzamin na aplikację adwokacką i radcowską ${esc(y)} – pytania z odpowiedziami</h1>
<p class="sub">Wszystkie ${list.length} pytań testowych z egzaminu wstępnego w ${esc(y)} r. Kliknij pytanie, wybierz odpowiedź i sprawdź wynik z podstawą prawną.</p>
<a class="go" href="/egzamin/${y}/1"><span class="ic">${svg('zap')}</span><span class="tx"><b>Rozwiązuj po kolei</b><small>Od pytania 1 do ${list.length}</small></span>${svg('chevron-right')}</a>
</section>
<section><p class="sec">Egzamin</p>${segYears(y)}</section>
<section><p class="sec">Dziedziny w tym egzaminie</p>${domainGrid('all', d => list.filter(q => q.d === d).length, { href: `/egzamin/${y}`, label: 'Wszystkie', n: list.length })}</section>
<section><p class="sec">Pytania 1–${list.length}</p><ul class="qlist">${list.map(q => qRow(q)).join('')}</ul></section>
${modes()}
${source(y)}`;
  return send(res, 200, page({
    title: `Egzamin na aplikację adwokacką i radcowską ${y} – pytania i odpowiedzi | ZmiennikPrawny`,
    description: `Wszystkie ${list.length} pytań z egzaminu wstępnego na aplikację adwokacką i radcowską ${y} z poprawnymi odpowiedziami i podstawą prawną. Za darmo, bez konta.`,
    path: `/egzamin/${y}`,
    body,
    css: CSS,
    back: { href: '/egzamin', label: 'Egzamin' },
    jsonLd: [breadcrumbLd([['ZmiennikPrawny', `${LANDING}/`], ['Egzamin na aplikację', `${SITE}/egzamin`], [`Egzamin ${y}`, `${SITE}/egzamin/${y}`]])],
  }), 'text/html', 86400);
}

function domainPage(res, slug) {
  const d = domainBySlug(slug);
  if (!d) return notFound(res, 'Nie ma takiej dziedziny');
  const m = DOMAINS[d];
  const list = byDomain(d);
  const all = bank().questions;
  const n = list.length;
  const body = `
<section class="hero">
<span class="badge">${svg(DOMAIN_ICON[d], 14)}${esc(m.label)}</span>
<h1>${esc(m.label)} – pytania z egzaminu na aplikację adwokacką i radcowską</h1>
<p class="sub">${n} ${plural(n, 'pytanie', 'pytania', 'pytań')} z ${esc(m.gen)} z egzaminów ${years().slice().reverse().join(', ')}, każde z poprawną odpowiedzią i podstawą prawną.</p>
<a class="go" href="${questionPath(list[0])}"><span class="ic">${svg('zap')}</span><span class="tx"><b>Zacznij od najnowszego pytania</b><small>Egzamin ${list[0].e} · pytanie ${list[0].n}</small></span>${svg('chevron-right')}</a>
</section>
<section><p class="sec">Dziedziny prawa</p>${domainGrid(d, x => all.filter(q => q.d === x).length, { href: '/egzamin', label: 'Wszystkie', n: all.length })}</section>
${years().map(y => { const l = list.filter(q => q.e === y); return l.length ? `<section><p class="sec">Egzamin ${y} · ${l.length}</p><ul class="qlist">${l.map(q => qRow(q)).join('')}</ul></section>` : ''; }).join('')}
${modes()}
${source('')}`;
  return send(res, 200, page({
    title: `${m.label} – pytania na aplikację adwokacką i radcowską z odpowiedziami | ZmiennikPrawny`,
    description: `${n} ${plural(n, 'pytanie', 'pytania', 'pytań')} z ${m.gen} z egzaminów wstępnych na aplikację adwokacką i radcowską (${years().slice().reverse().join(', ')}) z poprawnymi odpowiedziami i podstawą prawną.`,
    path: `/egzamin/dziedzina/${m.slug}`,
    body,
    css: CSS,
    back: { href: '/egzamin', label: 'Egzamin' },
    jsonLd: [breadcrumbLd([['ZmiennikPrawny', `${LANDING}/`], ['Egzamin na aplikację', `${SITE}/egzamin`], [m.label, `${SITE}/egzamin/dziedzina/${m.slug}`]])],
  }), 'text/html', 86400);
}

function questionPage(res, y, nr) {
  if (!/^\d{4}$/.test(y) || !/^\d{1,3}$/.test(nr)) return notFound(res, 'Nie ma takiego pytania');
  const q = find(y, nr);
  if (!q) return notFound(res, `Nie ma pytania ${nr} z egzaminu ${y}`);
  const m = DOMAINS[q.d] || { label: q.d, slug: '' };
  const list = byYear(y);
  const prev = list.find(x => x.n === q.n - 1);
  const next = list.find(x => x.n === q.n + 1);
  const correct = q.o[q.a];
  const text = plainQ(q);
  const basis = q.b ? `${q.b}${/\.$/.test(q.b) ? '' : '.'}` : '';
  const ask = encodeURIComponent(`Wyjaśnij, dlaczego poprawna jest odpowiedź ${LETTERS[q.a]} w pytaniu z egzaminu wstępnego na aplikację adwokacką i radcowską (${q.e}):\n\n${q.q}\n${q.o.map((o, i) => `${LETTERS[i]}. ${o}`).join('\n')}\n\nPodstawa prawna: ${q.b} (stan prawny z dnia egzaminu ${q.e}). Napisz też, czy ten przepis zmienił się od tamtego czasu.`);

  const body = `
<div class="top"><a href="/egzamin/${y}">${svg('x', 16)}Wszystkie pytania</a><b>Egzamin ${esc(y)} · ${q.n}/${list.length}</b></div>
<div class="bar" aria-hidden="true"><i style="width:${(q.n / list.length * 100).toFixed(1)}%"></i></div>
<p class="qmeta">Egzamin ${esc(q.e)} · pytanie ${q.n} · <a href="/egzamin/dziedzina/${m.slug}" style="color:inherit">${esc(m.label)}</a></p>
<h1 class="q">${esc(q.q)}</h1>
<ul class="opts" id="opts">${q.o.map((o, i) => `<li><button class="opt" type="button" data-i="${i}"><span class="l">${LETTERS[i]}<span class="vh">.</span></span> <span class="o">${esc(o)}</span></button></li>`).join('')}</ul>
<details class="res" id="res">
<summary>Pokaż poprawną odpowiedź</summary>
<p class="verdict" id="verdict">Poprawna odpowiedź: ${LETTERS[q.a]} – ${esc(correct)}</p>
${basis ? `<p class="lb"><span>Podstawa prawna: </span>${esc(basis)}</p>` : ''}
<p class="st">Stan prawny z dnia egzaminu (${esc(q.e)}).</p>
<div class="ask"><a href="https://chatgpt.com/?q=${ask}" target="_blank" rel="noopener nofollow">Wyjaśnij z ChatGPT ${svg('external-link', 16)}</a><a href="https://www.google.com/search?udm=50&amp;q=${ask}" target="_blank" rel="noopener nofollow">Wyjaśnij z Google AI ${svg('external-link', 16)}</a></div>
</details>
<nav class="nav2" aria-label="Pytania">
${prev ? `<a class="prev" href="${questionPath(prev)}" aria-label="Poprzednie pytanie">${svg('chevron-left', 16)}<span>Poprzednie</span></a>` : ''}
${next ? `<a class="next" href="${questionPath(next)}">Dalej: pytanie ${next.n} ${svg('chevron-right', 16)}</a>` : `<a class="next" href="/egzamin">Koniec egzaminu – inne testy ${svg('chevron-right', 16)}</a>`}
</nav>
${modes()}
${source(y)}
<script>
(function(){
  var ok=${q.a}, opts=document.getElementById('opts'), res=document.getElementById('res'), v=document.getElementById('verdict');
  if(!opts||!res)return;
  opts.addEventListener('click',function(e){
    var b=e.target.closest('.opt'); if(!b||opts.classList.contains('done'))return;
    var i=+b.getAttribute('data-i'); opts.classList.add('done');
    opts.querySelectorAll('.opt').forEach(function(x){var j=+x.getAttribute('data-i');x.setAttribute('aria-pressed',j===i);x.classList.add(j===ok?'ok':(j===i?'bad':'dim'));if(j===ok)x.querySelector('.l').innerHTML='&#10003;';if(j===i&&j!==ok)x.querySelector('.l').innerHTML='&#10005;';});
    if(i===ok){v.textContent='Dobrze!';}else{v.classList.add('no');}
    res.open=true;
  });
  document.addEventListener('keydown',function(e){if(e.metaKey||e.ctrlKey||e.altKey||/INPUT|TEXTAREA/.test(e.target.tagName))return;var k=e.key.toLowerCase(),i='abc'.indexOf(k);if(i<0)i='123'.indexOf(k);if(i>=0){var b=opts.querySelector('[data-i="'+i+'"]');b&&b.click();}else if((e.key==='ArrowRight'||e.key==='Enter')&&opts.classList.contains('done')){var n=document.querySelector('.nav2 .next');n&&(location.href=n.href);}else if(e.key==='ArrowLeft'){var p=document.querySelector('.nav2 .prev');p&&(location.href=p.href);}});
})();
</script>`;

  const description = clip(`Egzamin na aplikację adwokacką i radcowską ${y}, pytanie ${q.n}: ${text}. Poprawna odpowiedź: ${LETTERS[q.a]} – ${correct}${q.b ? ` (${q.b})` : ''}.`, 158);
  const jsonLd = [
    {
      '@context': 'https://schema.org',
      '@type': 'Quiz',
      name: `Egzamin wstępny na aplikację adwokacką i radcowską ${y} – pytanie ${q.n}`,
      about: { '@type': 'Thing', name: m.label },
      educationalLevel: 'egzamin wstępny na aplikację prawniczą',
      inLanguage: 'pl',
      license: LICENSE_URL,
      isBasedOn: 'Ministerstwo Sprawiedliwości – zestaw pytań testowych na egzamin wstępny na aplikację adwokacką i radcowską',
      hasPart: [{
        '@type': 'Question',
        eduQuestionType: 'Multiple choice',
        text: q.q,
        learningResourceType: 'Practice problem',
        suggestedAnswer: q.o.map((o, i) => (i === q.a ? null : { '@type': 'Answer', position: i, text: o })).filter(Boolean),
        acceptedAnswer: { '@type': 'Answer', position: q.a, text: correct, ...(q.b ? { answerExplanation: { '@type': 'Comment', text: `Podstawa prawna: ${q.b}` } } : {}) },
      }],
    },
    breadcrumbLd([['ZmiennikPrawny', `${LANDING}/`], ['Egzamin na aplikację', `${SITE}/egzamin`], [`Egzamin ${y}`, `${SITE}/egzamin/${y}`], [`Pytanie ${q.n}`, `${SITE}${questionPath(q)}`]]),
  ];

  return send(res, 200, page({
    title: `${clip(text, 70)} – aplikacja ${y}, pytanie ${q.n}`,
    description,
    path: questionPath(q),
    body,
    css: CSS,
    back: { href: `/egzamin/${y}`, label: `Egzamin ${y}` },
    image: `${SITE}/og/egzamin/${y}/${q.n}`,
    jsonLd,
    ogType: 'article',
  }), 'text/html', 604800);
}
