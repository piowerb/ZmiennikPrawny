/**
 * ZmiennikPrawny AI – podsumowania aktów prawnych (Cloudflare Worker, plan Free)
 *
 * GET /summary?eli=DU/2026/1527
 *   → { eli, czego, kogo, zmiany[], pytania[{q, a}], model, generated, truncated, cached }
 *
 * GET /projects
 *   → { updated, terms[], count, projects[] } – projekty ustaw w toku (bez AI, dane z API Sejmu);
 *     kadencja Sejmu ustalana automatycznie, więc po wyborach nic nie trzeba zmieniać.
 *
 * GET /upcoming
 *   → { updated, count, acts[] } – akty, które dopiero wejdą w życie (także opublikowane wiele
 *     miesięcy temu, np. z długim vacatio legis); zakładka „Wkrótce” w aplikacji.
 *
 * GET /summary?eli=DU/2026/1527&cached=1
 *   → to samo, ale tylko z pamięci (404 not_cached, gdy wyjaśnienia jeszcze nie ma) – dla stron aktów
 *     na app.zmiennikprawny.pl/akt/…, żeby wizyty Google nigdy nie zlecały nowych wyjaśnień.
 *
 * /push/* – powiadomienia o nowych aktach w obserwowanych tematach i podsumowanie tygodnia
 *   (opis niżej, przy kodzie).
 *
 * Bezpieczeństwo kosztów (plan Free = brak karty = brak rachunku):
 *  - każdy akt jest streszczany tylko raz, potem odpowiedź idzie z pamięci (KV),
 *  - tylko akty z Dziennika Ustaw z ostatnich MAX_DAYS dni albo takie, które dopiero wejdą w życie
 *    (poza przykładem ze strony – PINNED),
 *  - dzienny limit nowych podsumowań (DAILY_LIMIT) i osobny limit na jedną osobę (CLIENT_LIMIT),
 *  - długie akty są przycinane do MAX_CHARS znaków.
 *
 * Wiązania (Settings → Bindings): AI = Workers AI, CACHE = KV namespace.
 * Sekret (Settings → Variables and Secrets): VAPID_PRIVATE_JWK – tylko dla powiadomień push.
 * Harmonogram (Settings → Trigger events → Cron Triggers): co 15 minut,
 * czyli wyrażenie 0,15,30,45 * * * * – odświeżanie projektów ustaw i aktów „Wkrótce”.
 */

// Model główny (przetestowany na prawdziwych aktach: poprawny JSON i przepisy) + zapasowy.
// enable_thinking: false – bez „myślenia” odpowiedź trwa kilka sekund zamiast ~1,5 minuty.
const MODELS = [
  { id: '@cf/google/gemma-4-26b-a4b-it', label: 'Gemma 4 26B', maxTokens: 4000 },
  { id: '@cf/zai-org/glm-4.7-flash', label: 'GLM-4.7 Flash', maxTokens: 4000 }, // model „myślący” – potrzebuje więcej tokenów
];
const PROMPT_VERSION = 'v5';
const MAX_DAYS = 90;
// Przykład ze strony zmiennikprawny.pl („Zobacz przykład”): działa bez limitu wieku, a wyjaśnienie nie wygasa.
const PINNED = new Set(['DU/2026/1530']);
const MAX_CHARS = 60000;
const DAILY_LIMIT = 150;
const CLIENT_LIMIT = 20;               // nowe podsumowania na dobę dla jednego adresu IP; gotowe się nie liczą
const CACHE_TTL = 60 * 60 * 24 * 180; // 180 dni
const SEJM = 'https://api.sejm.gov.pl/eli/acts';
// Co umie ten Worker – strony aktów (app.zmiennikprawny.pl/akt/…) sprawdzają to przed pytaniem o wyjaśnienie
const FEATURES = ['cached-only', 'weekly', 'pregen'];

const ALLOWED_ORIGINS = [
  'https://app.zmiennikprawny.pl',
  'https://zmiennikprawny.pl',
  'https://zmiennikprawny.vercel.app',
  'http://localhost:5173',
];

const SYSTEM_PROMPT = `Jesteś asystentem aplikacji ZmiennikPrawny. Streszczasz polskie akty prawne prostym językiem dla osób bez wykształcenia prawniczego.
Zasady:
1. Korzystaj WYŁĄCZNIE z tekstu aktu podanego przez użytkownika (i ze WSKAZÓWEK pod nim, jeśli są). Nie dodawaj wiedzy spoza tekstu.
2. Nie podawaj dat wejścia w życie ani terminów – aplikacja pokazuje je osobno.
3. Nie oceniaj aktu (także politycznie) i nie udzielaj porad.
4. Przy każdej zmianie podaj w nawiasie przepis, którego dotyczy, np. (art. 2) albo (§ 1). Oznaczenie przepisu przepisz dokładnie z tekstu tego aktu, łącznie z rodzajem jednostki (art., ust., pkt, lit., §) – nie zamieniaj „pkt” na „ust.” ani „art.” na „§”. W ustawie zmieniającej inną ustawę podawaj przepis tej ustawy zmieniającej, np. (art. 1 pkt 3). Jeśli nie masz pewności co do dokładnego numeru, podaj tylko artykuł albo paragraf, np. (art. 2).
5. Jeśli czegoś nie da się ustalić z tekstu, napisz "nie wynika z tekstu".
6. W polu "kogo" wymień grupy w mianowniku, jak w zwykłym zdaniu: wielką literą tylko pierwsze słowo i nazwy własne, np. "Pracodawcy, pracownicy i urzędy pracy", a nie "pracodawców, pracowników" ani "Pracodawcy, Pracownicy".
7. Nie zgaduj, jakiego podmiotu, rodzaju spółki czy instytucji dotyczy przepis, jeśli nie wynika to z tekstu ani ze WSKAZÓWEK podanych pod tekstem aktu. Lepiej napisać ogólnie (np. "w spółce") niż podać złą nazwę.
8. Warunki i wyjątki oddawaj dokładnie, tak jak w akcie: np. "chyba że umowa spółki przewiduje surowsze wymogi" to nie to samo co "chyba że umowa stanowi inaczej".
9. Jeśli akt ma przepisy przejściowe (np. co z umowami, zgodami albo sprawami sprzed wejścia w życie), uwzględnij je w zmianach albo w pytaniach.
10. W polu "pytania" podaj 3–5 pytań, które najczęściej zadałaby osoba, której akt dotyczy (np. czy mnie to dotyczy, co muszę zrobić, co zmienia się w praktyce, co grozi za niezastosowanie się), i odpowiedz na nie krótko, wyłącznie na podstawie tekstu, z przepisem w nawiasie na końcu odpowiedzi. Nie pytaj o daty. Jeśli odpowiedzi nie ma w tekście, pomiń to pytanie.
Odpowiedz WYŁĄCZNIE poprawnym obiektem JSON, bez komentarzy i bez bloków kodu:
{"czego":"1–2 zdania: czego dotyczy akt","kogo":"kogo bezpośrednio dotyczy – w mianowniku, od wielkiej litery, krótko","zmiany":["najważniejsze zmiany, maksymalnie 5, każda do 25 słów, z przepisem w nawiasie"],"pytania":[{"q":"pytanie zadane zwykłym językiem","a":"odpowiedź w 1–2 zdaniach, z przepisem w nawiasie"}]}`;

export default {
  async fetch(request, env, ctx) {
    const origin = request.headers.get('Origin') || '';
    const cors = corsHeaders(origin);

    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
    const url = new URL(request.url);
    if (url.pathname.startsWith('/push/')) return handlePush(request, env, url, cors);
    if (request.method !== 'GET') return json({ error: 'method' }, 405, cors);

    if (url.pathname === '/' || url.pathname === '/health') {
      return json({ ok: true, service: 'ZmiennikPrawny AI', models: MODELS.map(m => m.id), features: FEATURES }, 200, cors, 300);
    }
    if (url.pathname === '/projects') return handleProjects(env, ctx, cors, json);
    if (url.pathname === '/upcoming') return handleUpcoming(env, ctx, cors, json);
    if (url.pathname !== '/summary') return json({ error: 'not_found' }, 404, cors);

    const t0 = Date.now();
    const log = (step, extra = '') => console.log(`[zp-ai] ${step} +${Date.now() - t0}ms ${extra}`);
    const eli = (url.searchParams.get('eli') || '').trim();
    const m = eli.match(/^DU\/(20\d{2})\/(\d{1,5})$/);
    if (!m) return json({ error: 'bad_eli' }, 400, cors);

    const key = `sum:${PROMPT_VERSION}:${eli}`;
    const cached = await env.CACHE.get(key, 'json');
    if (cached) return json({ ...cached, ...tidySummary(cached), cached: true }, 200, cors, 3600);
    // Strony aktów pytają tylko o gotowe wyjaśnienia – nigdy nie zlecają nowych
    if (url.searchParams.get('cached') === '1') return json({ error: 'not_cached' }, 404, cors);

    // Nowe wyjaśnienia tylko przez własną domenę: pod adresem workers.dev nie działa pamięć, na której opiera się limit
    if (url.hostname.endsWith('.workers.dev')) return json({ error: 'not_cached' }, 404, cors);
    if (!(await takeClientSlot(request))) return json({ error: 'client_limit' }, 429, cors);

    const out = await generateSummary(env, eli, log, p => ctx.waitUntil(p));
    if (out.error) return json({ error: out.error, ...(out.extra || {}) }, out.status, cors);
    return json({ ...out.result, cached: false }, 200, cors, 3600);
  },

  // Harmonogram (Cron Trigger) – odświeża projekty ustaw i akty „Wkrótce” także wtedy, gdy nikt
  // nie odwiedza aplikacji. Gdy odświeżają się projekty, reszta czeka do następnego przebiegu
  // (limit 50 zapytań na wywołanie w planie Free).
  async scheduled(event, env, ctx) {
    ctx.waitUntil((async () => {
      let proj = 'błąd';
      try { proj = await refreshProjectsIfDue(env); console.log('[zp-proj] cron:', proj); }
      catch (e) { console.log('[zp-proj] cron BŁĄD', String(e)); }
      if (proj !== 'aktualne') return;
      // Akty „Wkrótce”: najwyżej 1 zapytanie, więc powiadomienia (1 + 45) mieszczą się w limicie 50.
      try { console.log('[zp-upc] cron:', await refreshUpcomingIfDue(env)); }
      catch (e) { console.log('[zp-upc] cron BŁĄD', String(e)); }
      let push = '';
      try { push = await runPushCycle(env); console.log('[zp-push] cron:', push); }
      catch (e) { console.log('[zp-push] cron BŁĄD', String(e)); push = 'błąd'; }
      // Wyjaśnienia z góry: tylko gdy powiadomienia nic nie wysyłały (limit zapytań na wywołanie)
      if (/wysłano|błąd/.test(push)) return;
      try { console.log('[zp-pregen] cron:', await pregenerateIfDue(env)); }
      catch (e) { console.log('[zp-pregen] cron BŁĄD', String(e)); }
    })());
  },
};

/** Jeden użytkownik = adres IPv4 albo sieć /64 w IPv6 (w jej ramach urządzenie samo zmienia adresy). */
function clientNet(ip) {
  if (!ip.includes(':')) return ip;
  const [head, tail] = ip.split('::');
  const left = head ? head.split(':') : [];
  const right = tail ? tail.split(':') : [];
  const zeros = tail === undefined ? 0 : 8 - left.length - right.length;
  return [...left, ...Array(Math.max(0, zeros)).fill('0'), ...right].slice(0, 4).map(g => g.replace(/^0+(?=.)/, '')).join(':');
}

const slots = new Map(); // licznik w pamięci – łapie serię zapytań wysłanych naraz

/**
 * Czy ten użytkownik może dziś zlecić jeszcze jedno nowe wyjaśnienie. Adres IP nie jest nigdzie zapisywany:
 * w pamięci podręcznej Cloudflare zostaje na dobę sam licznik pod skrótem adresu i daty.
 */
export async function takeClientSlot(request, cache = caches.default) {
  const ip = request.headers.get('CF-Connecting-IP');
  if (!ip) return true;
  const id = await pushId(`${new Date().toISOString().slice(0, 10)}|${clientNet(ip)}`);
  const local = slots.get(id) || 0;
  if (slots.size > 5000) slots.clear();
  slots.set(id, local + 1);

  const key = `https://ai.zmiennikprawny.pl/limit/${id}`;
  let used = local;
  try {
    const hit = await cache.match(key);
    if (hit) used = Math.max(used, parseInt(await hit.text(), 10) || 0);
    if (used >= CLIENT_LIMIT) return false;
    slots.set(id, Math.max(slots.get(id), used + 1));
    await cache.put(key, new Response(String(used + 1), { headers: { 'Cache-Control': 'max-age=86400' } }));
  } catch { /* bez pamięci podręcznej zostaje sam licznik w pamięci */ }
  return used < CLIENT_LIMIT;
}

/**
 * Tworzy wyjaśnienie aktu (metadane → limit dzienny → tekst z PDF → model AI) i zapisuje je w KV.
 * Używane przez /summary (gdy ktoś kliknie „Wyjaśnij”) i przez harmonogram (wyjaśnienia z góry dla nowych ustaw).
 * Zwraca { result } albo { error, status }.
 */
async function generateSummary(env, eli, log, defer) {
  const key = `sum:${PROMPT_VERSION}:${eli}`;
  // 1. Metadane aktu – tylko świeże akty albo te, które dopiero wejdą w życie
  const metaRes = await fetch(`${SEJM}/${eli}`, { cf: { cacheTtl: 3600 } });
  if (!metaRes.ok) return { error: 'not_found', status: 404 };
  const meta = await metaRes.json();
  log('meta', eli);
  const published = new Date(meta.promulgation || meta.announcementDate || 0);
  const ageDays = (Date.now() - published.getTime()) / 864e5;
  const upcoming = typeof meta.entryIntoForce === 'string' && meta.entryIntoForce >= warsawToday();
  if (!PINNED.has(eli) && !(ageDays <= MAX_DAYS) && !upcoming) return { error: 'too_old', status: 403, extra: { maxDays: MAX_DAYS } };

  // 2. Dzienny limit nowych podsumowań
  const dayKey = `gen:${new Date().toISOString().slice(0, 10)}`;
  const used = parseInt((await env.CACHE.get(dayKey)) || '0', 10);
  if (used >= DAILY_LIMIT) return { error: 'limit', status: 429 };

  // 3. Tekst aktu z PDF
  const pdfRes = await fetch(`${SEJM}/${eli}/text.pdf`);
  if (!pdfRes.ok) return { error: 'no_text', status: 404 };
  let text;
  try {
    const blob = new Blob([await pdfRes.arrayBuffer()], { type: 'application/pdf' });
    const conv = await env.AI.toMarkdown({ name: 'akt.pdf', blob });
    const doc = Array.isArray(conv) ? conv[0] : conv;
    if (!doc || doc.format === 'error' || !doc.data) throw new Error(doc?.error || 'conversion');
    text = cleanText(doc.data);
    log('pdf->text', `${text.length} znaków`);
  } catch (e) {
    log('pdf->text BŁĄD', String(e && e.message || e));
    return { error: 'no_text', status: 502 };
  }
  if (text.length < 80) return { error: 'no_text', status: 404 };
  const truncated = text.length > MAX_CHARS;
  if (truncated) text = text.slice(0, MAX_CHARS);

  // 4. Model AI (główny, a gdy zawiedzie – zapasowy)
  const messages = [
    { role: 'system', content: SYSTEM_PROMPT },
    { role: 'user', content: `Tytuł: ${meta.title}\n\nTEKST AKTU${truncated ? ' (początek – akt jest długi)' : ''}:\n${text}${codeHints(meta.title)}` },
  ];
  let parsed = null;
  let usedModel = null;
  let aiError = false;
  for (const model of MODELS) {
    try {
      const out = await env.AI.run(model.id, { messages, max_tokens: model.maxTokens, temperature: 0.2, chat_template_kwargs: { enable_thinking: false } });
      let raw = out?.response ?? out?.choices?.[0]?.message?.content ?? '';
      if (typeof raw !== 'string') raw = JSON.stringify(raw);
      parsed = parseSummary(raw);
      log(`model ${model.label}`, parsed ? 'OK' : `zła odpowiedź: ${raw.slice(0, 200)}`);
      if (parsed) { usedModel = model; break; }
    } catch (e) {
      log(`model ${model.label} BŁĄD`, String(e && e.message || e));
      aiError = true;
    }
  }
  if (!parsed) return { error: aiError ? 'ai_unavailable' : 'bad_output', status: aiError ? 503 : 502 };

  const result = {
    eli,
    ...parsed,
    model: `${usedModel.label} (Cloudflare Workers AI)`,
    generated: new Date().toISOString(),
    truncated,
  };
  defer(Promise.all([
    env.CACHE.put(key, JSON.stringify(result), PINNED.has(eli) ? {} : { expirationTtl: CACHE_TTL }),
    env.CACHE.put(dayKey, String(used + 1), { expirationTtl: 60 * 60 * 48 }),
  ]));
  return { result };
}

// Wskazówki do kodeksów, w których z samego numeru artykułu nie widać, czego dotyczy przepis
// (nowelizacja mówi tylko „w art. 300⁹⁵ § 2…”). Bez nich model potrafi zgadywać rodzaj spółki.
// Numery z indeksem górnym bywają w tekście z PDF zapisane jako 300[95], 300^95 albo 30095.
const CODE_HINTS = [
  { re: /kodeks spółek handlowych/i, text: `Kodeks spółek handlowych – czego dotyczą artykuły:
art. 1–21 przepisy ogólne; art. 22–85 spółka jawna; art. 86–101 spółka partnerska; art. 102–124 spółka komandytowa;
art. 125–150 spółka komandytowo-akcyjna; art. 151–300 spółka z ograniczoną odpowiedzialnością;
art. 300 z indeksem górnym (300¹–300¹³⁴, np. 300⁹⁵) prosta spółka akcyjna; art. 301–490 spółka akcyjna;
art. 491–584 z indeksami łączenie, podział i przekształcanie spółek; art. 585–595 przepisy karne.` },
  { re: /kodeks cywilny/i, text: `Kodeks cywilny – czego dotyczą artykuły:
art. 1–125 część ogólna; art. 126–352 własność i inne prawa rzeczowe; art. 353–921 zobowiązania (w tym umowy); art. 922–1088 spadki.` },
];

export function codeHints(title) {
  const t = String(title || '');
  const hints = CODE_HINTS.filter(h => h.re.test(t)).map(h => h.text);
  return hints.length ? `\n\nWSKAZÓWKI (do ustalenia, czego dotyczą zmieniane artykuły; wymieniaj tylko to, czego akt naprawdę dotyczy):\n${hints.join('\n')}` : '';
}

export function cleanText(s) {
  return s
    .replace(/Dziennik Ustaw\s*[–-]\s*\d+\s*[–-]\s*Poz\.\s*\d+/g, '')
    .replace(/(\p{L})-\n(\p{L})/gu, '$1$2')
    .replace(/[ \t]+/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

export function parseSummary(raw) {
  let s = String(raw).replace(/<think>[\s\S]*?<\/think>/gi, '').replace(/```(?:json)?/gi, '').trim();
  const a = s.indexOf('{');
  const b = s.lastIndexOf('}');
  if (a === -1 || b <= a) return null;
  let o;
  try { o = JSON.parse(s.slice(a, b + 1)); } catch { return null; }
  const str = (v, max) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
  const czego = str(o.czego, 600);
  const kogo = str(o.kogo, 400);
  const zmiany = (Array.isArray(o.zmiany) ? o.zmiany : []).map(z => str(z, 300)).filter(Boolean).slice(0, 5);
  const pytania = (Array.isArray(o.pytania) ? o.pytania : [])
    .map(p => ({ q: str(p?.q, 200), a: str(p?.a, 500) }))
    .filter(p => p.q && p.a)
    .slice(0, 5);
  if (!czego) return null;
  return tidySummary({ czego, kogo, zmiany, pytania });
}

// Pierwsza litera wielka w każdym polu (modele czasem zaczynają od małej).
const cap = s => (typeof s === 'string' && s ? s.charAt(0).toLocaleUpperCase('pl-PL') + s.slice(1) : s);
const asQuestion = s => (s && !/[?？]$/.test(s) ? `${s}?` : s);
export function tidySummary(o) {
  return {
    czego: cap(o.czego),
    kogo: cap(o.kogo),
    zmiany: Array.isArray(o.zmiany) ? o.zmiany.map(cap) : o.zmiany,
    // Pytania bez odpowiedzi w tekście aktu pomijamy – lepiej mniej pytań niż puste odpowiedzi.
    pytania: Array.isArray(o.pytania)
      ? o.pytania.filter(p => p?.q && p?.a && !/nie wynika z tekstu/i.test(p.a)).map(p => ({ q: asQuestion(cap(p.q)), a: cap(p.a) }))
      : [],
  };
}

function corsHeaders(origin) {
  const allow = ALLOWED_ORIGINS.includes(origin) ? origin : ALLOWED_ORIGINS[0];
  return {
    'Access-Control-Allow-Origin': allow,
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type',
    'Access-Control-Max-Age': '86400',
    Vary: 'Origin',
  };
}

function json(body, status, headers, maxAge = 0) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': maxAge && status === 200 ? `public, max-age=${maxAge}` : 'no-store',
      'X-Content-Type-Options': 'nosniff',
      ...headers,
    },
  });
}

// ─────────────────────────────────────────────────────────────────────────────
// Projekty ustaw – „co nadchodzi” (GET /projects)
//
// Źródło: API Sejmu (procesy legislacyjne). Bieżącą kadencję Worker ustala sam
// (/sejm/term → "current": true), więc po wyborach nic nie trzeba zmieniać.
// Przez pierwsze PROJ_WINDOW_DAYS nowej kadencji dołącza też ustawy uchwalone
// w poprzedniej, które czekają jeszcze na Senat, Prezydenta albo publikację
// (niedokończone projekty poprzedniej kadencji wygasają – zasada dyskontynuacji).
//
// Lista jest składana w KV i odświeżana:
//  - przez harmonogram (Cron Trigger, np. co 15 minut) – niezależnie od ruchu,
//  - oraz przy odwiedzinach, gdy minęła godzina (w tle, bez czekania).
//
// Limity planu Free: maks. 50 zapytań na wywołanie → 1 (kadencje) + do 2 list
// + PROJ_DETAILS_PER_RUN szczegółów; brakujące dochodzą w kolejnych odświeżeniach.
// ─────────────────────────────────────────────────────────────────────────────

const SEJM_API = 'https://api.sejm.gov.pl/sejm';
const PROJ_KEY = 'projects:v2';
const PROJ_KEY_OLD = 'projects:v1';  // poprzedni format (tylko X kadencja) – przejmowany przy pierwszym odświeżeniu
const PROJ_TERM_FALLBACK = 10;       // gdy API kadencji chwilowo nie odpowiada i nie ma nic zapisanego
const PROJ_WINDOW_DAYS = 120;        // projekty z ruchem w ostatnich 120 dniach
const PROJ_DETAILS_PER_RUN = 40;     // 1 + 2 + 40 = 43 < 50
const PROJ_REFRESH_MS = 60 * 60 * 1000;
const PROJ_REFILL_MS = 60 * 1000;    // dociąganie brakujących szczegółów co minutę
// Podpis Prezydenta, weto, skierowanie do TK czy stanowisko Senatu nie zmieniają pola changeDate w API Sejmu,
// więc uchwalone ustawy sprawdzamy ponownie co jakiś czas, nawet gdy changeDate jest takie samo.
const PROJ_RECHECK_MS = { president: 55 * 60 * 1000, signed: 6 * 3600 * 1000, senate: 6 * 3600 * 1000, tribunal: 12 * 3600 * 1000, veto: 24 * 3600 * 1000 };
let projRebuilding = false;          // blokada w obrębie jednej instancji

export async function handleProjects(env, ctx, cors, json) {
  const stored = await loadProjects(env);
  const now = Date.now();

  if (stored && stored.v === 2 && now < stored.nextRefresh) return json(publicView(stored), 200, cors, 600);

  if (stored) {
    // Mamy starszą wersję: oddajemy ją od razu, odświeżamy w tle.
    if (!projRebuilding) ctx.waitUntil(rebuildProjects(env, stored).catch(e => console.log('[zp-proj] BŁĄD', String(e))));
    return json(publicView(stored), 200, cors, 300);
  }

  // Pierwsze uruchomienie – trzeba poczekać na zbudowanie listy.
  try {
    const fresh = await rebuildProjects(env, null);
    return json(publicView(fresh), 200, cors, 300);
  } catch (e) {
    console.log('[zp-proj] BŁĄD', String(e));
    return json({ error: 'projects_unavailable' }, 503, cors);
  }
}

/** Wywoływane przez Cron Trigger: odświeża listę, gdy nadszedł czas. */
export async function refreshProjectsIfDue(env) {
  const stored = await loadProjects(env);
  if (stored && stored.v === 2 && Date.now() < stored.nextRefresh) return 'aktualne';
  await rebuildProjects(env, stored);
  return 'odświeżone';
}

async function loadProjects(env) {
  const v2 = await env.CACHE.get(PROJ_KEY, 'json');
  if (v2) return v2;
  const v1 = await env.CACHE.get(PROJ_KEY_OLD, 'json');
  if (!v1 || !v1.items) return null;
  // Stary format: klucz = numer druku, zawsze X kadencja.
  const items = {};
  for (const p of Object.values(v1.items)) items[`10/${p.number}`] = { ...p, term: 10 };
  return { v: 1, updated: v1.updated, nextRefresh: 0, terms: [10], items };
}

/** Bieżąca kadencja (+ poprzednia przez pierwsze PROJ_WINDOW_DAYS nowej). */
export async function activeTerms(prevTerms) {
  try {
    const res = await fetch(`${SEJM_API}/term`, { cf: { cacheTtl: 6 * 3600 } });
    if (!res.ok) throw new Error(`kadencje ${res.status}`);
    const terms = await res.json();
    const valid = (Array.isArray(terms) ? terms : []).filter(t => t && Number.isInteger(t.num));
    if (!valid.length) throw new Error('brak kadencji');
    const cur = valid.find(t => t.current) || valid.reduce((a, b) => (b.num > a.num ? b : a));
    const out = [{ num: cur.num, onlyPassed: false }];
    const since = cur.from ? (Date.now() - Date.parse(cur.from)) / 864e5 : Infinity;
    if (cur.num > 1 && since < PROJ_WINDOW_DAYS) out.push({ num: cur.num - 1, onlyPassed: true });
    return out;
  } catch (e) {
    console.log('[zp-proj] kadencje niedostępne, używam zapisanych', String(e));
    const nums = prevTerms && prevTerms.length ? prevTerms : [PROJ_TERM_FALLBACK];
    return nums.map((num, i) => ({ num, onlyPassed: i > 0 }));
  }
}

async function rebuildProjects(env, prev) {
  projRebuilding = true;
  try {
    const t0 = Date.now();
    const terms = await activeTerms(prev && prev.terms);

    const lists = await Promise.all(terms.map(async t => {
      const res = await fetch(`${SEJM_API}/term${t.num}/processes?documentType=projekt%20ustawy&limit=5000`, { cf: { cacheTtl: 600 } });
      if (!res.ok) throw new Error(`lista term${t.num}: ${res.status}`);
      return pickCandidates(await res.json(), Date.now(), t.num, t.onlyPassed);
    }));
    const cands = lists.flat().sort((a, b) => b.changeDate.localeCompare(a.changeDate));

    const prevItems = (prev && prev.items) || {};
    const stale = cands.filter(c => !prevItems[c.key] || prevItems[c.key].changeDate !== c.changeDate);
    const recheck = dueForRecheck(cands, prevItems, Date.now());
    const toFetch = [...stale, ...recheck].slice(0, PROJ_DETAILS_PER_RUN);

    const fetched = await Promise.all(toFetch.map(c =>
      fetch(`${SEJM_API}/term${c.term}/processes/${c.number}`)
        .then(r => (r.ok ? r.json() : null))
        .then(d => (d ? { c, d } : null))
        .catch(() => null)));

    const items = {};
    for (const c of cands) if (prevItems[c.key]) items[c.key] = prevItems[c.key];
    for (const f of fetched) {
      if (!f) continue;
      const p = slimProject(f.d, f.c.term);
      if (p) items[f.c.key] = { ...p, checked: Date.now() }; else delete items[f.c.key]; // np. już opublikowany
    }

    const staleKeys = new Set(stale.map(c => c.key));
    const missing = stale.length - fetched.filter(f => f && staleKeys.has(f.c.key)).length;
    const blob = {
      v: 2,
      updated: new Date().toISOString(),
      nextRefresh: Date.now() + (missing > 0 ? PROJ_REFILL_MS : PROJ_REFRESH_MS),
      terms: terms.map(t => t.num),
      items,
    };
    await env.CACHE.put(PROJ_KEY, JSON.stringify(blob));
    console.log(`[zp-proj] kadencje ${blob.terms.join('+')}, kandydaci ${cands.length}, pobrano ${toFetch.length}, brakuje ${missing}, ${Date.now() - t0}ms`);
    return blob;
  } finally {
    projRebuilding = false;
  }
}

/** Uchwalone ustawy bez zmiany changeDate, których etap trzeba sprawdzić ponownie – najpierw te u Prezydenta. */
export function dueForRecheck(cands, prevItems, now) {
  return cands
    .filter(c => {
      const p = prevItems[c.key];
      const every = p && PROJ_RECHECK_MS[p.phase];
      return every && p.changeDate === c.changeDate && now - (p.checked || 0) >= every;
    })
    .sort((a, b) => (PROJ_RECHECK_MS[prevItems[a.key].phase] - PROJ_RECHECK_MS[prevItems[b.key].phase])
      || ((prevItems[a.key].checked || 0) - (prevItems[b.key].checked || 0)));
}

/**
 * Projekty „w drodze”: niezakończone albo uchwalone, ale jeszcze nieopublikowane.
 * onlyPassed – dla poprzedniej kadencji tylko ustawy już uchwalone przez Sejm.
 */
export function pickCandidates(list, now, term = PROJ_TERM_FALLBACK, onlyPassed = false) {
  const minDate = now - PROJ_WINDOW_DAYS * 864e5;
  return (Array.isArray(list) ? list : [])
    .filter(p => p && p.number && p.changeDate && new Date(p.changeDate).getTime() >= minDate)
    .filter(p => (!onlyPassed && !p.passed && !p.closureDate) || (p.passed && !p.ELI))
    .map(p => ({ key: `${term}/${p.number}`, term, number: String(p.number), changeDate: p.changeDate }));
}

/** Etap projektu w prostych kategoriach. */
export function phaseOf(stages) {
  const real = (stages || []).filter(s => s.stageType !== 'End');
  const types = real.map(s => s.stageType);
  const at = t => types.lastIndexOf(t);
  if (at('PresidentToTribunal') >= 0 && at('PresidentToTribunal') > at('PresidentSignature')) return 'tribunal';
  if (at('PresidentSignature') > at('Veto')) return 'signed';
  if (at('Veto') >= 0) return 'veto';
  if (at('ToPresident') >= 0) return 'president';
  if (real.some(s => /uchwalono/i.test(s.decision || ''))) return 'senate';
  return 'sejm';
}

const AUTHOR = /^(Rządowy|Poselski|Senacki|Obywatelski|Prezydencki|Komisyjny)\s+projekt\s+ustawy\s*/i;
const AUTHOR_PRESIDENT = /^Przedstawiony przez Prezydenta Rzeczypospolitej Polskiej projekt ustawy\s*/i;

export function slimProject(d, term = PROJ_TERM_FALLBACK) {
  if (!d || !d.number || d.ELI) return null; // opublikowany → jest już na liście aktów
  if (d.closureDate && !d.passed) return null; // odrzucony / wycofany
  const stages = (d.stages || [])
    .filter(s => s.stageType !== 'End' && s.stageName)
    .map(s => ({
      name: String(s.stageName).trim(),
      date: s.date || null,
      decision: s.decision ? String(s.decision).trim() : null,
    }));
  const dated = stages.filter(s => s.date);
  const last = dated[dated.length - 1] || stages[stages.length - 1] || null;
  const title = String(d.title || '').replace(/\s+/g, ' ').trim();
  const am = title.match(AUTHOR);
  const pm = !am && title.match(AUTHOR_PRESIDENT);
  const cut = am ? am[0].length : pm ? pm[0].length : 0;
  return {
    term: Number(d.term) || term,
    number: String(d.number),
    title: cut ? `Projekt ustawy ${title.slice(cut)}` : title,
    author: am ? am[1][0].toUpperCase() + am[1].slice(1).toLowerCase() : pm ? 'Prezydencki' : null,
    description: d.description ? String(d.description).trim().slice(0, 1500) : null,
    phase: phaseOf(d.stages),
    lastStage: last ? last.name : null,
    lastDate: last ? last.date : (d.processStartDate || null),
    started: d.processStartDate || null,
    changeDate: d.changeDate,
    urgent: d.urgencyStatus === 'URGENT',
    eu: !!d.UE && d.UE !== 'NO',
    rcl: d.rclLink || null,
    stages,
  };
}

// Najbliżej wejścia w życie na górze; zatrzymane (weto, TK) na końcu.
const PHASE_ORDER = { signed: 0, president: 1, senate: 2, sejm: 3, veto: 4, tribunal: 5 };

function publicView(blob) {
  const projects = Object.values(blob.items || {}).map(({ checked, ...p }) => p).sort((a, b) =>
    (PHASE_ORDER[a.phase] - PHASE_ORDER[b.phase]) ||
    String(b.lastDate || '').localeCompare(String(a.lastDate || '')) ||
    ((b.term || 0) - (a.term || 0)) ||
    (+b.number - +a.number));
  return { updated: blob.updated, terms: blob.terms || [], count: projects.length, projects };
}

// ─────────────────────────────────────────────────────────────────────────────
// Akty, które dopiero wejdą w życie (GET /upcoming) – zakładka „Wkrótce”
//
// Aplikacja sama pobiera z API Sejmu tylko akty z ostatnich 30 dni (szybko, mało danych).
// Akty z długim vacatio legis (np. nowelizacja opublikowana w lutym, a obowiązująca od
// lutego następnego roku) wypadłyby wtedy z „Wkrótce”. Dlatego Worker przegląda akty
// opublikowane w ostatnich UPC_LOOKBACK_DAYS dniach i zapamiętuje w KV tylko te, które
// jeszcze nie weszły w życie – aplikacja pobiera z /upcoming mały plik (kilkadziesiąt KB).
//
// API Sejmu nie ma filtra po dacie wejścia w życie, więc filtrujemy sami: co przebieg
// harmonogramu (i najwyżej co 2 minuty przy odwiedzinach) jedna strona po 500 aktów,
// żeby nie przekroczyć limitu czasu procesora planu Free. Pełna lista składa się w ok. godzinę
// i jest odświeżana co UPC_REFRESH_MS (API dodaje nowe akty zwykle ok. 10–11).
// ─────────────────────────────────────────────────────────────────────────────

const UPC_KEY = 'upcoming:v1';
const UPC_BUILD_KEY = 'upcoming:build'; // lista w trakcie składania (strona po stronie)
const UPC_LOOKBACK_DAYS = 400;       // vacatio legis do ok. 13 miesięcy
const UPC_PAGE = 500;                // jedna strona API na przebieg – mało pracy procesora (plan Free)
const UPC_MAX_PAGES = 8;             // 8 × 500 = 4000 aktów (rocznie ok. 1700–2000)
const UPC_REFRESH_MS = 3 * 60 * 60 * 1000;
const UPC_STEP_GAP_MS = 2 * 60 * 1000;   // przy odwiedzinach: najwyżej jedna strona na 2 minuty
const UPC_BUILD_MAX_MS = 6 * 60 * 60 * 1000;

/** Dzisiejsza data w Polsce (RRRR-MM-DD) – daty wejścia w życie są podawane po polsku. */
export function warsawToday(now = new Date()) {
  return now.toLocaleDateString('sv-SE', { timeZone: 'Europe/Warsaw' });
}

export async function handleUpcoming(env, ctx, cors, json) {
  const stored = await env.CACHE.get(UPC_KEY, 'json');
  const fresh = stored && Date.now() < stored.nextRefresh;
  if (!fresh) ctx.waitUntil(stepUpcoming(env, UPC_STEP_GAP_MS).catch(e => console.log('[zp-upc] BŁĄD', String(e))));
  if (stored) return json(upcomingView(stored), 200, cors, fresh ? 1800 : 600);
  // Pierwsze uruchomienie: lista składa się w tle (cron + odwiedziny), aplikacja radzi sobie bez niej.
  return json({ error: 'upcoming_building' }, 503, cors);
}

/** Wywoływane przez Cron Trigger: gdy lista jest nieaktualna, dokłada jedną stronę aktów. */
export async function refreshUpcomingIfDue(env, fetchFn = fetch) {
  const stored = await env.CACHE.get(UPC_KEY, 'json');
  if (stored && Date.now() < stored.nextRefresh) return 'aktualne';
  const done = await stepUpcoming(env, 0, fetchFn);
  return done ? 'odświeżone' : 'w toku';
}

/**
 * Jeden krok składania listy: pobiera jedną stronę aktów z API Sejmu i zapisuje postęp.
 * Po ostatniej stronie zapisuje gotową listę pod UPC_KEY (do tego czasu wysyłana jest poprzednia).
 */
export async function stepUpcoming(env, minGap = 0, fetchFn = fetch) {
  const now = Date.now();
  let b = await env.CACHE.get(UPC_BUILD_KEY, 'json');
  if (b && minGap && now - b.last < minGap) return null;
  if (!b || now - b.started > UPC_BUILD_MAX_MS) {
    b = {
      started: now, last: 0, page: 0, seen: 0, acts: [],
      today: warsawToday(),
      from: new Date(now - UPC_LOOKBACK_DAYS * 864e5).toISOString().slice(0, 10),
    };
  }
  const res = await fetchFn(`${SEJM}/search?publisher=DU&pubDateFrom=${b.from}&limit=${UPC_PAGE}&offset=${b.page * UPC_PAGE}`, { cf: { cacheTtl: 900 } });
  if (!res.ok) throw new Error(`akty strona ${b.page}: ${res.status}`);
  const data = await res.json();
  const items = Array.isArray(data.items) ? data.items : [];
  b.acts.push(...pickUpcoming(items, b.today));
  b.seen += items.length;
  b.page += 1;
  b.last = now;

  if (items.length < UPC_PAGE || b.page >= UPC_MAX_PAGES) {
    // Bez duplikatów (gdyby dwa przebiegi pobrały tę samą stronę).
    const acts = [...new Map(b.acts.map(a => [a.ELI, a])).values()];
    const blob = { v: 1, updated: new Date().toISOString(), nextRefresh: now + UPC_REFRESH_MS, acts };
    await env.CACHE.put(UPC_KEY, JSON.stringify(blob));
    await env.CACHE.delete(UPC_BUILD_KEY);
    console.log(`[zp-upc] gotowe: przejrzano ${b.seen}, nadchodzące ${acts.length}, stron ${b.page}`);
    return blob;
  }
  await env.CACHE.put(UPC_BUILD_KEY, JSON.stringify(b), { expirationTtl: 24 * 3600 });
  console.log(`[zp-upc] strona ${b.page}: przejrzano ${b.seen}, nadchodzące ${b.acts.length}`);
  return null;
}

/** Akty, które wchodzą w życie dziś lub później – tylko pola potrzebne aplikacji. */
export function pickUpcoming(items, today) {
  return (Array.isArray(items) ? items : [])
    .filter(a => a && a.year && a.pos && a.title && typeof a.entryIntoForce === 'string' && a.entryIntoForce >= today)
    .map(a => ({
      ELI: a.ELI || `DU/${a.year}/${a.pos}`,
      year: a.year,
      pos: a.pos,
      title: a.title,
      type: a.type,
      status: a.status,
      promulgation: a.promulgation,
      announcementDate: a.announcementDate,
      entryIntoForce: a.entryIntoForce,
      releasedBy: a.releasedBy,
      keywords: Array.isArray(a.keywords) ? a.keywords.slice(0, 8) : undefined,
    }));
}

/** Dane mogą mieć kilka godzin – akty, które w międzyczasie weszły w życie, odpadają przy wysyłce. */
export function upcomingView(blob, today = warsawToday()) {
  const acts = (blob.acts || [])
    .filter(a => a.entryIntoForce >= today)
    .sort((a, b) => a.entryIntoForce.localeCompare(b.entryIntoForce) || b.year - a.year || b.pos - a.pos);
  return { updated: blob.updated, count: acts.length, acts };
}

// ─────────────────────────────────────────────────────────────────────────────
// Powiadomienia push o nowych aktach w obserwowanych tematach
//
// GET  /push/key          → { key } – klucz publiczny VAPID dla przeglądarki
// POST /push/subscribe    { endpoint, topics[] } → { id }
// POST /push/unsubscribe  { endpoint }
// GET  /push/new?id=…     → { total, acts[] } – co pokazać w powiadomieniu (pyta o to service worker)
//                           albo { weekly: true, total, mine, topics[], acts[] } – podsumowanie tygodnia
//
// Podsumowanie tygodnia (dla chętnych – przełącznik w aplikacji, w subskrypcji pole weekly: true):
// w poniedziałek po 8:00 jedno powiadomienie „W zeszłym tygodniu: 34 nowe akty, 3 w Twoich tematach”.
//
// Prywatność: zapisywany jest tylko adres subskrypcji (losowy URL usługi push przeglądarki)
// i lista tematów. Bez kont, bez e-maili, bez adresów IP. Wypisanie usuwa wpis od razu.
//
// Powiadomienia są wysyłane bez treści („pusty push”), więc nie trzeba ich szyfrować:
// po otrzymaniu sygnału service worker sam pobiera z /push/new, co pokazać.
//
// Sekret (Settings → Variables and Secrets): VAPID_PRIVATE_JWK – klucz prywatny w formacie JWK.
// Bez niego powiadomienia są po prostu wyłączone, a reszta Workera działa normalnie.
//
// Harmonogram: ten sam Cron Trigger co projekty (co 15 minut). Gdy w danym przebiegu
// odświeżają się projekty, wysyłka czeka do następnego – razem zmieściłyby się z trudem
// w limicie 50 zapytań na wywołanie (plan Free). Akty „Wkrótce” biorą najwyżej 1 zapytanie.
// ─────────────────────────────────────────────────────────────────────────────

const PUSH_SUB = 'push:sub:';
const PUSH_SEEN = 'push:seen';
const PUSH_BATCH = 'push:batch';
const PUSH_QUEUE = 'push:queue';
const PUSH_WEEKLY = 'push:weekly';          // treść ostatniego podsumowania tygodnia
const PUSH_WEEKLY_LAST = 'push:weekly:last'; // data poniedziałku, w który już wysłano
const WEEKLY_HOUR = 8;                       // od 8:00 czasu polskiego
const PUSH_SENDS_PER_RUN = 45;       // 1 zapytanie do API Sejmu + 45 wysyłek < 50
const PUSH_RETRIES = 3;              // ile razy ponowić nieudaną wysyłkę (co przebieg harmonogramu, czyli co ok. 15 minut)
const PUSH_MAX_TOPICS = 20;
const PUSH_DAILY_WRITES = 150;       // ochrona dziennego limitu zapisów KV (plan Free)
const PUSH_SUBJECT = 'https://zmiennikprawny.pl';
// Tylko prawdziwe usługi push przeglądarek – Worker nie wyśle zapytania pod dowolny adres.
const PUSH_HOSTS = [/^fcm\.googleapis\.com$/, /^updates\.push\.services\.mozilla\.com$/, /(^|\.)push\.apple\.com$/, /\.notify\.windows\.com$/];

export async function handlePush(request, env, url, cors) {
  const path = url.pathname;
  if (!env.VAPID_PRIVATE_JWK) return json({ error: 'push_disabled' }, 503, cors);

  if (path === '/push/key' && request.method === 'GET') {
    return json({ key: await vapidPublicKey(env) }, 200, cors, 3600);
  }

  if (path === '/push/new' && request.method === 'GET') {
    const id = (url.searchParams.get('id') || '').trim();
    if (!/^[0-9a-f]{32}$/.test(id)) return json({ error: 'bad_id' }, 400, cors);
    const [sub, batch, weekly] = await Promise.all([
      env.CACHE.getWithMetadata(PUSH_SUB + id),
      env.CACHE.get(PUSH_BATCH, 'json'),
      env.CACHE.get(PUSH_WEEKLY, 'json'),
    ]);
    const topics = sub?.metadata?.t || [];
    // Ostatnia wysyłka była podsumowaniem tygodnia (nowsza niż zwykła paczka) i ta osoba je włączyła
    if (weekly && sub?.metadata?.w && (!batch || weekly.id > batch.id)) return json(weeklyView(weekly, topics), 200, cors);
    const matched = (batch?.acts || [])
      .map(a => ({ eli: a.eli, title: a.title, topic: topics.find(t => a.hay.includes(t)) }))
      .filter(a => a.topic);
    return json({ total: matched.length, acts: matched.slice(0, 5) }, 200, cors);
  }

  if (request.method !== 'POST') return json({ error: 'method' }, 405, cors);
  let body;
  try { body = await request.json(); } catch { return json({ error: 'bad_json' }, 400, cors); }
  const endpoint = validEndpoint(body?.endpoint);
  if (!endpoint) return json({ error: 'bad_endpoint' }, 400, cors);
  const id = await pushId(endpoint);

  if (path === '/push/unsubscribe') {
    await env.CACHE.delete(PUSH_SUB + id);
    return json({ ok: true }, 200, cors);
  }

  if (path === '/push/subscribe') {
    const topics = cleanTopics(body?.topics);
    if (!topics.length) {
      await env.CACHE.delete(PUSH_SUB + id);
      return json({ id, topics: [] }, 200, cors);
    }
    const meta = fitMeta({ e: endpoint, t: topics, ...(body?.weekly === true ? { w: 1 } : {}) });
    const prev = await env.CACHE.getWithMetadata(PUSH_SUB + id);
    if (prev?.metadata && JSON.stringify(prev.metadata.t) === JSON.stringify(meta.t) && !prev.metadata.w === !meta.w) {
      return json({ id, topics: meta.t, weekly: !!meta.w }, 200, cors);
    }
    const dayKey = `push:w:${new Date().toISOString().slice(0, 10)}`;
    const used = parseInt((await env.CACHE.get(dayKey)) || '0', 10);
    if (used >= PUSH_DAILY_WRITES) return json({ error: 'limit' }, 429, cors);
    await Promise.all([
      env.CACHE.put(PUSH_SUB + id, '', { metadata: meta }),
      env.CACHE.put(dayKey, String(used + 1), { expirationTtl: 60 * 60 * 48 }),
    ]);
    return json({ id, topics: meta.t, weekly: !!meta.w }, 200, cors);
  }

  return json({ error: 'not_found' }, 404, cors);
}

/** Jeden przebieg z harmonogramu: dokończ kolejkę albo sprawdź, czy są nowe akty. */
export async function runPushCycle(env, now = Date.now()) {
  if (!env.VAPID_PRIVATE_JWK) return 'push wyłączone';

  const queue = await env.CACHE.get(PUSH_QUEUE, 'json');
  if (queue?.items?.length) return sendFromQueue(env, queue.items);

  const weekly = await startWeeklyIfDue(env, now);
  if (weekly) return weekly;

  // Nowe akty z ostatnich 3 dni (1 zapytanie)
  const from = new Date(now - 3 * 864e5).toISOString().slice(0, 10);
  const res = await fetch(`${SEJM}/search?publisher=DU&pubDateFrom=${from}&limit=500`);
  if (!res.ok) return `API Sejmu ${res.status}`;
  const items = (await res.json()).items || [];

  const seen = (await env.CACHE.get(PUSH_SEEN, 'json')) || null;
  const today = new Date(now).toISOString().slice(0, 10);
  const known = { ...(seen?.elis || {}) };
  const fresh = items.filter(a => a.ELI && !known[a.ELI]);
  if (!fresh.length && seen) return 'brak nowych aktów';

  for (const a of fresh) known[a.ELI] = today;
  const cutoff = new Date(now - 10 * 864e5).toISOString().slice(0, 10);
  for (const [k, d] of Object.entries(known)) if (d < cutoff) delete known[k];
  await env.CACHE.put(PUSH_SEEN, JSON.stringify({ elis: known }));
  // Pierwsze uruchomienie: tylko zapamiętaj stan, żeby nie wysłać powiadomień o starych aktach.
  if (!seen) return `start: zapamiętano ${fresh.length} aktów`;

  const acts = fresh.map(a => ({
    eli: a.ELI,
    title: a.title,
    hay: actHaystack(a),
  }));

  const recipients = [];
  let cursor;
  do {
    const page = await env.CACHE.list({ prefix: PUSH_SUB, cursor });
    for (const k of page.keys) {
      const t = k.metadata?.t || [];
      if (k.metadata?.e && acts.some(a => t.some(x => a.hay.includes(x)))) recipients.push({ id: k.name.slice(PUSH_SUB.length), e: k.metadata.e });
    }
    cursor = page.list_complete ? null : page.cursor;
  } while (cursor);

  await env.CACHE.put(PUSH_BATCH, JSON.stringify({ id: now, acts }), { expirationTtl: 60 * 60 * 24 * 7 });
  if (!recipients.length) return `${acts.length} nowych aktów, brak pasujących subskrypcji`;
  return sendFromQueue(env, recipients, `${acts.length} nowych aktów: `);
}

/** Czy błąd jest chwilowy (przeciążenie, awaria usługi push) i warto spróbować ponownie. */
const isTemporary = status => status === 408 || status === 425 || status === 429 || status >= 500;

/**
 * Wysyła jedną porcję powiadomień. Chwilowe błędy (brak połączenia, 429, 5xx) wracają na koniec kolejki
 * i są ponawiane w następnych przebiegach, najwyżej PUSH_RETRIES razy. Dopóki kolejka nie jest pusta,
 * nowa paczka aktów nie powstaje, więc ponowione powiadomienie pokazuje te same akty.
 */
export async function sendFromQueue(env, items, prefix = '', fetchFn = fetch) {
  const now = items.slice(0, PUSH_SENDS_PER_RUN);
  const rest = items.slice(PUSH_SENDS_PER_RUN);
  let ok = 0, gone = 0, failed = 0, retry = 0;
  for (const r of now) {
    let temporary = false;
    try {
      const res = await fetchFn(r.e, { method: 'POST', headers: await vapidHeaders(env, r.e), body: '' });
      if (res.status === 404 || res.status === 410) { gone++; await env.CACHE.delete(PUSH_SUB + r.id); continue; }
      if (res.ok) { ok++; continue; }
      temporary = isTemporary(res.status);
      console.log(`[zp-push] ${new URL(r.e).hostname} odpowiedział ${res.status}`);
    } catch { temporary = true; }
    const tries = (r.n || 0) + 1;
    if (temporary && tries <= PUSH_RETRIES) { rest.push({ ...r, n: tries }); retry++; }
    else failed++;
  }
  if (rest.length) await env.CACHE.put(PUSH_QUEUE, JSON.stringify({ items: rest }), { expirationTtl: 60 * 60 * 24 });
  else await env.CACHE.delete(PUSH_QUEUE);
  return `${prefix}wysłano ${ok}, nieaktualne ${gone}, do ponowienia ${retry}, błędy ${failed}, w kolejce ${rest.length}`;
}

// Tak samo jak wyszukiwarka w aplikacji: tytuł, sygnatura, organ, słowa kluczowe.
// Słowa kluczowe ISAP mają szyk odwrócony („lotnicze prawo”); aplikacja pokazuje „prawo lotnicze”,
// więc do dopasowania tematów bierzemy obie formy (tak samo jak src/app/lib/keywords.ts).
const KEYWORD_SWAP = {
  'energetyczna gospodarka': 'gospodarka energetyczna',
  'finansowa gospodarka': 'gospodarka finansowa',
  'przeciwpożarowa ochrona': 'ochrona przeciwpożarowa',
  'badawczo-rozwojowe jednostki': 'jednostki badawczo-rozwojowe',
  'dyplomatyczne przedstawicielstwa': 'przedstawicielstwa dyplomatyczne',
  'emerytalne programy': 'programy emerytalne',
  'farmaceutyczne środki': 'środki farmaceutyczne',
  'konsularne urzędy': 'urzędy konsularne',
  'medyczne wyroby': 'wyroby medyczne',
  'rentgenowskie aparaty': 'aparaty rentgenowskie',
  'socjalna działalność': 'działalność socjalna',
  'weterynaryjna służba': 'służba weterynaryjna',
  'elektroniczne urządzenia': 'urządzenia elektroniczne',
};
export function naturalKeyword(keyword) {
  const k = String(keyword).trim();
  if (KEYWORD_SWAP[k]) return KEYWORD_SWAP[k];
  const m = k.match(/^(.+?) (prawo|postępowanie)( .+)?$/);
  return m ? `${m[2]} ${m[1]}${m[3] ?? ''}` : k;
}

export function actHaystack(a) {
  const body = (a.releasedBy || []).map(b => b.replace(/^MIN\.\s*/i, 'MINISTER ').replace(/^PREZ\.\s*/i, 'PREZES ')).join(' ');
  const keywords = (a.keywords || []).flatMap(k => [k, naturalKeyword(k)]);
  return [a.title, `Dz.U. ${a.year} poz. ${a.pos}`, body, ...keywords].join(' | ').toLowerCase();
}

export function cleanTopics(list) {
  if (!Array.isArray(list)) return [];
  const out = [];
  for (const t of list) {
    if (typeof t !== 'string') continue;
    const v = t.trim().toLowerCase().slice(0, 60);
    if (v.length >= 2 && !out.includes(v)) out.push(v);
    if (out.length >= PUSH_MAX_TOPICS) break;
  }
  return out;
}

// Metadane klucza KV mogą mieć najwyżej 1024 bajty.
function fitMeta(meta) {
  const m = { e: meta.e, t: [...meta.t], ...(meta.w ? { w: 1 } : {}) };
  while (m.t.length > 1 && new TextEncoder().encode(JSON.stringify(m)).length > 1000) m.t.pop();
  return m;
}

export function validEndpoint(v) {
  if (typeof v !== 'string' || v.length > 1000) return null;
  let u;
  try { u = new URL(v); } catch { return null; }
  if (u.protocol !== 'https:' || !PUSH_HOSTS.some(re => re.test(u.hostname))) return null;
  return u.href;
}

export async function pushId(endpoint) {
  const h = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(endpoint));
  return [...new Uint8Array(h)].slice(0, 16).map(b => b.toString(16).padStart(2, '0')).join('');
}

// ── VAPID (RFC 8292): podpis ES256 przez Web Crypto, bez zewnętrznych bibliotek ──
const b64u = bytes => btoa(String.fromCharCode(...new Uint8Array(bytes))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const b64uDecode = s => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((s.length + 3) % 4)), c => c.charCodeAt(0));
let vapidCache = null;

async function vapidKeys(env) {
  if (vapidCache && vapidCache.src === env.VAPID_PRIVATE_JWK) return vapidCache;
  const jwk = JSON.parse(env.VAPID_PRIVATE_JWK);
  const key = await crypto.subtle.importKey('jwk', { kty: 'EC', crv: 'P-256', d: jwk.d, x: jwk.x, y: jwk.y, ext: true },
    { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign']);
  const pub = new Uint8Array(65);
  pub[0] = 4; pub.set(b64uDecode(jwk.x), 1); pub.set(b64uDecode(jwk.y), 33);
  vapidCache = { src: env.VAPID_PRIVATE_JWK, key, pub: b64u(pub), jwts: new Map() };
  return vapidCache;
}

export async function vapidPublicKey(env) {
  return (await vapidKeys(env)).pub;
}

export async function vapidHeaders(env, endpoint, now = Date.now()) {
  const k = await vapidKeys(env);
  const aud = new URL(endpoint).origin;
  let cached = k.jwts.get(aud);
  if (!cached || cached.exp - now / 1000 < 3600) {
    const exp = Math.floor(now / 1000) + 12 * 3600;
    const enc = o => b64u(new TextEncoder().encode(JSON.stringify(o)));
    const data = `${enc({ typ: 'JWT', alg: 'ES256' })}.${enc({ aud, exp, sub: PUSH_SUBJECT })}`;
    const sig = await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, k.key, new TextEncoder().encode(data));
    cached = { jwt: `${data}.${b64u(sig)}`, exp };
    k.jwts.set(aud, cached);
  }
  return { Authorization: `vapid t=${cached.jwt}, k=${k.pub}`, TTL: '86400', Urgency: 'normal' };
}

// ─────────────────────────────────────────────────────────────────────────────
// Podsumowanie tygodnia – w poniedziałek po WEEKLY_HOUR, raz na tydzień, tylko dla chętnych (w: 1).
// Koszt: 1 zapytanie do API Sejmu, 2 zapisy KV na tydzień, wysyłka tą samą kolejką co zwykłe powiadomienia.
// ─────────────────────────────────────────────────────────────────────────────

/** Poniedziałek tego tygodnia (YYYY-MM-DD) i godzina – w czasie polskim. */
export function warsawWeek(now = Date.now()) {
  const d = new Date(now);
  const parts = Object.fromEntries(new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Europe/Warsaw', weekday: 'short', hour: '2-digit', hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit',
  }).formatToParts(d).map(p => [p.type, p.value]));
  const dow = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].indexOf(parts.weekday);
  const today = `${parts.year}-${parts.month}-${parts.day}`;
  const monday = new Date(Date.parse(`${today}T12:00:00Z`) - dow * 864e5).toISOString().slice(0, 10);
  return { dow, hour: Number(parts.hour), today, monday };
}

export async function startWeeklyIfDue(env, now = Date.now(), fetchFn = fetch) {
  const { dow, hour, monday } = warsawWeek(now);
  if (dow !== 0 || hour < WEEKLY_HOUR) return null;
  if ((await env.CACHE.get(PUSH_WEEKLY_LAST)) === monday) return null;

  // Akty z poprzedniego tygodnia (od poniedziałku do niedzieli)
  const from = new Date(Date.parse(`${monday}T12:00:00Z`) - 7 * 864e5).toISOString().slice(0, 10);
  const res = await fetchFn(`${SEJM}/search?publisher=DU&pubDateFrom=${from}&limit=500`);
  if (!res.ok) return `podsumowanie tygodnia: API Sejmu ${res.status}`;
  const items = ((await res.json()).items || []).filter(a => a.ELI && (a.promulgation || '') < monday);
  const acts = items.map(a => ({ eli: a.ELI, title: a.title, type: a.type, hay: actHaystack(a) }));

  const recipients = [];
  let cursor;
  do {
    const page = await env.CACHE.list({ prefix: PUSH_SUB, cursor });
    for (const k of page.keys) if (k.metadata?.w && k.metadata?.e) recipients.push({ id: k.name.slice(PUSH_SUB.length), e: k.metadata.e });
    cursor = page.list_complete ? null : page.cursor;
  } while (cursor);

  await Promise.all([
    env.CACHE.put(PUSH_WEEKLY, JSON.stringify({ id: now, from, to: monday, total: acts.length, acts }), { expirationTtl: 60 * 60 * 24 * 8 }),
    env.CACHE.put(PUSH_WEEKLY_LAST, monday, { expirationTtl: 60 * 60 * 24 * 14 }),
  ]);
  if (!recipients.length || !acts.length) return `podsumowanie tygodnia: ${acts.length} aktów, odbiorców ${recipients.length} – bez wysyłki`;
  return sendFromQueue(env, recipients, `podsumowanie tygodnia (${acts.length} aktów): `);
}

/** Co pokazać w powiadomieniu z podsumowaniem – ogólna liczba i to, co pasuje do tematów tej osoby. */
export function weeklyView(weekly, topics = []) {
  const mine = (weekly.acts || [])
    .map(a => ({ eli: a.eli, title: a.title, topic: topics.find(t => a.hay.includes(t)) }))
    .filter(a => a.topic);
  const ustawy = (weekly.acts || []).filter(a => (a.type || '').toLowerCase() === 'ustawa').length;
  return {
    weekly: true,
    total: weekly.total || 0,
    ustawy,
    mine: mine.length,
    topics: [...new Set(mine.map(a => a.topic))].slice(0, 3),
    acts: mine.slice(0, 3),
  };
}

// ─────────────────────────────────────────────────────────────────────────────
// Wyjaśnienia z góry dla nowych ustaw – żeby publiczne strony najważniejszych aktów
// (app.zmiennikprawny.pl/akt/…) miały wyjaśnienie, zanim ktokolwiek kliknie „Wyjaśnij”.
// Raz na godzinę (pierwszy przebieg harmonogramu w danej godzinie) najwyżej jedna ustawa,
// najwyżej PREGEN_DAILY dziennie i tylko wtedy, gdy dzienny limit ma duży zapas dla ludzi.
// Koszt: 1 zapytanie o listę aktów, odczyty KV i – gdy jest co zrobić – jedno wyjaśnienie.
// ─────────────────────────────────────────────────────────────────────────────

const PREGEN_DAILY = 8;          // najwyżej tyle wyjaśnień z góry na dobę
const PREGEN_RESERVE = 100;      // tyle z DAILY_LIMIT zostaje zawsze dla użytkowników aplikacji
const PREGEN_DAYS = 30;          // ustawy ogłoszone w ostatnich 30 dniach

export async function pregenerateIfDue(env, now = Date.now(), fetchFn = fetch) {
  if (new Date(now).getUTCMinutes() >= 15) return 'nie teraz (raz na godzinę)';
  const day = new Date(now).toISOString().slice(0, 10);
  const [usedRaw, doneRaw] = await Promise.all([env.CACHE.get(`gen:${day}`), env.CACHE.get(`pregen:${day}`)]);
  const used = parseInt(usedRaw || '0', 10);
  const done = parseInt(doneRaw || '0', 10);
  if (done >= PREGEN_DAILY) return `dzienny limit wyjaśnień z góry (${done})`;
  if (used >= DAILY_LIMIT - PREGEN_RESERVE) return `zostawiam limit dla użytkowników (${used}/${DAILY_LIMIT})`;

  const from = new Date(now - PREGEN_DAYS * 864e5).toISOString().slice(0, 10);
  const res = await fetchFn(`${SEJM}/search?publisher=DU&pubDateFrom=${from}&limit=500`, { cf: { cacheTtl: 900 } });
  if (!res.ok) return `API Sejmu ${res.status}`;
  const ustawy = ((await res.json()).items || [])
    .filter(a => a?.ELI && /^DU\/20\d{2}\/\d{1,5}$/.test(a.ELI) && (a.type || '').toLowerCase() === 'ustawa')
    .sort((a, b) => (b.promulgation || '').localeCompare(a.promulgation || ''));
  let next = null;
  for (const a of ustawy) {
    if (!(await env.CACHE.get(`sum:${PROMPT_VERSION}:${a.ELI}`))) { next = a.ELI; break; }
  }
  if (!next) return `wszystkie ustawy z ${PREGEN_DAYS} dni mają wyjaśnienie (${ustawy.length})`;

  const pending = [];
  const out = await generateSummary(env, next, (step, extra = '') => console.log(`[zp-pregen] ${next} ${step} ${extra}`), p => pending.push(p));
  await Promise.all(pending);
  if (out.error) return `${next}: ${out.error}`;
  await env.CACHE.put(`pregen:${day}`, String(done + 1), { expirationTtl: 60 * 60 * 48 });
  return `${next}: wyjaśnienie gotowe (${done + 1}/${PREGEN_DAILY} dziś)`;
}
