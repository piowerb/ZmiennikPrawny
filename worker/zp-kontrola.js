/**
 * Codzienna kontrola ZmiennikaPrawnego (Cloudflare Worker, plan Free): czy strona i aplikacja działają i czy dane są świeże.
 * Osobny Worker, żeby zauważył też awarię zp-ai. GitHub Actions się do tego nie nadaje: wyłącza zadania po 60 dniach bez zmian w kodzie.
 *
 * Cron co 5 minut między 5:00 a 5:55 UTC. Każdy przebieg robi jedno sprawdzenie (limit procesora w planie Free), a ostatni zbiera wyniki.
 * E-mail wychodzi dopiero wtedy, gdy coś nie działa drugi dzień z rzędu, potem co dwa tygodnie i raz, gdy znów działa.
 *
 * Ustawienia w Cloudflare: CACHE = KV, MAIL = wysyłka e-maili (Email Service), zmienne MAIL_FROM i MAIL_TO.
 * Te same sprawdzenia uruchamia ręcznie .github/sprawdz.mjs.
 */

const SITE = 'https://zmiennikprawny.pl';
const APP = 'https://app.zmiennikprawny.pl';
const WORKER = 'https://ai.zmiennikprawny.pl';
const DAY = 864e5;
const TRIES = 3;
const REMIND_DAYS = 14;

export const today = (now = new Date()) => new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Warsaw' }).format(now);
const daysBetween = (a, b) => Math.round((Date.parse(b) - Date.parse(a)) / DAY);
const daysAgo = iso => daysBetween(iso, today());
const need = (ok, message) => { if (!ok) throw new Error(message); };

/** Trzy próby co 20 sekund, żeby chwilowa przerwa nie wyglądała na awarię. */
async function get(url) {
  for (let attempt = 1; ; attempt++) {
    try {
      const res = await fetch(url, { signal: AbortSignal.timeout(30000), headers: { 'User-Agent': 'ZmiennikPrawny-kontrola' } });
      need(res.ok, `HTTP ${res.status}`);
      return await res.text();
    } catch (e) {
      if (attempt === TRIES) throw new Error(`${url}: ${e.message}`);
      await new Promise(r => setTimeout(r, 20000));
    }
  }
}
const json = async url => JSON.parse(await get(url));

/** Lista z Workera zp-ai: liczba pozycji i świeżość. Bez JSON.parse, bo listy są duże, a czas procesora krótki. */
function freshList(text, field) {
  const updated = text.match(/"updated":"(\d{4}-\d{2}-\d{2})/)?.[1];
  const count = text.split(`"${field}":`).length - 1;
  need(updated && count, 'pusta lista');
  need(daysAgo(updated) <= 3, `ostatnia aktualizacja ${updated}`);
  return `${count}, aktualizacja ${updated}`;
}

/** Najwyżej 11, bo tyle przebiegów mieści się przed raportem. */
export const CHECKS = {
  'Strona główna': async () => {
    need((await get(`${SITE}/`)).includes('id="szukaj"'), 'brak wyszukiwarki');
  },
  'Aplikacja': async () => {
    const script = (await get(`${APP}/`)).match(/\/assets\/index-[^"]+\.js/)?.[0];
    need(script, 'brak skryptu aplikacji');
    await get(APP + script);
  },
  'Nowe akty': async () => {
    const { items } = await json(`${APP}/nowe.json`);
    const newest = items.map(a => a.promulgation || '').sort().at(-1);
    need(newest, 'pusta lista');
    need(newest <= today(), `data ogłoszenia z przyszłości: ${newest}`);
    need(daysAgo(newest) <= 14, `najnowszy akt jest z ${newest}`);
    return `${items.length}, najnowszy z ${newest}`;
  },
  'Kalendarz': async () => {
    await get(`${APP}/kalendarz`);
    return freshList(await get(`${WORKER}/upcoming`), 'ELI');
  },
  'Projekty ustaw': async () => {
    await get(`${APP}/projekty`);
    return freshList(await get(`${WORKER}/projects`), 'phase');
  },
  // Układ PDF-ów Kancelarii Sejmu może się kiedyś zmienić; w jednej z tych ustaw zawsze coś czeka na wejście w życie
  'Porównanie brzmienia': async () => {
    const pages = await Promise.all(['vat', 'pit', 'kodeks-spolek-handlowych'].map(s => get(`${APP}/ustawa/${s}/porownanie`)));
    const found = pages.reduce((n, p) => n + p.split('class="por"').length - 1, 0);
    need(found, 'żadna z trzech ustaw nie pokazuje zmian');
    return `${found} zmian w trzech ustawach`;
  },
  // Karty na stronie głównej; bez nich strona pokazuje stały przykład, więc awarii nie widać gołym okiem
  'Przykład na stronie głównej': async () => {
    const { comparison: c, history: h } = await json(`${APP}/przyklad.json`);
    need(h?.years?.length > 30, 'brak historii zmian PIT');
    return c ? `${c.law}, art. ${c.art} (od ${c.date})` : 'brak nadchodzącej zmiany, działa stały przykład';
  },
  'Wyjaśnienia AI': async () => {
    const { items } = await json(`${APP}/nowe.json`);
    const acts = items.filter(a => a.type === 'Ustawa' && daysAgo(a.promulgation) >= 3).slice(0, 5);
    if (!acts.length) return 'brak nowych ustaw do sprawdzenia';
    const pages = await Promise.all(acts.map(a => get(`${APP}/akt/${a.year}/${a.pos}`)));
    const done = pages.filter(p => p.includes('Wyjaśnienie napisało AI')).length;
    need(done, `żadna z ${acts.length} ostatnich ustaw nie ma wyjaśnienia`);
    return `${done} z ${acts.length} ostatnich ustaw`;
  },
  'Tekst aktu dla AI': async () => {
    const text = await get(`${APP}/tekst/DU/2026/1728`);
    need(text.includes('złożony po dniu 31 grudnia 2026 r.'), 'tekst z PDF-u jest niepełny albo ma sklejone wyrazy');
    return `${text.length} znaków`;
  },
  'Egzamin': async () => {
    need((await get(`${APP}/egzamin`)).includes('oficjalnych pytań'), 'brak pytań');
  },
  'Domena': async () => {
    let events;
    try { events = JSON.parse(await (await fetch('https://rdap.dns.pl/domain/zmiennikprawny.pl', { signal: AbortSignal.timeout(30000) })).text()).events; } catch { /* rejestr nie odpowiada: to nie awaria strony */ }
    const end = events?.find(e => /expiration/.test(e.eventAction))?.eventDate?.slice(0, 10);
    if (!end) return 'rejestr nie podał terminu';
    need(-daysAgo(end) > 45, `wygasa ${end}, opłać ją w OVH`);
    return `opłacona do ${end}`;
  },
};

const NAMES = Object.keys(CHECKS);
const key = name => `kontrola:${name}`;
const STATE = 'kontrola:stan';

/** Jedno sprawdzenie; wynik trafia do pamięci. */
export async function runCheck(env, name) {
  let result;
  try { result = { day: today(), ok: true, info: await CHECKS[name]() || '' }; }
  catch (e) { result = { day: today(), ok: false, info: e.message }; }
  await env.CACHE.put(key(name), JSON.stringify(result), { expirationTtl: 60 * 60 * 24 * 60 });
  console.log(`[kontrola] ${result.ok ? 'OK' : 'BŁĄD'} ${name} ${result.info}`);
  return result;
}

/**
 * Co się zmieniło od wczoraj. `state` to { nazwa: { since, mailed } } dla rzeczy, które nie działają.
 * Brak dzisiejszego wyniku też jest awarią: znaczy, że samo sprawdzenie się nie wykonało.
 */
export function summarize(state, results, day) {
  const next = {}, broken = [], fixed = [];
  let send = false;
  for (const [name, r] of Object.entries(results)) {
    const was = state[name];
    if (r?.day === day && r.ok) {
      if (was?.mailed) { fixed.push(name); send = true; }
      continue;
    }
    const entry = { since: was?.since || day, mailed: was?.mailed || null };
    if (entry.since < day) {
      broken.push({ name, since: entry.since, info: r?.day === day ? r.info : 'sprawdzenie się nie wykonało' });
      if (!entry.mailed || daysBetween(entry.mailed, day) >= REMIND_DAYS) { entry.mailed = day; send = true; }
    }
    next[name] = entry;
  }
  return { state: next, mail: send ? message(broken, fixed) : null };
}

function message(broken, fixed) {
  const lines = [];
  if (broken.length) lines.push('Nie działa:', ...broken.map(b => `– ${b.name} (od ${b.since}): ${b.info}`), '');
  if (fixed.length) lines.push('Znów działa:', ...fixed.map(n => `– ${n}`), '');
  lines.push(broken.length ? 'Następna wiadomość przyjdzie, gdy coś się zmieni albo za dwa tygodnie.' : 'Nie musisz nic robić.');
  return {
    subject: broken.length ? `ZmiennikPrawny: nie działa ${broken.map(b => b.name).join(', ')}` : 'ZmiennikPrawny: wszystko znów działa',
    text: lines.join('\n'),
  };
}

/** Zbiera wyniki i w razie potrzeby wysyła e-mail. Stan zapisuje dopiero po wysłaniu, więc nieudana wysyłka powtórzy się następnego dnia. */
export async function report(env) {
  const results = Object.fromEntries(await Promise.all(NAMES.map(async n => [n, await env.CACHE.get(key(n), 'json')])));
  const { state, mail } = summarize(await env.CACHE.get(STATE, 'json') || {}, results, today());
  if (mail) await env.MAIL.send({ from: env.MAIL_FROM, to: env.MAIL_TO, ...mail });
  await env.CACHE.put(STATE, JSON.stringify(state));
  console.log(`[kontrola] raport: ${mail ? mail.subject : 'bez wiadomości'}`);
}

export default {
  async scheduled(event, env) {
    const slot = Math.floor(new Date(event.scheduledTime).getUTCMinutes() / 5);
    if (slot === 11) await report(env);
    else if (NAMES[slot]) await runCheck(env, NAMES[slot]);
  },

  /** Ostatnie wyniki, tylko do odczytu. */
  async fetch(request, env) {
    if (new URL(request.url).pathname !== '/') return new Response('Nie ma takiej strony.', { status: 404 });
    const results = await Promise.all(NAMES.map(async name => ({ name, ...await env.CACHE.get(key(name), 'json') })));
    return new Response(JSON.stringify(results, null, 2), { headers: { 'Content-Type': 'application/json; charset=utf-8', 'X-Robots-Tag': 'noindex' } });
  },
};
