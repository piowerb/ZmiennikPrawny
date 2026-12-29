// Czy na stronie są te wyjaśnienia, które poprawiono i zapisano w api/_sprawdzone.js.
import { CHECKED } from '../api/_sprawdzone.js';

const APP = 'https://app.zmiennikprawny.pl', zle = [];
for (const [eli, s] of Object.entries(CHECKED)) {
  const r = await fetch(`${APP}/wyjasnienie/${eli}`, { signal: AbortSignal.timeout(20000) }).catch(() => null);
  const live = r?.ok ? await r.json().catch(() => null) : null;
  if (!live || ['czego', 'kogo', 'zmiany', 'pytania'].some(k => JSON.stringify(live[k]) !== JSON.stringify(s[k]))) zle.push(eli);
}
const lista = await (await fetch(`${APP}/jak-sprawdzamy`)).text();
console.log(`Poprawione wyjaśnienia na stronie: ${Object.keys(CHECKED).length - zle.length} z ${Object.keys(CHECKED).length}`, zle.join(' '), lista.includes('Pożyczki dla powodzian') ? '| lista poprawek aktualna' : '| lista poprawek STARA');
if (zle.length) process.exitCode = 1;
