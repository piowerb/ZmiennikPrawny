export type LegalActCategory = 'ustawa' | 'rozporzadzenie' | 'ogloszenie' | 'komunikat';

export interface LegalAct {
  id: string;
  title: string;
  category: LegalActCategory;
  journalNumber: string;
  year: number;
  position: number;
  publicationDate: string;
  /** false, gdy ISAP nie podaje daty ogłoszenia (część aktów sprzed lat) – publicationDate to wtedy data wydania */
  publicationKnown: boolean;
  effectiveDate?: string;
  /** Wszystkie terminy wejścia w życie, gdy akt wchodzi etapami; what: null = pozostałe przepisy */
  entryPlan: { date: string; what: string | null }[];
  /** Wpis w kalendarzu dla części przepisów: ich numery i cały akt (effectiveDate to wtedy dzień tej części) */
  part?: { what: string; act: LegalAct };
  /** Zdanie z ISAP o terminach, którego nie dało się rozbić na daty */
  entryNote?: string;
  issuingBody: string;
  summary: string;
  tags: string[];
  pdfUrl?: string;
  isNew: boolean;
  /** Status z ISAP, np. „obowiązujący”, „uchylony” */
  status?: string;
  /** Akt już nie obowiązuje (uchylony, wygasły) */
  dead: boolean;
  /** Jedno zdanie, co ustawa zmienia (AI, api/_opisy.js) */
  note?: string;
  /** Strona z historią zmian ustawy: /ustawa/kodeks-pracy */
  law?: { name: string; slug: string; topic: string };
  /** Numery ustaw, które ten akt zmienia, np. „1974/141” */
  changes: string[];
  /** Najnowszy tekst jednolity albo – przy nieaktualnym tekście jednolitym – ustawa, której dotyczył */
  newer?: { year: number; pos: number; kind: 'consolidated' | 'base' };
}
