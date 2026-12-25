// Wszystkie sprawdzenia z worker/zp-kontrola.js naraz: po zmianach w kodzie albo ręcznie (Actions → „Sprawdzanie strony”).
// Codziennie robi to sam Worker w Cloudflare.

import { CHECKS } from '../worker/zp-kontrola.js';

let failed = 0;
for (const [name, check] of Object.entries(CHECKS)) {
  try {
    const info = await check();
    console.log(`OK    ${name}${info ? `: ${info}` : ''}`);
  } catch (e) {
    failed++;
    console.log(`::error title=${name}::${e.message}`);
  }
}
process.exitCode = failed ? 1 : 0;
