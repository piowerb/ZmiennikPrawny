// Cotygodniowa kontrola: czy strona i aplikacja działają i czy dane są świeże.
// Uruchamia ją .github/workflows/sprawdzanie.yml. Błąd kończy przebieg na czerwono, a GitHub wysyła e-mail.

const SITE = 'https://zmiennikprawny.pl';
const APP = 'https://app.zmiennikprawny.pl';
const WORKER = 'https://ai.zmiennikprawny.pl';
const DAY = 864e5;
const today = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Warsaw' }).format(new Date());
const daysAgo = iso => Math.round((Date.parse(today) - Date.parse(iso)) / DAY);
const wait = ms => new Promise(r => setTimeout(r, ms));
const need = (ok, message) => { if (!ok) throw new Error(message); };

/** Trzy próby co minutę, żeby chwilowa przerwa nie wywołała alarmu. */
async function get(url) {
  for (let attempt = 1; ; attempt++) {
    try {
      const res = await fetch(url, { signal: AbortSignal.timeout(30000), headers: { 'User-Agent': 'ZmiennikPrawny-kontrola' } });
      need(res.ok, `HTTP ${res.status}`);
      return await res.text();
    } catch (e) {
      if (attempt === 3) throw new Error(`${url}: ${e.message}`);
      await wait(60000);
    }
  }
}
const json = async url => JSON.parse(await get(url));

const CHECKS = {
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
    need(newest <= today, `data ogłoszenia z przyszłości: ${newest}`);
    need(daysAgo(newest) <= 14, `najnowszy akt jest z ${newest}`);
    return `${items.length}, najnowszy z ${newest}`;
  },
  'Kalendarz': async () => {
    await get(`${APP}/kalendarz`);
    const { updated, acts } = await json(`${WORKER}/upcoming`);
    need(acts?.length, 'brak aktów, które dopiero wejdą w życie');
    need(daysAgo(updated.slice(0, 10)) <= 3, `ostatnia aktualizacja ${updated}`);
    return `${acts.length}, aktualizacja ${updated.slice(0, 10)}`;
  },
  'Projekty ustaw': async () => {
    await get(`${APP}/projekty`);
    const { updated, projects } = await json(`${WORKER}/projects`);
    need(projects?.length, 'pusta lista');
    need(daysAgo(updated.slice(0, 10)) <= 3, `ostatnia aktualizacja ${updated}`);
    return `${projects.length}, aktualizacja ${updated.slice(0, 10)}`;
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
    need(-daysAgo(end) > 21, `wygasa ${end}`);
    return `opłacona do ${end}`;
  },
};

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
