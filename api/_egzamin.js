// Pytania z egzaminów wstępnych na aplikację adwokacką i radcowską – wspólne dla /egzamin… i mapy witryny.
// Dane: public/nauka/aplikacja-adwokacka-radcowska.json (te same, z których korzysta Nauka w aplikacji).
// Źródło pytań i odpowiedzi: Ministerstwo Sprawiedliwości (gov.pl), licencja CC BY-SA 4.0.

import { readFileSync } from 'node:fs';

let data = null;
export function bank() {
  if (!data) data = JSON.parse(readFileSync(new URL('../public/nauka/aplikacja-adwokacka-radcowska.json', import.meta.url), 'utf8'));
  return data;
}

export const DOMAINS = {
  cywilne: { slug: 'prawo-cywilne', label: 'Prawo cywilne', gen: 'prawa cywilnego' },
  karne: { slug: 'prawo-karne', label: 'Prawo karne', gen: 'prawa karnego' },
  administracyjne: { slug: 'prawo-administracyjne', label: 'Prawo administracyjne', gen: 'prawa administracyjnego' },
  gospodarcze: { slug: 'prawo-gospodarcze', label: 'Prawo gospodarcze i handlowe', gen: 'prawa gospodarczego i handlowego' },
  konstytucja: { slug: 'konstytucja-i-prawo-ue', label: 'Konstytucja i prawo UE', gen: 'Konstytucji i prawa UE' },
  zawody: { slug: 'zawody-prawnicze', label: 'Zawody prawnicze i ustrój sądów', gen: 'zawodów prawniczych i ustroju sądów' },
  pracy: { slug: 'prawo-pracy', label: 'Prawo pracy', gen: 'prawa pracy' },
};
export const domainBySlug = slug => Object.entries(DOMAINS).find(([, d]) => d.slug === slug)?.[0] || null;

export const LETTERS = ['A', 'B', 'C', 'D'];
export const LICENSE_URL = 'https://creativecommons.org/licenses/by-sa/4.0/deed.pl';
export const APP_LEARN = 'https://app.zmiennikprawny.pl/#/nauka';

export const questionPath = q => `/egzamin/${q.e}/${q.n}`;
export const years = () => [...new Set(bank().questions.map(q => q.e))].sort().reverse();
export const byYear = y => bank().questions.filter(q => q.e === String(y)).sort((a, b) => a.n - b.n);
export const byDomain = d => bank().questions.filter(q => q.d === d).sort((a, b) => b.e.localeCompare(a.e) || a.n - b.n);
export const find = (y, n) => bank().questions.find(q => q.e === String(y) && q.n === Number(n)) || null;

/** Tekst pytania bez końcowego dwukropka – do tytułów i list. */
export const plainQ = q => String(q.q).replace(/\s+/g, ' ').replace(/[:\s]+$/, '').trim();
