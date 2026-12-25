// Gotowe zestawy tematów („kim jesteś”): kilka tematów naraz. Tematy dopasowują się do tytułów i słów kluczowych
// tak samo jak wpisane ręcznie, więc formy są takie, jakie występują w tytułach aktów.
// `id` jest w linkach ze strony głównej (#/dla/pracownik), więc go nie zmieniaj.
/** „Nowe akty dotyczące: pojazdów, prawa budowlanego…”, gdy sam temat nie pasuje do zdania */
export const PRESET_NAMES: Record<string, string> = { budowlane: 'prawa budowlanego', pojazd: 'pojazdów', 'ruchu drogowym': 'ruchu drogowego' };

export const PRESETS: { id: string; label: string; topics: string[] }[] = [
  { id: 'przedsiebiorca', label: 'przedsiębiorca', topics: ['podatku', 'działalności gospodarczej', 'ubezpieczeń społecznych', 'przedsiębiorców'] },
  { id: 'pracownik', label: 'pracownik', topics: ['pracy', 'wynagrodzenia', 'zatrudnienia', 'emerytur'] },
  { id: 'mieszkanie', label: 'najemca i właściciel', topics: ['najmu', 'nieruchomości', 'budowlane', 'lokali'] },
  { id: 'kierowca', label: 'kierowca', topics: ['pojazd', 'ruchu drogowym', 'kierowców', 'dróg'] },
  { id: 'rodzic', label: 'rodzic', topics: ['oświaty', 'szkół', 'dzieci', 'rodzin'] },
  { id: 'pacjent', label: 'pacjent', topics: ['zdrowia', 'leków', 'pacjentów', 'opieki zdrowotnej'] },
];
