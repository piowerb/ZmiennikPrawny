// Strona jednego aktu: /akt/2026/1586 (adres przepisany w vercel.json).
// Widoczna dla Google: tytuł, daty, organ, tematy, wyjaśnienie AI (jeśli już jest w pamięci Workera),
// akty zmienione i przyciski do PDF, ISAP, aplikacji i kalendarza.

import {
  CHEV, SITE, LANDING, MONTHS, actPath, actUrl, appUrl, category, clip, daysBetween, dni, effectiveText, esc, fetchAct,
  fetchCachedSummary, fmtDate, fmtNum, icon, isapUrl, issuingBody, notFound, page, pdfUrl, send, serverError, shortTitle,
  deadText, entryPlan, entryStages, genderEnding, isConsolidated, isDead, isPartlyInForce, isPending, newerText, signature, slugify, todayPl, topicsOf, STANDARD_GAP,
} from './_lib.js';

const ELI_ID = /^DU\/(\d{4})\/(\d{1,5})$/;
const MAX_AGE_AI_DAYS = 90; // jak w Workerze: nowe wyjaśnienia tylko dla świeżych albo nadchodzących aktów
const KEPT_AI_DAYS = 270;   // gotowe zostają w pamięci Workera 180 dni od powstania, więc pytamy o nie dłużej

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
  const published = a.promulgation || null;
  const ageDays = published ? daysBetween(published, today) : 9999;
  const upcoming = !!a.entryIntoForce && a.entryIntoForce >= today;
  const aiPossible = ageDays <= MAX_AGE_AI_DAYS || upcoming;
  const [summary, titles] = await Promise.all([aiPossible || ageDays <= KEPT_AI_DAYS ? fetchCachedSummary(eli) : null, fetchTitles(relatedIds(a))]);

  return send(res, 200, render(a, { today, ageDays, upcoming, aiPossible, summary, titles }), 'text/html',
    ageDays <= 30 || upcoming ? 3600 : 86400);
}

/**
 * Nazwa aktu do tytułu strony. Przy tekstach jednolitych najważniejsza jest nazwa ustawy, a w pełnym tytule stoi
 * na samym końcu: „Obwieszczenie Marszałka Sejmu… w sprawie ogłoszenia jednolitego tekstu ustawy - Kodeks cywilny”
 * → „Kodeks cywilny (tekst jednolity)”.
 */
export function searchName(a) {
  const m = String(a.title || '').match(/(?:jednolitego tekstu|tekstu jednolitego) (ustawy|rozporządzenia)\s+(.+)$/i);
  if (!m) return clip(shortTitle(a.title), 78);
  const rest = m[2].replace(/^z dnia \d{1,2} \S+ \d{4} r\.\s*/, '');
  const named = rest.match(/^[-–]\s*(.+)$/);
  const name = named ? named[1] : `${m[1].toLowerCase() === 'ustawy' ? 'Ustawa' : 'Rozporządzenie'} ${rest}`;
  return `${clip(shortTitle(name), 62)} (tekst jednolity)`;
}

/** Akty powiązane, które pokazujemy na stronie (z odnośników ISAP). */
function related(a) {
  const refs = a.references && typeof a.references === 'object' ? a.references : {};
  const pick = (list, n) => (list || []).filter(r => ELI_ID.test(r?.id || '')).slice(0, n);
  return {
    changed: pick(refs['Akty zmienione'], 12),
    repealed: pick(refs['Akty uchylone'] || refs['Akty uznane za uchylone'], 8),
    basis: pick(refs['Podstawa prawna'] || refs['Podstawa prawna z art.'], 4),
  };
}
const relatedIds = a => {
  const { changed, repealed, basis } = related(a);
  return [...new Set([...changed, ...repealed, ...basis].map(r => r.id))];
};

// Tytuły powiązanych aktów („Zmienia akty: ustawa o podatku od towarów i usług”, a nie sam numer).
// Najwyżej 3 s; czego nie uda się pobrać, zostaje samą sygnaturą. Te same akty wracają często, więc są w pamięci.
const titleCache = new Map();
async function fetchTitles(ids) {
  const out = {};
  await Promise.all(ids.map(async id => {
    if (!titleCache.has(id)) {
      const [, y, p] = id.match(ELI_ID);
      const t = await fetchAct(Number(y), Number(p), 3000).then(x => x?.title || null, () => null);
      if (!t) return;
      if (titleCache.size > 2000) titleCache.clear();
      titleCache.set(id, t);
    }
    out[id] = titleCache.get(id);
  }));
  return out;
}

export function render(a, { today = todayPl(), ageDays = 9999, upcoming = false, aiPossible = false, summary = null, titles = {} } = {}) {
  const cat = category(a.type, a.title);
  const sig = signature(a);
  const body = issuingBody(a);
  const topics = topicsOf(a).slice(0, 8);
  const published = a.promulgation || null;
  const pubMonth = published ? Number(published.slice(5, 7)) : null;
  const pubYear = published ? published.slice(0, 4) : String(a.year);
  const eff = a.entryIntoForce ? effectiveText(a.entryIntoForce, today) : null;
  const isNew = ageDays <= 7;

  // Akty zmienione i podstawa prawna (z odnośnikami do ich stron)
  const { changed, repealed, basis } = related(a);
  const dead = isDead(a);
  const pending = isPending(a, today);
  const partly = isPartlyInForce(a, today);
  const plan = dead ? [] : entryPlan(a);
  const entryNote = dead ? null : entryStages(a).note;
  const calendarDate = [...plan.map(p => p.date), a.entryIntoForce].find(d => d && d >= today);
  const prints = (Array.isArray(a.prints) ? a.prints : []).filter(p => /^https:\/\/www\.sejm\.gov\.pl\//.test(p?.link || '')).slice(0, 2);

  // Opis do Google: najpierw to, czego ludzie szukają – kiedy wchodzi w życie i czego dotyczy
  const effSentence = dead && isConsolidated(a)
    ? 'Ten tekst jednolity nie jest już aktualny.'
    : dead
    ? `Akt już nie obowiązuje${a.status ? ` (${a.status})` : ''}.`
    : a.entryIntoForce
    ? `${a.entryIntoForce >= today ? 'Wchodzi w życie' : 'Obowiązuje od'} ${fmtDate(a.entryIntoForce)} r.${plan.length ? ' Część przepisów ma inne terminy.' : ''}`
    : '';
  const about = summary?.czego || [cat.label, body ? `– ${body}` : '', topics.length ? `. Tematy: ${topics.slice(0, 3).join(', ')}` : ''].join(' ');
  const description = clip(`${sig}. ${effSentence} ${about}`.replace(/\s+/g, ' ').replace(/\s\./g, '.').trim(), 158);
  // Sygnatura na początku: tak ludzie szukają aktów („dz.u. 2026 poz. 1678”), a Google ucina koniec długich tytułów
  const title = `${sig} – ${searchName(a)}`;

  const newer = newerText(a);
  const newerBox = newer ? `
<p class="lead" style="border:1px solid var(--line);background:var(--soft);border-radius:12px;padding:12px 14px"><a href="/akt/${newer.year}/${newer.pos}" style="font-weight:600">${newer.kind === 'consolidated' ? 'Najnowszy tekst jednolity' : 'Ustawa, której dotyczył ten tekst'}: Dz.U. ${newer.year} poz.&nbsp;${newer.pos}</a><br>${newer.kind === 'consolidated' ? 'Tu widzisz pierwotną wersję, bez późniejszych zmian.' : 'Ten tekst jednolity jest już nieaktualny. Nowszy znajdziesz przy ustawie.'}</p>` : '';

  const lead = `${cat.label} ${published ? `ogłoszon${genderEnding(cat.label)} w Dzienniku Ustaw ${fmtDate(published)} r.` : 'z Dziennika Ustaw'} jako ${sig}.${partly ? ' Obowiązuje tylko część przepisów.' : pending ? ' Jeszcze nie obowiązuje.' : a.status ? ` Status w ISAP: ${a.status}.` : ''}`;
  const when = whenAnswer(a, cat, published, today);

  const fact = (label, value, small = '') =>
    `<div class="fact"><dt>${label}</dt><dd>${value}${small ? `<small>${small}</small>` : ''}</dd></div>`;

  const ai = summary ? aiSection(summary, a) : aiPossible ? `
<section class="ai" aria-label="Wyjaśnienie AI"><p class="ttl">${icon('spark')} Wyjaśnienie AI</p>
<p style="margin-top:6px">Czego dotyczy akt, kogo, co się zmienia i najczęstsze pytania – prostym językiem. <a href="${appUrl(a)}">Wygeneruj w aplikacji</a>.</p></section>` : '';

  const crumbs = [
    `<a href="${LANDING}/">ZmiennikPrawny</a>`,
    `<a href="/akty">Nowe akty</a>`,
    pubMonth ? `<a href="/akty/${pubYear}/${String(pubMonth).padStart(2, '0')}">${MONTHS[pubMonth - 1].replace(/^./, c => c.toUpperCase())} ${pubYear}</a>` : '',
    `<span>poz. ${a.pos}</span>`,
  ].filter(Boolean).join(' <span aria-hidden="true">›</span> ');

  const legalForce = pending ? 'https://schema.org/NotInForce'
    : a.inForce === 'IN_FORCE' ? 'https://schema.org/InForce'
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

  const relNew = published && ageDays <= 60 ? (ageDays === 0 ? 'dziś' : ageDays === 1 ? 'wczoraj' : `${ageDays} dni temu`) : '';
  const effRel = dead ? deadText(a) : a.entryIntoForce ? (a.entryIntoForce >= today ? eff.replace(/^wchodzi w życie /, '') : 'obowiązuje') : '';
  const sub = items => items.length ? `<ul class="list">${items.join('')}</ul>` : '';
  const refRow = (r, label) => {
    const [, y, p] = r.id.match(ELI_ID);
    const name = titles[r.id];
    return `<li><a href="/akt/${y}/${p}"><span class="c"><span class="t">${name ? esc(clip(shortTitle(name), 160)) : `Dz.U. ${y} poz. ${p}`}</span><span class="m">${name ? `<b>Dz.U. ${y} poz. ${p}</b><i></i>` : ''}${esc(label)}${r.art ? ` · ${esc(r.art)}` : ''}</span></span>${CHEV}</a></li>`;
  };

  const html = `
<div class="pills"><span class="pill ${cat.cls}">${esc(cat.label)}</span>${isNew ? '<span class="pill n">Nowy</span>' : ''}${upcoming ? '<span class="pill n">Wkrótce w życie</span>' : ''}</div>
<h1>${esc(a.title).replace(/(\d{4}) (?=r\.)/g, '$1&nbsp;')}</h1>

<dl class="facts">
${fact('Sygnatura', esc(sig))}
${fact('Publikacja', published ? fmtNum(published) : 'brak danych', relNew)}
${fact('Wejście w życie', a.entryIntoForce ? fmtNum(a.entryIntoForce) : 'brak danych w ISAP', esc(effRel))}
${fact('Organ wydający', body ? esc(body) : 'brak danych')}
</dl>
${newerBox}
<section><h2>Kiedy wchodzi w życie?</h2><p class="lead">${esc(when)}</p>${plan.length ? `<p class="lead" style="margin-top:6px">Część przepisów ma inne terminy:</p><ol class="etapy">${plan.map(p => `<li><span class="d"><b>${fmtDate(p.date)}</b> <small>${p.date <= today ? 'już obowiązuje' : `za ${dni(daysBetween(today, p.date))}`}</small></span><span>${esc(p.what ?? 'pozostałe przepisy')}</span></li>`).join('')}</ol>` : entryNote ? `<p class="lead" style="margin-top:6px">Uwaga za ISAP: ${esc(entryNote)}</p>` : a.entryIntoForce && !dead && cat.id !== 'obwieszczenie' ? '<p class="note-s" style="margin-top:6px">Część przepisów może wchodzić w życie w innych terminach – szczegóły są w przepisach końcowych aktu.</p>' : ''}${published && published >= '2000' && a.entryIntoForce && (cat.id === 'ustawa' || cat.id === 'rozporzadzenie') ? `<p class="note-s" style="margin-top:6px">Jak często akty wchodzą w życie szybciej niż po 14 dniach: <a href="/vacatio-legis/${published.slice(0, 4)}/${published.slice(5, 7)}">monitor vacatio legis</a>.</p>` : ''}</section>

<div><h2>Rodzaj i status</h2><p class="lead">${esc(lead)}</p></div>

${topics.length ? `<div><h2>Tematy</h2><div class="tags">${topics.map(t => `<a class="tag" href="/akty/temat/${slugify(t)}">${esc(t)}</a>`).join('')}</div></div>` : ''}

${ai}

<div class="btns">
<a class="btn primary" href="${pdfUrl(a)}" rel="noopener">${icon('pdf')} Pobierz PDF</a>
${calendarDate ? `<a class="btn" href="${actPath(a)}/kalendarz.ics" rel="nofollow">${icon('cal')} ${plan.length ? 'Dodaj terminy do kalendarza' : `Dodaj do kalendarza (${fmtNum(calendarDate)})`}</a>` : ''}
<div class="row">
<a class="btn" href="${isapUrl(a)}" rel="noopener">${icon('ext')} Strona w ISAP</a>
<a class="btn" href="${appUrl(a)}">${icon('app')} Otwórz w aplikacji</a>
</div>
</div>

${changed.length ? `<div><h2>Zmienia akty</h2>${sub(changed.map(r => refRow(r, 'akt zmieniany')))}</div>` : ''}
${repealed.length ? `<div><h2>Uchyla akty</h2>${sub(repealed.map(r => refRow(r, 'akt uchylany')))}</div>` : ''}
${basis.length ? `<div><h2>Podstawa prawna</h2>${sub(basis.map(r => refRow(r, 'podstawa prawna')))}</div>` : ''}
${prints.length ? `<div><h2>Prace w Sejmie</h2>${sub(prints.map(p => /^\d{1,5}$/.test(String(p.number)) && Number(p.term) > 0
    ? `<li><a href="/projekt/${Number(p.term)}/${esc(p.number)}"><span class="c"><span class="t">Projekt ustawy – druk nr ${esc(p.number)}</span><span class="m">Przebieg prac · ${esc(p.term)}. kadencja Sejmu</span></span>${CHEV}</a></li>`
    : `<li><a href="${esc(p.link)}" rel="noopener"><span class="c"><span class="t">Druk nr ${esc(p.number)}</span><span class="m">Przebieg prac na sejm.gov.pl</span></span>${CHEV}</a></li>`))}</div>` : ''}

<p class="note-s">${pubMonth ? `Wszystkie akty z tego miesiąca: <a href="/akty/${pubYear}/${String(pubMonth).padStart(2, '0')}">${MONTHS[pubMonth - 1]} ${pubYear}</a> · ` : ''}<a href="/akty">Nowe akty z Dziennika Ustaw</a></p>
`;

  return page({ title, description, path: actPath(a), body: html, jsonLd, ogType: 'article', back: { href: '/akty', label: 'Nowe akty' }, image: `${SITE}/og/akt/${a.year}/${a.pos}` });
}

function aiSection(s, a) {
  const list = arr => (Array.isArray(arr) ? arr.filter(x => typeof x === 'string' && x.trim()) : []);
  const zmiany = list(s.zmiany);
  const pytania = (Array.isArray(s.pytania) ? s.pytania : []).filter(p => p?.q && p?.a);
  return `
<section class="ai" aria-label="Wyjaśnienie AI">
<p class="ttl">${icon('spark')} Wyjaśnienie AI</p>
<h3>Czego dotyczy</h3><p>${esc(s.czego)}</p>
${s.kogo ? `<h3>Kogo dotyczy</h3><p>${esc(s.kogo)}</p>` : ''}
${zmiany.length ? `<h3>Najważniejsze zmiany</h3><ul>${zmiany.map(z => `<li>${esc(z)}</li>`).join('')}</ul>` : ''}
${pytania.length ? `<h3>Najczęstsze pytania</h3>${pytania.map(p => `<details><summary>${esc(p.q)}</summary><p>${esc(p.a)}</p></details>`).join('')}` : ''}
<p class="note">Wyjaśnienie wygenerowała sztuczna inteligencja na podstawie tekstu aktu${s.truncated ? ' (akt jest długi, więc AI przeczytała jego początek)' : ''}. Może zawierać błędy – wiążący jest wyłącznie tekst w Dzienniku Ustaw. <a href="${LANDING}/#kontakt" data-report="${esc(signature(a))}">Zgłoś błąd w wyjaśnieniu</a></p>
<script>${REPORT_SCRIPT}</script>
</section>`;
}

// Link „Zgłoś błąd”: adres e-mail składany dopiero w przeglądarce (boty czytające HTML go nie widzą).
// Bez JavaScriptu link prowadzi do stopki strony głównej. Treść skryptu jest stała, więc jego
// skrót w nagłówku CSP też jest zawsze ten sam.
const REPORT_SCRIPT = `(function(){var a=document.querySelector('a[data-report]');if(!a)return;var e=['kontakt',['zmiennikprawny','pl'].join('.')].join('\\x40');a.href='mai'+'lto:'+e+'?subject='+encodeURIComponent('Błąd w wyjaśnieniu AI – '+a.getAttribute('data-report'))+'&body='+encodeURIComponent('Strona: '+location.href+'\\n\\nCo jest nie tak:\\n');})();`;

const weszlo = cat => {
  const g = cat.id === 'inne' ? 'y' : genderEnding(cat.label);
  return g === 'a' ? 'Weszła' : g === 'e' ? 'Weszło' : 'Wszedł';
};

/** Jednozdaniowa odpowiedź „Kiedy wchodzi w życie?” – z datą i okresem od ogłoszenia (vacatio legis). */
export function whenAnswer(a, cat, published, today = todayPl()) {
  const e = a.entryIntoForce;
  const who = cat.id === 'inne' ? 'Akt' : cat.label;
  // Obwieszczenie (np. tekst jednolity) nie zmienia prawa, więc nie ma własnego „wejścia w życie”
  if (cat.id === 'obwieszczenie') {
    const tj = isConsolidated(a);
    if (tj && isDead(a)) return 'Ten tekst jednolity nie jest już aktualny. Nie oznacza to, że sama ustawa przestała obowiązywać – aktualny tekst znajdziesz w ISAP.';
    return `${tj ? 'To obwieszczenie ogłasza tekst jednolity, czyli aktualną wersję aktu ze wszystkimi dotychczasowymi zmianami.' : 'Obwieszczenie samo nie wprowadza nowych przepisów – ogłasza np. tekst jednolity albo informację.'} Nie ma więc własnej daty wejścia w życie${e ? ` (ISAP podaje dla niego datę ${fmtDate(e)} r.)` : ''}.`;
  }
  if (isDead(a)) return `${who} już nie obowiązuje${a.status ? ` (status w ISAP: ${a.status})` : ''}.${e ? ` ${weszlo(cat)} w życie ${fmtDate(e)} r.` : ''}`;
  if (!e) return `ISAP nie podaje jeszcze daty wejścia w życie tego aktu. Termin znajdziesz w przepisach końcowych, w tekście aktu.`;
  const vac = published ? daysBetween(published, e) : null;
  const vacText = vac == null || vac < 0 ? ''
    : vac === 0 ? 'w dniu ogłoszenia w Dzienniku Ustaw'
      : vac === 1 ? 'dzień po ogłoszeniu w Dzienniku Ustaw'
        : vac === STANDARD_GAP ? 'po upływie 14 dni od ogłoszenia w Dzienniku Ustaw (standardowe vacatio legis)'
          : `${vac} dni po ogłoszeniu w Dzienniku Ustaw`;
  const left = daysBetween(today, e);
  const g = cat.id === 'inne' ? 'y' : genderEnding(cat.label);
  const weszl = g === 'a' ? 'weszła' : g === 'e' ? 'weszło' : 'wszedł';
  const end = vacText ? '.' : ''; // data kończy się już kropką („2026 r.”)
  if (left > 1) return `${who} wchodzi w życie ${fmtDate(e)} r., czyli za ${left} dni${vacText ? ` – ${vacText}` : ''}.`;
  if (left === 1) return `${who} wchodzi w życie jutro, ${fmtDate(e)} r.${vacText ? ` – ${vacText}` : ''}${end}`;
  if (left === 0) return `${who} wchodzi w życie dziś, ${fmtDate(e)} r.${vacText ? ` – ${vacText}` : ''}${end}`;
  return `${who} obowiązuje od ${fmtDate(e)} r.${vacText ? ` – ${weszl} w życie ${vacText}` : ''}${end}`;
}
