// Projekty ustaw dla ludzi i Google:
//   /projekty          – projekty, nad którymi trwają prace, pogrupowane według etapu
//   /projekt/10/3157   – jeden projekt: etap, opis Kancelarii Sejmu, przebieg prac
// Strona projektu działa zawsze – także gdy ustawa została już ogłoszona (wtedy prowadzi do aktu)
// albo prace się zakończyły – żeby raz zaindeksowany adres nie kończył się błędem.

import { LANDING, SITE, clip, daysBetween, esc, fmtDate, fmtNum, notFound, page, plural, send, serverError, todayPl, group } from './_lib.js';
import {
  PHASES, PHASE_ORDER, appProjectUrl, fetchProcess, fetchProjectList, firstSentence, projectPath, sejmUrl,
} from './_projekty.js';
import { phaseHint, stageInfo, timeLimits } from '../src/shared/etapy.js';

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

const STEPS = ['Sejm', 'Senat', 'Prezydent', 'Ogłoszenie'];
const STEP_OF = { sejm: 0, senate: 1, president: 2, veto: 2, tribunal: 2, signed: 3 };
/** Pasek etapów: gotowe ciemne, bieżący jasnozielony, weto czerwone. */
const stageBar = phase => `<div class="etap" aria-hidden="true">${STEPS.map((_, i) => `<i class="${i < STEP_OF[phase] ? 'ok' : i > STEP_OF[phase] ? '' : phase === 'veto' ? 'weto' : 'teraz'}"></i>`).join('')}${STEPS.map(s => `<span>${s}</span>`).join('')}</div>`;

const features = p => [p.author && `projekt ${p.author.toLowerCase()}`, p.urgent && 'pilny', p.eu && 'wykonuje prawo UE'].filter(Boolean).join(', ');

function projectItem(p) {
  const about = firstSentence(p.description);
  return `<li><a href="${projectPath(p)}"><span class="t">${esc(p.title)}${about ? `<small>${esc(about.charAt(0).toUpperCase() + about.slice(1))}</small>` : ''}<small>druk nr ${esc(p.number)}${features(p) ? `, ${esc(features(p))}` : ''}</small></span><span class="m">${esc(p.lastStage || '')}${p.lastDate ? `<small>${dateOnly(p.lastDate)}</small>` : ''}</span></a></li>`;
}

async function listPage(res) {
  const { updated, projects } = await fetchProjectList();
  const groups = PHASE_ORDER.map(ph => [ph, projects.filter(p => p.phase === ph)]).filter(([, l]) => l.length);
  const count = ph => projects.filter(p => p.phase === ph).length;

  const body = `
<h1>Projekty ustaw – na jakim są etapie</h1>
<p class="lead">Projekty ustaw, nad którymi trwają prace (ruch w ostatnich 120 dniach): ${projects.length} ${plural(projects.length, 'projekt', 'projekty', 'projektów')}, w tym ${count('president')} u Prezydenta i ${count('senate')} w Senacie. Dane: API Sejmu RP${updated ? `, aktualizacja ${esc(dateOnly(updated))} r.` : '.'}</p>
<div class="months">${groups.map(([ph, l]) => `<a href="#${ph}">${esc(PHASES[ph].chip)} (${l.length})</a>`).join('')}</div>
${groups.map(([ph, list]) => group(`${esc(PHASES[ph].label)}<small>${esc(PHASES[ph].hint)}</small>`, list.map(projectItem), ph)).join('')}
<div class="box">Projekty z wyszukiwarką i filtrami znajdziesz w <a href="${SITE}/#/projekty">aplikacji ZmiennikPrawny</a>, w zakładce „Projekty”. Gdy ustawa zostanie ogłoszona, pojawi się na liście <a href="/akty">nowych aktów</a>.</div>`;

  return send(res, 200, page({
    title: 'Projekty ustaw – na jakim są etapie (Sejm, Senat, Prezydent) | ZmiennikPrawny',
    description: `${projects.length} projektów ustaw w toku: które czekają na podpis Prezydenta, które są w Senacie, a które w Sejmie. Opis, etap i przebieg prac. Dane z API Sejmu RP.`,
    path: '/projekty',
    body,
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
    const limit = timeLimits(p).president, d = addDays(s.date, limit);
    const left = daysBetween(today, d);
    return left >= 0 ? `Termin na decyzję: ${num(d)} (zostało ${left} ${left === 1 ? 'dzień' : 'dni'})` : `Termin ${limit} dni minął ${num(d)}`;
  }
  if (p.phase === 'senate') {
    const s = last(x => /uchwalono/i.test(x.decision || '') && x.date);
    if (!s) return '';
    const d = addDays(s.date, timeLimits(p).senate);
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
  const stage = eliM ? { label: 'Ustawa ogłoszona', hint: `Dz.U. ${eliM[1]} poz. ${eliM[2]}` }
    : p.closed ? { label: 'Prace zakończone', hint: `Bez uchwalenia ustawy${p.closureDate ? `, ${dateOnly(p.closureDate)}` : ''}` }
      : { label: ph.label, hint: phaseHint(p.phase, p) ? `${phaseHint(p.phase, p)}.` : ph.hint };
  const note = deadlineNote(p, today);
  const sig = `druk nr ${p.number}`;
  const desc = p.description ? p.description.charAt(0).toUpperCase() + p.description.slice(1) : null;
  const stages = [...p.stages].reverse(); // jak w aplikacji: najnowszy etap na górze
  const fact = (label, value, small = '') => `<div class="fact"><dt>${label}</dt><dd>${value}${small ? `<small>${small}</small>` : ''}</dd></div>`;

  const action = (href, label, main) => `<a class="btn${main ? ' primary' : ''}" href="${esc(href)}"${href.startsWith('http') && !href.startsWith(SITE) ? ' rel="noopener"' : ''}>${label}</a>`;
  const body = `
<div class="cols"><div>
<h1${p.title.length > 150 ? ' class="long"' : ''}>${esc(p.title)}</h1>
${eliM || p.closed ? '' : stageBar(p.phase)}
<p class="stan"><b>${esc(stage.label)}.</b> ${esc([stage.hint, note].filter(Boolean).map(t => t.replace(/\.$/, '')).join('. '))}.</p>
<div class="btns">
${eliM ? action(`/akt/${eliM[1]}/${eliM[2]}`, 'Zobacz ogłoszoną ustawę', true) : ''}
${action(sejmUrl(p), 'Przebieg prac na sejm.gov.pl', !eliM)}
${p.rcl ? action(p.rcl, 'Projekt w RCL') : ''}
${action(appProjectUrl(p), 'Otwórz w aplikacji')}
</div>

${desc ? `<section><h2>O czym jest projekt</h2><p>${esc(desc)}</p><p class="small" style="margin-top:8px">Opis: Kancelaria Sejmu. Treść projektu może się jeszcze zmienić w trakcie prac.</p></section>` : ''}

${stages.length ? `<section><h2>Przebieg prac</h2><ol class="przebieg">${stages.map((s, i) => {
    const info = stageInfo(s.name, s.decision);
    const hint = [info?.hint, info?.decisionHint].filter(Boolean).join(' ');
    return `<li><span class="small">${s.date ? dateOnly(s.date) : 'bez daty'}</span><span>${i === 0 ? `<b>${esc(s.name)}</b>` : esc(s.name)}${s.decision ? `, ${esc(s.decision)}` : ''}${hint ? `<small>${esc(hint)}</small>` : ''}</span></li>`;
  }).join('')}</ol><p class="small" style="margin-top:10px">Objaśnienia są uproszczone, na podstawie Konstytucji i Regulaminu Sejmu.</p></section>` : ''}
</div>
<aside>
<dl class="facts">
<div class="fact"><dt>Druk sejmowy</dt><dd>nr ${esc(p.number)}, ${ROMAN[p.term] || p.term} kadencja</dd></div>
${features(p) ? `<div class="fact"><dt>Projekt</dt><dd>${esc(features(p).replace(/^projekt /, ''))}</dd></div>` : ''}
${p.started ? `<div class="fact"><dt>Wpłynął do Sejmu</dt><dd>${dateOnly(p.started)}</dd></div>` : ''}
${p.lastStage ? `<div class="fact"><dt>Ostatnia zmiana</dt><dd>${esc(p.lastStage)}${p.lastDate ? `, ${dateOnly(p.lastDate)}` : ''}</dd></div>` : ''}
</dl>
<p class="small" style="margin-top:14px">${eliM ? 'Wiążący jest tekst ustawy ogłoszony w Dzienniku Ustaw, a nie treść projektu.' : 'Projekt nie jest jeszcze prawem. Obowiązuje dopiero ustawa ogłoszona w Dzienniku Ustaw.'}</p>
</aside></div>`;

  const description = clip(`Etap: ${stage.label.toLowerCase()}${p.lastDate ? ` (${dateOnly(p.lastDate)} r.)` : ''}. ${p.title}, ${sig}. ${firstSentence(p.description, 120)}`.replace(/\s+/g, ' ').trim(), 158);
  return page({
    title: `${clip(p.title, 82)} – ${sig}, etap prac`,
    description,
    path: projectPath(p),
    body,
    ogType: 'article',
    back: { href: '/projekty', label: 'Wszystkie projekty' },
    image: `${SITE}/og/projekt/${p.term}/${p.number}`,
    jsonLd: [breadcrumbLd([['ZmiennikPrawny', `${LANDING}/`], ['Projekty ustaw', `${SITE}/projekty`], [`Druk nr ${p.number}`, `${SITE}${projectPath(p)}`]])],
  });
}
