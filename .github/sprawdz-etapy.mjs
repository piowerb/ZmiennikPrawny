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

// Czy na żywej stronie jest to samo: aplikacja, strona dnia i kalendarz do subskrypcji
const APP = 'https://app.zmiennikprawny.pl';
const live = async path => { const r = await fetch(APP + path); if (!r.ok) throw new Error(`${path}: HTTP ${r.status}`); return r.text(); };
const { items } = JSON.parse(await live('/etapy.json'));
const parts = items.flatMap(a => a.parts.map(p => ({ eli: a.ELI, ...p })));
const known = new Set(acts.flatMap(a => a.parts.filter((_, i) => a.ok[i] || (a.ok[i] === false && a.amended)).map(p => `${a.ELI} ${p.date}`)));
const extra = parts.filter(p => !known.has(`${p.eli} ${p.date}`) && !acts.some(a => a.ELI === p.eli && a.ok.includes(null)));
const missing = [...known].filter(k => !parts.some(p => `${p.eli} ${p.date}` === k));
console.log(`NA STRONIE: ${items.length} aktów, ${parts.length} terminów, lata ${[...new Set(parts.map(p => p.date.slice(0, 4)))].sort().join(', ')}; niepotwierdzone: ${extra.map(p => `${p.eli} ${p.date}`).join(', ') || 'brak'}; brakuje: ${missing.join(', ') || 'nic'}`);
const ics = await live('/kalendarz.ics'), ids = ics.match(/^UID:.*/gm) || [];
console.log(`KALENDARZ .ics: ${ids.length} wpisów, bez powtórzeń ${new Set(ids).size}, części przepisów ${ics.split('SUMMARY:Część przepisów').length - 1}`);
const today = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Warsaw' }).format(new Date());
const days = [...new Set(parts.map(p => p.date).filter(d => d >= today && Date.parse(d) - Date.parse(today) < 729 * 864e5))].sort();
let good = 0;
for (const d of days) {
  // Akty sprzed 2025 roku nie mają własnej strony, więc link prowadzi do aplikacji (/#/DU/…)
  const html = await live(`/kalendarz/${d}`), want = parts.filter(p => p.date === d);
  if (html.includes('Tylko część przepisów') && want.every(p => html.includes(`/akt/${p.eli.slice(3)}"`) || html.includes(`/#/${p.eli}"`))) good++; else console.log(`BŁĄD DNIA ${d}`);
}
console.log(`STRONY DNI: ${good} z ${days.length} pokazują wszystkie części przepisów`);
if (extra.length || good < days.length) process.exitCode = 1;
