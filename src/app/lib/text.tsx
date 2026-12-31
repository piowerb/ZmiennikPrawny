import { LegalAct, LegalActCategory } from '../types/LegalAct';
import { otherDates as otherDatesText } from '../../shared/wejscie.js';
import { LAWS, lawIdOf } from '../../shared/ustawy.js';

export { lead, listTitle } from '../../shared/tytul.js';

const DAY = 86400000;

// Formatery dat powstają raz: tworzenie ich przy każdym wierszu listy zajmowało telefonowi większość startu
const formatter = (locale: string, options?: Intl.DateTimeFormatOptions) => {
  const f = new Intl.DateTimeFormat(locale, options);
  return (d: Date | string) => f.format(typeof d === 'string' ? new Date(d) : d);
};
const numeric = formatter('pl-PL');
const dayMonth = formatter('pl-PL', { day: 'numeric', month: 'long' });
const dayMonthYear = formatter('pl-PL', { day: 'numeric', month: 'long', year: 'numeric' });
const weekday = formatter('pl-PL', { weekday: 'long' });
const isoDay = formatter('sv-SE');

const startOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();

/** Ile dni od dziś do daty (ujemne = w przeszłości). */
export const daysFromToday = (iso: string) =>
  Math.round((startOfDay(new Date(iso)) - startOfDay(new Date())) / DAY);

const fmt = (iso: string) => numeric(iso);

const dni = (n: number) => (n === 1 ? '1 dzień' : `${n} dni`);

/** „18 grudnia 2026”, a bez roku: „18 grudnia” */
export const fmtLong = (iso: string, year = true) => (year ? dayMonthYear : dayMonth)(iso);

/** Data ogłoszenia; „X dni temu” tylko przy świeżych aktach („22863 dni temu” nic nie mówi). */
export const publishedFull = (iso: string) => {
  const d = -daysFromToday(iso);
  return d > 60 ? fmtLong(iso) : `${fmtLong(iso)} (${d <= 0 ? 'dzisiaj' : d === 1 ? 'wczoraj' : `${dni(d)} temu`})`;
};

/** Kolumna z datą na liście: „od 1 stycznia”, „od jutra”, „już obowiązuje”. */
export const inForceFrom = (a: LegalAct): string => {
  if (a.dead) return a.status ?? 'już nie obowiązuje';
  if (!a.effectiveDate) return 'brak daty';
  const d = daysFromToday(a.effectiveDate);
  if (d === 0) return 'od dziś';
  if (d === 1) return 'od jutra';
  if (d < -60) return `od ${fmtLong(a.effectiveDate)}`;
  return d < 0 ? 'już obowiązuje' : `od ${fmtLong(a.effectiveDate, d > 180)}`;
};

export const effectiveShort = (iso: string) => {
  const d = daysFromToday(iso);
  if (d === 0) return 'od dziś';
  if (d === 1) return 'od jutra';
  if (d > 1) return `za ${dni(d)}`;
  return 'już obowiązuje';
};

/** „art. 1 od 5.01.2027” – gdy część przepisów ma inny termin niż reszta aktu. */
export const otherDates = (a: LegalAct): string =>
  otherDatesText(a.entryPlan, a.effectiveDate, isoDay(new Date()), fmt);

export const capitalizeFirst = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** Nagłówek grupy: data i słowo obok niej, np. „21 grudnia” i „poniedziałek” albo „wczoraj”. Przyszły rok jest dopisany. */
export const dayHeading = (iso: string) => ({
  date: fmtLong(iso, Number(iso.slice(0, 4)) > new Date().getFullYear()),
  name: { 0: 'dzisiaj', '-1': 'wczoraj', 1: 'jutro' }[daysFromToday(iso)] ?? weekday(iso),
});

export const CATEGORY: Record<LegalActCategory, string> = {
  ustawa: 'ustawa', rozporzadzenie: 'rozporządzenie', ogloszenie: 'obwieszczenie', komunikat: 'inne',
};

// Popularne skróty aktów – „ksh” znajduje „Kodeks spółek handlowych” itd.
// Działa, gdy cała fraza jest skrótem (z kropkami lub bez: „k.p.c.” = „kpc”).
const ALIASES: Record<string, string[]> = {
  kc: ['kodeks cywilny'],
  kpc: ['kodeks postępowania cywilnego'],
  kk: ['kodeks karny'],
  kpk: ['kodeks postępowania karnego'],
  kkw: ['kodeks karny wykonawczy'],
  kks: ['kodeks karny skarbowy'],
  kw: ['kodeks wykroczeń'],
  kpw: ['kodeks postępowania w sprawach o wykroczenia'],
  kp: ['kodeks pracy'],
  kpa: ['kodeks postępowania administracyjnego'],
  kro: ['kodeks rodzinny i opiekuńczy'],
  ksh: ['kodeks spółek handlowych'],
  ppsa: ['postępowaniu przed sądami administracyjnymi'],
  op: ['ordynacja podatkowa'],
  pit: ['podatku dochodowym od osób fizycznych'],
  cit: ['podatku dochodowym od osób prawnych'],
  vat: ['podatku od towarów i usług'],
  pcc: ['podatku od czynności cywilnoprawnych'],
  rodo: ['ochronie danych osobowych'],
  zus: ['ubezpieczeń społecznych'],
  nfz: ['narodowego funduszu zdrowia', 'opieki zdrowotnej finansowanych ze środków publicznych'],
  pzp: ['prawo zamówień publicznych'],
  prd: ['prawo o ruchu drogowym'],
  pb: ['prawo budowlane'],
  kn: ['karta nauczyciela'],
  krs: ['krajowym rejestrze sądowym'],
  ksef: ['e-faktur'],
  uodo: ['ochronie danych osobowych'],
};

// Słowa z codziennego języka, których nie ma w tytułach aktów → fraza z tytułu ustawy, która to reguluje.
// Tylko do wyszukiwarki; obserwowane tematy działają dokładnie tak, jak je wpisano (tak samo dopasowuje je Worker).
const EVERYDAY: [string, string[]][] = [
  ['urlop|urlop wypoczynkowy|urlop macierzyński|urlop rodzicielski|urlop ojcowski|urlop wychowawczy|nadgodziny|umowa o pracę|wypowiedzenie|wypowiedzenie umowy|wypowiedzenie umowy o pracę|zwolnienie z pracy|mobbing|praca zdalna', ['kodeks pracy']],
  ['płaca minimalna|minimalna krajowa|najniższa krajowa|minimalne wynagrodzenie', ['minimalnym wynagrodzeniu za pracę', 'minimalnego wynagrodzenia za pracę']],
  ['l4|zwolnienie lekarskie|chorobowe|zasiłek chorobowy|zasiłek macierzyński', ['świadczeniach pieniężnych z ubezpieczenia społecznego w razie choroby']],
  ['emerytura|renta', ['emeryturach i rentach']],
  ['składki zus|składka zus', ['systemie ubezpieczeń społecznych']],
  ['800 plus|800+|500 plus|500+', ['pomocy państwa w wychowywaniu dzieci']],
  ['zasiłek rodzinny', ['świadczeniach rodzinnych']],
  ['rozwód|alimenty|małżeństwo|separacja|władza rodzicielska', ['kodeks rodzinny i opiekuńczy']],
  ['spadek|testament|zachowek|dziedziczenie|umowa zlecenie|umowa zlecenia|umowa o dzieło|darowizna|przedawnienie', ['kodeks cywilny']],
  ['podatek od spadków|podatek od darowizn', ['podatku od spadków i darowizn']],
  ['podatek od nieruchomości', ['podatkach i opłatach lokalnych']],
  ['ulga na internet|ulga dla młodych|ulga na dziecko|kwota wolna|skala podatkowa', ['podatku dochodowym od osób fizycznych']],
  ['najem|najem okazjonalny|wynajem mieszkania|eksmisja|czynsz|lokator', ['ochronie praw lokatorów']],
  ['wspólnota mieszkaniowa', ['własności lokali']],
  ['pozwolenie na budowę|budowa domu|samowola budowlana', ['prawo budowlane']],
  ['reklamacja|zwrot towaru|gwarancja|rękojmia', ['prawach konsumenta']],
  ['prawo jazdy|punkty karne', ['kierujących pojazdami']],
  ['jdg|własna firma|działalność nierejestrowana|zawieszenie działalności', ['prawo przedsiębiorców']],
];

/**
 * Tekst bez polskich znaków i małymi literami: „Świadczenia” → „swiadczenia”.
 * Każda litera zostaje jedną literą, więc pozycje w tekście się nie przesuwają (ważne dla podświetlania).
 */
const PL: Record<string, string> = { ą: 'a', ć: 'c', ę: 'e', ł: 'l', ń: 'n', ó: 'o', ś: 's', ź: 'z', ż: 'z' };
export const fold = (s: string) => s.toLowerCase().replace(/[ąćęłńóśźż]/g, c => PL[c]);

/**
 * Frazy do szukania: wpisana fraza albo – gdy to znany skrót – pełne nazwy.
 * Samego skrótu wtedy nie szukamy, bo „pit” czy „kk” pasowałyby do środka zwykłych słów („szpitali”).
 */
export const searchTerms = (query: string): string[] => {
  const q = query.trim().toLowerCase().replace(/\s+/g, ' ');
  if (!q) return [];
  const alias = (t: string) => ALIASES[t.replace(/[.\s]/g, '')];
  return alias(q) ?? alias(q.replace(/^ustaw[aęy] o /, '')) ?? [q];
};

const EVERYDAY_TERMS = new Map(EVERYDAY.flatMap(([words, terms]) => words.split('|').map(w => [fold(w), terms] as const)));
/** Frazy z tytułów dla słowa z codziennego języka, np. „L4”; undefined, gdy go nie znamy. */
export const everydayTerms = (query: string) => EVERYDAY_TERMS.get(fold(query.trim().replace(/\s+/g, ' ')));
/** Frazy dla wyszukiwarki: jak searchTerms, ale rozumie też codzienne słowa. */
export const queryTerms = (query: string) => everydayTerms(query) ?? searchTerms(query);

const LAW_NAMES = LAWS.map(law => ({ law, name: fold(law.name).replace(/^ustawa o /, '') }));

/** Ustawa, o którą ktoś pyta: „ksh”, „ustawa o VAT”, „kodeks pracy”. Gdy pasuje kilka („kodeks”), nie zgadujemy. */
export const lawForQuery = (query: string) => {
  const q = query.trim().replace(/^ustaw[aęy] (o )?/i, '');
  const terms = queryTerms(q).map(fold);
  const short = LAWS.find(l => l.short && fold(l.short) === fold(q));
  if (short || !terms.length) return short;
  const exact = LAW_NAMES.find(({ name }) => terms.includes(name));
  if (exact) return exact.law;
  const found = LAW_NAMES.filter(({ name }) => terms.some(t => t.length >= 6 && name.includes(t)));
  return found.length === 1 ? found[0].law : undefined;
};

/** Czy tekst zawiera którąś z fraz – bez względu na wielkość liter i polskie znaki. */
export const includesAny = (text: string, terms: string[]) => {
  const t = fold(text);
  return terms.some(q => t.includes(fold(q)));
};

/** Czy akt pasuje do frazy (tytuł, sygnatura, organ, tagi). */
export const matches = (a: LegalAct, query: string, terms = searchTerms(query)) => {
  if (!terms.length) return true;
  return includesAny(a.title, terms) ||
    includesAny(a.journalNumber, terms) ||
    includesAny(a.issuingBody, terms) ||
    a.tags.some(t => includesAny(t, terms));
};

/** Czy akt pasuje do obserwowanego tematu; obserwowaną ustawę rozpoznajemy po numerze, nie po tytule. */
export const fitsTopic = (a: LegalAct, topic: string) => {
  const law = lawIdOf(topic);
  return law ? a.changes.includes(law) : matches(a, topic);
};

// Znaki specjalne (np. "(", "+", "?") trzeba zabezpieczyć, inaczej RegExp rzuca błąd
const escapeRegExp = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Twarda spacja w dacie, żeby samo „r.” nie zaczynało wiersza. */
const keepYear = (t: string) => t.replace(/(\d{4}) (?=r\.)/g, '$1\u00a0');

export function Highlight({ text, query }: { text: string; query: string }) {
  const terms = queryTerms(query).map(fold).filter(Boolean);
  if (!terms.length || fold(text).length !== text.length) return <>{keepYear(text)}</>;
  // Szukamy w wersji bez polskich znaków, a tniemy oryginał – długości są te same
  const re = new RegExp(terms.map(escapeRegExp).join('|'), 'g');
  const parts: { t: string; hit: boolean }[] = [];
  let last = 0;
  for (const m of fold(text).matchAll(re)) {
    if (!m[0]) continue;
    const at = m.index ?? 0;
    if (at > last) parts.push({ t: text.slice(last, at), hit: false });
    parts.push({ t: text.slice(at, at + m[0].length), hit: true });
    last = at + m[0].length;
  }
  if (last < text.length) parts.push({ t: text.slice(last), hit: false });
  return (
    <>
      {parts.map((p, i) =>
        p.hit ? (
          <mark key={i} className="bg-mint text-green rounded-sm px-0.5">
            {p.t}
          </mark>
        ) : (
          <span key={i}>{keepYear(p.t)}</span>
        ),
      )}
    </>
  );
}
