// Lista z ostatnich 30 dni dla aplikacji: /nowe.json
// To samo, co w API Sejmu, ale bez zbędnych pól i z pamięci CDN, więc pierwszy ekran nie czeka na serwer Sejmu.
// Aplikacja i tak dociąga potem świeżą listę prosto z API (src/app/services/isapService.ts).

import { fetchRecent, send } from './_lib.js';
import { lawNotes } from './_opisy.js';

const FIELDS = ['ELI', 'year', 'pos', 'title', 'type', 'status', 'promulgation', 'announcementDate', 'entryIntoForce', 'comments', 'inForce', 'releasedBy', 'keywords'];
const REFS = ['Inf. o tekście jednolitym', 'Tekst jednolity dla aktu'];

const pick = (source, keys) => Object.fromEntries(keys.filter(k => source?.[k] !== undefined).map(k => [k, source[k]]));

export default async function handler(req, res) {
  try {
    const acts = await fetchRecent(30), notes = await lawNotes(acts);
    const items = acts.map(a => {
      const references = pick(a.references, REFS);
      const changed = a.references?.['Akty zmienione']?.map(r => ({ id: r.id })); // same numery, bez dat
      if (changed?.length) references['Akty zmienione'] = changed;
      return { ...pick(a, FIELDS), ...(Object.keys(references).length ? { references } : {}), ...(notes[a.ELI] ? { note: notes[a.ELI] } : {}) };
    });
    return send(res, 200, JSON.stringify({ items }), 'application/json', 600);
  } catch (e) {
    console.error(e);
    return send(res, 503, '{"items":[]}', 'application/json');
  }
}
