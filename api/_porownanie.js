// Strona /ustawa/pit/porownanie: przepisy, które się zmieniają, w starym i nowym brzmieniu obok siebie.
// Treść i daty pochodzą z tekstu ujednoliconego Kancelarii Sejmu (api/_brzmienie.js), a najnowsze zmiany prosto z aktów (api/_nowela.js).

import { SITE, actPath, esc, fmtDate, page, plural, todayPl } from './_lib.js';
import { wordDiff } from './_brzmienie.js';
import { lawTopic } from '../src/shared/ustawy.js';

const OPEN_UP_TO = 6;   // przy tylu artykułach wszystko jest od razu rozwinięte

const CSS = `
.cz{margin-top:56px}
.cz h2 small{display:block;margin-top:4px;font-size:15px;font-weight:400;letter-spacing:0;color:var(--muted)}
.cz h2 small a{white-space:nowrap}
.cz summary span{min-width:0}
.cz summary small{display:block;font-size:15px;font-weight:400;color:var(--muted)}
.por{padding:0 0 28px}
.por+.por{padding-top:24px;border-top:1px solid var(--line)}
.por h3{font-size:17px;font-weight:600}
.por>h3+*{margin-top:12px}
.por .jeden{max-width:760px}
.por .stare+.nowe{margin-top:20px}
.por p{overflow-wrap:break-word}
.cz sup{line-height:0}
.por .skad{margin-top:8px;font-size:15px;color:var(--muted)}
.por b{display:block;margin-bottom:4px;font-size:15px;font-weight:400;color:var(--muted)}
.por .nowe{padding:16px 20px;border-radius:10px;background:var(--soft)}
.por del{color:var(--muted);text-decoration-thickness:1px}
.por ins{border-radius:3px;background:#c9e6d8;text-decoration:none;box-decoration-break:clone;-webkit-box-decoration-break:clone}
@media (min-width:900px){
.por .stare+.nowe{margin-top:0}
.por div{display:grid;grid-template-columns:1fr 1fr;gap:0 32px;align-items:start}
.por div>.stare{padding:16px 0}
}
`;

const supHtml = s => esc(s).replace(/[⁰¹²³⁴⁵⁶⁷⁸⁹]+/g, m => `<sup>${[...m].map(c => '⁰¹²³⁴⁵⁶⁷⁸⁹'.indexOf(c)).join('')}</sup>`);
const keyHtml = k => esc(k).replace(/\^(\d+)/g, '<sup>$1</sup>');

/** Ile słów zostało bez zmian (0–1). Przy przepisie napisanym od nowa podkreślanie pojedynczych słów tylko przeszkadza. */
const kept = (diff, before, after) => {
  const n = diff.filter(d => d.k === '=').reduce((s, d) => s + d.t.split(' ').length, 0);
  return n / Math.max(before.split(' ').length, after.split(' ').length);
};

const manyPoints = c => c.lines?.length > 1 && / pkt /.test(c.path);
const nameOf = (c, whole) => (c.path === 'Załączniki' ? '' : manyPoints(c) ? keyHtml(c.path.split(' ').slice(0, 2).join(' ')) : c.heading ? esc(c.path) : keyHtml(c.path) || (whole ? '' : 'Początek artykułu'));
const fate = (c, past) => (c.literal ? '' : manyPoints(c) ? (!c.before ? 'nowe punkty' : past ? 'uchylone punkty' : 'punkty do uchylenia') : !c.before ? 'nowy przepis' : !c.after ? (past ? 'uchylony' : 'zostanie uchylony') : '');

const FORMULA = /wzor(?:u|em|ów|y|ze)\b/;
const LONG = 1400;

function block(c, labels, single, past, pdf) {
  const from = c.source ? `<p class="skad">Z aktu ${c.source.map(actLink).join(', ')}</p>` : '';
  if (c.literal) {
    const text = c.literal.length > LONG ? `${esc(c.literal.slice(0, LONG).replace(/\s\S*$/, ''))}… <a href="${actPath(c.notes[0].acts[0])}">Dalszy ciąg w akcie</a>` : esc(c.literal);
    return `<div class="por">${single ? '' : `${nameOf(c) && `<h3>${nameOf(c)}</h3>`}`}<p class="nowe jeden"><b>Ustawa zmieniająca mówi</b>${text}</p>${from}</div>`;
  }
  // Wzory są w PDF-ie obrazkami albo rozsypują się na kawałki, więc prowadzimy do właściwej strony
  const formula = !c.own && c.p !== undefined && FORMULA.test(`${c.before} ${c.after}`) ? `<p class="skad"><a href="${esc(pdf)}#page=${c.p + 1}" rel="noopener">Wzór zobacz w tekście ustawy, s. ${c.p + 1}</a></p>` : '';
  const head = single ? '' : `<h3>${[nameOf(c), fate(c, past)].filter(Boolean).join(', ')}</h3>`;
  if (!c.before || !c.after) return `<div class="por">${head}<p class="${c.after ? 'nowe' : 'stare'} jeden">${(c.lines || [c.after || c.before]).map(supHtml).join('<br>')}</p>${formula}${from}</div>`;
  const diff = wordDiff(c.before, c.after);
  let left = supHtml(c.before), right = supHtml(c.after);
  if (kept(diff, c.before, c.after) >= .35) {
    left = diff.filter(d => d.k !== '+').map(d => (d.k === '-' ? `<del>${supHtml(d.t)}</del>` : supHtml(d.t))).join(' ');
    right = diff.filter(d => d.k !== '-').map(d => (d.k === '+' ? `<ins>${supHtml(d.t)}</ins>` : supHtml(d.t))).join(' ');
  }
  return `<div class="por">${head}<div><p class="stare"><b>${labels[0]}</b>${left}</p><p class="nowe"><b>${labels[1]}</b>${right}</p></div>${formula}${from}</div>`;
}

const actsKey = c => (c.own || c.literal ? c.notes.flatMap(n => n.acts).map(actKey).join() : '');
/** Nowy (albo uchylany) ustęp z punktami to jeden przepis, więc pokazujemy go w jednej ramce. Źródło podajemy raz, pod ostatnią zmianą z danego aktu. */
function join(list) {
  const out = [];
  for (const c of list) {
    const last = out[out.length - 1];
    const plain = x => !x.literal && !x.heading && (!x.before || !x.after);
    const unit = c.path.split(' ').slice(0, 2).join(' ');
    if (last && plain(c) && plain(last) && !c.before === !last.before && c.path.includes(' ') && last.path && (last.path === unit || last.path.startsWith(`${unit} `)) && actsKey(c) === actsKey(last)) last.lines.push(c.after || c.before);
    else out.push({ ...c, lines: plain(c) ? [c.after || c.before] : null });
  }
  out.forEach((c, i) => { if (actsKey(c) && actsKey(c) !== (out[i + 1] ? actsKey(out[i + 1]) : '')) c.source = c.notes.flatMap(n => n.acts); });
  return out;
}

/** „s. 149, 150” z odnośnikami do stron PDF-u */
const pagesOf = (list, pdf) => { const p = [...new Set(list.filter(c => c.p !== undefined).map(c => c.p + 1))]; return p.length ? `s. ${p.slice(0, 12).map(n => `<a href="${esc(pdf)}#page=${n}" rel="noopener">${n}</a>`).join(', ')}` : `<a href="${esc(pdf)}" rel="noopener">PDF</a>`; };
const note = (list, pdf) => (list.every(c => c.own) ? 'Te przepisy mają kilka terminów. Dzień sprawdzisz na końcu aktu, do którego prowadzi odnośnik.' : `Daty tych zmian nie udało się odczytać automatycznie. Znajdziesz ją przy przepisie albo w przypisie w tekście ustawy: ${pagesOf(list, pdf)}.`);
const actLink = a => `<a href="${actPath(a)}">${a.year}&nbsp;poz.&nbsp;${a.pos}</a>`;
const uniq = (list, key) => [...new Map(list.map(x => [key(x), x])).values()];
const actKey = a => `${a.year}/${a.pos}`;

/** @param {{changes:{art:string|null,path:string,heading:boolean,before:string,after:string,notes:{date:string|null,acts:{year:number,pos:number}[]}[]}[],stamp:string|null}} r
 *  `r.own` – akty, które nanieśliśmy sami; `r.left` – ogłoszone zmiany, których nie udało się odczytać */
export function comparePage(law, r, pdf) {
  const today = todayPl();
  const groups = new Map();
  for (const c of r.changes) {
    const n = c.notes.length === 1 && !c.notes[0].unsure ? c.notes[0] : null;
    const key = n ? n.date || 'komunikat' : 'nieznana';
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(c);
  }
  const dates = [...groups.keys()].filter(k => /^\d/.test(k)).sort();
  const order = [...dates.filter(d => d > today), 'komunikat', 'nieznana', ...dates.filter(d => d <= today).reverse()].filter(k => groups.has(k));
  const artsOf = list => {
    const arts = new Map();
    for (const c of list) { const k = c.art || ''; if (!arts.has(k)) arts.set(k, []); arts.get(k).push(c); }
    return arts;
  };
  const total = order.reduce((n, k) => n + artsOf(groups.get(k)).size, 0);
  const ahead = order.filter(k => k > today).length;

  const section = (key, i) => {
    const list = groups.get(key), arts = artsOf(list);
    const past = key <= today;
    const day = /^\d/.test(key) ? fmtDate(key) : '';
    const title = day ? (past ? `Obowiązuje od ${day}` : `Od ${day}`) : key === 'komunikat' ? 'Dzień ogłosi komunikat' : 'Dzień trzeba sprawdzić';
    const acts = uniq(list.flatMap(c => c.notes.flatMap(n => n.acts)), actKey);
    const info = [
      `${arts.size} ${plural(arts.size, 'artykuł', 'artykuły', 'artykułów')}`,
      acts.length ? `${acts.length === 1 ? 'zmienia je' : 'zmieniają je'} ${acts.map(actLink).join(', ')}` : '',
    ].filter(Boolean).join(', ');
    const hint = key === 'nieznana' ? `<p class="small">${note(list, pdf)}</p>`
      : key === 'komunikat' ? '<p class="small">Ustawa nie podaje daty. Zmiany zaczną działać, gdy będzie gotowy system teleinformatyczny, a dzień ogłosi minister w komunikacie.</p>' : '';
    const labels = past ? ['Wcześniej', 'Teraz'] : ['Teraz', day ? `Od ${day}` : 'Po zmianie'];
    return `<section class="cz"><h2>${title}<small>${info}</small></h2>${hint}${[...arts].map(([art, all], k) => {
      const cs = join(all);
      const paths = uniq(cs.map(c => c.path.replace(/ (pkt|lit\.) .*/, '')).filter(Boolean), x => x);
      const single = cs.length === 1;
      const about = single ? [nameOf(cs[0], true), fate(cs[0], past)].filter(Boolean).join(', ') : cs[0].path === 'Załączniki' ? '' : `${paths.slice(0, 6).map(keyHtml).join(', ')}${paths.length > 6 ? ' i dalsze' : ''}`;
      return `<details${total <= OPEN_UP_TO || (i === 0 && k === 0) ? ' open' : ''}><summary><span>${art ? `Art. ${keyHtml(art)}` : cs.every(c => c.path === 'Załączniki') ? 'Załączniki' : 'Pozostałe'}${about ? `<small>${about}</small>` : ''}</span></summary>${cs.map(c => block(c, labels, single, past, pdf)).join('')}</details>`;
    }).join('')}</section>`;
  };

  const missing = r.left || [];
  const days = [...new Set(missing.map(c => c.date))];
  const missingBox = missing.length ? `<p class="uwaga" style="max-width:760px;margin-top:20px">Nie wszystkie ogłoszone zmiany dało się tu zestawić. Brakuje: ${days.map(d => `${missing.filter(c => c.date === d).map(actLink).join(', ')} (od&nbsp;${fmtDate(d).replace(/ /g, '&nbsp;')})`).join(', ')}.</p>` : '';

  const empty = !r.changes.length;
  const body = `
<h1>${esc(law.short || law.name)}: stare i nowe brzmienie przepisów</h1>
<p class="lead">${empty ? 'W aktualnym tekście tej ustawy nie ma teraz zaznaczonych zmian.' : `Przepisy, które się zmieniają, obok siebie. ${ahead ? 'Najpierw te, które dopiero zaczną działać.' : 'Wszystkie już obowiązują.'}`}</p>
<div class="btns"><a class="btn primary" href="${esc(pdf)}" rel="noopener">Cały tekst (PDF)</a><a class="btn" href="${SITE}/#/obserwuj/${encodeURIComponent(lawTopic(law))}">Obserwuj tę ustawę</a></div>
${missingBox}${r.own?.length ? `<p class="small" style="max-width:760px;margin-top:20px">Kancelaria Sejmu nie naniosła jeszcze na tekst ustawy zmian z ${r.own.length} ${plural(r.own.length, 'najnowszego aktu', 'najnowszych aktów', 'najnowszych aktów')}. Zestawiliśmy je sami i oznaczyliśmy „Z aktu…”.</p>` : ''}
${order.map(section).join('')}
<p class="small" style="max-width:760px;margin-top:40px">Porównanie powstaje automatycznie z tekstu ujednoliconego Kancelarii Sejmu${r.stamp ? ` z ${fmtDate(r.stamp)}` : ''}. Moc prawną ma tylko tekst ogłoszony w Dzienniku Ustaw.</p>`;

  const short = law.short || law.name;
  const next = dates.find(d => d > today);
  return page({
    title: `${short}: porównanie zmian, stare i nowe brzmienie przepisów | ZmiennikPrawny`,
    description: empty ? `${law.name}: w aktualnym tekście nie ma teraz zaznaczonych zmian.`
      : `${law.name}: ${total} ${plural(total, 'artykuł', 'artykuły', 'artykułów')} w starym i nowym brzmieniu obok siebie${next ? `. Najbliższe zmiany od ${fmtDate(next)}` : ''}.`,
    path: `/ustawa/${law.slug}/porownanie`,
    image: `${SITE}/og/ustawa/${law.slug}/porownanie`,
    robots: empty ? 'noindex, follow' : 'index, follow',
    back: { href: `/ustawa/${law.slug}`, label: law.name },
    body, css: CSS,
  });
}
