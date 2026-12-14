// Projekty ustaw dla ludzi i Google:
//   /projekty          – projekty, nad którymi trwają prace, pogrupowane według etapu
//   /projekt/10/3157   – jeden projekt: etap, opis Kancelarii Sejmu, przebieg prac
// Strona projektu działa zawsze – także gdy ustawa została już ogłoszona (wtedy prowadzi do aktu)
// albo prace się zakończyły – żeby raz zaindeksowany adres nie kończył się błędem.

import { LANDING, SITE, clip, esc, fmtDate, icon, notFound, page, plural, send, serverError } from './_lib.js';
import {
  PHASES, PHASE_ORDER, appProjectUrl, fetchProcess, fetchProjectList, firstSentence, projectPath, sejmUrl,
} from './_projekty.js';

export default async function handler(req, res) {
  try {
    if (req.query.number) return await projectPage(res, req.query.term, req.query.number);
    return await listPage(res);
  } catch (e) {
    return serverError(res, e);
  }
}

const crumbs = items => `<nav class="crumbs" aria-label="Okruszki">${items.map(([name, href]) =>
  href ? `<a href="${href}">${esc(name)}</a>` : `<span>${esc(name)}</span>`).join(' <span aria-hidden="true">›</span> ')}</nav>`;
const breadcrumbLd = items => ({
  '@context': 'https://schema.org',
  '@type': 'BreadcrumbList',
  itemListElement: items.map(([name, item], i) => ({ '@type': 'ListItem', position: i + 1, name, item })),
});
const dateOnly = d => (d ? fmtDate(String(d).slice(0, 10)) : '');

function projectItem(p) {
  const meta = [`Druk nr ${p.number}`, p.author, p.lastStage ? `${p.lastStage}${p.lastDate ? `, ${dateOnly(p.lastDate)} r.` : ''}` : null].filter(Boolean).join(' · ');
  const about = firstSentence(p.description);
  return `<li><a href="${projectPath(p)}"><span class="t">${esc(p.title)}</span>${about ? `<span class="m" style="color:var(--ink)">${esc(about)}</span>` : ''}<span class="m">${esc(meta)}</span></a></li>`;
}

async function listPage(res) {
  const { updated, projects } = await fetchProjectList();
  const groups = PHASE_ORDER.map(ph => [ph, projects.filter(p => p.phase === ph)]).filter(([, l]) => l.length);
  const count = ph => projects.filter(p => p.phase === ph).length;

  const body = `
${crumbs([['ZmiennikPrawny', `${LANDING}/`], ['Nowe akty', '/akty'], ['Projekty ustaw', null]])}
<h1>Projekty ustaw – na jakim są etapie</h1>
<p class="lead">Projekty ustaw, nad którymi w ostatnich 120 dniach trwały prace w Sejmie, Senacie albo u Prezydenta: ${projects.length} ${plural(projects.length, 'projekt', 'projekty', 'projektów')}, w tym ${count('president')} u Prezydenta i ${count('senate')} w Senacie. Dane: API Sejmu RP${updated ? `, aktualizacja ${esc(dateOnly(updated))} r.` : '.'}</p>
<div class="tags" style="margin-top:16px">${groups.map(([ph, l]) => `<a class="tag" href="#${ph}">${esc(PHASES[ph].label)} (${l.length})</a>`).join('')}</div>
${groups.map(([ph, list]) => `
<h2 id="${ph}" style="scroll-margin-top:16px">${esc(PHASES[ph].label)} · ${list.length}</h2>
<p style="font-size:14px;color:var(--muted);margin-bottom:6px">${esc(PHASES[ph].hint)}</p>
<ul class="list">${list.map(projectItem).join('')}</ul>`).join('')}
<div class="box">Projekty z powiadomieniami i wyszukiwarką znajdziesz w <a href="${SITE}/#/projekty">aplikacji ZmiennikPrawny</a>, w zakładce „Projekty”. Gdy ustawa zostanie ogłoszona, pojawi się na liście <a href="/akty">nowych aktów</a>.</div>`;

  return send(res, 200, page({
    title: 'Projekty ustaw – na jakim są etapie (Sejm, Senat, Prezydent) | ZmiennikPrawny',
    description: `${projects.length} projektów ustaw w toku: które czekają na podpis Prezydenta, które są w Senacie, a które w Sejmie. Opis, etap i przebieg prac. Dane z API Sejmu RP.`,
    path: '/projekty',
    body,
    jsonLd: [breadcrumbLd([['ZmiennikPrawny', `${LANDING}/`], ['Projekty ustaw', `${SITE}/projekty`]])],
  }), 'text/html', 3600);
}

async function projectPage(res, termRaw, numberRaw) {
  const term = Number(termRaw);
  const number = String(numberRaw || '');
  if (!Number.isInteger(term) || term < 1 || term > 30 || !/^[0-9]{1,5}(-[A-Z])?$/i.test(number)) return notFound(res, 'Nie ma takiego projektu');

  const p = await fetchProcess(term, number);
  if (!p) return notFound(res, `Nie ma projektu ustawy – druk nr ${number}, ${term}. kadencja`);

  const ph = PHASES[p.phase];
  const eliM = p.eli && p.eli.match(/^DU\/(\d{4})\/(\d+)$/);
  const status = eliM ? { label: 'Ustawa ogłoszona', cls: 'n', hint: `Ustawa została ogłoszona w Dzienniku Ustaw jako Dz.U. ${eliM[1]} poz. ${eliM[2]}.` }
    : p.closed ? { label: 'Prace zakończone', cls: 'i', hint: `Prace nad projektem zakończyły się${p.closureDate ? ` ${dateOnly(p.closureDate)} r.` : ''} bez uchwalenia ustawy (np. odrzucenie, wycofanie albo koniec kadencji).` }
      : { label: ph.label, cls: ph.cls, hint: ph.hint };

  const sig = `druk nr ${p.number}`;
  const lead = [
    `${p.author ? `${p.author} projekt ustawy` : 'Projekt ustawy'}, ${sig} (${p.term}. kadencja Sejmu).`,
    p.lastStage ? `Ostatni etap: ${p.lastStage.charAt(0).toLowerCase()}${p.lastStage.slice(1)}${p.lastDate ? ` (${dateOnly(p.lastDate)} r.)` : ''}.` : '',
  ].filter(Boolean).join(' ');

  const stages = p.stages.length ? `<h2>Przebieg prac</h2><ol class="list" style="list-style:none">${p.stages.map(s =>
    `<li><span style="display:block;padding:11px 2px"><span class="t">${esc(s.name)}</span><span class="m">${[s.date ? `${dateOnly(s.date)} r.` : null, s.decision].filter(Boolean).map(esc).join(' · ')}</span></span></li>`).join('')}</ol>` : '';

  const description = clip(`Etap: ${status.label.toLowerCase()}${p.lastDate ? ` (${dateOnly(p.lastDate)} r.)` : ''}. ${p.title}, ${sig}. ${firstSentence(p.description, 120)}`.replace(/\s+/g, ' ').trim(), 158);
  const title = `${clip(p.title, 82)} – ${sig}, etap prac`;

  const body = `
${crumbs([['ZmiennikPrawny', `${LANDING}/`], ['Projekty ustaw', '/projekty'], [`Druk nr ${p.number}`, null]])}
<div class="pills"><span class="pill ${status.cls}">${esc(status.label)}</span>${p.author ? `<span class="pill">${esc(p.author)}</span>` : ''}${p.urgent ? '<span class="pill u">Projekt pilny</span>' : ''}${p.eu ? '<span class="pill r">Wdraża prawo UE</span>' : ''}</div>
<h1>${esc(p.title)}</h1>
<p class="lead">${esc(lead)}</p>

<div class="box" style="margin-top:20px"><b>${esc(status.label)}.</b> ${esc(status.hint)}${eliM ? ` <a href="/akt/${eliM[1]}/${eliM[2]}">Zobacz stronę aktu, datę wejścia w życie i tekst</a>.` : ''}</div>

<dl class="facts">
<div class="fact"><dt>Numer druku</dt><dd>${esc(p.number)}</dd></div>
<div class="fact"><dt>Kadencja Sejmu</dt><dd>${p.term}.</dd></div>
${p.started ? `<div class="fact"><dt>Początek prac</dt><dd>${dateOnly(p.started)} r.</dd></div>` : ''}
${p.lastDate ? `<div class="fact"><dt>Ostatnia zmiana</dt><dd>${dateOnly(p.lastDate)} r.</dd></div>` : ''}
</dl>

${p.description ? `<h2>Czego dotyczy projekt</h2><div class="ai"><p>${esc(p.description).replace(/\n+/g, '</p><p>')}</p><p class="note">Opis przygotowany przez Kancelarię Sejmu.</p></div>` : ''}

${stages}

<div class="btns">
${eliM ? `<a class="btn primary" href="/akt/${eliM[1]}/${eliM[2]}">${icon('pdf')} Ogłoszona ustawa</a>` : `<a class="btn primary" href="${sejmUrl(p)}" rel="noopener">${icon('ext')} Przebieg prac na sejm.gov.pl</a>`}
<a class="btn" href="${appProjectUrl(p)}">${icon('app')} Otwórz w aplikacji</a>
${eliM ? `<a class="btn" href="${sejmUrl(p)}" rel="noopener">${icon('ext')} Przebieg prac na sejm.gov.pl</a>` : ''}
${p.rcl ? `<a class="btn" href="${esc(p.rcl)}" rel="noopener">${icon('ext')} Prace rządu (RCL)</a>` : ''}
</div>

<div class="box">Projekt ustawy nie jest jeszcze prawem – zaczyna obowiązywać dopiero ustawa ogłoszona w Dzienniku Ustaw. Wszystkie projekty w toku: <a href="/projekty">projekty ustaw</a>. Nowe akty: <a href="/akty">nowe akty z Dziennika Ustaw</a>.</div>`;

  const fresh = !eliM && !p.closed;
  return send(res, 200, page({
    title,
    description,
    path: projectPath(p),
    body,
    ogType: 'article',
    jsonLd: [breadcrumbLd([['ZmiennikPrawny', `${LANDING}/`], ['Projekty ustaw', `${SITE}/projekty`], [`Druk nr ${p.number}`, `${SITE}${projectPath(p)}`]])],
  }), 'text/html', fresh ? 3600 : 86400);
}
