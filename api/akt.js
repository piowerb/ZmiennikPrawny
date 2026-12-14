// Strona jednego aktu: /akt/2026/1586 (adres przepisany w vercel.json).
// Widoczna dla Google: tytuł, daty, organ, tematy, wyjaśnienie AI (jeśli już jest w pamięci Workera),
// akty zmienione i przyciski do PDF, ISAP, aplikacji i kalendarza.

import {
  SITE, LANDING, MONTHS, actPath, actUrl, appUrl, category, clip, daysBetween, effectiveText, esc, fetchAct,
  fetchCachedSummary, fmtDate, icon, isapUrl, issuingBody, notFound, page, pdfUrl, send, serverError, shortTitle,
  genderEnding, signature, slugify, todayPl, topicsOf,
} from './_lib.js';

const ELI_ID = /^DU\/(\d{4})\/(\d{1,5})$/;
const MAX_AGE_AI_DAYS = 90; // jak w Workerze: wyjaśnienia tylko dla świeżych albo nadchodzących aktów

export default async function handler(req, res) {
  const year = Number(req.query.year);
  const pos = Number(req.query.pos);
  if (!Number.isInteger(year) || !Number.isInteger(pos) || year < 1918 || year > 2100 || pos < 1 || pos > 99999) {
    return notFound(res, 'Nie ma takiego aktu');
  }

  let a;
  try {
    a = await fetchAct(year, pos);
  } catch (e) {
    return serverError(res, e);
  }
  if (!a || !a.title) return notFound(res, `Nie ma aktu Dz.U. ${year} poz. ${pos}`);

  const today = todayPl();
  const eli = `DU/${year}/${pos}`;
  const published = a.promulgation || a.announcementDate || null;
  const ageDays = published ? daysBetween(published, today) : 9999;
  const upcoming = !!a.entryIntoForce && a.entryIntoForce >= today;
  const aiPossible = ageDays <= MAX_AGE_AI_DAYS || upcoming;
  const summary = aiPossible ? await fetchCachedSummary(eli) : null;

  return send(res, 200, render(a, { today, ageDays, upcoming, aiPossible, summary }), 'text/html',
    ageDays <= 30 || upcoming ? 3600 : 86400);
}

export function render(a, { today = todayPl(), ageDays = 9999, upcoming = false, aiPossible = false, summary = null } = {}) {
  const cat = category(a.type, a.title);
  const sig = signature(a);
  const body = issuingBody(a);
  const topics = topicsOf(a).slice(0, 8);
  const published = a.promulgation || a.announcementDate || null;
  const pubMonth = published ? Number(published.slice(5, 7)) : null;
  const pubYear = published ? published.slice(0, 4) : String(a.year);
  const eff = a.entryIntoForce ? effectiveText(a.entryIntoForce, today) : null;
  const isNew = ageDays <= 7;

  // Akty zmienione i podstawa prawna (z odnośnikami do ich stron)
  const refs = a.references && typeof a.references === 'object' ? a.references : {};
  const changed = (refs['Akty zmienione'] || []).filter(r => ELI_ID.test(r?.id || '')).slice(0, 12);
  const repealed = (refs['Akty uchylone'] || refs['Akty uznane za uchylone'] || []).filter(r => ELI_ID.test(r?.id || '')).slice(0, 8);
  const basis = (refs['Podstawa prawna'] || refs['Podstawa prawna z art.'] || []).filter(r => ELI_ID.test(r?.id || '')).slice(0, 4);
  const refLink = r => {
    const [, y, p] = r.id.match(ELI_ID);
    return `<li><a href="/akt/${y}/${p}"><span class="t">Dz.U. ${y} poz. ${p}</span>${r.art ? `<span class="m">${esc(r.art)}</span>` : ''}</a></li>`;
  };
  const prints = (Array.isArray(a.prints) ? a.prints : []).filter(p => /^https:\/\/www\.sejm\.gov\.pl\//.test(p?.link || '')).slice(0, 2);

  // Opis do Google: najpierw to, czego ludzie szukają – kiedy wchodzi w życie i czego dotyczy
  const effSentence = a.entryIntoForce
    ? (a.entryIntoForce >= today ? `Wchodzi w życie ${fmtDate(a.entryIntoForce)} r.` : `Obowiązuje od ${fmtDate(a.entryIntoForce)} r.`)
    : '';
  const about = summary?.czego || [cat.label, body ? `– ${body}` : '', topics.length ? `. Tematy: ${topics.slice(0, 3).join(', ')}` : ''].join(' ');
  const description = clip(`${sig}. ${effSentence} ${about}`.replace(/\s+/g, ' ').replace(/\s\./g, '.').trim(), 158);
  const title = `${clip(shortTitle(a.title), 78)} – ${sig}`;

  const lead = [
    `${cat.label} ${published ? `ogłoszon${genderEnding(cat.label)} w Dzienniku Ustaw ${fmtDate(published)} r.` : 'z Dziennika Ustaw'} jako ${sig}.`,
    eff ? `${eff.charAt(0).toUpperCase()}${eff.slice(1)}${eff.endsWith('.') ? '' : '.'}` : '',
  ].filter(Boolean).join(' ');

  const fact = (label, value, small = '') =>
    `<div class="fact"><dt>${label}</dt><dd>${value}${small ? `<small>${small}</small>` : ''}</dd></div>`;

  const ai = summary ? aiSection(summary) : aiPossible ? `
<h2>Wyjaśnienie prostym językiem</h2>
<div class="box">${icon('spark')} Wyjaśnienie AI (czego dotyczy akt, kogo, co się zmienia) wygenerujesz jednym kliknięciem w aplikacji. <a href="${appUrl(a)}">Otwórz ${esc(sig)} w aplikacji</a>.</div>` : '';

  const crumbs = [
    `<a href="${LANDING}/">ZmiennikPrawny</a>`,
    `<a href="/akty">Nowe akty</a>`,
    pubMonth ? `<a href="/akty/${pubYear}/${String(pubMonth).padStart(2, '0')}">${MONTHS[pubMonth - 1].replace(/^./, c => c.toUpperCase())} ${pubYear}</a>` : '',
    `<span>poz. ${a.pos}</span>`,
  ].filter(Boolean).join(' <span aria-hidden="true">›</span> ');

  const legalForce = a.inForce === 'IN_FORCE' ? 'https://schema.org/InForce'
    : a.inForce === 'NOT_IN_FORCE' ? 'https://schema.org/NotInForce' : undefined;
  const jsonLd = [
    {
      '@context': 'https://schema.org',
      '@type': 'Legislation',
      name: a.title,
      legislationIdentifier: sig,
      legislationType: a.type || cat.label,
      legislationJurisdiction: 'PL',
      inLanguage: 'pl',
      url: actUrl(a),
      sameAs: [`https://eli.gov.pl/eli/DU/${a.year}/${a.pos}/ogl`, isapUrl(a)],
      ...(published ? { datePublished: published } : {}),
      ...(a.announcementDate ? { legislationDate: a.announcementDate } : {}),
      ...(body ? { legislationPassedBy: { '@type': 'GovernmentOrganization', name: body } } : {}),
      ...(legalForce ? { legislationLegalForce: legalForce } : {}),
      ...(topics.length ? { keywords: topics.join(', ') } : {}),
      ...(changed.length ? { legislationChanges: changed.map(r => `${SITE}/akt/${r.id.slice(3)}`) } : {}),
      encoding: { '@type': 'LegislationObject', encodingFormat: 'application/pdf', contentUrl: pdfUrl(a) },
    },
    {
      '@context': 'https://schema.org',
      '@type': 'BreadcrumbList',
      itemListElement: [
        { '@type': 'ListItem', position: 1, name: 'ZmiennikPrawny', item: `${LANDING}/` },
        { '@type': 'ListItem', position: 2, name: 'Nowe akty', item: `${SITE}/akty` },
        { '@type': 'ListItem', position: 3, name: sig, item: actUrl(a) },
      ],
    },
  ];

  const html = `
<nav class="crumbs" aria-label="Okruszki">${crumbs}</nav>
<div class="pills"><span class="pill ${cat.cls}">${esc(cat.label)}</span>${isNew ? '<span class="pill n">Nowy</span>' : ''}${upcoming ? '<span class="pill n">Wkrótce wchodzi w życie</span>' : ''}</div>
<h1>${esc(a.title)}</h1>
<p class="lead">${esc(lead)}</p>

<dl class="facts">
${fact('Sygnatura', esc(sig))}
${fact('Data ogłoszenia', published ? `${fmtDate(published)} r.` : 'brak danych')}
${fact('Wejście w życie', a.entryIntoForce ? `${fmtDate(a.entryIntoForce)} r.` : 'brak danych w ISAP', a.entryIntoForce ? (a.entryIntoForce >= today ? esc(eff) : 'już obowiązuje') : '')}
${fact('Organ wydający', body ? esc(body) : 'brak danych')}
${a.announcementDate ? fact('Data aktu', `${fmtDate(a.announcementDate)} r.`) : ''}
${a.status ? fact('Status w ISAP', esc(a.status.charAt(0).toUpperCase() + a.status.slice(1))) : ''}
</dl>

${topics.length ? `<h2>Tematy</h2><div class="tags">${topics.map(t => `<a class="tag" href="/akty/temat/${slugify(t)}">${esc(t)}</a>`).join('')}</div>` : ''}

${ai}

<div class="btns">
<a class="btn primary" href="${pdfUrl(a)}" rel="noopener">${icon('pdf')} Tekst aktu (PDF)</a>
<a class="btn" href="${appUrl(a)}">${icon('app')} Otwórz w aplikacji</a>
<a class="btn" href="${isapUrl(a)}" rel="noopener">${icon('ext')} Strona w ISAP</a>
${upcoming ? `<a class="btn" href="${actPath(a)}/kalendarz.ics" rel="nofollow">${icon('cal')} Dodaj do kalendarza</a>` : `<a class="btn" href="${appUrl(a)}">${icon('bell')} Obserwuj tematy</a>`}
</div>

${changed.length ? `<h2>Zmienia akty</h2><ul class="list">${changed.map(refLink).join('')}</ul>` : ''}
${repealed.length ? `<h2>Uchyla akty</h2><ul class="list">${repealed.map(refLink).join('')}</ul>` : ''}
${basis.length ? `<h2>Podstawa prawna</h2><ul class="list">${basis.map(refLink).join('')}</ul>` : ''}
${prints.length ? `<h2>Prace w Sejmie</h2><ul class="list">${prints.map(p => /^\d{1,5}$/.test(String(p.number)) && Number(p.term) > 0
    ? `<li><a href="/projekt/${Number(p.term)}/${esc(p.number)}"><span class="t">Projekt ustawy, druk nr ${esc(p.number)} – przebieg prac</span><span class="m">${esc(p.term)}. kadencja Sejmu</span></a></li>`
    : `<li><a href="${esc(p.link)}" rel="noopener"><span class="t">Przebieg procesu legislacyjnego, druk nr ${esc(p.number)}</span><span class="m">sejm.gov.pl</span></a></li>`).join('')}</ul>` : ''}

<div class="box">Chcesz wiedzieć o kolejnych aktach na ten temat? W <a href="${SITE}/">aplikacji ZmiennikPrawny</a> dodasz temat do obserwowanych i włączysz powiadomienia – za darmo, bez konta.</div>
`;

  return page({ title, description, path: actPath(a), body: html, jsonLd, ogType: 'article' });
}

function aiSection(s) {
  const list = arr => (Array.isArray(arr) ? arr.filter(x => typeof x === 'string' && x.trim()) : []);
  const zmiany = list(s.zmiany);
  const pytania = (Array.isArray(s.pytania) ? s.pytania : []).filter(p => p?.q && p?.a);
  return `
<h2>Wyjaśnienie prostym językiem</h2>
<section class="ai" aria-label="Wyjaśnienie AI">
<h3>Czego dotyczy</h3><p>${esc(s.czego)}</p>
${s.kogo ? `<h3>Kogo dotyczy</h3><p>${esc(s.kogo)}</p>` : ''}
${zmiany.length ? `<h3>Najważniejsze zmiany</h3><ul>${zmiany.map(z => `<li>${esc(z)}</li>`).join('')}</ul>` : ''}
${pytania.length ? `<h3>Najczęstsze pytania</h3>${pytania.map(p => `<details><summary>${esc(p.q)}</summary><p>${esc(p.a)}</p></details>`).join('')}` : ''}
<p class="note">Wyjaśnienie wygenerowała sztuczna inteligencja na podstawie tekstu aktu${s.truncated ? ' (akt jest długi, więc AI przeczytała jego początek)' : ''}. Może zawierać błędy – wiążący jest wyłącznie tekst w Dzienniku Ustaw.</p>
</section>`;
}
