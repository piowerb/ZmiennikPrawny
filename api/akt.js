// Strona jednego aktu: /akt/2026/1586 (adres przepisany w vercel.json).
// Widoczna dla Google: tytuł, daty, organ, tematy, wyjaśnienie AI (jeśli już jest w pamięci Workera),
// akty zmienione i przyciski do PDF, ISAP, aplikacji i kalendarza.

import {
  CARD_DAYS, SITE, LANDING, MONTHS, actPath, actUrl, appUrl, category, clip, daysBetween, dni, esc, fetchAct,
  fmtDate, isapUrl, issuingBody, listTitle, notFound, page, pdfUrl, row, send, serverError, shortTitle,
  entryPlan, entryStages, genderEnding, isConsolidated, isDead, isPartlyInForce, isPending, newerText, signature, slugify, todayPl, topicsOf, STANDARD_GAP,
} from './_lib.js';
import { previousHandler } from './_dotychczas.js';
import { checkedSummary, summaryHandler, textHandler } from './_wyjasnienie.js';
import { comparedLaws, lawByAct } from '../src/shared/ustawy.js';

const ELI_ID = /^DU\/(\d{4})\/(\d{1,5})$/;
const MAX_AGE_AI_DAYS = 90; // jak w Workerze: nowe wyjaśnienia tylko dla świeżych albo nadchodzących aktów
const KEPT_AI_DAYS = 270;   // gotowe zostają w pamięci Workera 180 dni od powstania, więc pytamy o nie dłużej
const INDEX_DAYS = 731;     // starsze akty Google i tak odrzucał, a przez nie wolniej trafiał na nowe

/** Do kiedy opłacona jest domena. Rejestr .pl odrzuca zapytania ze wspólnych adresów Cloudflare, więc worker/zp-kontrola.js pyta o to tutaj. */
async function domainEnd(res) {
  try {
    const r = await fetch('https://rdap.dns.pl/domain/zmiennikprawny.pl', { signal: AbortSignal.timeout(15000) });
    const end = (await r.json()).events.find(e => /expiration/.test(e.eventAction)).eventDate.slice(0, 10);
    return send(res, 200, JSON.stringify({ end }), 'application/json', 86400);
  } catch (e) {
    console.error('domena', e);
    return send(res, 502, '{"error":"registry"}', 'application/json', 0);
  }
}

export default async function handler(req, res) {
  if (req.query.widok === 'domena') return domainEnd(res);
  const year = Number(req.query.year);
  const pos = Number(req.query.pos);
  if (!Number.isInteger(year) || !Number.isInteger(pos) || year < 1918 || year > 2100 || pos < 1 || pos > 99999) {
    return notFound(res, 'Nie ma takiego aktu');
  }

  if (/^(tekst|stare)$/.test(req.query.widok) && year < 2025) return notFound(res, 'Nie ma takiego tekstu');
  if (req.query.widok === 'tekst') return textHandler(res, `DU/${year}/${pos}`);
  if (req.query.widok === 'stare') return previousHandler(res, `DU/${year}/${pos}`);
  if (req.query.widok === 'wyjasnienie') return summaryHandler(req, res, `DU/${year}/${pos}`);

  let a;
  try {
    a = await fetchAct(year, pos);
  } catch (e) {
    return serverError(res, e);
  }
  if (!a || !a.title) return notFound(res, `Nie ma aktu Dz.U. ${year} poz. ${pos}`);
  a = { ...a, title: a.title.replace(/ - /g, ' – ') };   // Sejm pisze „ustawy - Kodeks pracy” z łącznikiem

  const today = todayPl();
  const eli = `DU/${year}/${pos}`;
  const published = a.promulgation || null;
  const ageDays = published ? daysBetween(published, today) : 9999;
  const upcoming = !!a.entryIntoForce && a.entryIntoForce >= today;
  const aiPossible = ageDays <= MAX_AGE_AI_DAYS || upcoming;
  const [summary, titles] = await Promise.all([aiPossible || ageDays <= KEPT_AI_DAYS ? checkedSummary(eli) : null, fetchTitles(relatedIds(a))]);

  return send(res, 200, render(a, { today, ageDays, upcoming, aiPossible, summary, titles }), 'text/html',
    aiPossible && !summary ? 3600 : ageDays <= 30 || upcoming ? 21600 : 86400);   // na nowe wyjaśnienie czekamy krócej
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
/** Dla Google: akty z ostatnich dwóch lat, nadchodzące, z wyjaśnieniem i aktualne teksty jednolite. Reszta działa, ale z noindex. */
export const indexable = (a, { ageDays, upcoming, summary }) =>
  ageDays <= INDEX_DAYS || upcoming || !!summary || (isConsolidated(a) && !isDead(a));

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

/** Dopisek, gdy ISAP podaje inną datę niż sam akt. */
const isapNote = (a, field, source) => (a.isap && field in a.isap ? `według ${source}; w ISAP ${a.isap[field] ? `jest ${fmtDate(a.isap[field])}` : 'brak daty'}` : '');

export function render(a, { today = todayPl(), ageDays = 9999, upcoming = false, aiPossible = false, summary = null, titles = {} } = {}) {
  const cat = category(a.type, a.title);
  const sig = signature(a);
  const body = issuingBody(a);
  const topics = topicsOf(a).slice(0, 8);
  const published = a.promulgation || null;
  const pubMonth = published ? Number(published.slice(5, 7)) : null;
  const pubYear = published ? published.slice(0, 4) : String(a.year);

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
  // Przy nowych aktach zaraz za nią jest data, bo to o nią najczęściej chodzi: „Dz.U. 2026 poz. 1762: od 1 stycznia 2027 – zmiana ustawy…”
  const fresh = !dead && !isConsolidated(a) && a.entryIntoForce && daysBetween(a.entryIntoForce, today) <= 30;
  const name = cat.id === 'ustawa' ? listTitle(a.title) : shortTitle(a.title);
  const title = fresh ? `${sig}: od ${fmtDate(a.entryIntoForce)} – ${clip(name.charAt(0).toLowerCase() + name.slice(1), 78)}` : `${sig} – ${searchName(a)}`;

  const newer = newerText(a);
  const newerBox = newer ? `<p class="uwaga">${newer.kind === 'consolidated' ? 'To pierwotna wersja, bez późniejszych zmian. Najnowszy tekst jednolity: ' : 'Nowszy tekst znajdziesz przy ustawie: '}<a href="/akt/${newer.year}/${newer.pos}">Dz.U. ${newer.year} poz.&nbsp;${newer.pos}</a></p>` : '';

  // Ustawa albo jej tekst jednolity: droga do strony z historią zmian
  const base = (a.references?.['Tekst jednolity dla aktu'] || []).map(r => ELI_ID.exec(r?.id || '')).find(Boolean);
  const law = lawByAct(a.year, a.pos) || (base && lawByAct(Number(base[1]), Number(base[2])));
  const lawBox = law ? `<p class="uwaga"><a href="/ustawa/${law.slug}">${esc(law.name)}: historia zmian</a> i to, co się dopiero zmieni.</p>` : '';

  const compared = comparedLaws((a.references?.['Akty zmienione'] || []).map(r => String(r?.id || '').replace(/^DU\//, '')), a.entryIntoForce);
  const comparedBox = compared.length ? `<p class="uwaga">Stare i nowe brzmienie przepisów obok siebie: ${compared.map(l => `<a href="/ustawa/${l.slug}/porownanie">${esc(l.short || l.name)}</a>`).join(', ')}</p>` : '';

  const when = whenAnswer(a, cat, published, today);

  const fact = (label, value, small = '') =>
    value ? `<div class="fact"><dt>${label}</dt><dd>${value}${small ? `<small>${small}</small>` : ''}</dd></div>` : '';

  const ai = summary ? aiSection(summary, a) : aiPossible ? `
<section><h2>Co się zmienia</h2><p>Aplikacja może wyjaśnić ten akt prostym językiem: czego i kogo dotyczy oraz co zmienia. <a href="${appUrl(a)}">Zobacz wyjaśnienie</a></p></section>` : '';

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
  const list = (title, rows) => (rows.length ? `<section><h2>${title}</h2><ul class="list">${rows.join('')}</ul></section>` : '');
  const refRow = r => {
    const [, y, p] = r.id.match(ELI_ID);
    return row({ href: `/akt/${y}/${p}`, number: `${y} poz. ${p}`, title: titles[r.id] ? clip(listTitle(titles[r.id]), 160) : `Dz.U. ${y} poz. ${p}`, info: r.art || '' });
  };
  const month = pubMonth ? `${pubYear}/${String(pubMonth).padStart(2, '0')}` : '';

  const html = `
<div class="cols"><div>
<p class="small">${esc(sig)}</p>
<h1${a.title.length > 150 ? ' class="long"' : ''} style="margin-top:4px">${esc(a.title).replace(/(\d{1,2}) (?=\p{L}+ \d{4} r\.)/gu, '$1&nbsp;').replace(/(\d{4}) (?=r\.)/g, '$1&nbsp;')}</h1>
${board(a, { when, plan, note: entryNote, plain: dead || cat.id === 'obwieszczenie' }, today)}
<div class="btns">
<a class="btn primary" href="${pdfUrl(a)}" rel="noopener">Tekst aktu (PDF)</a>
${calendarDate ? `<a class="btn" href="${actPath(a)}/kalendarz.ics" rel="nofollow">Dodaj do kalendarza</a>` : ''}
<a class="btn" href="${appUrl(a)}">Otwórz w aplikacji</a>
</div>
${newerBox}
${lawBox}
${comparedBox}
${ai}
${list('Zmienia akty', changed.map(refRow))}
${list('Uchyla akty', repealed.map(refRow))}
${list('Podstawa prawna', basis.map(refRow))}
${list('Prace w Sejmie', prints.map(p => (/^\d{1,5}$/.test(String(p.number)) && Number(p.term) > 0
    ? row({ href: `/projekt/${Number(p.term)}/${p.number}`, title: `Projekt ustawy, druk nr ${p.number}`, info: `${p.term}. kadencja Sejmu` })
    : row({ href: p.link, title: `Druk nr ${p.number}`, info: 'na sejm.gov.pl' }))))}
</div>
<aside>
<dl class="facts">
${fact('Sygnatura', esc(sig))}
${fact('Ogłoszenie', published ? fmtDate(published) : 'brak daty w ISAP', isapNote(a, 'promulgation', 'nagłówka Dziennika Ustaw') || relNew)}
${fact('Wejście w życie', a.entryIntoForce ? fmtDate(a.entryIntoForce) : 'brak daty w ISAP', isapNote(a, 'entryIntoForce', 'tekstu aktu'))}
${fact('Rodzaj', esc(cat.label))}
${fact('Status', partly ? 'obowiązuje tylko część przepisów' : pending ? 'jeszcze nie obowiązuje' : esc(a.status || ''))}
${fact('Organ', body ? esc(body) : '')}
${fact('Tematy', topics.map(t => `<a href="/akty/temat/${slugify(t)}">${esc(t)}</a>`).join(', '))}
${fact('Źródło', `<a href="${isapUrl(a)}" rel="noopener">Strona aktu w ISAP</a>`)}
</dl>
${month ? `<p class="small" style="margin-top:14px">Wszystkie akty z tego miesiąca: <a href="/akty/${month}">${MONTHS[pubMonth - 1]} ${pubYear}</a></p>` : ''}
${published && published >= '2000' && a.entryIntoForce && (cat.id === 'ustawa' || cat.id === 'rozporzadzenie') ? `<p class="small" style="margin-top:8px">Jak często akty wchodzą w życie szybciej niż po 14 dniach: <a href="/vacatio-legis/${month}">monitor vacatio legis</a></p>` : ''}
</aside></div>
`;

  return page({ title, description, path: actPath(a), body: html, jsonLd, robots: indexable(a, { ageDays, upcoming, summary }) ? 'index, follow' : 'noindex, nofollow', ogType: 'article', back: { href: '/akty', label: 'Nowe akty' }, image: ageDays <= CARD_DAYS || upcoming ? `${SITE}/og/akt/${a.year}/${a.pos}` : null });
}

/** Tablica z datą: najważniejsza informacja o akcie, a pod nią terminy przepisów, które wchodzą w życie wcześniej albo później. */
function board(a, { when, plan, note, plain }, today) {
  const main = a.entryIntoForce;
  if (plain || !main) return `<p class="tablica szara">${esc(when)}</p>`;
  const started = plan.some(p => p.date <= today);
  const [label, date] = main <= today ? ['Obowiązuje od', main]
    : started ? ['Część przepisów już obowiązuje, reszta od', main]
      : plan.length ? [`Wchodzi w życie w ${plan.length} etapach, pierwszy`, plan[0].date] : ['Wchodzi w życie', main];
  const [, day, year] = fmtDate(date).match(/^(.+) (\d{4})$/);
  const stages = plan.map(p => `<li><span class="d"><b>${fmtDate(p.date)}</b><small>${p.date <= today ? 'już obowiązuje' : `za ${dni(daysBetween(today, p.date))}`}</small></span><span>${esc(p.what ?? 'pozostałe przepisy')}</span></li>`);
  return `<section class="tablica" aria-label="Kiedy wchodzi w życie" style="margin-top:24px"><p>${label} <strong>${day} <i>${year}</i></strong></p>
<p>${esc(when)}</p>
${stages.length ? `<ol class="etapy">${stages.join('')}</ol>` : note ? `<p style="margin-top:12px">${esc(note)} (za ISAP)</p>` : ''}</section>`;
}

function aiSection(s, a) {
  const list = arr => (Array.isArray(arr) ? arr.filter(x => typeof x === 'string' && x.trim()) : []);
  const zmiany = list(s.zmiany);
  const pytania = (Array.isArray(s.pytania) ? s.pytania : []).filter(p => p?.q && p?.a);
  // „Karta bez opłaty (art. 27)” → opis i przepis w osobnych kolumnach, jak w aplikacji
  const change = z => {
    const m = z.match(/^(.+?)\s*\(((?:art\.|§|ust\.|pkt|zał)[^()]{0,60})\)\.?$/);
    return `<li><span>${esc(m ? m[1] : z)}</span>${m ? `<span>${esc(m[2])}</span>` : ''}</li>`;
  };
  return `
<section><h2>Co się zmienia</h2>
<p class="small" style="margin-top:4px">Wyjaśnienie napisało AI na podstawie ${s.truncated ? 'początku aktu, bo cały tekst jest bardzo długi' : 'tekstu aktu'}.</p>
<p style="margin-top:12px">${esc(s.czego)}</p>
${s.kogo ? `<p style="margin-top:8px"><b>Kogo dotyczy:</b> ${esc(s.kogo)}</p>` : ''}
${zmiany.length ? `<ul class="zmiany" style="margin-top:20px">${zmiany.map(change).join('')}</ul>` : ''}
<p class="small" style="margin-top:12px">Wyjaśnienie może zawierać błędy, wiążący jest tekst w Dzienniku Ustaw. <a href="${LANDING}/#kontakt" data-report="${esc(signature(a))}">Zgłoś błąd</a> albo zobacz, <a href="/jak-sprawdzamy">jak sprawdzamy</a>.</p>
<script>${REPORT_SCRIPT}</script>
</section>
${pytania.length ? `<section><h2>Pytania</h2><div style="margin-top:0">${pytania.map(p => `<details><summary>${esc(p.q)}</summary><p>${esc(p.a)}</p></details>`).join('')}</div></section>` : ''}`;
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
