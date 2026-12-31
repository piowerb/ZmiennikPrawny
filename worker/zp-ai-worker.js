/**
 * Backend ZmiennikaPrawnego (Cloudflare Worker, plan Free).
 *
 * GET /summary?eli=DU/2026/1527   wyjaśnienie AI; z &cached=1 tylko gotowe z pamięci (404, gdy go nie ma)
 * GET /projects                   projekty ustaw w toku
 * GET /upcoming                   akty, które dopiero wejdą w życie
 * /push/*                         powiadomienia o nowych aktach i podsumowanie tygodnia
 *
 * Ustawienia w Cloudflare: AI = Workers AI, CACHE = KV, sekret VAPID_PRIVATE_JWK (klucz powiadomień),
 * sekret GITHUB_KEY (klucz z prawem „Actions: read and write” tylko do tego repozytorium; bez niego strona buduje się rzadziej)
 * i Cron Trigger co 15 minut. Plan Free pozwala na 50 zapytań w jednym wywołaniu – stąd limity niżej.
 */

// Główny i zapasowy
const MODELS = [
  { id: '@cf/google/gemma-4-26b-a4b-it', label: 'Gemma 4 26B', maxTokens: 4000, neurons: [9.1, 27.3] },
  { id: '@cf/zai-org/glm-4.7-flash', label: 'GLM-4.7 Flash', maxTokens: 4000, neurons: [5.5, 36.4] },
];
// Cloudflare wycofuje modele co kilka miesięcy. Gdy znikną oba powyższe, Worker sam bierze pierwszy pasujący z tej listy.
const SUCCESSORS = [/^@cf\/google\/gemma-\d+-(1[2-9]|[2-4]\d)b/, /^@cf\/openai\/gpt-oss-\d{3}b/, /^@cf\/qwen\/qwen[\d.]+-(2|3)\db/, /^@cf\/mistralai\/mistral-small/, /^@cf\/zai-org\/glm-.*flash/];
const NEXT_MODEL = 'model:next';
const PROMPT_VERSION = 'v6';
const OLD_VERSION = 'v5'; // wyjaśnienia sprzed kontroli kwot: pokazywane, dopóki nie powstaną nowe
const MAX_DAYS = 90;
// Przykład ze strony głównej: bez limitu wieku i nie wygasa
const PINNED = new Set(['DU/2026/1530']);
const MAX_CHARS = 60000;
const DAILY_LIMIT = 150;
// Darmowa pula to 10 000 neuronów. Po jej wyczerpaniu Cloudflare odmawiał przez całą dobę (25–26.12.2026), a nie tylko do północy,
// dlatego Worker sam liczy zużycie z ostatnich 24 godzin i zatrzymuje się wcześniej. Zadania w tle mają mniejszy przydział niż użytkownicy.
const POOL_USERS = 8500;
const POOL_BACKGROUND = 6000;
const POOL_KEY = 'ai:use';
const NEURONS_UNKNOWN = [35, 75]; // na 1000 tokenów wejścia i wyjścia, z zapasem dla modelu-następcy
const CLIENT_LIMIT = 20; // nowe wyjaśnienia na dobę z jednego adresu IP
const CACHE_TTL = 60 * 60 * 24 * 180; // 180 dni
const SEJM = 'https://api.sejm.gov.pl/eli/acts';
const APP_TEXT = 'https://app.zmiennikprawny.pl/tekst';
const APP_OLD = 'https://app.zmiennikprawny.pl/stare';
const WAIT_DAYS = 3;                 // tyle czekamy, aż aplikacja (budowana co 2 godziny) poda tekst nowego aktu i dotychczasowe brzmienie
// Strony aktów sprawdzają tę listę, zanim zapytają o wyjaśnienie
const FEATURES = ['cached-only', 'weekly', 'pregen', 'laws', 'verify'];

const ALLOWED_ORIGINS = [
  'https://app.zmiennikprawny.pl',
  'https://zmiennikprawny.pl',
  'http://localhost:5173',
];

const SYSTEM_PROMPT = `Jesteś asystentem aplikacji ZmiennikPrawny. Streszczasz polskie akty prawne prostym językiem dla osób bez wykształcenia prawniczego.
Zasady:
1. Korzystaj WYŁĄCZNIE z tekstu aktu podanego przez użytkownika (oraz z DOTYCHCZASOWEGO BRZMIENIA i WSKAZÓWEK pod nim, jeśli są). Nie dodawaj wiedzy spoza tekstu.
2. Nie podawaj, kiedy ten akt wchodzi w życie – aplikacja pokazuje to osobno. Jeśli jednak akt przesuwa termin z innej ustawy albo przedłuża jakieś rozwiązanie, napisz, co przesuwa i na kiedy.
3. Nie oceniaj aktu (także politycznie) i nie udzielaj porad.
4. Przy każdej zmianie podaj w nawiasie przepis, którego dotyczy, np. (art. 2) albo (§ 1). Oznaczenie przepisu przepisz dokładnie z tekstu tego aktu, łącznie z rodzajem jednostki (art., ust., pkt, lit., §) – nie zamieniaj „pkt” na „ust.” ani „art.” na „§”. W ustawie zmieniającej inną ustawę podawaj przepis tej ustawy zmieniającej, np. (art. 1 pkt 3). Jeśli nie masz pewności co do dokładnego numeru, podaj tylko artykuł albo paragraf, np. (art. 2).
5. Jeśli czegoś nie da się ustalić z tekstu, napisz "nie wynika z tekstu".
6. W polu "kogo" wymień grupy w mianowniku, jak w zwykłym zdaniu: wielką literą tylko pierwsze słowo i nazwy własne, np. "Pracodawcy, pracownicy i urzędy pracy", a nie "pracodawców, pracowników" ani "Pracodawcy, Pracownicy".
7. Nie zgaduj, jakiego podmiotu, rodzaju spółki czy instytucji dotyczy przepis, jeśli nie wynika to z tekstu ani ze WSKAZÓWEK podanych pod tekstem aktu. Lepiej napisać ogólnie (np. "w spółce") niż podać złą nazwę.
8. Warunki i wyjątki oddawaj dokładnie, tak jak w akcie: np. "chyba że umowa spółki przewiduje surowsze wymogi" to nie to samo co "chyba że umowa stanowi inaczej".
9. Jeśli akt ma przepisy przejściowe (np. co z umowami, zgodami albo sprawami sprzed wejścia w życie), uwzględnij je w zmianach albo w pytaniach.
10. W polu "pytania" podaj 3–5 pytań, które najczęściej zadałaby osoba, której akt dotyczy (np. czy mnie to dotyczy, co muszę zrobić, co zmienia się w praktyce, co grozi za niezastosowanie się), i odpowiedz na nie krótko, wyłącznie na podstawie tekstu, z przepisem w nawiasie na końcu odpowiedzi. Nie pytaj o daty. Jeśli odpowiedzi nie ma w tekście, pomiń to pytanie.
11. Kwoty przepisuj cyframi dokładnie tak, jak w tekście, razem z jednostką, np. "1 500 000 tys. zł". Nie przeliczaj ich na miliony, miliardy ani biliony.
12. Pisz poprawną polszczyzną: "nie później niż" (osobno), właściwe przypadki, nazwy grup takie jak w akcie (np. "nauczyciele początkujący").
13. Jeśli pod aktem jest DOTYCHCZASOWE BRZMIENIE zmienianych przepisów, porównaj je z aktem i napisz, co konkretnie się zmienia dla ludzi: co znika, co dochodzi, co rośnie i skąd dokąd. Nie pisz "uchylono niektóre przepisy", "zmieniono brzmienie art. 26" ani "zaktualizowano terminy", tylko np. "Znika ulga na internet (art. 1 pkt 1 lit. a)". Przepisy z dopiskiem (uchylane) przestaną obowiązywać. Numer w nawiasie zawsze bierz z tekstu aktu, nie z dotychczasowego brzmienia.
14. Zacznij od zmian najważniejszych dla zwykłych ludzi i firm: zakazów, kar, opłat, podatków, ulg i świadczeń. W polu "czego" nazwij je wprost, np. "Ustawa zakazuje reklamy piwa i wprowadza nocny zakaz sprzedaży alkoholu", a nie "Ustawa wprowadza zmiany w przepisach dotyczących…".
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
    if (url.pathname === '/projects') return handleProjects(env, ctx, cors);
    if (url.pathname === '/upcoming') return handleUpcoming(env, ctx, cors);
    if (url.pathname !== '/summary') return json({ error: 'not_found' }, 404, cors);

    const t0 = Date.now();
    const log = (step, extra = '') => console.log(`[zp-ai] ${step} +${Date.now() - t0}ms ${extra}`);
    const eli = (url.searchParams.get('eli') || '').trim();
    const m = eli.match(/^DU\/(20\d{2})\/(\d{1,5})$/);
    if (!m) return json({ error: 'bad_eli' }, 400, cors);

    const cached = await readSummary(env, eli);
    if (cached) return json({ ...cached, ...tidySummary(cached), cached: true }, 200, cors, 3600);
    // Dzięki temu wizyty robotów na stronach aktów nie zlecają nowych wyjaśnień
    if (url.searchParams.get('cached') === '1') return json({ error: 'not_cached' }, 404, cors);

    // Pod adresem workers.dev nie działa caches.default, na którym opiera się limit na osobę
    if (url.hostname.endsWith('.workers.dev')) return json({ error: 'not_cached' }, 404, cors);

    const out = await generateSummary(env, eli, log, p => ctx.waitUntil(p), { takeSlot: () => takeClientSlot(request) });
    if (out.error) return json({ error: out.error }, out.status, cors);
    return json({ ...out.result, cached: false }, 200, cors, 3600);
  },

  // Odświeżenie projektów zużywa prawie cały limit zapytań, więc reszta czeka wtedy do następnego przebiegu
  async scheduled(event, env, ctx) {
    ctx.waitUntil((async () => {
      let proj = 'błąd';
      try { proj = await refreshProjectsIfDue(env); console.log('[zp-proj] cron:', proj); }
      catch (e) { console.log('[zp-proj] cron BŁĄD', String(e)); }
      if (proj !== 'aktualne') return;
      try { console.log('[zp-upc] cron:', await refreshUpcomingIfDue(env)); }
      catch (e) { console.log('[zp-upc] cron BŁĄD', String(e)); }
      let push = '';
      try { push = await runPushCycle(env); console.log('[zp-push] cron:', push); }
      catch (e) { console.log('[zp-push] cron BŁĄD', String(e)); push = 'błąd'; }
      // Wysyłka powiadomień też zużywa limit zapytań
      if (/wysłano|błąd/.test(push)) return;
      try { console.log('[zp-budowa] cron:', await buildIfDue(env)); }
      catch (e) { console.log('[zp-budowa] cron BŁĄD', String(e)); }
      try {
        const check = await recheckIfDue(env);
        if (check) { console.log('[zp-check] cron:', check); return; }
      } catch (e) { console.log('[zp-check] cron BŁĄD', String(e)); }
      try { console.log('[zp-pregen] cron:', await pregenerateIfDue(env)); }
      catch (e) { console.log('[zp-pregen] cron BŁĄD', String(e)); }
    })());
  },
};

/** Adres IPv4 albo sieć /64 w IPv6, bo w jej ramach urządzenie samo zmienia adresy. */
function clientNet(ip) {
  if (!ip.includes(':')) return ip;
  const [head, tail] = ip.split('::');
  const left = head ? head.split(':') : [];
  const right = tail ? tail.split(':') : [];
  const zeros = tail === undefined ? 0 : 8 - left.length - right.length;
  return [...left, ...Array(Math.max(0, zeros)).fill('0'), ...right].slice(0, 4).map(g => g.replace(/^0+(?=.)/, '')).join(':');
}

const slots = new Map(); // łapie serię zapytań wysłanych naraz, zanim zapisze się licznik w pamięci podręcznej

/** Limit na osobę. Adres IP nie jest zapisywany: na dobę zostaje licznik pod skrótem adresu i daty. */
export async function takeClientSlot(request, cache = caches.default) {
  const ip = request.headers.get('CF-Connecting-IP');
  if (!ip) return true;
  const id = await shortHash(`${new Date().toISOString().slice(0, 10)}|${clientNet(ip)}`);
  const local = slots.get(id) || 0;
  if (slots.size > 5000) slots.clear();
  slots.set(id, local + 1);

  const key = `https://ai.zmiennikprawny.pl/limit/${id}`;
  let used = local;
  try {
    const hit = await cache.match(key);
    if (hit) used = Math.max(used, parseInt(await hit.text(), 10) || 0);
    if (used >= CLIENT_LIMIT) return false;
    slots.set(id, Math.max(slots.get(id) || 0, used + 1));
    await cache.put(key, new Response(String(used + 1), { headers: { 'Cache-Control': 'max-age=86400' } }));
  } catch { /* zostaje licznik w pamięci */ }
  return used < CLIENT_LIMIT;
}

// Przełącznik rozumowania działa w modelach z listy MODELS i w Gemmie; następcy z innych rodzin dostają zapytanie bez niego
const hasSwitch = model => !model.next || /\/gemma-/.test(model.id);
const thinkingOff = model => (hasSwitch(model) ? { chat_template_kwargs: { enable_thinking: false } } : {});
const thinkingOn = model => (hasSwitch(model) ? { chat_template_kwargs: { enable_thinking: true } } : {});

const activeModels = async env => {
  const next = await env.CACHE.get(NEXT_MODEL, 'json');
  return next ? [next] : [...MODELS];
};

/** Model wycofany (5028), nieznany (5007) albo dostępny już tylko w płatnym planie (5035). */
export const isGone = e => /\b(5007|5028|5035|410)\b|no such model|deprecated/i.test(String(e?.message || e));

/** „@cf/google/gemma-5-27b-it” → „Gemma 5 27B” */
const labelOf = id => id.split('/').pop().replace(/-(it|instruct|fp8|fast|a\d+b)(?=-|$)/g, '').replace(/-/g, ' ').replace(/\b(\d+)b\b/, '$1B').replace(/^gpt oss/, 'GPT-OSS').replace(/^\p{Ll}/u, c => c.toUpperCase());

/** Najnowszy pasujący model z listy Cloudflare; zapamiętany na pół roku. */
export async function successor(env, gone) {
  const all = (await env.AI.models({ per_page: 200 })).filter(m => {
    const until = m.properties?.find(p => p.property_id === 'planned_deprecation_date')?.value;
    return m.name && !gone.includes(m.name) && !/lora|guard|coder|vision/.test(m.name) && !(until && Date.parse(until) < Date.now() + 30 * 864e5);
  });
  const version = m => Number(m.name.split('/').pop().match(/\d+(\.\d+)?/)?.[0] || 0);
  for (const family of SUCCESSORS) {
    const [best] = all.filter(m => family.test(m.name)).sort((a, b) => version(b) - version(a));
    if (!best) continue;
    const next = { id: best.name, label: labelOf(best.name), maxTokens: 8000, next: true };
    await env.CACHE.put(NEXT_MODEL, JSON.stringify(next), { expirationTtl: CACHE_TTL });
    return next;
  }
  return null;
}

/** Gotowe wyjaśnienie z pamięci. Starsze z kwotami w milionach i większymi pomijamy, bo bywały pomylone o rząd wielkości. */
async function readSummary(env, eli) {
  const current = await env.CACHE.get(`sum:${PROMPT_VERSION}:${eli}`, 'json');
  if (current) return current;
  const old = await env.CACHE.get(`sum:${OLD_VERSION}:${eli}`, 'json');
  return old && !/milion|miliard|bilion|\bml[nd]\b/i.test(JSON.stringify(old)) ? old : null;
}

/**
 * Tekst aktu: { text, truncated } albo { error, status }. Najpierw z aplikacji (api/_nowela.js), bo odczyt PDF-ów w Cloudflare
 * gubi spacje: z „po dniu 31 grudnia” robi „podniu 31 grudnia”, a model czyta to jako „do dnia”. Został tylko jako zapas.
 */
async function actText(env, eli, log, takeSlot = async () => true, wait = false) {
  let text = '';
  try {
    const res = await fetch(`${APP_TEXT}/${eli}`, { signal: AbortSignal.timeout(30000) });
    if (res.ok) text = await res.text();
  } catch (e) { log('tekst z aplikacji BŁĄD', String(e && e.message || e)); }
  if (!text && wait) { log('tekstu nie ma jeszcze w aplikacji', eli); return { error: 'no_text', status: 404 }; }
  const pdfRes = text ? null : await fetch(`${SEJM}/${eli}/text.pdf`);
  if (pdfRes && !pdfRes.ok) return { error: 'no_text', status: 404 };
  // Dopiero tutaj, żeby akty bez opublikowanego jeszcze PDF-u nie zużywały limitu
  if (!(await takeSlot())) return { error: 'client_limit', status: 429 };
  if (pdfRes) {
    try {
      const blob = new Blob([await pdfRes.arrayBuffer()], { type: 'application/pdf' });
      const conv = await env.AI.toMarkdown({ name: 'akt.pdf', blob });
      const doc = Array.isArray(conv) ? conv[0] : conv;
      if (!doc || doc.format === 'error' || !doc.data) throw new Error(doc?.error || 'conversion');
      text = cleanText(doc.data);
    } catch (e) {
      log('pdf->text BŁĄD', String(e && e.message || e));
      return { error: 'no_text', status: 502 };
    }
  }
  log(pdfRes ? 'tekst z Cloudflare' : 'tekst z aplikacji', `${text.length} znaków`);
  if (text.length < 80) return { error: 'no_text', status: 404 };
  return { text: text.slice(0, MAX_CHARS), truncated: text.length > MAX_CHARS };
}

/** Stare brzmienie zmienianych przepisów z aplikacji (api/_dotychczas.js); pusty tekst, gdy akt niczego nie zmienia, a null, gdy aplikacja go nie podała. */
async function previousText(eli, log) {
  try {
    const res = await fetch(`${APP_OLD}/${eli}`, { signal: AbortSignal.timeout(60000) });
    if (!res.ok) { log('dotychczasowe brzmienie', `HTTP ${res.status}`); return null; }
    const old = (await res.text()).trim();
    log('dotychczasowe brzmienie', `${old.length} znaków`);
    return old && `\n\nDOTYCHCZASOWE BRZMIENIE przepisów, które ten akt zmienia albo uchyla (to nie jest treść aktu, tylko stan sprzed zmiany):\n${old}`;
  } catch (e) {
    log('dotychczasowe brzmienie BŁĄD', String(e && e.message || e));
    return null;
  }
}

// ── Zużycie darmowej puli AI ─────────────────────────────────────────────────

let unsaved = 0; // neurony zużyte od ostatniego zapisu

/** Dolicza koszt jednej odpowiedzi modelu; bez danych o tokenach szacuje go z długości tekstu. */
export function countNeurons(model, usage, inChars = 0, outChars = 0) {
  const [perIn, perOut] = model.neurons || NEURONS_UNKNOWN;
  const cost = (usage?.prompt_tokens ?? inChars / 3) / 1000 * perIn + (usage?.completion_tokens ?? outChars / 3) / 1000 * perOut;
  unsaved += cost;
  return cost;
}

/** Ile neuronów poszło przez ostatnie 24 godziny. Przy okazji zapisuje to, co doszło. */
export async function poolUsed(env, now = Date.now()) {
  const hour = Math.floor(now / 36e5), added = unsaved;
  unsaved = 0;
  const use = Object.fromEntries(Object.entries(await env.CACHE.get(POOL_KEY, 'json') || {}).filter(([h]) => Number(h) > hour - 24));
  if (added) {
    use[hour] = Math.round((use[hour] || 0) + added);
    await env.CACHE.put(POOL_KEY, JSON.stringify(use), { expirationTtl: 60 * 60 * 48 });
  }
  return Object.values(use).reduce((a, b) => a + b, 0);
}

/** Zwraca { result } albo { error, status }. `deep`: dokładna kontrola, na którą nikt nie czeka (przygotowanie z góry). */
async function generateSummary(env, eli, log, defer, { takeSlot = async () => true, deep = false } = {}) {
  const key = `sum:${PROMPT_VERSION}:${eli}`;
  const metaRes = await fetch(`${SEJM}/${eli}`, { cf: { cacheTtl: 3600 } });
  if (!metaRes.ok) return { error: 'not_found', status: 404 };
  const meta = await metaRes.json();
  log('meta', eli);
  const published = new Date(meta.promulgation || meta.announcementDate || 0);
  const ageDays = (Date.now() - published.getTime()) / 864e5;
  const upcoming = typeof meta.entryIntoForce === 'string' && meta.entryIntoForce >= warsawToday();
  if (!PINNED.has(eli) && !(ageDays <= MAX_DAYS) && !upcoming) return { error: 'too_old', status: 403 };

  const dayKey = `gen:${new Date().toISOString().slice(0, 10)}`;
  const used = parseInt((await env.CACHE.get(dayKey)) || '0', 10);
  if (used >= DAILY_LIMIT || await poolUsed(env) >= (deep ? POOL_BACKGROUND : POOL_USERS)) return { error: 'limit', status: 429 };

  // Bez dotychczasowego brzmienia model opisuje stare zasady jako nowość, więc przy świeżym akcie wolimy poczekać
  const wait = ageDays <= WAIT_DAYS;
  const old = await previousText(eli, log);
  if (old === null && wait) return { error: 'no_text', status: 404 };
  const act = await actText(env, eli, log, takeSlot, wait);
  if (act.error) return act;
  const { truncated } = act;
  const text = act.text + (old || '');   // kontrola porównuje wyjaśnienie z tym samym tekstem

  const messages = [
    { role: 'system', content: SYSTEM_PROMPT },
    { role: 'user', content: `Tytuł: ${meta.title}\n\nTEKST AKTU${truncated ? ' (początek – akt jest długi)' : ''}:\n${text}${codeHints(meta.title)}` },
  ];
  let parsed = null;
  let usedModel = null;
  let verified = null;
  let aiError = false;
  const queue = await activeModels(env);
  const gone = [];
  for (const model of queue) {
    try {
      const out = await env.AI.run(model.id, { messages, max_tokens: model.maxTokens, temperature: 0.2, ...thinkingOff(model) });
      let raw = out?.response ?? out?.choices?.[0]?.message?.content ?? '';
      if (typeof raw !== 'string') raw = JSON.stringify(raw);
      countNeurons(model, out?.usage, messages[0].content.length + messages[1].content.length, raw.length);
      parsed = checkSummary(parseSummary(raw), text);
      log(`model ${model.label}`, parsed ? 'OK' : `zła odpowiedź: ${raw.slice(0, 200)}`);
      if (!parsed) continue;
      usedModel = model;
      const check = await verify(env, await proofread(env, model, parsed, log), text, log, deep ? ['deep', 'quick'] : undefined, model);
      if (!check.summary) continue;
      parsed = readableAmounts(check.summary);
      verified = check.level;
      break;
    } catch (e) {
      log(`model ${model.label} BŁĄD`, String(e && e.message || e));
      aiError = true;
      // Darmowa pula Workers AI na dziś się skończyła: następny model też nie odpowie
      if (/4006|daily free allocation/.test(String(e))) {
        defer(poolUsed(env));
        return { error: 'limit', status: 429 };
      }
      if (isGone(e)) gone.push(model.id);
      if (gone.length === queue.length && gone.length < 4) {
        const next = await successor(env, gone);
        log('nowy model', next?.id || 'brak');
        if (next) queue.push(next);
      }
    }
  }
  defer(poolUsed(env));
  if (!verified) return { error: aiError ? 'ai_unavailable' : 'bad_output', status: aiError ? 503 : 502 };

  const result = {
    eli,
    ...parsed,
    model: `${usedModel.label} (Cloudflare Workers AI)`,
    generated: new Date().toISOString(),
    truncated,
    verified,
  };
  defer(Promise.all([
    env.CACHE.put(key, JSON.stringify(result), PINNED.has(eli) ? {} : { expirationTtl: CACHE_TTL }),
    env.CACHE.put(dayKey, String(used + 1), { expirationTtl: 60 * 60 * 48 }),
    verified === 'quick' && queueForCheck(env, eli),
  ]));
  return { result };
}

// Nowelizacja mówi tylko „w art. 300⁹⁵ § 2…”, więc bez tych wskazówek model zgaduje np. rodzaj spółki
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

// ── Kontrola wyjaśnienia ─────────────────────────────────────────────────────

const AMOUNT = /(\d{1,3}(?:\s\d{3})+|\d+)(?:,(\d+))?(?:\s*(tys\.?|tysi\p{L}+|mln|milion\p{L}*|mld|miliard\p{L}*|bln|bilion\p{L}*))?(\s*(?:zł|euro|EUR)(?!\p{L}))?/giu;
const SCALE = [{ re: /^tys/i, by: 1e3 }, { re: /^(mln|milion)/i, by: 1e6 }, { re: /^(mld|miliard)/i, by: 1e9 }, { re: /^(bln|bilion)/i, by: 1e12 }];
const amountValue = (int, frac, unit) =>
  Math.round(Number(`${int.replace(/\s/g, '')}.${frac || 0}`) * (SCALE.find(x => x.re.test(unit || ''))?.by ?? 1) * 100);
const provisions = s => [...s.matchAll(/(art\.|§)\s*(\d+\p{L}{0,4})/giu)].map(m => `${m[1].toLowerCase()}${m[2].toLowerCase()}`);

/**
 * Usuwa zmiany i odpowiedzi z kwotą albo przepisem, których nie ma w tekście aktu, i pytania o wejście w życie
 * (daty aplikacja bierze z ISAP). Bez poprawnego opisu „czego dotyczy” całość jest odrzucana.
 */
export function checkSummary(o, source) {
  if (!o) return null;
  const known = new Set([...source.matchAll(AMOUNT)].map(m => amountValue(m[1], m[2], m[3])));
  const cited = new Set(provisions(source));
  const ok = s => [...s.matchAll(AMOUNT)].every(m => !(m[3] || m[4]) || known.has(amountValue(m[1], m[2], m[3])))
    && provisions(s).every(p => cited.has(p));
  if (!ok(o.czego)) return null;
  return {
    ...o,
    kogo: ok(o.kogo) ? o.kogo : '',
    zmiany: o.zmiany.filter(ok),
    pytania: o.pytania.filter(p => ok(`${p.q} ${p.a}`) && !/w życie/i.test(p.q)),
  };
}

const PROOF_PROMPT = `Jesteś korektorem języka polskiego. Dostaniesz obiekt JSON ze streszczeniem aktu prawnego.
Popraw wyłącznie błędy językowe: pisownię, odmianę, przypadki i interpunkcję, np. "niepóźniej niż" → "nie później niż", "nauczyciele początkowi" → "nauczyciele początkujący", "ustawa o środkach ochronie roślin" → "ustawa o środkach ochrony roślin". W polu "kogo" użyj mianownika.
Nie zmieniaj sensu, liczb, kwot, dat, nazw własnych ani oznaczeń przepisów. Nie dodawaj i nie usuwaj elementów. Zdania bez błędów przepisz bez zmian.
Odpowiedz WYŁĄCZNIE tym samym obiektem JSON.`;

const digits = s => (s.match(/\d+/g) || []).join(' ');
const sameFacts = (a, b) => typeof b === 'string' && b && digits(a) === digits(b) && Math.abs(b.length - a.length) <= Math.max(12, a.length * 0.2);

/** Drugie czytanie. Poprawkę przyjmujemy tylko wtedy, gdy liczby zostały te same, a zdanie ma podobną długość. */
export async function proofread(env, model, o, log) {
  try {
    const messages = [{ role: 'system', content: PROOF_PROMPT }, { role: 'user', content: JSON.stringify(o) }];
    const out = await env.AI.run(model.id, { messages, max_tokens: model.next ? model.maxTokens : 2500, temperature: 0, ...thinkingOff(model) });
    let raw = out?.response ?? out?.choices?.[0]?.message?.content ?? '';
    if (typeof raw !== 'string') raw = JSON.stringify(raw);
    countNeurons(model, out?.usage, PROOF_PROMPT.length + messages[1].content.length, raw.length);
    const fixed = parseSummary(raw);
    if (!fixed || fixed.zmiany.length !== o.zmiany.length || fixed.pytania.length !== o.pytania.length) return o;
    const pick = (a, b) => (sameFacts(a, b) ? b : a);
    log('korekta', 'OK');
    return tidySummary({
      czego: pick(o.czego, fixed.czego),
      kogo: pick(o.kogo, fixed.kogo),
      zmiany: o.zmiany.map((z, i) => pick(z, fixed.zmiany[i])),
      pytania: o.pytania.map((p, i) => ({ q: pick(p.q, fixed.pytania[i].q), a: pick(p.a, fixed.pytania[i].a) })),
    });
  } catch (e) {
    log('korekta BŁĄD', String(e && e.message || e));
    return o;
  }
}

const VERIFY_PROMPT = `Jesteś kontrolerem jakości. Dostaniesz TEKST AKTU prawnego (czasem też DOTYCHCZASOWE BRZMIENIE zmienianych przepisów, czyli stan sprzed zmiany) i ponumerowane ZDANIA, które mają go wyjaśniać zwykłym językiem. Sprawdź każde zdanie osobno, porównując je z tekstem aktu.
Zdanie jest błędne (ok: false), gdy:
- odwraca sens przepisu albo warunku (np. „jeśli nie zachodzi” zamiast „jeśli zachodzi”, „do 31 grudnia” zamiast „po 31 grudnia”, „musi przekraczać” zamiast „nie może przekraczać”),
- pomija zakres, warunek albo wyjątek tak, że czytelnik zrozumie przepis szerzej lub inaczej, niż mówi akt,
- przypisuje liczbie, kwocie albo terminowi inne znaczenie niż w akcie (np. kwota bazowa podana jako maksymalne wynagrodzenie),
- mówi o czymś, czego nie ma w tekście aktu ani w dotychczasowym brzmieniu, albo jest niezrozumiałe,
- podaje jako nowe to, co było już w dotychczasowym brzmieniu.
Zwykłe uproszczenie, skrót i inna kolejność słów nie są błędem. Numerów przepisów w nawiasach nie oceniaj.
Najpierw przepisz z aktu krótki fragment, którego dotyczy zdanie, potem porównaj słowa, od których zależy sens: „nie”, „jeżeli”, „do”, „od”, „po”, „przed”, „co najmniej”, „najwyżej”, „nie przekracza”, „z wyjątkiem”, daty i liczby. Napisz, jakie stoją w akcie, a jakie w zdaniu. Dopiero na końcu oceń. Przy błędnym zdaniu napisz poprawkę: jedno albo dwa proste zdania zgodne z tekstem aktu, z tym samym przepisem w nawiasie na końcu.
Odpowiedz WYŁĄCZNIE poprawnym obiektem JSON:
{"zdania":[{"n":1,"fragment":"do 25 słów z aktu","porownanie":"akt: …, zdanie: …","ok":true},{"n":2,"fragment":"do 25 słów z aktu","porownanie":"akt: …, zdanie: …","ok":false,"poprawka":"poprawione zdanie (art. 1)"}]}`;

// W próbie na zdaniach ze znanymi błędami GLM przepuszczał odwrócony sens, a Gemma z rozumowaniem wyłapała wszystkie sześć.
// Rozumowanie trwa jednak 2–3 minuty, więc gdy ktoś czeka na wyjaśnienie, najpierw jest szybka kontrola, a dokładna robi się potem w tle.
// Szybka tylko usuwa podejrzane zdania: w próbie jej własna poprawka odwróciła sens dobrego zdania.
// Dokładna dostaje po 3 zdania: przy 8–9 naraz samo rozumowanie zużywało całą odpowiedź i wynik był pusty (5 z 7 prób).
const CHECKS = {
  deep: { thinking: true, maxTokens: 8000, timeout: 280000, batch: 3 },
  quick: { thinking: false, maxTokens: 5000, timeout: 60000, batch: 100 },
};

/**
 * Porównanie gotowego wyjaśnienia z tekstem aktu, zdanie po zdaniu.
 * Błędne zdanie zastępuje poprawka, a gdy jej nie ma albo powołuje się na coś spoza aktu, zdanie znika.
 * Zwraca { summary, level }; bez udanej kontroli rzuca błąd, więc wyjaśnienie nie jest pokazywane.
 */
export async function verify(env, o, source, log, levels = ['quick', 'quick'], model = MODELS[0]) {
  const claims = [o.czego, ...o.zmiany, ...o.pytania.map(p => `${p.q} ${p.a}`)];
  let reason = 'zła odpowiedź';
  for (const level of levels) {
    const { thinking, maxTokens, timeout, batch } = CHECKS[level];
    const name = `kontrola ${thinking ? 'dokładna' : 'szybka'}`;
    if (thinking && !await startDeep(env)) { reason = 'dokładna kontrola dziś zawodzi'; log(name, 'pominięta, dziś zawodzi'); continue; }
    const check = async part => {
      const messages = [
        { role: 'system', content: VERIFY_PROMPT },
        { role: 'user', content: `TEKST AKTU:\n${source}\n\nZDANIA:\n${part.map((c, i) => `${i + 1}. ${c}`).join('\n')}` },
      ];
      const ask = async () => {
        const max_tokens = Math.max(maxTokens, model.maxTokens);
        const first = await askStreaming(env, model, { messages, max_tokens, temperature: 0, ...(thinking ? thinkingOn(model) : thinkingOff(model)) });
        if (first.text || !first.thoughts) return first.text;
        // Rozumowanie zużyło całą odpowiedź i zabrakło miejsca na wynik: model kończy na podstawie swoich notatek
        log(`${name}: same notatki`, `${first.end}, ${first.thoughts.length} znaków`);
        const notes = [...messages, { role: 'assistant', content: `Moje notatki z porównania:\n${first.thoughts.slice(-20000)}` }, { role: 'user', content: 'Na podstawie notatek i tekstu aktu podaj teraz sam wynik: obiekt JSON w ustalonym formacie.' }];
        return (await askStreaming(env, model, { messages: notes, max_tokens: 3000, temperature: 0, ...thinkingOff(model) })).text;
      };
      let timer;
      try {
        const raw = await Promise.race([ask(), new Promise((_, no) => { timer = setTimeout(() => no(new Error('za długo')), timeout); })]);
        const verdicts = parseVerdicts(raw, part.length);
        if (!verdicts) throw new Error(`zła odpowiedź: ${raw.slice(0, 200) || 'pusta'}`);
        return verdicts;
      } finally {
        clearTimeout(timer);
      }
    };
    try {
      const parts = Array.from({ length: Math.ceil(claims.length / batch) }, (_, i) => claims.slice(i * batch, (i + 1) * batch));
      const verdicts = (await Promise.all(parts.map(check))).flat();
      if (thinking) await env.CACHE.delete(deepKey());
      log(name, `błędne zdania: ${verdicts.filter(v => !v.ok).length} z ${claims.length}`);
      return { summary: applyVerdicts(o, verdicts, source, level === 'deep'), level };
    } catch (e) {
      reason = String(e && e.message || e);
      log(`${name} BŁĄD`, reason);
    }
  }
  throw new Error(`kontrola nieudana: ${reason}`);
}

/**
 * Odpowiedź modelu odebrana strumieniem, bo zwykłe zapytanie Cloudflare przerywa po kilku minutach (błąd 3046).
 * Całość czytamy naraz i wyłuskujemy treść wyrażeniem: osobne przetwarzanie każdego fragmentu przekracza limit procesora w planie Free.
 */
async function askStreaming(env, model, options) {
  const raw = await new Response(await env.AI.run(model.id, { ...options, stream: true })).text();
  const read = names => JSON.parse(`"${[...raw.matchAll(new RegExp(`"(?:${names})":\\s*"((?:[^"\\\\]|\\\\.)*)"`, 'g'))].map(m => m[1]).join('')}"`);
  const tokens = name => Number([...raw.matchAll(new RegExp(`"${name}":\\s*(\\d+)`, 'g'))].pop()?.[1]) || undefined;
  countNeurons(model, { prompt_tokens: tokens('prompt_tokens'), completion_tokens: tokens('completion_tokens') ?? options.max_tokens }, options.messages[0].content.length + options.messages[1].content.length);
  const text = read('response|content');
  return { text, thoughts: text ? '' : read('reasoning_content|reasoning'), end: raw.match(/"finish_reason":\s*"(\w+)"/)?.[1] || 'bez powodu' };
}

// Nieudana dokładna kontrola kosztuje do 900 neuronów. Po dwóch porażkach z rzędu odpoczywa do następnej doby,
// żeby nie zjadała puli przeznaczonej na wyjaśnienia nowych ustaw. Próba liczy się z góry, a udana zeruje licznik.
const DEEP_TRIES = 2;
const deepKey = (now = Date.now()) => `deep:${new Date(now).toISOString().slice(0, 10)}`;
const deepRests = async (env, now) => Number(await env.CACHE.get(deepKey(now)) || 0) >= DEEP_TRIES;
async function startDeep(env) {
  if (await deepRests(env)) return false;
  await env.CACHE.put(deepKey(), String(Number(await env.CACHE.get(deepKey()) || 0) + 1), { expirationTtl: 60 * 60 * 48 });
  return true;
}

const CHECK_DAILY = 4; // razem z wyjaśnieniami z góry mieści się w darmowych 10 000 neuronów na dobę
const checkKey = eli => `check:${eli}`; // osobny wpis na akt, żeby dwa wyjaśnienia tworzone naraz się nie nadpisały
const queueForCheck = (env, eli) => env.CACHE.put(checkKey(eli), '0', { expirationTtl: 60 * 60 * 24 * 30 });

/** Dokładna kontrola jednego wyjaśnienia, które ktoś dostał po szybkiej. Zwraca null, gdy nie ma nic do zrobienia. */
export async function recheckIfDue(env, now = Date.now()) {
  const { keys } = await env.CACHE.list({ prefix: 'check:', limit: 1 });
  if (!keys.length) return null;
  const eli = keys[0].name.slice('check:'.length);
  const countKey = `verify:${new Date(now).toISOString().slice(0, 10)}`;
  const done = parseInt((await env.CACHE.get(countKey)) || '0', 10);
  if (done >= CHECK_DAILY || await deepRests(env, now) || await poolUsed(env, now) >= POOL_BACKGROUND) return null;

  const log = (step, extra = '') => console.log(`[zp-check] ${eli} ${step} ${extra}`);
  const key = `sum:${PROMPT_VERSION}:${eli}`;
  const stored = await env.CACHE.get(key, 'json');
  if (!stored || stored.verified !== 'quick') {
    await env.CACHE.delete(checkKey(eli));
    return `${eli}: już sprawdzone`;
  }
  await env.CACHE.put(countKey, String(done + 1), { expirationTtl: 60 * 60 * 48 });
  const act = await actText(env, eli, log);
  let check = null;
  if (!act.error) {
    try { check = await verify(env, stored, act.text + (await previousText(eli, log) || ''), log, ['deep'], (await activeModels(env))[0]); } catch { /* spróbujemy jeszcze raz */ }
    await poolUsed(env, now);
  }
  if (!check) {
    // Po trzech nieudanych próbach ustępuje miejsca następnym
    const tries = 1 + parseInt((await env.CACHE.get(checkKey(eli))) || '0', 10);
    if (tries < 3) await env.CACHE.put(checkKey(eli), String(tries), { expirationTtl: 60 * 60 * 24 * 30 });
    else await env.CACHE.delete(checkKey(eli));
    return `${eli}: bez wyniku (próba ${tries})`;
  }
  if (check.summary) {
    const result = { ...stored, ...readableAmounts(check.summary), verified: 'deep', generated: new Date(now).toISOString() };
    await env.CACHE.put(key, JSON.stringify(result), PINNED.has(eli) ? {} : { expirationTtl: CACHE_TTL });
  } else {
    await env.CACHE.delete(key); // opis całego aktu był błędny i nie dało się go poprawić
  }
  await env.CACHE.delete(checkKey(eli));
  return `${eli}: sprawdzone (${done + 1}/${CHECK_DAILY} dziś)`;
}

/** Oceny po kolei dla każdego zdania; null, gdy którejś brakuje. */
export function parseVerdicts(raw, count) {
  const s = String(raw).replace(/<think>[\s\S]*?<\/think>/gi, '');
  const from = s.search(/\{\s*"zdania"/);
  let list;
  try { list = JSON.parse(s.slice(from, s.lastIndexOf('}') + 1)).zdania; } catch { return null; }
  if (!Array.isArray(list)) return null;
  const by = new Map(list.map(v => [Number(v?.n), v]));
  const out = Array.from({ length: count }, (_, i) => by.get(i + 1));
  return out.every(v => typeof v?.ok === 'boolean') ? out : null;
}

/** `rewrite`: błędne zdanie zastępuje poprawka; bez tego zdanie znika, a opis całego aktu zostaje do dokładnej kontroli. */
export function applyVerdicts(o, verdicts, source, rewrite = true) {
  const provision = /\((?=[^()]*(?:art\.|§))[^()]*\)/;
  const fix = (text, v, max) => {
    if (v.ok) return text;
    if (!rewrite) return '';
    const fixed = typeof v.poprawka === 'string' ? v.poprawka.trim() : '';
    if (!fixed || fixed.length > max) return '';
    const from = text.match(provision);
    return from && !provision.test(fixed) ? `${fixed.replace(/\.$/, '')} ${from[0]}` : fixed;
  };
  const [first, ...rest] = verdicts;
  const czego = rewrite ? fix(o.czego, first, 600) : o.czego;
  if (!czego) return null;
  const zmiany = o.zmiany.map((z, i) => fix(z, rest[i], 300)).filter(Boolean);
  const pytania = o.pytania.map((p, i) => {
    const v = rest[o.zmiany.length + i];
    let a = fix(p.a, v, 500);
    if (!v.ok && a.startsWith(p.q)) a = a.slice(p.q.length).trim();   // model przepisał też pytanie
    return { q: p.q, a };
  }).filter(p => p.a);
  if (!zmiany.length && !pytania.length) return null;
  return checkSummary(tidySummary({ ...o, czego, zmiany, pytania }), source);
}

/** „1 500 000 tys. zł” → „1,5 mld zł”. Liczy kod, nie model; kwoty, których nie da się skrócić dokładnie, zostają. */
export function readableAmounts(o) {
  const short = s => s.replace(AMOUNT, (all, int, frac, unit, money) => {
    const v = amountValue(int, frac, unit) / 100;
    if (!money || v < 1e6) return all;
    const [scale, name] = v >= 1e9 ? [1e9, 'mld'] : [1e6, 'mln'];
    return Number.isInteger(v / (scale / 1e3)) ? `${String(v / scale).replace('.', ',')} ${name}${money.replace(/^\s*/, ' ')}` : all;
  });
  return { ...o, czego: short(o.czego), kogo: short(o.kogo), zmiany: o.zmiany.map(short), pytania: o.pytania.map(p => ({ q: short(p.q), a: short(p.a) })) };
}

const fixTypos = s => (typeof s === 'string'
  ? s.replace(/niepóźniej/g, 'nie później').replace(/niewcześniej/g, 'nie wcześniej').replace(/środkach ochronie roślin/g, 'środkach ochrony roślin').replace(/nauczyciel(e|i) początkow(i|ych)/g, (_, a, b) => `nauczyciel${a} początkując${b === 'i' ? 'y' : 'ych'}`)
  : s);
const cap = s => (typeof s === 'string' && s ? s.charAt(0).toLocaleUpperCase('pl-PL') + s.slice(1) : s);
const asQuestion = s => (s && !/[?？]$/.test(s) ? `${s}?` : s);
export function tidySummary(o) {
  return {
    czego: cap(fixTypos(o.czego)),
    kogo: cap(fixTypos(o.kogo)),
    zmiany: Array.isArray(o.zmiany) ? o.zmiany.map(z => cap(fixTypos(z))) : o.zmiany,
    pytania: Array.isArray(o.pytania)
      ? o.pytania.filter(p => p?.q && p?.a && !/nie wynika z tekstu/i.test(p.a)).map(p => ({ q: asQuestion(cap(fixTypos(p.q))), a: cap(fixTypos(p.a)) }))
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

// ── Projekty ustaw ───────────────────────────────────────────────────────────
// Przez pierwsze PROJ_WINDOW_DAYS nowej kadencji lista obejmuje też ustawy uchwalone w poprzedniej,
// a jeszcze nieopublikowane. Niedokończone projekty wygasają (zasada dyskontynuacji).

const SEJM_API = 'https://api.sejm.gov.pl/sejm';
const PROJ_KEY = 'projects:v2';
const PROJ_SHAPE = 2;                // po zmianie zapisywanych pól zwiększ: projekty pobiorą się od nowa partiami, a do tego czasu widać stare
const PROJ_TERM_FALLBACK = 10;       // gdy API nie poda kadencji
const PROJ_WINDOW_DAYS = 120;
const PROJ_DETAILS_PER_RUN = 40;     // 1 + 2 + 40 = 43 < 50
const PROJ_REFRESH_MS = 60 * 60 * 1000;
const PROJ_REFILL_MS = 60 * 1000;    // gdy brakuje jeszcze szczegółów
// Podpis Prezydenta, weto, TK i Senat nie zmieniają pola changeDate w API Sejmu, więc te etapy sprawdzamy ponownie
const PROJ_RECHECK_MS = { president: 55 * 60 * 1000, signed: 6 * 3600 * 1000, senate: 6 * 3600 * 1000, tribunal: 12 * 3600 * 1000, veto: 24 * 3600 * 1000 };
let projRebuilding = false;

export async function handleProjects(env, ctx, cors) {
  const stored = await env.CACHE.get(PROJ_KEY, 'json');
  const now = Date.now();

  if (stored && now < stored.nextRefresh) return json(publicView(stored), 200, cors, 600);

  if (stored) {
    if (!projRebuilding) ctx.waitUntil(rebuildProjects(env, stored).catch(e => console.log('[zp-proj] BŁĄD', String(e))));
    return json(publicView(stored), 200, cors, 300);
  }

  try {
    const fresh = await rebuildProjects(env, null);
    return json(publicView(fresh), 200, cors, 300);
  } catch (e) {
    console.log('[zp-proj] BŁĄD', String(e));
    return json({ error: 'projects_unavailable' }, 503, cors);
  }
}

export async function refreshProjectsIfDue(env) {
  const stored = await env.CACHE.get(PROJ_KEY, 'json');
  if (stored && Date.now() < stored.nextRefresh) return 'aktualne';
  await rebuildProjects(env, stored);
  return 'odświeżone';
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
    const stale = cands.filter(c => prevItems[c.key]?.changeDate !== c.changeDate || prevItems[c.key].v !== PROJ_SHAPE);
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
      if (p) items[f.c.key] = { ...p, v: PROJ_SHAPE, checked: Date.now() }; else delete items[f.c.key];
    }

    const staleKeys = new Set(stale.map(c => c.key));
    const missing = stale.length - fetched.filter(f => f && staleKeys.has(f.c.key)).length;
    const blob = {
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

/** Projekty niezakończone albo uchwalone, ale nieopublikowane; onlyPassed dotyczy poprzedniej kadencji. */
export function pickCandidates(list, now, term = PROJ_TERM_FALLBACK, onlyPassed = false) {
  const minDate = now - PROJ_WINDOW_DAYS * 864e5;
  return (Array.isArray(list) ? list : [])
    .filter(p => p && p.number && p.changeDate && new Date(p.changeDate).getTime() >= minDate)
    .filter(p => (!onlyPassed && !p.passed && !p.closureDate) || (p.passed && !p.ELI))
    .map(p => ({ key: `${term}/${p.number}`, term, number: String(p.number), changeDate: p.changeDate }));
}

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
  if (!d || !d.number || d.ELI) return null; // opublikowany
  if (d.closureDate && !d.passed) return null; // odrzucony albo wycofany
  const stages = (d.stages || [])
    .filter(s => s.stageType !== 'End' && s.stageName)
    .map(s => ({
      name: String(s.stageName).trim(),
      date: s.date || null,
      decision: s.decision || s.position ? String(s.decision || s.position).trim() : null, // position: czy Senat wniósł poprawki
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

const PHASE_ORDER = { signed: 0, president: 1, senate: 2, sejm: 3, veto: 4, tribunal: 5 };

function publicView(blob) {
  const projects = Object.values(blob.items || {}).map(({ checked, v, ...p }) => p).sort((a, b) =>
    (PHASE_ORDER[a.phase] - PHASE_ORDER[b.phase]) ||
    String(b.lastDate || '').localeCompare(String(a.lastDate || '')) ||
    ((b.term || 0) - (a.term || 0)) ||
    (+b.number - +a.number));
  return { updated: blob.updated, terms: blob.terms || [], count: projects.length, projects };
}

// ── Akty, które dopiero wejdą w życie ────────────────────────────────────────
// Aplikacja sama pobiera akty z ostatnich 30 dni; tu są też ogłoszone dawno, z długim vacatio legis.
// Lista powstaje po jednej stronie na przebieg, żeby zmieścić się w limicie czasu procesora planu Free.

const UPC_KEY = 'upcoming:v1';
const UPC_BUILD_KEY = 'upcoming:build'; // lista w trakcie składania
const UPC_LOOKBACK_DAYS = 400;
const UPC_PAGE = 500;
const UPC_MAX_PAGES = 8;
const UPC_REFRESH_MS = 3 * 60 * 60 * 1000;
const UPC_STEP_GAP_MS = 2 * 60 * 1000; // przy odwiedzinach
const UPC_BUILD_MAX_MS = 6 * 60 * 60 * 1000;

export function warsawToday(now = new Date()) {
  return now.toLocaleDateString('sv-SE', { timeZone: 'Europe/Warsaw' });
}

export async function handleUpcoming(env, ctx, cors) {
  const stored = await env.CACHE.get(UPC_KEY, 'json');
  const fresh = stored && Date.now() < stored.nextRefresh;
  if (!fresh) ctx.waitUntil(stepUpcoming(env, UPC_STEP_GAP_MS).catch(e => console.log('[zp-upc] BŁĄD', String(e))));
  if (stored) return json(upcomingView(stored), 200, cors, fresh ? 1800 : 600);
  return json({ error: 'upcoming_building' }, 503, cors);
}

export async function refreshUpcomingIfDue(env, fetchFn = fetch) {
  const stored = await env.CACHE.get(UPC_KEY, 'json');
  if (stored && Date.now() < stored.nextRefresh) return 'aktualne';
  const done = await stepUpcoming(env, 0, fetchFn);
  return done ? 'odświeżone' : 'w toku';
}

/** Dokłada jedną stronę aktów. Do końca składania aplikacja dostaje poprzednią listę. */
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
    // Dwa przebiegi mogły pobrać tę samą stronę
    const acts = [...new Map(b.acts.map(a => [a.ELI, a])).values()];
    const blob = { updated: new Date().toISOString(), nextRefresh: now + UPC_REFRESH_MS, acts };
    await env.CACHE.put(UPC_KEY, JSON.stringify(blob));
    await env.CACHE.delete(UPC_BUILD_KEY);
    console.log(`[zp-upc] gotowe: przejrzano ${b.seen}, nadchodzące ${acts.length}, stron ${b.page}`);
    return blob;
  }
  await env.CACHE.put(UPC_BUILD_KEY, JSON.stringify(b), { expirationTtl: 24 * 3600 });
  console.log(`[zp-upc] strona ${b.page}: przejrzano ${b.seen}, nadchodzące ${b.acts.length}`);
  return null;
}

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
      ...(a.comments ? { comments: a.comments } : {}),
      releasedBy: a.releasedBy,
      keywords: Array.isArray(a.keywords) ? a.keywords.slice(0, 8) : undefined,
    }));
}

export function upcomingView(blob, today = warsawToday()) {
  const acts = (blob.acts || [])
    .filter(a => a.entryIntoForce >= today)
    .sort((a, b) => a.entryIntoForce.localeCompare(b.entryIntoForce) || b.year - a.year || b.pos - a.pos);
  return { updated: blob.updated, count: acts.length, acts };
}

// ── Powiadomienia push ───────────────────────────────────────────────────────
// Zapisywany jest tylko adres subskrypcji i lista tematów, bez kont i adresów IP; wypisanie usuwa wpis.
// Wysyłany jest pusty sygnał, więc nie trzeba szyfrować treści: service worker sam pyta /push/new, co pokazać.

const PUSH_SUB = 'push:sub:';
const PUSH_SEEN = 'push:seen';
const PUSH_BATCH = 'push:batch';
const PUSH_QUEUE = 'push:queue';
const PUSH_WEEKLY = 'push:weekly';
const PUSH_WEEKLY_LAST = 'push:weekly:last'; // poniedziałek ostatniej wysyłki
const WEEKLY_HOUR = 8;
const PUSH_SENDS_PER_RUN = 45;
const PUSH_RETRIES = 3;
const PUSH_MAX_TOPICS = 20;
const PUSH_DAILY_WRITES = 150; // dzienny limit zapisów KV w planie Free jest wspólny
const PUSH_SUBJECT = 'https://zmiennikprawny.pl';
// Tylko usługi push przeglądarek, żeby nikt nie kazał Workerowi wysyłać zapytań pod dowolny adres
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
    if (weekly && sub?.metadata?.w && (!batch || weekly.id > batch.id)) return json(weeklyView(weekly, topics), 200, cors);
    const matched = (batch?.acts || [])
      .map(a => ({ eli: a.eli, title: a.title, topic: topics.find(t => fits(a, t)) }))
      .filter(a => a.topic)
      .map(a => ({ ...a, topic: topicName(a.topic) }));
    return json({ total: matched.length, acts: matched.slice(0, 5) }, 200, cors);
  }

  if (request.method !== 'POST') return json({ error: 'method' }, 405, cors);
  let body;
  try { body = await request.json(); } catch { return json({ error: 'bad_json' }, 400, cors); }
  const endpoint = validEndpoint(body?.endpoint);
  if (!endpoint) return json({ error: 'bad_endpoint' }, 400, cors);
  const id = await shortHash(endpoint);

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

export async function runPushCycle(env, now = Date.now()) {
  if (!env.VAPID_PRIVATE_JWK) return 'push wyłączone';

  const queue = await env.CACHE.get(PUSH_QUEUE, 'json');
  if (queue?.items?.length) return sendFromQueue(env, queue.items);

  const weekly = await startWeeklyIfDue(env, now);
  if (weekly) return weekly;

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
  // Pierwsze uruchomienie: bez powiadomień o starych aktach
  if (!seen) return `start: zapamiętano ${fresh.length} aktów`;

  const acts = fresh.map(a => ({
    eli: a.ELI,
    title: a.title,
    hay: actHaystack(a),
    z: changedLaws(a),
  }));

  const recipients = [];
  let cursor;
  do {
    const page = await env.CACHE.list({ prefix: PUSH_SUB, cursor });
    for (const k of page.keys) {
      const t = k.metadata?.t || [];
      if (k.metadata?.e && acts.some(a => t.some(x => fits(a, x)))) recipients.push({ id: k.name.slice(PUSH_SUB.length), e: k.metadata.e });
    }
    cursor = page.list_complete ? null : page.cursor;
  } while (cursor);

  await env.CACHE.put(PUSH_BATCH, JSON.stringify({ id: now, acts }), { expirationTtl: 60 * 60 * 24 * 7 });
  if (!recipients.length) return `${acts.length} nowych aktów, brak pasujących subskrypcji`;
  return sendFromQueue(env, recipients, `${acts.length} nowych aktów: `);
}

const isTemporary = status => status === 408 || status === 425 || status === 429 || status >= 500;

/**
 * Chwilowe błędy wracają na koniec kolejki. Dopóki nie jest pusta, nowa paczka aktów nie powstaje,
 * więc ponowione powiadomienie pokazuje te same akty.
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

// ISAP odwraca szyk („lotnicze prawo”), aplikacja go poprawia (src/app/lib/keywords.ts) – dopasowujemy obie formy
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

// Obserwowana ustawa ma w temacie swój numer: „kodeks karny (ustawa 1997/553)” (src/shared/ustawy.js).
// Pasuje do niej każdy akt, który ją zmienia według Sejmu, także gdy nie ma jej w tytule.
const LAW_TOPIC = / \(ustawa (\d{4}\/\d{1,5})\)$/;
const topicName = t => t.replace(LAW_TOPIC, '');
const changedLaws = a => (a.references?.['Akty zmienione'] || []).map(r => String(r?.id || '').replace(/^DU\//, ''));
export function fits(act, topic) {
  const law = topic.match(LAW_TOPIC)?.[1];
  return law ? (act.z || []).includes(law) : act.hay.includes(topic);
}

export function cleanTopics(list) {
  if (!Array.isArray(list)) return [];
  const out = [];
  for (const t of list) {
    if (typeof t !== 'string') continue;
    const v = t.trim().toLowerCase().slice(0, 80);
    if (v.length >= 2 && !out.includes(v)) out.push(v);
    if (out.length >= PUSH_MAX_TOPICS) break;
  }
  return out;
}

// Metadane klucza KV mogą mieć najwyżej 1024 bajty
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

async function shortHash(text) {
  const h = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return [...new Uint8Array(h)].slice(0, 16).map(b => b.toString(16).padStart(2, '0')).join('');
}

// ── VAPID (RFC 8292) ─────────────────────────────────────────────────────────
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

// ── Podsumowanie tygodnia ────────────────────────────────────────────────────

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

  const from = new Date(Date.parse(`${monday}T12:00:00Z`) - 7 * 864e5).toISOString().slice(0, 10);
  const res = await fetchFn(`${SEJM}/search?publisher=DU&pubDateFrom=${from}&limit=500`);
  if (!res.ok) return `podsumowanie tygodnia: API Sejmu ${res.status}`;
  const items = ((await res.json()).items || []).filter(a => a.ELI && (a.promulgation || '') < monday);
  const acts = items.map(a => ({ eli: a.ELI, title: a.title, type: a.type, hay: actHaystack(a), z: changedLaws(a) }));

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

export function weeklyView(weekly, topics = []) {
  const mine = (weekly.acts || [])
    .map(a => ({ eli: a.eli, title: a.title, topic: topics.find(t => fits(a, t)) }))
    .filter(a => a.topic);
  const ustawy = (weekly.acts || []).filter(a => (a.type || '').toLowerCase() === 'ustawa').length;
  return {
    weekly: true,
    total: weekly.total || 0,
    ustawy,
    mine: mine.length,
    topics: [...new Set(mine.map(a => topicName(a.topic)))].slice(0, 3),
    acts: mine.slice(0, 3),
  };
}

// ── Budowa strony ────────────────────────────────────────────────────────────
// Harmonogram GitHuba spóźnia się nawet o 8 godzin, więc budowę (.github/workflows/strona.yml) uruchamia Worker:
// po nowych aktach albo wyjaśnieniach, zaraz po północy i co najmniej co 3 godziny.

const BUILD_KEY = 'budowa';
const BUILD_URL = 'https://api.github.com/repos/piowerb/ZmiennikPrawny/actions/workflows/strona.yml';
const BUILD_GAP = 30 * 60e3, BUILD_MAX = 3 * 3600e3;

export async function buildIfDue(env, now = Date.now(), fetchFn = fetch) {
  if (!env.GITHUB_KEY) return 'brak klucza';
  const utc = new Date(now).toISOString().slice(0, 10), day = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Warsaw' }).format(now);
  const [last, seen, made] = await Promise.all([env.CACHE.get(BUILD_KEY, 'json'), env.CACHE.get(PUSH_SEEN, 'json'), env.CACHE.get(`pregen:${utc}`)]);
  const acts = Object.keys(seen?.elis || {});
  const state = `${acts.length}|${Math.max(0, ...acts.map(e => Number(e.split('/')[1]) * 1e5 + Number(e.split('/')[2])))}|${made || 0}`;
  const age = now - (last?.at || 0);
  if (last?.day === day && age < BUILD_MAX && (last.state === state || age < BUILD_GAP)) return 'aktualna';

  const ask = (path, method, body) => fetchFn(`${BUILD_URL}/${path}`, {
    method, body: body && JSON.stringify(body), signal: AbortSignal.timeout(20000),
    headers: { Authorization: `Bearer ${env.GITHUB_KEY}`, Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28', 'User-Agent': 'ZmiennikPrawny' },
  });
  let res = await ask('dispatches', 'POST', { ref: 'main' });
  // GitHub wyłącza nieużywane zadania; włączamy je i próbujemy jeszcze raz
  if (res.status === 422 && (await ask('enable', 'PUT')).ok) res = await ask('dispatches', 'POST', { ref: 'main' });
  if (!res.ok) return `BŁĄD GitHub ${res.status}`;
  await env.CACHE.put(BUILD_KEY, JSON.stringify({ at: now, day, state }));
  return 'uruchomiona';
}

// ── Wyjaśnienia z góry dla nowych ustaw ──────────────────────────────────────
// Raz na godzinę najwyżej jedna ustawa, żeby jej publiczna strona miała wyjaśnienie, zanim ktoś kliknie.

const PREGEN_DAILY = 8;
const PREGEN_RESERVE = 100; // tyle z DAILY_LIMIT zostaje dla użytkowników
const PREGEN_DAYS = 30;

export async function pregenerateIfDue(env, now = Date.now(), fetchFn = fetch) {
  if (new Date(now).getUTCMinutes() >= 15) return 'nie teraz (raz na godzinę)';
  const day = new Date(now).toISOString().slice(0, 10);
  const [usedRaw, doneRaw] = await Promise.all([env.CACHE.get(`gen:${day}`), env.CACHE.get(`pregen:${day}`)]);
  const used = parseInt(usedRaw || '0', 10);
  const done = parseInt(doneRaw || '0', 10);
  if (done >= PREGEN_DAILY) return `dzienny limit wyjaśnień z góry (${done})`;
  const pool = await poolUsed(env, now);
  if (pool >= POOL_BACKGROUND) return `zostawiam pulę AI dla użytkowników (${Math.round(pool)} neuronów w 24 godz.)`;
  if (used >= DAILY_LIMIT - PREGEN_RESERVE) return `zostawiam limit dla użytkowników (${used}/${DAILY_LIMIT})`;

  const from = new Date(now - PREGEN_DAYS * 864e5).toISOString().slice(0, 10);
  const res = await fetchFn(`${SEJM}/search?publisher=DU&pubDateFrom=${from}&limit=500`, { cf: { cacheTtl: 900 } });
  if (!res.ok) return `API Sejmu ${res.status}`;
  const ustawy = ((await res.json()).items || [])
    .filter(a => a?.ELI && /^DU\/20\d{2}\/\d{1,5}$/.test(a.ELI) && (a.type || '').toLowerCase() === 'ustawa')
    .sort((a, b) => (b.promulgation || '').localeCompare(a.promulgation || ''));
  let next = null;
  for (const a of ustawy) {
    if (await env.CACHE.get(`sum:${PROMPT_VERSION}:${a.ELI}`) || await env.CACHE.get(`skip:${a.ELI}`)) continue;
    next = a.ELI;
    break;
  }
  if (!next) return `wszystkie ustawy z ${PREGEN_DAYS} dni mają wyjaśnienie (${ustawy.length})`;

  const pending = [];
  const out = await generateSummary(env, next, (step, extra = '') => console.log(`[zp-pregen] ${next} ${step} ${extra}`), p => pending.push(p), { deep: true });
  await Promise.all(pending);
  if (out.error) {
    // Nieudany akt czeka 6 godzin, a taki bez tekstu 2, żeby nie wstrzymywać następnych; wyczerpana pula nie jest winą aktu
    if (out.error !== 'limit') await env.CACHE.put(`skip:${next}`, out.error, { expirationTtl: 60 * 60 * (out.error === 'no_text' ? 2 : 6) });
    return `${next}: ${out.error}`;
  }
  await env.CACHE.put(`pregen:${day}`, String(done + 1), { expirationTtl: 60 * 60 * 48 });
  return `${next}: wyjaśnienie gotowe (${done + 1}/${PREGEN_DAILY} dziś)`;
}
