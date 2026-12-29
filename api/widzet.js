// Widżet „Nowe przepisy” do osadzenia na innych stronach (iframe): /widzet?temat=podatek&liczba=5&motyw=auto
// Strona jest gotowym plikiem dla wszystkich. Temat, liczbę aktów i motyw ustawia skrypt, a akty na temat bierze z /widzet.json.
// Opis i kod do skopiowania: /dla-stron

import { createHash } from 'node:crypto';
import { SITE, actUrl, category, effectiveText, esc, fetchRecent, fmtShort, issuingBody, send, todayPl, topicsOf } from './_lib.js';

const MAX = 10, DEFAULT = 5;
const metaOf = (a, today) => {
  const eff = a.entryIntoForce ? effectiveText(a.entryIntoForce, today) : null;
  return [category(a.type, a.title).label, a.promulgation ? fmtShort(a.promulgation) : null, eff].filter(Boolean).join(', ').toLowerCase();
};
const SCRIPT = `(function(){
var p=new URLSearchParams(location.search),t=(p.get('temat')||'').trim().slice(0,120),n=Math.min(${MAX},Math.max(3,Number(p.get('liczba'))||${DEFAULT})),m=p.get('motyw');
if(m==='jasny'||m==='ciemny')document.documentElement.className=m;
var u=document.getElementById('l');
function show(){[].forEach.call(u.children,function(li,i){li.hidden=i>=n})}
if(!t)return show();
document.getElementById('n').textContent='Nowe przepisy: '+t;u.textContent='';
fetch('/widzet.json').then(function(r){return r.json()}).then(function(all){
var parts=t.toLowerCase().split(/\\s*,\\s*/).filter(Boolean).map(function(x){return x.split(/\\s+/)});
var list=all.filter(function(a){return parts.some(function(w){return w.every(function(x){return a.s.indexOf(x)>=0})})}).slice(0,n);
if(!list.length)return note('Brak nowych aktów na ten temat w ostatnich 90 dniach.');
list.forEach(function(a){var li=document.createElement('li'),k=document.createElement('a'),x=document.createElement('span'),y=document.createElement('span');
k.className='i';k.href=a.u;k.target='_blank';k.rel='noopener';x.className='t';x.textContent=a.t;y.className='m';y.textContent=a.m;k.append(x,y);li.append(k);u.append(li)})
}).catch(function(){note('Nie udało się pobrać danych. Spróbuj za chwilę.')});
function note(s){var li=document.createElement('li');li.className='e';li.textContent=s;u.append(li)}
})()`;
const CSP = `frame-ancestors *; default-src 'none'; connect-src 'self'; img-src https://app.zmiennikprawny.pl; style-src 'unsafe-inline'; script-src 'sha256-${createHash('sha256').update(SCRIPT, 'utf8').digest('base64')}'`;

export default async function handler(req, res) {
  const today = todayPl();
  if (req.query.dane) {
    try {
      const all = (await fetchRecent(90)).map(a => ({
        t: a.title, u: actUrl(a), m: metaOf(a, today), s: [a.title, issuingBody(a) || '', ...topicsOf(a)].join(' | ').toLowerCase(),
      }));
      return send(res, 200, JSON.stringify(all), 'application/json', 3600);
    } catch (e) { console.error(e); return send(res, 503, '[]', 'application/json'); }
  }

  let acts = [];
  let failed = false;
  try {
    acts = (await fetchRecent(30)).slice(0, MAX);
  } catch (e) {
    console.error(e);
    failed = true;
  }

  const dark = `--bg:#1c2320;--ink:#f0f3f1;--muted:#b4beb8;--line:#3a4640;--green:#6fd3a2`;
  const html = `<!DOCTYPE html>
<html lang="pl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex">
<title>Nowe przepisy – ZmiennikPrawny</title>
<style>
:root{--bg:#fff;--ink:#14211b;--muted:#55635b;--line:#dfe5e1;--green:#005130;color-scheme:light dark}
@media (prefers-color-scheme:dark){:root:not(.jasny){${dark}}}
.ciemny{${dark};color-scheme:dark}.jasny{color-scheme:light}
*{box-sizing:border-box;margin:0;padding:0}
body{font:15px/1.45 system-ui,sans-serif;background:var(--bg);color:var(--ink)}
.w{border:1px solid var(--line);border-radius:10px;overflow:hidden}
.h{display:flex;align-items:center;gap:8px;padding:11px 14px;border-bottom:1px solid var(--line);font-weight:600}
.h img{width:22px;height:22px;border-radius:6px}
.h small{margin-left:auto;font-weight:400;color:var(--muted);font-size:13px}
ul{list-style:none}
li{border-bottom:1px solid var(--line)}
a.i{display:block;padding:10px 14px;text-decoration:none;color:inherit}
a.i:hover .t{color:var(--green);text-decoration:underline}
.t{display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}
.m{display:block;color:var(--muted);font-size:13px;margin-top:2px}
.f{display:flex;justify-content:space-between;gap:8px;padding:9px 14px;font-size:13px;color:var(--muted)}
.f{align-items:center}.f a{color:var(--green);font-weight:600;text-decoration:none;padding:8px 0;margin:-8px 0}
.e{padding:16px 14px;color:var(--muted)}
</style></head><body>
<div class="w">
<div class="h"><img src="${SITE}/icon-192.png" alt=""><span id="n">Nowe przepisy</span><small>Dziennik Ustaw</small></div>
${failed ? '<p class="e">Nie udało się pobrać danych. Spróbuj za chwilę.</p>'
    : `<ul id="l">${acts.map((a, i) => `<li${i >= DEFAULT ? ' hidden' : ''}><a class="i" href="${actUrl(a)}" target="_blank" rel="noopener"><span class="t">${esc(a.title)}</span><span class="m">${esc(metaOf(a, today))}</span></a></li>`).join('')}</ul>`}
<div class="f"><span>Dane: API Sejmu RP</span><a href="${SITE}/akty" target="_blank" rel="noopener">ZmiennikPrawny</a></div>
</div>
${failed ? '' : `<script>${SCRIPT}</script>`}
</body></html>`;

  return send(res, failed ? 503 : 200, html, 'text/html', 1800, {
    'Content-Security-Policy': CSP,
  });
}
