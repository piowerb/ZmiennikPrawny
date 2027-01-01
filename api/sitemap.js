// Mapa witryny dla Google: /sitemap-akty.xml
// Akty od 2025 roku, archiwum miesięcy i najczęstsze tematy. Strony z noindex usuwa z niej na końcu skrypty/statyczna.mjs.

import { getCache } from '@vercel/functions';
import { FIRST_YEAR, SITE, category, esc, fetchRecent, fetchUpcoming, fetchYear, send, slugify, todayPl, topicsOf } from './_lib.js';
import { fetchProjectList, projectPath } from './_projekty.js';
import { MIN_TOPIC_ACTS } from './akty.js';
import { DOMAINS, years } from './_egzamin.js';
import { keptComparison } from './_zestawienie.js';
import { LAWS } from '../src/shared/ustawy.js';

const kept = () => getCache({ namespace: 'mapa' });

export default async function handler(req, res) {
  try {
    const today = todayPl();
    const y = Number(today.slice(0, 4));
    const m = Number(today.slice(5, 7));
    const pastYears = Array.from({ length: y - FIRST_YEAR }, (_, i) => y - 1 - i);
    const [cur, past, recent, upcoming, proj, comparisons] = await Promise.all([fetchYear(y), Promise.all(pastYears.map(fetchYear)), fetchRecent(90).catch(() => []), fetchUpcoming().catch(() => []),
      fetchProjectList().catch(() => ({ projects: [] })), Promise.all(LAWS.map(keptComparison))]);

    // API Sejmu bywa chwilowo niekompletne, a mapa bez całego rocznika kazałaby Google zapomnieć o tysiącach stron
    const empty = pastYears.filter((_, i) => !past[i].length);
    if (empty.length || (!cur.length && today.slice(5) > '01-10')) throw new Error(`brak listy aktów: ${cur.length} z ${y}, puste roczniki: ${empty.join(', ') || 'żaden'}`);

    const urls = [];
    const add = (loc, lastmod, changefreq) => urls.push({ loc, lastmod, changefreq });

    add(`${SITE}/`, today, 'daily');
    add(`${SITE}/akty`, today, 'daily');
    add(`${SITE}/dla-stron`, null, 'monthly');
    add(`${SITE}/jak-sprawdzamy`, null, 'monthly');
    add(`${SITE}/kalendarz`, today, 'daily');
    // Dni, w których wchodzą w życie co najmniej 3 akty – mniejsze mają noindex (api/ics.js)
    const perDay = new Map();
    for (const a of new Map([...recent, ...upcoming].map(x => [x.ELI, x])).values()) {
      if (!a.entryIntoForce || a.entryIntoForce < today || category(a.type, a.title).id === 'obwieszczenie') continue;
      perDay.set(a.entryIntoForce, (perDay.get(a.entryIntoForce) || 0) + 1);
    }
    for (const [d, n] of [...perDay].sort()) if (n >= 3) add(`${SITE}/kalendarz/${d}`, today, 'daily');
    add(`${SITE}/vacatio-legis`, today, 'daily');
    for (let i = 0; i < 12; i++) {
      const d = new Date(Date.UTC(y, m - 1 - i, 1));
      add(`${SITE}/vacatio-legis/${d.getUTCFullYear()}/${String(d.getUTCMonth() + 1).padStart(2, '0')}`, i === 0 ? today : null, i === 0 ? 'daily' : 'monthly');
    }
    add(`${SITE}/ustawy`, null, 'monthly');
    LAWS.forEach((l, i) => {
      add(`${SITE}/ustawa/${l.slug}`, today, 'weekly');
      if (comparisons[i]?.changes.length) add(`${SITE}/ustawa/${l.slug}/porownanie`, null, 'weekly');   // puste mają noindex
    });
    add(`${SITE}/projekty`, today, 'daily');
    add(`${SITE}/egzamin`, null, 'monthly');
    for (const yy of years()) add(`${SITE}/egzamin/${yy}`, null, 'yearly');
    for (const d of Object.values(DOMAINS)) add(`${SITE}/egzamin/dziedzina/${d.slug}`, null, 'yearly');
    for (const p of proj.projects || []) add(`${SITE}${projectPath(p)}`, (p.lastDate || p.changeDate || '').slice(0, 10) || null, 'weekly');
    for (let mm = m; mm >= 1; mm--) add(`${SITE}/akty/${y}/${String(mm).padStart(2, '0')}`, mm === m ? today : null, mm === m ? 'daily' : 'monthly');
    for (const yy of pastYears) for (let mm = 12; mm >= 1; mm--) add(`${SITE}/akty/${yy}/${String(mm).padStart(2, '0')}`, null, 'yearly');

    // Tylko tematy z co najmniej MIN_TOPIC_ACTS aktami – mniejsze mają noindex (api/akty.js)
    const topicCount = new Map();
    for (const a of recent) for (const t of new Set(topicsOf(a).map(slugify))) if (t) topicCount.set(t, (topicCount.get(t) || 0) + 1);
    const topics = [...topicCount].filter(([, n]) => n >= MIN_TOPIC_ACTS).sort((x, y) => y[1] - x[1]).map(([t]) => t);
    for (const t of topics.slice(0, 300)) add(`${SITE}/akty/temat/${t}`, today, 'weekly');

    for (const a of [...cur, ...past.flat()]) {
      if (!a?.year || !a?.pos) continue;
      const lastmod = (a.changeDate || a.promulgation || '').slice(0, 10) || null;
      add(`${SITE}/akt/${a.year}/${a.pos}`, lastmod, null);
    }

    const xml = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls.map(u => `  <url><loc>${esc(u.loc)}</loc>${u.lastmod ? `<lastmod>${u.lastmod}</lastmod>` : ''}${u.changefreq ? `<changefreq>${u.changefreq}</changefreq>` : ''}</url>`).join('\n')}
</urlset>
`;
    try { await kept().set('ostatnia', xml, { ttl: 30 * 86400 }); } catch { /* bez pamięci też działa */ }
    return send(res, 200, xml, 'application/xml', 21600);
  } catch (e) {
    console.error('mapa', e);
    const last = await kept().get('ostatnia').catch(() => null);
    if (last) return send(res, 200, last, 'application/xml', 600);   // ostatnia pełna mapa
    res.statusCode = 503;
    res.setHeader('Retry-After', '600');
    res.setHeader('Cache-Control', 'no-store');
    return res.end('');
  }
}

