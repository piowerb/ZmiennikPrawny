// Strona /ustawa/pit/porownanie: przepisy, które się zmieniają, w starym i nowym brzmieniu obok siebie.
// Treść i daty pochodzą z tekstu ujednoliconego Kancelarii Sejmu (api/_brzmienie.js). Gdy daty nie da się odczytać, strona mówi o tym wprost.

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

const nameOf = (c, whole) => (c.heading ? esc(c.path) : keyHtml(c.path) || (whole ? '' : 'Początek artykułu'));
const fate = (c, past) => (!c.before ? 'nowy przepis' : !c.after ? (past ? 'uchylony' : 'zostanie uchylony') : '');

function block(c, labels, single, past) {
  const head = single ? '' : `<h3>${[nameOf(c), fate(c, past)].filter(Boolean).join(', ')}</h3>`;
  if (!c.before || !c.after) return `<div class="por">${head}<p class="${c.after ? 'nowe' : 'stare'} jeden">${supHtml(c.after || c.before)}</p></div>`;
  const diff = wordDiff(c.before, c.after);
  let left = supHtml(c.before), right = supHtml(c.after);
  if (kept(diff, c.before, c.after) >= .35) {
    left = diff.filter(d => d.k !== '+').map(d => (d.k === '-' ? `<del>${supHtml(d.t)}</del>` : supHtml(d.t))).join(' ');
    right = diff.filter(d => d.k !== '-').map(d => (d.k === '+' ? `<ins>${supHtml(d.t)}</ins>` : supHtml(d.t))).join(' ');
  }
  return `<div class="por">${head}<div><p class="stare"><b>${labels[0]}</b>${left}</p><p class="nowe"><b>${labels[1]}</b>${right}</p></div></div>`;
}

const actLink = a => `<a href="${actPath(a)}">${a.year}&nbsp;poz.&nbsp;${a.pos}</a>`;
const uniq = (list, key) => [...new Map(list.map(x => [key(x), x])).values()];
const actKey = a => `${a.year}/${a.pos}`;

/** @param {{changes:{art:string|null,path:string,heading:boolean,before:string,after:string,notes:{date:string|null,acts:{year:number,pos:number}[]}[]}[],stamp:string|null}} r
 *  @param {{year:number,pos:number,date:string}[]} future ogłoszone zmiany tej ustawy, które dopiero wejdą w życie */
export function comparePage(law, r, future, pdf) {
  const today = todayPl();
  const groups = new Map();
  for (const c of r.changes) {
    const n = c.notes.length === 1 ? c.notes[0] : null;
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
    const hint = key === 'nieznana' ? `<p class="small">Daty tych zmian nie udało się odczytać automatycznie. Znajdziesz ją przy przepisie albo w przypisie w <a href="${esc(pdf)}" rel="noopener">tekście ustawy</a>.</p>`
      : key === 'komunikat' ? '<p class="small">Ustawa nie podaje daty. Zmiany zaczną działać w dniu, który minister wskaże w komunikacie.</p>' : '';
    const labels = past ? ['Wcześniej', 'Teraz'] : ['Teraz', day ? `Od ${day}` : 'Po zmianie'];
    return `<section class="cz"><h2>${title}<small>${info}</small></h2>${hint}${[...arts].map(([art, cs], k) => {
      const paths = uniq(cs.map(c => c.path.replace(/ (pkt|lit\.) .*/, '')).filter(Boolean), x => x);
      const single = cs.length === 1;
      const about = single ? [nameOf(cs[0], true), fate(cs[0], past)].filter(Boolean).join(', ') : `${paths.slice(0, 6).map(keyHtml).join(', ')}${paths.length > 6 ? ' i dalsze' : ''}`;
      return `<details${total <= OPEN_UP_TO || (i === 0 && k === 0) ? ' open' : ''}><summary><span>${art ? `Art. ${keyHtml(art)}` : 'Pozostałe'}${about ? `<small>${about}</small>` : ''}</span></summary>${cs.map(c => block(c, labels, single, past)).join('')}</details>`;
    }).join('')}</section>`;
  };

  const included = new Set(r.changes.flatMap(c => c.notes.flatMap(n => n.acts)).map(actKey));
  const missing = uniq(future.filter(c => !included.has(actKey(c))), actKey);
  const days = [...new Set(missing.map(c => c.date))];
  const missingBox = missing.length ? `<p class="uwaga" style="max-width:760px;margin-top:20px">Kancelaria Sejmu nie zaznaczyła jeszcze w tekście wszystkich ogłoszonych zmian. Brakuje tu: ${days.map(d => `${missing.filter(c => c.date === d).map(actLink).join(', ')} (od&nbsp;${fmtDate(d).replace(/ /g, '&nbsp;')})`).join(', ')}.</p>` : '';

  const empty = !r.changes.length;
  const body = `
<h1>${esc(law.short || law.name)}: stare i nowe brzmienie przepisów</h1>
<p class="lead">${empty ? 'W aktualnym tekście tej ustawy nie ma teraz zaznaczonych zmian.' : `Przepisy, które się zmieniają, obok siebie. ${ahead ? 'Najpierw te, które dopiero zaczną działać.' : 'Wszystkie już obowiązują.'}`}</p>
<div class="btns"><a class="btn primary" href="${esc(pdf)}" rel="noopener">Cały tekst (PDF)</a><a class="btn" href="${SITE}/#/obserwuj/${encodeURIComponent(lawTopic(law))}">Obserwuj tę ustawę</a></div>
${missingBox}
${order.map(section).join('')}
<p class="small" style="max-width:760px;margin-top:40px">Porównanie powstaje automatycznie z tekstu ujednoliconego Kancelarii Sejmu${r.stamp ? ` z ${fmtDate(r.stamp)}` : ''}. Zmian w załącznikach i we wzorach tu nie pokazujemy. Moc prawną ma tylko tekst ogłoszony w Dzienniku Ustaw.</p>`;

  const short = law.short || law.name;
  const next = dates.find(d => d > today);
  return page({
    title: `${short}: porównanie zmian, stare i nowe brzmienie przepisów | ZmiennikPrawny`,
    description: empty ? `${law.name}: w aktualnym tekście nie ma teraz zaznaczonych zmian.`
      : `${law.name}: ${total} ${plural(total, 'artykuł', 'artykuły', 'artykułów')} w starym i nowym brzmieniu obok siebie${next ? `. Najbliższe zmiany od ${fmtDate(next)}` : ''}.`,
    path: `/ustawa/${law.slug}/porownanie`,
    robots: empty ? 'noindex, follow' : 'index, follow',
    back: { href: `/ustawa/${law.slug}`, label: law.name },
    body, css: CSS,
  });
}
