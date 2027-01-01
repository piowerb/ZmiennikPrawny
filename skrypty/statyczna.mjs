// Gotowa strona w plikach: node skrypty/statyczna.mjs dist strona
// Uruchamia te same programy z api/, które na Vercelu odpowiadały na każde wejście, i zapisuje ich odpowiedzi.
// Dzięki temu ani ludzie, ani roboty nie zużywają pracy serwera. Adresy i ich programy są w vercel.json („rewrites”).

import { appendFile, cp, mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fresh, installCache, installFetch, network, prune } from './pamiec-dyskowa.mjs';
import { compileRoutes, filePath, inRange, linksIn, onlyIndexed, rewriteLinks, withCsp } from './adresy.mjs';

const [dist = 'dist', out = 'strona'] = process.argv.slice(2);
const CACHE = process.env.PAMIEC || '.pamiec';
const ONLY = Number(process.env.ILE) || Infinity;          // do prób: ile stron najwyżej
const DEADLINE = Date.now() + (Number(process.env.MINUTY) || 50) * 60e3;
const PARALLEL = 10;

installCache(CACHE);
installFetch(CACHE);

const { rewrites, headers: rules } = JSON.parse(await readFile('vercel.json', 'utf8'));
const match = compileRoutes(rewrites);
const { SITE, todayPl } = await import('../api/_lib.js');
const { CHECKED } = await import('../api/_sprawdzone.js');
const today = todayPl();

const handlers = new Map();
const handler = async name => handlers.get(name) ?? handlers.set(name, (await import(`../api/${name}.js`)).default).get(name);

/** Odpowiedź programu z api/ na jeden adres. */
async function render(path) {
  const found = match(path);
  if (!found) return null;
  const run = await handler(found.name);
  return new Promise((resolve, reject) => {
    const headers = {};
    const res = {
      statusCode: 200,
      setHeader(k, v) { headers[k.toLowerCase()] = v; return res; },
      getHeader: k => headers[k.toLowerCase()],
      status(c) { res.statusCode = c; return res; },
      end(body = '') { resolve({ status: res.statusCode, headers, body }); },
      send(body) { res.end(body); },
      json(o) { res.setHeader('Content-Type', 'application/json; charset=utf-8'); res.end(JSON.stringify(o)); },
    };
    Promise.resolve(run({ method: 'GET', url: path, headers: { host: new URL(SITE).host }, query: found.query }, res)).catch(reject);
    setTimeout(() => reject(new Error('za długo')), 180e3).unref();
  });
}

const allowed = path => !!match(path) && inRange(path, today);

const queue = [], seen = new Set(), saved = new Set(), indexed = new Set(['/']), links = new Map(), groups = new Map(), stats = { pliki: 0, brak: 0, bledy: [] };
const add = path => {
  const topic = /^\/akty\/temat\/([a-z0-9-]+)$/.exec(path)?.[1];
  if (topic && !seen.has(path)) { add(`/rss/temat/${topic}.xml`); add(`/kalendarz/temat/${topic}.ics`); }
  if (!seen.has(path) && allowed(path)) { seen.add(path); queue.push(path); } };

async function save(path, { headers, body }) {
  const type = headers['content-type'] || '';
  let content = body;
  if (type.startsWith('text/html')) {
    const html = rewriteLinks(body, SITE, today);
    for (const link of linksIn(html, SITE)) { add(link.replace(/^(\/og\/.+)\.png$/, '$1')); if (!links.has(link)) links.set(link, path); }
    content = withCsp(html, headers['content-security-policy']);
  }
  await put(path, type, content);
}

async function put(path, type, content) {
  const name = filePath(path, type), file = join(out, name), group = path.split('/')[1] || 'start';
  await mkdir(dirname(file), { recursive: true });
  await writeFile(file, content);
  stats.pliki++;
  saved.add(name);
  if (type.startsWith('text/html') && !/<meta name="robots" content="noindex/.test(content)) indexed.add(path);
  groups.set(group, (groups.get(group) || 0) + 1);
}

/** Strona, której nie udało się zrobić, nie znika: zostaje jej wersja z obecnej witryny. */
async function keepOld(path, why) {
  failed.push(path);
  const old = await fetch(`${SITE}${path}${path.startsWith('/og/') ? '.png' : ''}`).catch(() => null);
  if (old?.ok) {
    const type = old.headers.get('content-type') || '', body = Buffer.from(await old.arrayBuffer());
    if (type.startsWith('text/html')) for (const link of linksIn(body.toString(), SITE)) add(link.replace(/^(\/og\/.+)\.png$/, '$1'));
    await put(path, type, body);
  } else await old?.body?.cancel();
  stats.bledy.push(`${path}: ${why}${old?.ok ? ', zostaje poprzednia wersja' : ''}`);
}
const failed = [];

/** Bez tego awaria Workera po cichu wystawiłaby strony bez wyjaśnień. */
let summaries = 0;
async function one(path) {
  for (let i = 1; ; i++) {
    try {
      const r = await render(path);
      if (r.status === 200) {
        if (path.startsWith('/wyjasnienie/') && !CHECKED[path.slice(13)]) summaries++;
        return await save(path, r);
      }
      if (r.status < 500) { stats.brak++; return; }          // 404 albo przekierowanie: nie ma czego zapisywać
      throw new Error(`odpowiedź ${r.status}`);
    } catch (e) {
      if (i === 3) return keepOld(path, e.message);
      await new Promise(done => setTimeout(done, i * 4000));
    }
  }
}

console.error = () => {};                                   // programy same opisują chwilowe błędy Sejmu, a tu liczy się wynik po próbach
await rm(out, { recursive: true, force: true });
await cp(dist, out, { recursive: true });

// Najpierw to, bez czego aplikacja nie działa, potem wszystko z mapy strony i z linków
for (const r of rewrites) if (!r.source.includes(':') && r.source !== '/rss') add(r.source);
for (const kind of ['ustawa', 'rozporzadzenie']) { add(`/rss/${kind}.xml`); add(`/kalendarz/${kind}.ics`); }
const { fetchRecent, fetchUpcoming } = await import('../api/_lib.js');
// Najpierw daty z tekstu aktów, bo korzystają z nich wszystkie strony
const { readDates } = await import('../api/_data_z_tekstu.js');
console.log('Daty odczytane z tekstu nowych aktów:', await readDates().catch(e => { stats.bledy.push(`daty: ${e.message}`); return 0; }));
/** Bez tych list nie ma czego budować, więc czekamy, aż API Sejmu znów odpowie (kilka minut); potem próbuje inna maszyna (strona.yml). */
async function patient(load) {
  for (let i = 1; ; i++) {
    try { return await load(); } catch (e) {
      if (i === 4) throw e;
      console.log(`Brak odpowiedzi, próba ${i}: ${e.message}`);
      await new Promise(done => setTimeout(done, 60e3));
    }
  }
}
for (const a of [...await patient(() => fetchRecent(60)), ...await patient(fetchUpcoming)]) fresh.set(`${a.year}/${a.pos}`, /^ustawa/i.test(a.type || a.title || ''));
for (const id of new Set([...fresh.keys(), ...Object.keys(CHECKED).map(e => e.slice(3))])) {
  add(`/akt/${id}`);
  add(`/wyjasnienie/DU/${id}`);
}
for (const id of (await patient(() => fetchRecent(14))).map(a => `${a.year}/${a.pos}`)) { add(`/tekst/DU/${id}`); add(`/stare/DU/${id}`); }   // tekst dla AI
add('/tekst/DU/2026/1728');   // stały przykład, który codziennie sprawdza worker/zp-kontrola.js
const { LAWS } = await import('../src/shared/ustawy.js');
for (const l of LAWS) for (const s of ['', '/porownanie', '/stan.json']) add(`/ustawa/${l.slug}${s}`);

let started = 0;
const times = new Map();
await Promise.all(Array.from({ length: PARALLEL }, async () => {
  for (let idle = 0; idle < 200;) {
    const path = started < ONLY && Date.now() < DEADLINE ? queue.shift() : null;
    if (!path) {
      if (started >= ONLY || Date.now() >= DEADLINE) return;
      idle++; await new Promise(done => setTimeout(done, 100)); continue;
    }
    idle = 0; started++;
    const t0 = Date.now(), kind = path.split('/')[1].replace(/\..*/, '') || 'start';
    await one(path);
    const t = times.get(kind) || [0, 0]; times.set(kind, [t[0] + 1, t[1] + Date.now() - t0]);
    if (path === '/sitemap-akty.xml') {
      const xml = await readFile(join(out, 'sitemap-akty.xml'), 'utf8').catch(() => '');
      for (const [, loc] of xml.matchAll(/<loc>([^<]+)<\/loc>/g)) add(loc.slice(SITE.length) || '/');
    }
    if (started % 500 === 0) console.log(`${started} zrobione, ${queue.length} czeka`);
  }
}));

// Mapa dla Google: tylko strony, które pozwalają się indeksować
const mapFile = join(out, 'sitemap-akty.xml'), map = onlyIndexed(await readFile(mapFile, 'utf8').catch(() => ''), SITE, indexed);
await writeFile(mapFile, map);
console.log(`Adresy w mapie dla Google: ${map.split('<loc>').length - 1}`);

// Aplikacja nie przechodzi przez api/, więc jej zasady bezpieczeństwa bierzemy z vercel.json
const appCsp = rules.find(h => h.source === '/').headers.find(h => h.key === 'Content-Security-Policy').value;
await writeFile(join(out, 'index.html'), withCsp(await readFile(join(out, 'index.html'), 'utf8'), appCsp));

// Czytniki, które zapisały stary adres /rss, dostają ten sam kanał
await cp(join(out, 'rss.xml'), join(out, 'rss', 'index.html'));

// Adres, który jest zarazem stroną i folderem (/ustawa/pit i /ustawa/pit/porownanie), działa z ukośnikiem na końcu i bez niego
const folders = new Set([...saved].map(f => dirname(f)));
for (const f of saved) {
  const folder = f.replace(/\.html$/, '');
  if (f !== folder && folders.has(folder)) await cp(join(out, f), join(out, folder, 'index.html'));
}

await writeFile(join(out, '404.html'), await readFile('skrypty/404.html', 'utf8'));
await writeFile(join(out, '.nojekyll'), '');
console.log(`WYNIK: ${stats.pliki} plików, ${stats.brak} bez treści, ${stats.bledy.length} błędów, ${queue.length} nie zdążyło`);
console.log('Czas (sztuk, sekund łącznie):', [...times].sort((a, b) => b[1][1] - a[1][1]).map(([k, [n, ms]]) => `${k} ${n}/${Math.round(ms / 1000)}`).join(', '));
console.log('Sieć (zapytań, sekund łącznie):', [...network].sort((a, b) => b[1][1] - a[1][1]).slice(0, 15).map(([k, [n, ms]]) => `${k} ${n}/${Math.round(ms / 1000)}`).join(', '));
console.log(`Usunięte z pamięci: ${await prune(CACHE)}`);
// Od kiedy każda strona się nie udaje. Po dwóch dniach strona.yml oznacza budowę jako nieudaną i GitHub wysyła e-mail
const list = join(CACHE, 'nieudane.json'), before = await readFile(list, 'utf8').then(JSON.parse).catch(() => ({}));
const since = Object.fromEntries(failed.map(p => [p, before[p] || today])), long = failed.filter(p => p !== '/domena.json' && Date.parse(today) - Date.parse(since[p]) >= 2 * 864e5);
await mkdir(CACHE, { recursive: true });
await writeFile(list, JSON.stringify(since));
if (long.length) console.log(`::error::Od dwóch dni nie udają się strony: ${long.slice(0, 10).join(', ')}`);
if (process.env.GITHUB_OUTPUT) await appendFile(process.env.GITHUB_OUTPUT, `dlugo=${long.length}\n`);
console.log(`Wyjaśnienia AI z Workera: ${summaries}`);
console.log([...groups].sort((a, b) => b[1] - a[1]).map(([g, n]) => `${g}: ${n}`).join(', '));
for (const f of await readdir(dist, { recursive: true })) saved.add(f);
const dead = [...links].filter(([l]) => { const f = decodeURIComponent(l.slice(1)); return f && !saved.has(f) && !saved.has(`${f}.html`); });
console.log(`Linki donikąd: ${dead.length}`, dead.slice(0, 25).map(([l, from]) => `${l} (z ${from})`).join('; '));
for (const b of stats.bledy.slice(0, 60)) console.log('BŁĄD', b);

// Lepiej zostawić poprzednią wersję niż wystawić niepełną
const must = ['index.html', 'nowe.json', 'stan.json', 'akty.html', 'ustawy.html', 'projekty.html', 'sitemap-akty.xml'];
const missing = [];
for (const f of must) await readFile(join(out, f)).catch(() => missing.push(f));
if (failed.includes('/sitemap-akty.xml')) missing.push('mapa strony');   // z niej biorą się adresy wszystkich stron
if (missing.length || (ONLY === Infinity && (stats.pliki < 3000 || stats.bledy.length > stats.pliki * 0.02 || queue.length))) {
  console.log('NIEPEŁNA STRONA, nie wystawiam.', missing.join(', '));
  process.exit(1);
}
process.exit(0);
