// Pamięć między kolejnymi budowami strony: odpowiedzi API Sejmu i wyniki czytania PDF-ów. GitHub Actions przechowuje ten folder.

import { createHash } from 'node:crypto';
import { mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises';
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

/** Usuwa przeterminowane wpisy, żeby pamięć nie rosła latami. */
export async function prune(dir) {
  let gone = 0;
  for (const e of await readdir(dir, { recursive: true, withFileTypes: true }).catch(() => [])) {
    if (!e.isFile()) continue;
    const file = join(e.parentPath, e.name);
    if (!await read(file)) { await rm(file, { force: true }); gone++; }
  }
  return gone;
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
/** Jak długo ufać zapisanej odpowiedzi. Akty z ostatnich tygodni, projekty w toku i listy pobieramy przy każdej budowie. */
export function keepFor(url, body, now = Date.now()) {
  const process = /^https:\/\/api\.sejm\.gov\.pl\/sejm\/term\d+\/processes\/(\d+)[^/]*$/.exec(url);
  if (process) {
    let p; try { p = JSON.parse(body); } catch { return 0; }
    return p?.closureDate && now - Date.parse(p.closureDate) > 60 * DAY ? (5 + Number(process[1]) % 10) * DAY : 0;
  }
  // Zamknięty rocznik wystarczy raz dziennie
  const year = /^https:\/\/api\.sejm\.gov\.pl\/eli\/acts\/DU\/(\d{4})$/.exec(url)?.[1];
  if (year) return Number(year) < new Date(now).getUTCFullYear() && body.length > 1e5 ? DAY : 0;
  if (!/^https:\/\/api\.sejm\.gov\.pl\/eli\/acts\/DU\/\d{4}\/\d+$/.test(url)) return 0;
  let a; try { a = JSON.parse(body); } catch { return 0; }
  const settled = d => !d || now - Date.parse(d) > 60 * DAY;
  if (!a?.title || !settled(a.promulgation || a.announcementDate) || !settled(a.entryIntoForce)) return 0;
  return (5 + (Number(a.pos) || 0) % 10) * DAY;       // różnie, żeby nie odświeżać wszystkich jednego dnia
}

/**
 * Zapytania do naszego Workera: po kolei, w odstępach, a po „za dużo zapytań” (429) z przerwą. Cloudflare odrzuca szybkie serie
 * i budowa gubiła wtedy gotowe wyjaśnienia AI. Każdy adres pytamy raz na budowę.
 * @param {typeof fetch} real @param {{gap?: number, pause?: number}} [times]
 */
export function politeFetch(real, { gap = 300, pause = 15000 } = {}) {
  const asked = new Map();
  let next = 0;
  const ask = async url => {
    for (let i = 1; ; i++) {
      const at = Math.max(Date.now(), next);
      next = at + gap;
      await new Promise(go => setTimeout(go, at - Date.now()));
      const res = await real(url, { signal: AbortSignal.timeout(60000) }).catch(e => { if (i >= 6) throw e; return null; });
      if (res && ((res.status !== 429 && res.status < 500) || i >= 6)) return { status: res.status, body: await res.text() };
      next = Math.max(next, Date.now() + pause);
    }
  };
  return async url => {
    if (!asked.has(url)) asked.set(url, ask(url));
    const { status, body } = await asked.get(url);
    return new Response(body, { status, headers: { 'Content-Type': 'application/json' } });
  };
}

/** Świeże i nadchodzące akty: rok/pozycja → czy to ustawa. Reszta nie dostanie już wyjaśnienia AI, więc „nie ma” jest pewne na dłużej. */
export const fresh = new Map();
/** Ile dni pamiętać odpowiedź Workera o wyjaśnieniu. O ustawę bez wyjaśnienia pytamy za każdym razem, bo AI pisze je co godzinę. */
export function keepSummary(url, found) {
  const m = /\/summary\?eli=DU%2F(\d{4})%2F(\d+)&cached=1$/.exec(url), id = m && `${m[1]}/${m[2]}`;
  if (!m || !fresh.size) return 0;
  if (found) return 1;
  return !fresh.has(id) ? 5 + Number(m[2]) % 10 : fresh.get(id) ? 0 : 1;
}

/** Ile zapytań i czasu poszło w sieć, według rodzaju adresu. */
export const network = new Map();
const count = (url, t0) => { const k = new URL(url).pathname.replace(/\d+/g, 'N').slice(0, 60), [n, ms] = network.get(k) || [0, 0]; network.set(k, [n + 1, ms + Date.now() - t0]); };

/**
 * fetch z pamięcią dla ustalonych aktów i z ograniczeniem liczby zapytań naraz do jednego serwera.
 * O ten sam adres API Sejmu pytamy raz na budowę: strony tematów prosiły o tę samą listę prawie 6000 razy.
 */
export function installFetch(dir, limit = 8) {
  const real = globalThis.fetch, worker = politeFetch(real), active = new Map(), waiting = new Map(), asked = new Map();
  const enter = async host => {
    if ((active.get(host) || 0) >= limit) await new Promise(go => waiting.set(host, [...(waiting.get(host) || []), go]));
    else active.set(host, (active.get(host) || 0) + 1);
  };
  const leave = host => { const [go, ...rest] = waiting.get(host) || []; waiting.set(host, rest); if (go) go(); else active.set(host, active.get(host) - 1); };
  const load = async (input, init = {}) => {
    const url = String(input?.url || input), host = new URL(url).host, plain = !init.method || init.method === 'GET';
    const file = join(dir, 'sejm', nameOf(url));
    if (plain && host === 'ai.zmiennikprawny.pl') {
      const kept = keepSummary(url, true) && await read(file);
      if (kept && (kept.body || keepSummary(url, false))) return new Response(kept.body || '{"error":"not_cached"}', { status: kept.body ? 200 : 404, headers: { 'Content-Type': 'application/json' } });
      const t0 = Date.now(), res = await worker(url);
      count(url, t0);
      const days = [200, 404].includes(res.status) ? keepSummary(url, res.ok) : 0;
      if (days) await write(file, { until: Date.now() + days * DAY, body: res.ok ? await res.clone().text() : '' });
      return res;
    }
    if (plain) { const kept = await read(file); if (kept) return new Response(kept.body, { status: 200, headers: { 'Content-Type': 'application/json' } }); }
    await enter(host);
    try {
      const t0 = Date.now(), { signal, ...rest } = init;                 // czas liczymy od wysłania, nie od czekania w kolejce
      const res = await real(input, { ...rest, signal: AbortSignal.timeout(90000) });
      const body = await res.arrayBuffer();
      count(url, t0);
      if (plain && res.ok) { const text = Buffer.from(body).toString(), ms = keepFor(url, text); if (ms) await write(file, { until: Date.now() + ms, body: text }); }
      return new Response([204, 304].includes(res.status) ? null : body, { status: res.status, headers: res.headers });
    } finally { leave(host); }
  };
  globalThis.fetch = async (input, init = {}) => {
    const url = String(input?.url || input), plain = !init.method || init.method === 'GET';
    if (!plain || new URL(url).host !== 'api.sejm.gov.pl' || url.endsWith('.pdf')) return load(input, init);
    if (!asked.has(url)) {
      const answer = load(input, init).then(async res => ({ status: res.status, body: await res.text() }));
      asked.set(url, answer);
      // Odmowy i pustej listy nie pamiętamy: API Sejmu czasem przez chwilę oddaje pusty rocznik
      answer.then(a => { if (a.status !== 200 || a.body.includes('"items":[]')) asked.delete(url); }, () => asked.delete(url));
    }
    const { status, body } = await asked.get(url);
    return new Response(body, { status, headers: { 'Content-Type': 'application/json' } });
  };
}
