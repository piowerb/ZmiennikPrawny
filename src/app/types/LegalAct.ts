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
  issuingBody: string;
  summary: string;
  tags: string[];
  pdfUrl?: string;
  isNew: boolean;
  /** Status z ISAP, np. „obowiązujący”, „uchylony” */
  status?: string;
  /** Akt już nie obowiązuje (uchylony, wygasły) */
  dead: boolean;
  /** Najnowszy tekst jednolity albo – przy nieaktualnym tekście jednolitym – ustawa, której dotyczył */
  newer?: { year: number; pos: number; kind: 'consolidated' | 'base' };
}
