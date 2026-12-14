// Kanał RSS: /rss – nowe akty z ostatnich 30 dni.
// Filtry (można łączyć): ?temat=podatek (też kilka po przecinku), ?rodzaj=ustawa|rozporzadzenie|obwieszczenie

import {
  SITE, actUrl, category, effectiveText, esc, fetchRecent, issuingBody, matchesTopic, send, signature, todayPl, topicsOf,
} from './_lib.js';

const RODZAJE = new Set(['ustawa', 'rozporzadzenie', 'obwieszczenie']);

export default async function handler(req, res) {
  const temat = String(req.query.temat || '').trim().slice(0, 120);
  const rodzaj = RODZAJE.has(String(req.query.rodzaj)) ? String(req.query.rodzaj) : '';
  let acts;
  try {
    acts = await fetchRecent(30);
  } catch (e) {
    console.error(e);
    res.statusCode = 503;
    res.setHeader('Retry-After', '600');
    return res.end('');
  }
  const today = todayPl();
  const list = acts
    .filter(a => !rodzaj || category(a.type, a.title).id === rodzaj)
    .filter(a => !temat || matchesTopic(a, temat))
    .slice(0, 100);

  const name = ['Nowe akty z Dziennika Ustaw', temat && `temat: ${temat}`, rodzaj && `rodzaj: ${rodzaj}`].filter(Boolean).join(' – ');
  const self = `${SITE}/rss${temat || rodzaj ? `?${new URLSearchParams({ ...(temat && { temat }), ...(rodzaj && { rodzaj }) })}` : ''}`;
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
