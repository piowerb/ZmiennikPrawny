// Najważniejsze ustawy, które mają własną stronę z historią zmian: /ustawa/kodeks-pracy (api/ustawa.js).
// [nazwa, rok i pozycja pierwszego ogłoszenia, skrót]

/** @param {string} t */
const slug = t => t.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/ł/g, 'l').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

/** @type {[string, number, number, string?][]} */
const LIST = [
  ['Konstytucja RP', 1997, 483],
  ['Kodeks cywilny', 1964, 93],
  ['Kodeks pracy', 1974, 141],
  ['Kodeks karny', 1997, 553],
  ['Kodeks spółek handlowych', 2000, 1037],
  ['Kodeks postępowania cywilnego', 1964, 296],
  ['Kodeks postępowania karnego', 1997, 555],
  ['Kodeks postępowania administracyjnego', 1960, 168],
  ['Kodeks rodzinny i opiekuńczy', 1964, 59],
  ['Kodeks wykroczeń', 1971, 114],
  ['Kodeks karny skarbowy', 1999, 930],
  ['Kodeks postępowania w sprawach o wykroczenia', 2001, 1148],
  ['Kodeks karny wykonawczy', 1997, 557],
  ['Ustawa o podatku od towarów i usług', 2004, 535, 'VAT'],
  ['Ustawa o podatku dochodowym od osób fizycznych', 1991, 350, 'PIT'],
  ['Ustawa o podatku dochodowym od osób prawnych', 1992, 86, 'CIT'],
  ['Ustawa o zryczałtowanym podatku dochodowym', 1998, 930, 'ryczałt'],
  ['Ustawa o podatku od czynności cywilnoprawnych', 2000, 959, 'PCC'],
  ['Ordynacja podatkowa', 1997, 926],
  ['Ustawa o rachunkowości', 1994, 591],
  ['Karta Nauczyciela', 1982, 19],
  ['Prawo budowlane', 1994, 414],
  ['Prawo zamówień publicznych', 2019, 2019],
  ['Prawo o ruchu drogowym', 1997, 602],
  ['Prawo przedsiębiorców', 2018, 646],
  ['Ustawa o systemie ubezpieczeń społecznych', 1998, 887, 'ZUS'],
  ['Ustawa o świadczeniach opieki zdrowotnej', 2004, 2135, 'NFZ'],
  ['Ustawa o ochronie danych osobowych', 2018, 1000],
  ['Ustawa o prawach konsumenta', 2014, 827],
  ['Ustawa o ochronie praw lokatorów', 2001, 733],
  ['Ustawa o własności lokali', 1994, 388],
  ['Ustawa o spółdzielniach mieszkaniowych', 2001, 27],
  ['Ustawa o gospodarce nieruchomościami', 1997, 741],
  ['Ustawa o prawie autorskim i prawach pokrewnych', 1994, 83],
  ['Ustawa o Krajowym Rejestrze Sądowym', 1997, 769, 'KRS'],
  ['Ustawa o cudzoziemcach', 2013, 1650],
  ['Prawo o postępowaniu przed sądami administracyjnymi', 2002, 1270],
];

export const LAWS = LIST.map(([name, year, pos, short]) => ({ name, year, pos, short, slug: slug(short || name) }));

/** @param {string} s */
export const lawBySlug = s => LAWS.find(l => l.slug === s);
/** @param {number} year @param {number} pos */
export const lawByAct = (year, pos) => LAWS.find(l => l.year === year && l.pos === pos);

/**
 * Ustawy z listy, które akt zmienia i których porównanie ma jeszcze co pokazać: zmiana dopiero wejdzie albo jest świeża.
 * @param {string[]} changes numery zmienianych aktów, np. „1991/350” @param {string | undefined} entry dzień wejścia w życie
 */
export const comparedLaws = (changes, entry) => {
  if (!entry || Date.parse(entry) < Date.now() - 30 * 864e5) return [];
  return LAWS.filter(l => changes.includes(`${l.year}/${l.pos}`));
};

/** Temat „obserwuj tę ustawę”: numer pozwala Workerowi złapać każdą jej zmianę, nie tylko tę z nazwą w tytule. @param {{name:string,year:number,pos:number}} l */
export const lawTopic = l => `${l.name.toLowerCase()} (ustawa ${l.year}/${l.pos})`;
/** @param {string} s rdzenie słów, żeby „podatek dochodowy” i „o podatku dochodowym” znaczyły to samo */
const stems = s => s.toLowerCase().match(/\p{L}{2,}/gu)?.filter(w => w !== 'ustawa').map(w => w.slice(0, 4)).sort().join(' ');
/** Czy temat z ISAP nazywa się tak samo jak ustawa; wystarczy wtedy obserwować ustawę. @param {string} tag @param {{name:string}} law */
export const namedLikeLaw = (tag, law) => stems(tag) === stems(law.name);

/** Numer ustawy z tematu, np. „1974/141”, albo null przy zwykłym temacie. @param {string} t @returns {string | null} */
export const lawIdOf = t => t.match(/ \(ustawa (\d{4}\/\d{1,5})\)$/)?.[1] ?? null;
/** Nazwa tematu do pokazania. @param {string} t @returns {string} */
export const topicLabel = t => {
  const [y, p] = (lawIdOf(t) ?? '').split('/');
  return lawByAct(Number(y), Number(p))?.name ?? t.replace(/ \(ustawa [\d/]+\)$/, '');
};
