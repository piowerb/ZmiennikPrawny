// Mapa witryny dla Google: /sitemap-akty.xml
// Akty z bieżącego i poprzedniego rocznika, archiwum miesięcy i najczęstsze tematy.

import { SITE, esc, fetchRecent, fetchYear, send, slugify, todayPl, topicsOf } from './_lib.js';
import { fetchProjectList, projectPath } from './_projekty.js';

export default async function handler(req, res) {
  try {
    const today = todayPl();
    const y = Number(today.slice(0, 4));
    const m = Number(today.slice(5, 7));
    const [cur, prev, recent, proj] = await Promise.all([fetchYear(y), fetchYear(y - 1), fetchRecent(90).catch(() => []),
      fetchProjectList().catch(() => ({ projects: [] }))]);

    const urls = [];
    const add = (loc, lastmod, changefreq) => urls.push({ loc, lastmod, changefreq });

    add(`${SITE}/akty`, today, 'daily');
    add(`${SITE}/dla-stron`, null, 'monthly');
    add(`${SITE}/projekty`, today, 'daily');
    for (const p of proj.projects || []) add(`${SITE}${projectPath(p)}`, (p.lastDate || p.changeDate || '').slice(0, 10) || null, 'weekly');
    for (let mm = m; mm >= 1; mm--) add(`${SITE}/akty/${y}/${String(mm).padStart(2, '0')}`, mm === m ? today : null, mm === m ? 'daily' : 'monthly');
    for (let mm = 12; mm >= 1; mm--) add(`${SITE}/akty/${y - 1}/${String(mm).padStart(2, '0')}`, null, 'yearly');

    const topics = new Set();
    for (const a of recent) for (const t of topicsOf(a)) topics.add(slugify(t));
    for (const t of [...topics].filter(Boolean).slice(0, 300)) add(`${SITE}/akty/temat/${t}`, today, 'weekly');

    for (const a of [...cur, ...prev]) {
      if (!a?.year || !a?.pos) continue;
      const lastmod = (a.changeDate || a.promulgation || '').slice(0, 10) || null;
      add(`${SITE}/akt/${a.year}/${a.pos}`, lastmod, null);
    }

    const xml = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls.map(u => `  <url><loc>${esc(u.loc)}</loc>${u.lastmod ? `<lastmod>${u.lastmod}</lastmod>` : ''}${u.changefreq ? `<changefreq>${u.changefreq}</changefreq>` : ''}</url>`).join('\n')}
</urlset>
`;
    return send(res, 200, xml, 'application/xml', 21600);
  } catch (e) {
    console.error(e);
    res.statusCode = 503;
    res.setHeader('Retry-After', '600');
    res.setHeader('Cache-Control', 'no-store');
    return res.end('');
  }
}

