// Pamięć między kolejnymi budowami strony: odpowiedzi API Sejmu i wyniki czytania PDF-ów. GitHub Actions przechowuje ten folder.

import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { gunzipSync, gzipSync } from 'node:zlib';

const nameOf = key => { const h = createHash('sha256').update(key).digest('hex'); return `${h.slice(0, 2)}/${h.slice(2, 26)}.gz`; };
async function read(file) {
  try { const o = JSON.parse(gunzipSync(await readFile(file)).toString()); return o.until > Date.now() ? o : null; } catch { return null; }
}
async function write(file, o) {
  await mkdir(dirname(file), { recursive: true });
  await writeFile(file, gzipSync(JSON.stringify(o)));
}

/** getCache() z @vercel/functions zapisuje do plików zamiast do pamięci Vercela. */
export function installCache(dir) {
  const cache = {
    get: async key => (await read(join(dir, 'wyniki', nameOf(key))))?.value ?? null,
    set: (key, value, { ttl = 86400 } = {}) => write(join(dir, 'wyniki', nameOf(key)), { until: Date.now() + ttl * 1000, value }),
    delete: key => write(join(dir, 'wyniki', nameOf(key)), { until: 0 }),
    expireTag: async () => {},
  };
  globalThis[Symbol.for('@vercel/request-context')] = { get: () => ({ cache }) };
}

const DAY = 864e5;
/** Jak długo ufać zapisanej odpowiedzi. Akty z ostatnich tygodni i listy pobieramy za każdym razem. */
export function keepFor(url, body, now = Date.now()) {
  if (!/^https:\/\/api\.sejm\.gov\.pl\/eli\/acts\/DU\/\d{4}\/\d+$/.test(url)) return 0;
  let a; try { a = JSON.parse(body); } catch { return 0; }
  const settled = d => !d || now - Date.parse(d) > 60 * DAY;
  if (!a?.title || !settled(a.promulgation || a.announcementDate) || !settled(a.entryIntoForce)) return 0;
  return (5 + (Number(a.pos) || 0) % 10) * DAY;       // różnie, żeby nie odświeżać wszystkich jednego dnia
}

/** fetch z pamięcią dla ustalonych aktów i z ograniczeniem liczby zapytań naraz do jednego serwera. */
export function installFetch(dir, limit = 8) {
  const real = globalThis.fetch, active = new Map(), waiting = new Map();
  const enter = async host => {
    if ((active.get(host) || 0) >= limit) await new Promise(go => waiting.set(host, [...(waiting.get(host) || []), go]));
    else active.set(host, (active.get(host) || 0) + 1);
  };
  const leave = host => { const [go, ...rest] = waiting.get(host) || []; waiting.set(host, rest); if (go) go(); else active.set(host, active.get(host) - 1); };
  globalThis.fetch = async (input, init = {}) => {
    const url = String(input?.url || input), host = new URL(url).host, plain = !init.method || init.method === 'GET';
    const file = join(dir, 'sejm', nameOf(url));
    if (plain) { const kept = await read(file); if (kept) return new Response(kept.body, { status: 200, headers: { 'Content-Type': 'application/json' } }); }
    await enter(host);
    try {
      const { signal, ...rest } = init;                 // czas liczymy od wysłania, nie od czekania w kolejce
      const res = await real(input, { ...rest, signal: AbortSignal.timeout(signal ? 40000 : 60000) });
      const body = await res.arrayBuffer();
      if (plain && res.ok) { const text = Buffer.from(body).toString(), ms = keepFor(url, text); if (ms) await write(file, { until: Date.now() + ms, body: text }); }
      return new Response([204, 304].includes(res.status) ? null : body, { status: res.status, headers: res.headers });
    } finally { leave(host); }
  };
}
