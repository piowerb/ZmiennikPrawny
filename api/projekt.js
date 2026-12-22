// Projekty ustaw dla ludzi i Google:
//   /projekty          – projekty, nad którymi trwają prace, pogrupowane według etapu
//   /projekt/10/3157   – jeden projekt: etap, opis Kancelarii Sejmu, przebieg prac
// Strona projektu działa zawsze – także gdy ustawa została już ogłoszona (wtedy prowadzi do aktu)
// albo prace się zakończyły – żeby raz zaindeksowany adres nie kończył się błędem.

import { CHEV, LANDING, SITE, clip, daysBetween, esc, fmtDate, fmtNum, icon, notFound, page, plural, send, serverError, todayPl } from './_lib.js';
import {
  PHASES, PHASE_ORDER, appProjectUrl, fetchProcess, fetchProjectList, firstSentence, projectPath, sejmUrl,
} from './_projekty.js';
import { stageInfo } from '../src/shared/etapy.js';

const INFO = '<svg class="ico" viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 8h.01"/></svg>';

export default async function handler(req, res) {
  try {
    if (req.query.number) return await projectPage(res, req.query.term, req.query.number);
    return await listPage(res);
  } catch (e) {
    return serverError(res, e);
  }
}

const breadcrumbLd = items => ({
  '@context': 'https://schema.org',
  '@type': 'BreadcrumbList',
  itemListElement: items.map(([name, item], i) => ({ '@type': 'ListItem', position: i + 1, name, item })),
});
const dateOnly = d => (d ? fmtDate(String(d).slice(0, 10)) : '');
const num = d => (d ? fmtNum(d) : '');

const PILL = { signed: 'n', president: 'u', senate: 'o', sejm: 'r', veto: 'x', tribunal: 'x' };
const badges = p => `<span class="pills"><span class="pill ${PILL[p.phase] || ''}">${esc(PHASES[p.phase]?.chip || '')}</span>${p.urgent ? '<span class="pill x">Pilny</span>' : ''}${p.eu ? '<span class="pill b">Prawo UE</span>' : ''}${p.author ? `<span class="pill plain">${esc(p.author)}</span>` : ''}</span>`;

function projectItem(p) {
  const about = firstSentence(p.description);
  return `<li><a href="${projectPath(p)}"><span class="c">${badges(p)}<span class="t">${esc(p.title)}</span>${about ? `<span class="d">${esc(about.charAt(0).toUpperCase() + about.slice(1))}</span>` : ''}<span class="m"><b>Druk nr ${esc(p.number)}</b>${p.lastStage ? `<i></i>${esc(p.lastStage)}${p.lastDate ? `, ${num(p.lastDate)}` : ''}` : ''}</span></span>${CHEV}</a></li>`;
}

async function listPage(res) {
  const { updated, projects } = await fetchProjectList();
  const groups = PHASE_ORDER.map(ph => [ph, projects.filter(p => p.phase === ph)]).filter(([, l]) => l.length);
  const count = ph => projects.filter(p => p.phase === ph).length;

  const body = `
<h1>Projekty ustaw – na jakim są etapie</h1>
<p class="lead">Projekty ustaw, nad którymi trwają prace (ruch w ostatnich 120 dniach): ${projects.length} ${plural(projects.length, 'projekt', 'projekty', 'projektów')}, w tym ${count('president')} u Prezydenta i ${count('senate')} w Senacie. Dane: API Sejmu RP${updated ? `, aktualizacja ${esc(dateOnly(updated))} r.` : '.'}</p>
<div class="months">${groups.map(([ph, l]) => `<a href="#${ph}">${esc(PHASES[ph].chip)} · ${l.length}</a>`).join('')}</div>
${groups.map(([ph, list]) => `<p class="day" id="${ph}">${esc(PHASES[ph].label)}<span> · ${list.length}</span><small>${esc(PHASES[ph].hint)}</small></p><ul class="list">${list.map(projectItem).join('')}</ul>`).join('')}
<div class="box">Projekty z wyszukiwarką i filtrami znajdziesz w <a href="${SITE}/#/projekty">aplikacji ZmiennikPrawny</a>, w zakładce „Projekty”. Gdy ustawa zostanie ogłoszona, pojawi się na liście <a href="/akty">nowych aktów</a>.</div>`;

  return send(res, 200, page({
    title: 'Projekty ustaw – na jakim są etapie (Sejm, Senat, Prezydent) | ZmiennikPrawny',
    description: `${projects.length} projektów ustaw w toku: które czekają na podpis Prezydenta, które są w Senacie, a które w Sejmie. Opis, etap i przebieg prac. Dane z API Sejmu RP.`,
    path: '/projekty',
    body,
    back: { href: '/akty', label: 'Nowe akty' },
    jsonLd: [breadcrumbLd([['ZmiennikPrawny', `${LANDING}/`], ['Projekty ustaw', `${SITE}/projekty`]])],
  }), 'text/html', 3600);
}

const ROMAN = ['', 'I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI', 'XII', 'XIII', 'XIV', 'XV'];
const addDays = (iso, n) => new Date(Date.parse(`${String(iso).slice(0, 10)}T12:00:00Z`) + n * 864e5).toISOString().slice(0, 10);

/** Orientacyjny termin na kolejny krok (z dat w przebiegu prac). */
function deadlineNote(p, today) {
  if (p.eli || p.closed) return '';
  const last = test => [...p.stages].reverse().find(test);
  if (p.phase === 'president') {
    const s = last(x => x.type === 'ToPresident' && x.date);
    if (!s) return '';
    const d = addDays(s.date, 21);
    const left = daysBetween(today, d);
    return left >= 0 ? `Termin na decyzję: ${num(d)} (zostało ${left} ${left === 1 ? 'dzień' : 'dni'})` : `Termin 21 dni minął ${num(d)}`;
  }
  if (p.phase === 'senate') {
    const s = last(x => /uchwalono/i.test(x.decision || '') && x.date);
    if (!s) return '';
    const d = addDays(s.date, 30);
    return daysBetween(today, d) >= 0 ? `Stanowisko Senatu orientacyjnie do ${num(d)}` : '';
  }
  return '';
}

async function projectPage(res, termRaw, numberRaw) {
  const term = Number(termRaw);
  const number = String(numberRaw || '');
  if (!Number.isInteger(term) || term < 1 || term > 30 || !/^[0-9]{1,5}(-[A-Z])?$/i.test(number)) return notFound(res, 'Nie ma takiego projektu');

  const p = await fetchProcess(term, number);
  if (!p) return notFound(res, `Nie ma projektu ustawy – druk nr ${number}, ${term}. kadencja`);
  return send(res, 200, renderProject(p), 'text/html', !p.eli && !p.closed ? 3600 : 86400);
}

export function renderProject(p, today = todayPl()) {
  const ph = PHASES[p.phase];
  const eliM = p.eli && p.eli.match(/^DU\/(\d{4})\/(\d+)$/);
  const stage = eliM ? { chip: 'Ogłoszona', label: 'Ustawa ogłoszona', hint: `Dz.U. ${eliM[1]} poz. ${eliM[2]}`, cls: 'n' }
    : p.closed ? { chip: 'Zakończony', label: 'Prace zakończone', hint: `Bez uchwalenia ustawy${p.closureDate ? `, ${dateOnly(p.closureDate)}` : ''}`, cls: '' }
      : { chip: ph.chip, label: ph.label, hint: ph.hint, cls: PILL[p.phase] || '' };
  const note = deadlineNote(p, today);
  const sig = `druk nr ${p.number}`;
  const desc = p.description ? p.description.charAt(0).toUpperCase() + p.description.slice(1) : null;
  const stages = [...p.stages].reverse(); // jak w aplikacji: najnowszy etap na górze
  const fact = (label, value, small = '') => `<div class="fact"><dt>${label}</dt><dd>${value}${small ? `<small>${small}</small>` : ''}</dd></div>`;

  const body = `
<div class="pills"><span class="pill ${stage.cls}">${esc(stage.chip)}</span>${p.urgent ? '<span class="pill x">Pilny</span>' : ''}${p.eu ? '<span class="pill b">Prawo UE</span>' : ''}${p.author ? `<span class="pill plain">${esc(p.author)}</span>` : ''}</div>
<h1>${esc(p.title)}</h1>

<dl class="facts">
${fact('Etap', esc(stage.label), esc([stage.hint, note].filter(Boolean).join(' · ')))}
${fact('Ostatnia zmiana', esc(p.lastStage || '—'), p.lastDate ? num(p.lastDate) : '')}
${fact('Druk sejmowy', `nr ${esc(p.number)}`, `${ROMAN[p.term] || p.term} kadencja Sejmu`)}
${fact('Wpłynął do Sejmu', p.started ? num(p.started) : '—', p.author ? `Projekt ${esc(p.author.toLowerCase())}` : '')}
</dl>

${eliM ? `<div class="box"><b>Ustawa została ogłoszona</b> w Dzienniku Ustaw jako Dz.U. ${eliM[1]} poz. ${eliM[2]}. <a href="/akt/${eliM[1]}/${eliM[2]}">Zobacz datę wejścia w życie i tekst</a>.</div>` : ''}

${desc ? `<div><h2>O czym jest projekt</h2><p class="lead">${esc(desc)}</p><p class="note-s" style="margin-top:6px">Opis: Kancelaria Sejmu. Treść projektu może się jeszcze zmienić w trakcie prac.</p></div>` : ''}

${stages.length ? `<div><h2>Przebieg prac</h2><ol class="tl">${stages.map((s, i) => {
    const info = stageInfo(s.name, s.decision);
    const hint = [info?.hint, info?.decisionHint].filter(Boolean).join(' ');
    // Ikona trzyma się ostatniego słowa, żeby nie spadała sama do nowej linii
    const words = s.name.split(' ');
    const last = words.pop();
    const name = hint ? `${esc(words.join(' '))} <span style="white-space:nowrap">${esc(last)}${INFO}</span>` : esc(s.name);
    const head = `<span class="w">${name}</span><span class="when">${info?.where ? `<b class="where">${esc(info.where)}</b> · ` : ''}${s.date ? num(s.date) : 'bez daty'}${s.decision ? ` · ${esc(s.decision)}` : ''}</span>`;
    // Kliknięcie w etap rozwija objaśnienie; najnowszy etap jest rozwinięty od razu
    return `<li${i === 0 ? ' class="first"' : ''}>${hint ? `<details class="why"${i === 0 ? ' open' : ''}><summary>${head}</summary><span class="hint">${esc(hint)}</span></details>` : head}</li>`;
  }).join('')}</ol><p class="note-s" style="margin-top:10px">Kliknij etap, żeby zobaczyć, co oznacza. Objaśnienia są uproszczone – na podstawie Konstytucji i Regulaminu Sejmu.</p></div>` : ''}

<div class="btns">
${eliM ? `<a class="btn primary" href="/akt/${eliM[1]}/${eliM[2]}">${icon('pdf')} Ogłoszona ustawa</a>` : `<a class="btn primary" href="${sejmUrl(p)}" rel="noopener">${icon('ext')} Przebieg prac na sejm.gov.pl</a>`}
<div class="row">
${p.rcl ? `<a class="btn" href="${esc(p.rcl)}" rel="noopener">${icon('ext')} Projekt w RCL (prace rządu)</a>` : ''}
${eliM ? `<a class="btn" href="${sejmUrl(p)}" rel="noopener">${icon('ext')} Przebieg prac na sejm.gov.pl</a>` : ''}
<a class="btn" href="${appProjectUrl(p)}">${icon('app')} Otwórz w aplikacji</a>
</div>
</div>

<p class="note-s">${eliM ? 'Ustawa jest już ogłoszona – wiążący jest jej tekst w Dzienniku Ustaw, a nie treść projektu.' : 'Projekt ustawy nie jest jeszcze prawem – obowiązuje dopiero ustawa ogłoszona w Dzienniku Ustaw.'} <a href="/projekty">Wszystkie projekty ustaw</a> · <a href="/akty">Nowe akty</a></p>`;

  const description = clip(`Etap: ${stage.label.toLowerCase()}${p.lastDate ? ` (${dateOnly(p.lastDate)} r.)` : ''}. ${p.title}, ${sig}. ${firstSentence(p.description, 120)}`.replace(/\s+/g, ' ').trim(), 158);
  return page({
    title: `${clip(p.title, 82)} – ${sig}, etap prac`,
    description,
    path: projectPath(p),
    body,
    ogType: 'article',
    back: { href: '/projekty', label: 'Projekty' },
    image: `${SITE}/og/projekt/${p.term}/${p.number}`,
    jsonLd: [breadcrumbLd([['ZmiennikPrawny', `${LANDING}/`], ['Projekty ustaw', `${SITE}/projekty`], [`Druk nr ${p.number}`, `${SITE}${projectPath(p)}`]])],
  });
}
