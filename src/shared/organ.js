// Organ, który wydał akt – wspólne dla aplikacji (src/app/services/isapService.ts)
// i publicznych stron (api/_lib.js).
//
// Pole releasedBy w API Sejmu bywa nieaktualne albo błędne (np. „MIN. FINANSÓW” przy
// rozporządzeniu Ministra Finansów i Gospodarki, „RADA MINISTRÓW” przy rozporządzeniu
// Ministra Infrastruktury). Pewniejszy jest tytuł aktu, więc najpierw czytamy organ z tytułu,
// a releasedBy jest tylko zapasem, gdy tytułu nie da się rozebrać.

const LOWER_WORDS = new Set(['i', 'w', 'z', 'do', 'na', 'oraz', 'od', 'ds.', 'dla']);

/** „MIN. ZDROWIA” → „Minister Zdrowia”, „SEJM” → „Sejm RP” (zapis z releasedBy). */
export function prettifyBody(raw) {
  const s = String(raw || '').trim();
  if (s.toUpperCase() === 'SEJM') return 'Sejm RP';
  return s.replace(/^MIN\.\s*/i, 'MINISTER ').replace(/^PREZ\.\s*/i, 'PREZES ').replace(/^PRZEW\.\s*/i, 'PRZEWODNICZĄCY ')
    .replace(/\s+/g, ' ').toLowerCase().split(' ')
    .map((w, i) => (i > 0 && LOWER_WORDS.has(w) ? w : w.charAt(0).toUpperCase() + w.slice(1)))
    .join(' ');
}

// Dopełniacz z tytułu („Rozporządzenie Ministra Zdrowia”) → mianownik („Minister Zdrowia”)
const GENITIVE = [
  [/^Prezydenta Rzeczypospolitej Polskiej$/, () => 'Prezydent RP'],
  [/^Prezesa Rady Ministrów$/, () => 'Prezes Rady Ministrów'],
  [/^Rady Ministrów$/, () => 'Rada Ministrów'],
  [/^Marszałka Sejmu( Rzeczypospolitej Polskiej)?$/, () => 'Marszałek Sejmu'],
  [/^Marszałka Senatu( Rzeczypospolitej Polskiej)?$/, () => 'Marszałek Senatu'],
  [/^Ministra (.+)$/, m => `Minister ${m[1]}`],
  [/^Przewodniczącego (.+)$/, m => `Przewodniczący ${m[1]}`],
  [/^Prezesa (.+)$/, m => `Prezes ${m[1]}`],
  [/^Szefa (.+)$/, m => `Szef ${m[1]}`],
  [/^Krajowej Rady (.+)$/, m => `Krajowa Rada ${m[1]}`],
  [/^Państwowej Komisji Wyborczej$/, () => 'Państwowa Komisja Wyborcza'],
  [/^Sejmu( Rzeczypospolitej Polskiej)?$/, () => 'Sejm RP'],
  [/^Senatu( Rzeczypospolitej Polskiej)?$/, () => 'Senat RP'],
];

/** Organ z tytułu aktu albo null, gdy tytuł ma nietypową budowę. */
export function bodyFromTitle(title) {
  const t = String(title || '').replace(/\s+/g, ' ').trim();
  if (/^ustawa\b/i.test(t)) return 'Sejm RP';
  const m = t.match(/^(?:Rozporządzenie|Obwieszczenie|Zarządzenie|Uchwała|Postanowienie|Ogłoszenie) (.+?) z dnia \d/);
  if (!m) return null;
  const parts = m[1].split(/ oraz |, (?=Ministra|Prezesa|Przewodniczącego|Szefa|Rady|Marszałka)/);
  const out = [];
  for (const p of parts) {
    const rule = GENITIVE.find(([re]) => re.test(p));
    if (!rule) return null; // nie zgadujemy – wtedy releasedBy
    out.push(rule[1](p.match(rule[0])));
  }
  return out.join(', ');
}

export function issuingBody(a) {
  return bodyFromTitle(a?.title)
    || (Array.isArray(a?.releasedBy) && a.releasedBy.length ? a.releasedBy.map(prettifyBody).join(', ') : null);
}
