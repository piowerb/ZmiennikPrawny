import { includesAny, queryTerms } from './text';
import { Project, ProjectPhase } from '../types/Project';

/** Kolejność: najbliżej wejścia w życie na górze, zatrzymane na końcu. */
export const PHASE_ORDER: ProjectPhase[] = ['signed', 'president', 'senate', 'sejm', 'veto', 'tribunal'];

export const PHASE_META: Record<ProjectPhase, { filter: string; hint: string }> = {
  signed: {
    filter: 'Podpisane',
    hint: 'Czekają na ogłoszenie w Dzienniku Ustaw',
  },
  president: {
    filter: 'U Prezydenta',
    hint: 'Prezydent ma zwykle 21 dni na podpis, weto lub skierowanie do TK',
  },
  senate: {
    filter: 'W Senacie',
    hint: 'Uchwalone przez Sejm. Senat ma zwykle 30 dni na stanowisko, a jego poprawki wracają do Sejmu',
  },
  sejm: {
    filter: 'W Sejmie',
    hint: 'Czytania i prace w komisjach',
  },
  veto: {
    filter: 'Weto',
    hint: 'Sejm może uchwalić ustawę ponownie większością 3/5 głosów',
  },
  tribunal: {
    filter: 'W TK',
    hint: 'Prezydent skierował ustawę do TK przed podpisaniem',
  },
};

/** Czy projekt pasuje do frazy (tytuł, numer druku, opis, wnioskodawca). */
export const matchesProject = (p: Project, query: string) => {
  const terms = queryTerms(query);
  if (!terms.length) return true;
  const q = query.trim().toLowerCase();
  return (
    p.number === q.replace(/^(druk\s*(nr)?\s*)/, '') ||
    includesAny(p.title, terms) ||
    includesAny(p.description || '', terms) ||
    includesAny(p.author || '', terms)
  );
};
