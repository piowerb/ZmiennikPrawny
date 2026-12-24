// Publiczna baza pytań z egzaminów wstępnych na aplikację adwokacką i radcowską:
//   /egzamin                         – start: egzaminy, dziedziny, tryby ćwiczeń
//   /egzamin/2026                    – 150 pytań z danego egzaminu
//   /egzamin/dziedzina/prawo-karne   – pytania z jednej dziedziny
//   /egzamin/2026/1                  – jedno pytanie: klikasz odpowiedź, widzisz wynik i podstawę prawną
// Ćwiczenia z zapisem postępów są w aplikacji (#/nauka); te strony do nich prowadzą („Ćwicz w aplikacji”).

import { LANDING, SITE, clip, esc, notFound, page, plural, row, send } from './_lib.js';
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

const CSS = `
.lata{display:flex;flex-wrap:wrap;gap:0 24px}
.lata a{display:inline-flex;align-items:center;min-height:44px;border-bottom:2px solid transparent;text-decoration:none;color:var(--ink)}
.lata a:hover{color:var(--green)}
.lata a[aria-current]{border-color:var(--green);font-weight:600}
.dz a[aria-current]{font-weight:600}
.top{display:flex;align-items:center;justify-content:space-between;min-height:44px}
.pyt{max-width:720px;margin:0 auto}
.pyt>*+*{margin-top:20px}
.pyt .bar{margin-top:0}
h1.q{font-size:21px;line-height:1.32;letter-spacing:-.012em;margin-top:8px}
.opts{display:grid;gap:10px}
.opt{width:100%;display:flex;align-items:center;gap:12px;min-height:56px;padding:12px 16px;border:1px solid #7b8a82;border-radius:10px;background:#fff;color:var(--ink);font:inherit;line-height:1.38;text-align:left;cursor:pointer;transition:background var(--ruch),border-color var(--ruch)}
.opt:hover{border-color:var(--ink);background:var(--soft)}
.opts.done .opt{cursor:default;background:#fff;border-color:var(--line);color:var(--muted)}
.opts.done .opt.ok{border-color:var(--green);background:var(--mint);color:var(--ink);font-weight:600}
.opts.done .opt.bad{border-color:var(--red);background:#fbeceb;color:var(--ink)}
.res{border:0!important}
.res summary{display:inline;color:var(--green);text-decoration:underline;text-decoration-thickness:1px;text-underline-offset:3px;font-weight:400}
.res summary::after{content:none}
.res[open] summary{display:none}
.res p{margin:0 0 8px;padding:0}
.src p+p{margin-top:8px}
@media (min-width:640px){h1.q{font-size:26px;line-height:1.25}}
`;

const breadcrumbLd = items => ({
  '@context': 'https://schema.org',
  '@type': 'BreadcrumbList',
  itemListElement: items.map(([name, item], i) => ({ '@type': 'ListItem', position: i + 1, name, item })),
});

const source = y => `<div class="src small"><p>Odpowiedzi uwzględniają stan prawny z dnia egzaminu – część przepisów mogła się od tego czasu zmienić.</p><p>Źródło pytań i odpowiedzi: Ministerstwo Sprawiedliwości, zestaw pytań testowych na egzamin wstępny na aplikację adwokacką i radcowską${y ? ` ${esc(y)}` : ''} (gov.pl), licencja <a href="${LICENSE_URL}" rel="license noopener">CC BY-SA 4.0</a>. Treść pytań udostępniamy na tej samej licencji. ZmiennikPrawny nie jest serwisem Ministerstwa Sprawiedliwości.</p></div>`;

const pytan = n => `${n} ${plural(n, 'pytanie', 'pytania', 'pytań')}`;
const modes = () => `<section><h2>Ćwicz w aplikacji</h2><p>Krótkie serie po 20 pytań albo cały egzamin na czas. Postępy zapisują się w przeglądarce, bez konta.</p><p style="margin-top:14px"><a class="btn" href="${APP_LEARN}">Otwórz egzamin w aplikacji</a></p></section>`;

const yearLinks = current => `<nav class="lata" aria-label="Rok egzaminu"><a href="/egzamin"${current === 'all' ? ' aria-current="page"' : ''}>Wszystkie lata</a>${years().map(y => `<a href="/egzamin/${y}"${current === y ? ' aria-current="page"' : ''}>${y}</a>`).join('')}</nav>`;

const domainList = countOf => `<section><h2>Dziedziny</h2><ul class="list">${Object.entries(DOMAINS).filter(([d]) => countOf(d))
  .map(([d, m]) => row({ href: `/egzamin/dziedzina/${m.slug}`, title: m.label, info: pytan(countOf(d)) })).join('')}</ul></section>`;

const questionList = (title, list, kind) => `<section><h2>${title}</h2><ul class="list">${list.map(q => row({ href: questionPath(q), number: `pytanie ${q.n}`, title: clip(plainQ(q), 180), info: kind(q) })).join('')}</ul></section>`;

function hubPage(res) {
  const all = bank().questions;
  const ys = years();
  const body = `
<h1>Testy na aplikację adwokacką i radcowską</h1>
<p class="lead">${all.length} oficjalnych pytań z egzaminów ${ys[ys.length - 1]}–${ys[0]}, z poprawną odpowiedzią i podstawą prawną. Za darmo, bez konta.</p>
${yearLinks('all')}
<p><a class="btn primary" href="/egzamin/${ys[0]}/1">Zacznij od pierwszego pytania</a></p>
${domainList(d => all.filter(q => q.d === d).length)}
${modes()}
${source('')}`;
  return send(res, 200, page({
    title: `Pytania na aplikację adwokacką i radcowską z odpowiedziami (${ys[ys.length - 1]}–${ys[0]}) | ZmiennikPrawny`,
    description: `${all.length} oficjalnych pytań z egzaminu wstępnego na aplikację adwokacką i radcowską z lat ${ys[ys.length - 1]}–${ys[0]}: poprawne odpowiedzi i podstawa prawna. Za darmo, bez konta. Ćwicz testy online.`,
    path: '/egzamin',
    body,
    css: CSS,
    jsonLd: [breadcrumbLd([['ZmiennikPrawny', `${LANDING}/`], ['Egzamin na aplikację', `${SITE}/egzamin`]])],
  }), 'text/html', 86400);
}

function yearPage(res, y) {
  const list = byYear(y);
  if (!list.length) return notFound(res, 'Nie ma takiego egzaminu w bazie');
  const body = `
<h1>Egzamin na aplikację adwokacką i radcowską ${esc(y)}: pytania z odpowiedziami</h1>
<p class="lead">Wszystkie ${list.length} pytań testowych z egzaminu wstępnego w ${esc(y)} r. Kliknij pytanie, wybierz odpowiedź i sprawdź wynik z podstawą prawną.</p>
${yearLinks(y)}
<p><a class="btn primary" href="/egzamin/${y}/1">Rozwiązuj po kolei</a></p>
${questionList(`Pytania 1–${list.length}`, list, q => DOMAINS[q.d]?.label || '')}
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
<h1>${esc(m.label)}: pytania z egzaminu na aplikację adwokacką i radcowską</h1>
<p class="lead">${pytan(n)} z ${esc(m.gen)} z egzaminów ${years().slice().reverse().join(', ')}, każde z poprawną odpowiedzią i podstawą prawną.</p>
<p><a class="btn primary" href="${questionPath(list[0])}">Zacznij od najnowszego pytania</a></p>
${years().map(y => { const l = list.filter(q => q.e === y); return l.length ? questionList(`Egzamin ${y}`, l, () => '') : ''; }).join('')}
${domainList(x => (x === d ? 0 : all.filter(q => q.d === x).length))}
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
<div class="pyt">
<div class="top"><a href="/egzamin/${y}">Wszystkie pytania</a><span>${q.n} z ${list.length}</span></div>
<div class="bar" aria-hidden="true"><i style="width:${(q.n / list.length * 100).toFixed(1)}%"></i></div>
<p class="small">Egzamin ${esc(q.e)}, pytanie ${q.n}. <a href="/egzamin/dziedzina/${m.slug}" style="color:inherit">${esc(m.label)}</a></p>
<h1 class="q">${esc(q.q)}</h1>
<ul class="opts" id="opts">${q.o.map((o, i) => `<li><button class="opt" type="button" data-i="${i}"><span>${LETTERS[i].toLowerCase()})</span> <span>${esc(o)}</span></button></li>`).join('')}</ul>
<details class="res" id="res">
<summary>Pokaż poprawną odpowiedź</summary>
<p id="verdict"><b>Prawidłowa odpowiedź: ${LETTERS[q.a].toLowerCase()}) ${esc(correct)}</b></p>
${basis ? `<p>Podstawa prawna: ${esc(basis)}</p>` : ''}
<p class="small">Stan prawny z dnia egzaminu (${esc(q.e)}).</p>
<p>Chcesz wyjaśnienia? Zapytaj w <a href="https://chatgpt.com/?q=${ask}" target="_blank" rel="noopener nofollow">ChatGPT</a> albo <a href="https://www.google.com/search?udm=50&amp;q=${ask}" target="_blank" rel="noopener nofollow">Google AI</a>. Pytanie będzie już wpisane.</p>
</details>
<nav class="btns" aria-label="Pytania">
${prev ? `<a class="btn prev" href="${questionPath(prev)}">Poprzednie</a>` : ''}
${next ? `<a class="btn primary next" href="${questionPath(next)}">Następne pytanie</a>` : '<a class="btn primary next" href="/egzamin">Inne testy</a>'}
</nav>
${modes()}
${source(y)}
</div>
<script>
(function(){
  var ok=${q.a}, opts=document.getElementById('opts'), res=document.getElementById('res'), v=document.getElementById('verdict');
  if(!opts||!res)return;
  opts.addEventListener('click',function(e){
    var b=e.target.closest('.opt'); if(!b||opts.classList.contains('done'))return;
    var i=+b.getAttribute('data-i'); opts.classList.add('done');
    opts.querySelectorAll('.opt').forEach(function(x){var j=+x.getAttribute('data-i');x.setAttribute('aria-pressed',j===i);if(j===ok)x.classList.add('ok');else if(j===i)x.classList.add('bad');});
    v.insertAdjacentText('afterbegin',i===ok?'Dobrze. ':'Źle. ');
    res.open=true;
  });
  document.addEventListener('keydown',function(e){if(e.metaKey||e.ctrlKey||e.altKey||/INPUT|TEXTAREA/.test(e.target.tagName))return;var k=e.key.toLowerCase(),i='abc'.indexOf(k);if(i<0)i='123'.indexOf(k);if(i>=0){var b=opts.querySelector('[data-i="'+i+'"]');b&&b.click();}else if((e.key==='ArrowRight'||e.key==='Enter')&&opts.classList.contains('done')){var n=document.querySelector('.next');n&&(location.href=n.href);}else if(e.key==='ArrowLeft'){var p=document.querySelector('.prev');p&&(location.href=p.href);}});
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
    robots: 'noindex, follow', // w Google wystarczą zestawy pytań: cały egzamin i dziedzina
    body,
    css: CSS,
    image: `${SITE}/og/egzamin/${y}/${q.n}`,
    jsonLd,
    ogType: 'article',
  }), 'text/html', 604800);
}
