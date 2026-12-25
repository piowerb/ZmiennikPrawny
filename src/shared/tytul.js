// Krótkie tytuły na listy – wspólne dla aplikacji (src/app) i publicznych stron (api/).
// Zmienia się tylko forma, nie treść: bez daty i organu, „o zmianie ustawy o X” → „Zmiana ustawy o X”.
// Pełny tytuł jest zawsze na stronie aktu.

/** Zdanie o ustawie na listach stoi przed tytułem, więc nie zaczyna się od słowa „Ustawa”: „Ustawa zwalnia z CIT…” → „Zwalnia z CIT…” */
export const lead = note => note.replace(/^Ustawa (?!(?:o|z|ta|–) )(\p{Ll})/u, (_, c) => c.toUpperCase());

export const listTitle = title => String(title)
  .replace(/\s+z dnia \d{1,2} \S+ \d{4} r\.\s*/, ' ')
  .replace(/^Obwieszczenie .+? w sprawie ogłoszenia jednolitego tekstu /, 'Tekst jednolity ')
  .replace(/^Rozporządzenie .+? (?=(w sprawie|zmieniające|uchylające|o) )/, 'Rozporządzenie ')
  .replace(/^Ustawa o zmianie ustawy(?=\s)/, 'Zmiana ustawy')
  .replace(/^Rozporządzenie zmieniające rozporządzenie(?=\s)/, 'Zmiana rozporządzenia')
  .replace(/oraz niektórych innych ustaw$/, 'i innych ustaw')
  .replace(/ - /g, ' – ')
  .replace(/\s+/g, ' ')
  .trim();
