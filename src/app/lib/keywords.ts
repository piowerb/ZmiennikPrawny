// Słowa kluczowe z ISAP są zapisane w szyku odwróconym, jak w katalogu bibliotecznym
// (np. „lotnicze prawo”, „karne postępowanie”). W aplikacji pokazujemy je zwykłą polszczyzną.

const SWAP: Record<string, string> = {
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

/** „lotnicze prawo” → „prawo lotnicze”, „karne postępowanie w sprawach o wykroczenia” → „postępowanie karne w sprawach o wykroczenia”. */
export function naturalKeyword(keyword: string): string {
  const k = keyword.trim();
  if (SWAP[k]) return SWAP[k];
  const m = k.match(/^(.+?) (prawo|postępowanie)( .+)?$/);
  if (m) return `${m[2]} ${m[1]}${m[3] ?? ''}`;
  return k;
}
