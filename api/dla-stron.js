// /dla-stron – widżet „Nowe przepisy” i kanały RSS dla kancelarii, biur rachunkowych, kół naukowych i blogów.

import { CHEV, SITE, esc, fetchRecent, page, send, slugify, topicsOf } from './_lib.js';

export default async function handler(req, res) {
  let topics = [];
  try {
    const count = new Map();
    for (const a of await fetchRecent(90)) for (const t of topicsOf(a)) count.set(t, (count.get(t) || 0) + 1);
    topics = [...count].sort((x, y) => y[1] - x[1]).slice(0, 12).map(([t]) => t);
  } catch (e) {
    console.error(e);
  }

  const snippet = `<iframe src="${SITE}/widzet?liczba=5" title="Nowe przepisy z Dziennika Ustaw" width="100%" height="500" style="border:0;max-width:480px" loading="lazy"></iframe>
<p><a href="${SITE}/akty">Nowe akty prawne – ZmiennikPrawny</a></p>`;

  const body = `
<h1>Nowe przepisy na Twojej stronie</h1>
<p class="lead">Darmowy widżet z najnowszymi aktami z Dziennika Ustaw – dla kancelarii, biur rachunkowych, kół naukowych i blogów. Wklejasz kod raz, a lista aktualizuje się sama. Bez ciasteczek i śledzenia odwiedzających.</p>

<h2>1. Wybierz, co ma pokazywać</h2>
<form id="f" class="facts">
<label class="fact"><dt>Temat (opcjonalnie)</dt><dd><input id="temat" list="tematy" placeholder="np. podatek, prawo pracy" style="width:100%;font:inherit;padding:6px 8px;border:1px solid var(--line);border-radius:8px;background:transparent;color:inherit"></dd></label>
<label class="fact"><dt>Liczba aktów</dt><dd><select id="liczba" style="font:inherit;padding:6px 8px;border:1px solid var(--line);border-radius:8px;background:transparent;color:inherit"><option>3</option><option selected>5</option><option>8</option><option>10</option></select></dd></label>
<label class="fact"><dt>Motyw</dt><dd><select id="motyw" style="font:inherit;padding:6px 8px;border:1px solid var(--line);border-radius:8px;background:transparent;color:inherit"><option value="auto">jak w systemie</option><option value="jasny">jasny</option><option value="ciemny">ciemny</option></select></dd></label>
</form>
<datalist id="tematy">${topics.map(t => `<option value="${esc(t)}">`).join('')}</datalist>

<h2>2. Skopiuj kod i wklej na stronę</h2>
<pre id="code">${esc(snippet)}</pre>
<div style="margin-top:10px"><button class="btn primary" id="copy" type="button" style="display:inline-flex;cursor:pointer;font:inherit;font-weight:600">Kopiuj kod</button></div>

<h2>Podgląd</h2>
<iframe id="prev" src="/widzet?liczba=5" title="Podgląd widżetu" width="100%" height="500" style="border:0;max-width:480px" loading="lazy"></iframe>

<h2>Kanały RSS</h2>
<p>Do czytnika RSS, Slacka, Teams albo automatyzacji (Zapier, Make, n8n):</p>
<ul class="list">
<li><a href="/rss"><span class="c"><span class="t">Wszystkie nowe akty</span><span class="m url">${SITE}/rss</span></span>${CHEV}</a></li>
<li><a href="/rss?rodzaj=ustawa"><span class="c"><span class="t">Tylko ustawy</span><span class="m url">${SITE}/rss?rodzaj=ustawa</span></span>${CHEV}</a></li>
<li><a href="/rss?rodzaj=rozporzadzenie"><span class="c"><span class="t">Tylko rozporządzenia</span><span class="m url">${SITE}/rss?rodzaj=rozporzadzenie</span></span>${CHEV}</a></li>
${topics.slice(0, 8).map(t => `<li><a href="/rss?temat=${encodeURIComponent(t)}"><span class="c"><span class="t">Temat: ${esc(t)}</span><span class="m url">${SITE}/rss?temat=${esc(t)}</span></span>${CHEV}</a></li>`).join('')}
</ul>
<p style="margin-top:12px;font-size:14px;color:var(--muted)">Dowolny temat: dopisz <code>?temat=…</code>, kilka tematów oddziel przecinkiem. Strony tematów: ${topics.slice(0, 4).map(t => `<a href="/akty/temat/${slugify(t)}">${esc(t)}</a>`).join(', ')}.</p>

<h2>Kalendarz wejść w życie</h2>
<p>Ustawy i rozporządzenia w dniu wejścia w życie, w Kalendarzu Google, Apple albo Outlooku – także dla wybranego tematu: <a href="/kalendarz">dodaj kalendarz</a>.</p>

<div class="box">Widżet, RSS i kalendarz są darmowe. Dane pochodzą z oficjalnego API Sejmu RP, a ZmiennikPrawny nie jest serwisem Sejmu. Pytania: <span id="mail">kontakt [at] zmiennikprawny.pl</span>.</div>

<script>
// Adres e-mail składany dopiero w przeglądarce – boty czytające sam kod HTML go nie zobaczą.
(function(){var f=document.getElementById('f');f&&f.addEventListener('submit',function(e){e.preventDefault();});})();
(function(){var m=document.getElementById('mail');if(!m)return;var e=['kontakt',['zmiennikprawny','pl'].join('.')].join('\x40');var a=document.createElement('a');a.href='mai'+'lto:'+e;a.textContent=e;m.replaceWith(a);})();
(function(){
  var site=${JSON.stringify(SITE)};
  var $=function(id){return document.getElementById(id)};
  function update(){
    var p=new URLSearchParams();
    var t=$('temat').value.trim(); if(t) p.set('temat',t);
    p.set('liczba',$('liczba').value);
    if($('motyw').value!=='auto') p.set('motyw',$('motyw').value);
    var src='/widzet?'+p.toString();
    var h=Math.round(90+Number($('liczba').value)*82);
    var link=t?site+'/akty/temat/'+encodeURIComponent(t.toLowerCase().replace(/ł/g,'l').normalize('NFD').replace(/[\\u0300-\\u036f]/g,'').replace(/[^a-z0-9]+/g,'-').replace(/^-+|-+$/g,'')):site+'/akty';
    var code='<iframe src="'+site+src+'" title="Nowe przepisy z Dziennika Ustaw" width="100%" height="'+h+'" style="border:0;max-width:480px" loading="lazy"></iframe>\\n<p><a href="'+link+'">Nowe akty prawne'+(t?': '+t.replace(/[<>&"]/g,''):'')+' – ZmiennikPrawny</a></p>';
    $('code').textContent=code; $('prev').src=src; $('prev').height=h;
  }
  ['temat','liczba','motyw'].forEach(function(id){$(id).addEventListener('change',update)});
  $('copy').addEventListener('click',function(){
    navigator.clipboard&&navigator.clipboard.writeText($('code').textContent).then(function(){$('copy').textContent='Skopiowano';setTimeout(function(){$('copy').textContent='Kopiuj kod'},1800)});
  });
})();
</script>`;

  return send(res, 200, page({
    title: 'Widżet „Nowe przepisy” i kanały RSS z Dziennika Ustaw | ZmiennikPrawny',
    description: 'Darmowy widżet z najnowszymi aktami prawnymi na stronę kancelarii, biura rachunkowego lub bloga oraz kanały RSS według tematów. Dane z API Sejmu RP, bez ciasteczek.',
    path: '/dla-stron',
    back: { href: '/akty', label: 'Nowe akty' },
    body,
  }), 'text/html', 21600);
}
