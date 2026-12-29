// Kanał RSS: /rss – nowe akty z ostatnich 30 dni.
// /rss/ustawa.xml, /rss/rozporzadzenie.xml – jeden rodzaj; /rss/temat/podatki.xml – jeden temat (nazwa jak w /akty/temat/…)

import {
  SITE, actUrl, category, effectiveText, esc, fetchRecent, hasTopicSlug, issuingBody, send, signature, slugify, todayPl, topicsOf,
} from './_lib.js';

const RODZAJE = new Set(['ustawa', 'rozporzadzenie', 'obwieszczenie']);

export default async function handler(req, res) {
  const slug = String(req.query.temat || '').slice(0, 80);
  const rodzaj = RODZAJE.has(String(req.query.rodzaj)) ? String(req.query.rodzaj) : '';
  let acts;
  try {
    acts = await fetchRecent(slug ? 90 : 30);
  } catch (e) {
    console.error(e);
    res.statusCode = 503;
    res.setHeader('Retry-After', '600');
    return res.end('');
  }
  const today = todayPl();
  const list = acts
    .filter(a => !rodzaj || category(a.type, a.title).id === rodzaj)
    .filter(a => !slug || hasTopicSlug(a, slug))
    .slice(0, 100);
  const temat = slug && list.length ? topicsOf(list[0]).find(t => slugify(t) === slug) : '';

  const name = ['Nowe akty z Dziennika Ustaw', temat && `temat: ${temat}`, rodzaj && `rodzaj: ${rodzaj}`].filter(Boolean).join(' – ');
  const self = `${SITE}/rss${slug ? `/temat/${slug}` : rodzaj ? `/${rodzaj}` : ''}.xml`;
  const rfc822 = iso => new Date(`${iso}T08:00:00+01:00`).toUTCString();

  const items = list.map(a => {
    const eff = a.entryIntoForce ? effectiveText(a.entryIntoForce, today) : null;
    const body = issuingBody(a);
    const desc = [signature(a), category(a.type, a.title).label, body, eff, topicsOf(a).slice(0, 4).join(', ')].filter(Boolean).join(' · ');
    return `    <item>
      <title>${esc(a.title)}</title>
      <link>${actUrl(a)}</link>
      <guid isPermaLink="true">${actUrl(a)}</guid>
      ${a.promulgation ? `<pubDate>${rfc822(a.promulgation)}</pubDate>` : ''}
      <description>${esc(desc)}</description>
      ${topicsOf(a).slice(0, 4).map(t => `<category>${esc(t)}</category>`).join('')}
    </item>`;
  }).join('\n');

  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">
  <channel>
    <title>ZmiennikPrawny – ${esc(name)}</title>
    <link>${SITE}/akty</link>
    <atom:link href="${esc(self)}" rel="self" type="application/rss+xml"/>
    <description>Nowe ustawy, rozporządzenia i obwieszczenia z Dziennika Ustaw RP, z datami wejścia w życie. Dane: API Sejmu RP.</description>
    <language>pl</language>
    <ttl>60</ttl>
${items}
  </channel>
</rss>
`;
  return send(res, 200, xml, 'application/rss+xml', 1800, { 'Access-Control-Allow-Origin': '*' });
}
