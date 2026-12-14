// Widżet „Nowe przepisy” do osadzenia na innych stronach (iframe): /widzet?temat=podatek&liczba=5&motyw=auto
// Opis i kod do skopiowania: /dla-stron

import { SITE, actUrl, category, effectiveText, esc, fetchRecent, fmtShort, matchesTopic, send, todayPl } from './_lib.js';

export default async function handler(req, res) {
  const temat = String(req.query.temat || '').trim().slice(0, 120);
  const liczba = Math.min(10, Math.max(3, Number(req.query.liczba) || 5));
  const motyw = ['jasny', 'ciemny'].includes(req.query.motyw) ? req.query.motyw : 'auto';
  const today = todayPl();

  let acts = [];
  let failed = false;
  try {
    acts = (await fetchRecent(temat ? 90 : 30)).filter(a => !temat || matchesTopic(a, temat)).slice(0, liczba);
  } catch (e) {
    console.error(e);
    failed = true;
  }

  const scheme = motyw === 'jasny' ? 'light' : motyw === 'ciemny' ? 'dark' : 'light dark';
  const dark = `--bg:#121916;--ink:#e8ece9;--muted:#9aa59f;--line:#26302b;--green:#6fd3a2`;
  const html = `<!DOCTYPE html>
<html lang="pl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex">
<title>Nowe przepisy – ZmiennikPrawny</title>
<style>
:root{--bg:#fff;--ink:#0f1a14;--muted:#5b6660;--line:#e4e2dc;--green:#005130;color-scheme:${scheme}}
${motyw === 'ciemny' ? `:root{${dark}}` : motyw === 'auto' ? `@media (prefers-color-scheme:dark){:root{${dark}}}` : ''}
*{box-sizing:border-box;margin:0;padding:0}
body{font:14px/1.45 system-ui,-apple-system,"Segoe UI",Roboto,Arial,sans-serif;background:var(--bg);color:var(--ink)}
.w{border:1px solid var(--line);border-radius:14px;overflow:hidden}
.h{display:flex;align-items:center;gap:8px;padding:11px 14px;border-bottom:1px solid var(--line);font-weight:700}
.h img{width:22px;height:22px;border-radius:6px}
.h small{margin-left:auto;font-weight:500;color:var(--muted);font-size:12px}
ul{list-style:none}
li{border-bottom:1px solid var(--line)}
a.i{display:block;padding:10px 14px;text-decoration:none;color:inherit}
a.i:hover .t{color:var(--green);text-decoration:underline}
.t{display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;font-weight:600}
.m{display:block;color:var(--muted);font-size:12.5px;margin-top:2px}
.f{display:flex;justify-content:space-between;gap:8px;padding:9px 14px;font-size:12px;color:var(--muted)}
.f{align-items:center}.f a{color:var(--green);font-weight:600;text-decoration:none;padding:8px 0;margin:-8px 0}
.e{padding:16px 14px;color:var(--muted)}
</style></head><body>
<div class="w">
<div class="h"><img src="${SITE}/icon-192.png" alt="">Nowe przepisy${temat ? `: ${esc(temat)}` : ''}<small>Dziennik Ustaw</small></div>
${failed ? '<p class="e">Nie udało się pobrać danych. Spróbuj za chwilę.</p>'
    : acts.length ? `<ul>${acts.map(a => {
      const eff = a.entryIntoForce ? effectiveText(a.entryIntoForce, today) : null;
      const meta = [category(a.type, a.title).label, a.promulgation ? fmtShort(a.promulgation) : null, eff].filter(Boolean).join(' · ');
      return `<li><a class="i" href="${actUrl(a)}" target="_blank" rel="noopener"><span class="t">${esc(a.title)}</span><span class="m">${esc(meta)}</span></a></li>`;
    }).join('')}</ul>`
    : '<p class="e">Brak nowych aktów na ten temat w ostatnich 90 dniach.</p>'}
<div class="f"><span>Dane: API Sejmu RP</span><a href="${SITE}/akty" target="_blank" rel="noopener">ZmiennikPrawny →</a></div>
</div>
</body></html>`;

  return send(res, failed ? 503 : 200, html, 'text/html', 1800, {
    'Content-Security-Policy': "frame-ancestors *; default-src 'none'; img-src https://app.zmiennikprawny.pl; style-src 'unsafe-inline'",
  });
}
