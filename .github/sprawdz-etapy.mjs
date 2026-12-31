// Porównuje terminy części przepisów z uwag ISAP z tekstem każdego aktu (api/_etapy.js). Actions → „Sprawdzanie wyjaśnień AI” → etapy = 1.

import { entryText, loadParts } from '../api/_etapy.js';
import { actText } from '../api/_wyjasnienie.js';

const acts = await loadParts({ check: true });
let yes = 0, no = 0, unread = 0, same = 0;
const flat = s => s.toLowerCase().replace(/[\s–-]+/g, '').replace(/par\./g, '§');
for (const a of acts) {
  const raw = await actText(a.ELI).catch(e => { console.log(`BŁĄD ODCZYTU | ${a.ELI} | ${e.message}`); return ''; }), text = flat(raw);
  if (a.ok.includes(false)) console.log(`TEKST | ${a.ELI} | ogłoszono ${a.promulgation} | ${entryText(raw).slice(0, 1500)}`);
  a.parts.forEach((p, i) => {
    if (a.ok[i]) yes++; else if (a.ok[i] === null) unread++; else no++;
    const literal = p.what.split('; ').every(w => text.includes(flat(w)));
    if (literal) same++;
    if (!a.ok[i] || !literal) console.log(`${a.ok[i] ? 'data OK' : a.ok[i] === null ? 'BEZ TEKSTU' : `BRAK DATY${a.amended ? ' (akt zmieniony)' : ''}`} | ${a.ELI} | ${p.date} | ${p.what.slice(0, 160)}`);
  });
}
console.log(`WYNIK: ${acts.length} aktów, terminy potwierdzone ${yes}, niepotwierdzone ${no}, bez tekstu ${unread}; przepisy zapisane w akcie słowo w słowo: ${same}`);
