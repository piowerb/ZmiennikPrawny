import { useState } from 'react';
import { canShare, shareOrCopy } from '../lib/share';
import { LegalAct } from '../types/LegalAct';
import { AiSummary } from './AiSummary';
import { BackBar, Fact } from './ui';
import { Highlight, daysFromToday, effectiveShort, fmtLong, publishedFull } from '../lib/text';

interface Props {
  act: LegalAct;
  search: string;
  /** Obserwowane tematy (małymi literami) */
  topics: string[];
  pushOn: boolean;
  onBack: () => void;
  onToggleTopic: (topic: string) => void;
  onTag: (tag: string) => void;
  onBody: (body: string) => void;
}

const isapPage = (a: LegalAct) =>
  `https://isap.sejm.gov.pl/isap.nsf/DocDetails.xsp?id=WDU${a.year}${String(a.position).padStart(7, '0')}`;

// Publiczna strona aktu (app.zmiennikprawny.pl/akt/2026/1586) – ładny podgląd linku i dobra dla Google
const PUBLIC = 'https://app.zmiennikprawny.pl';
const actPage = (a: LegalAct) => `${PUBLIC}/akt/${a.year}/${a.position}`;

/** Jedno zdanie pod tytułem: czy akt już obowiązuje i od kiedy. */
function statusLine(a: LegalAct): string {
  if (a.dead) return a.status === 'nieaktualny tekst jednolity' ? 'To nieaktualny tekst jednolity.' : 'Ten akt już nie obowiązuje.';
  if (!a.effectiveDate) return 'ISAP nie podaje daty wejścia w życie.';
  const from = fmtLong(a.effectiveDate);
  if (daysFromToday(a.effectiveDate) <= 0) return a.entryPlan.some(p => daysFromToday(p.date) > 0)
    ? `Obowiązuje od ${from}, ale część przepisów wejdzie w życie później.` : `Obowiązuje od ${from}.`;
  if (a.entryPlan.some(p => daysFromToday(p.date) <= 0)) return `Część przepisów już obowiązuje, reszta od ${from}.`;
  if (a.entryPlan.length) return `Jeszcze nie obowiązuje. Wchodzi w życie w ${a.entryPlan.length} etapach, pierwszy ${fmtLong(a.entryPlan[0].date)}.`;
  return `Jeszcze nie obowiązuje. Wchodzi w życie ${from}, ${effectiveShort(a.effectiveDate).replace(/^od /, '')}.`;
}

export function ActDetail({ act: a, search, topics, pushOn, onBack, onToggleTopic, onTag, onBody }: Props) {
  const [copied, setCopied] = useState<'sig' | 'link' | null>(null);
  const tags = a.tags.filter(t => t !== 'ogólne');
  // Najbliższy przyszły termin: główny albo jednego z etapów
  const upcoming = [...a.entryPlan.map(p => p.date), a.effectiveDate].some(d => d && daysFromToday(d) >= 0);
  const [kind, ...status] = a.summary.split(' · ');
  const watching = tags.some(t => topics.includes(t.toLowerCase()));

  const flash = (what: 'sig' | 'link') => { setCopied(what); setTimeout(() => setCopied(null), 1800); };
  const copySignature = async () => {
    try { await navigator.clipboard.writeText(a.journalNumber); flash('sig'); } catch { /* schowek niedostępny */ }
  };
  // Na telefonie systemowe menu udostępniania, na komputerze kopiowanie linku
  const share = async () => {
    if (await shareOrCopy({ title: `${a.journalNumber} – ${a.title}`, url: actPage(a) }) === 'copied') flash('link');
  };

  return (
    <article>
      <BackBar onBack={onBack} />
      <div className="lg:flex lg:items-start lg:gap-[72px]">
        <div className="min-w-0 lg:flex-1">
          <p className="small mb-1 lg:hidden">{a.journalNumber}</p>
          <h1 className={a.title.length > 150 ? 'h1 !text-[22px] sm:!text-[26px]' : 'h1'}><Highlight text={a.title} query={search} /></h1>
          <p className="mt-2.5 text-lg">{statusLine(a)}</p>

          <div className="mt-5 flex flex-wrap gap-2">
            {a.pdfUrl && <a href={a.pdfUrl} target="_blank" rel="noopener noreferrer" className="btn btn-main">Tekst aktu (PDF)</a>}
            {upcoming && !a.dead && <a href={`${actPage(a)}/kalendarz.ics`} className="btn">Dodaj do kalendarza</a>}
            <button type="button" onClick={copySignature} className="btn">{copied === 'sig' ? 'Skopiowano' : 'Kopiuj sygnaturę'}</button>
            <button type="button" onClick={share} className="btn">{copied === 'link' ? 'Skopiowano' : canShare() ? 'Udostępnij' : 'Kopiuj link'}</button>
          </div>

          {a.newer && (
            <p className="mt-6 border-l-4 border-green pl-4">
              {a.newer.kind === 'consolidated' ? 'To pierwotna wersja, bez późniejszych zmian. Najnowszy tekst jednolity: ' : 'Nowszy tekst znajdziesz przy ustawie: '}
              <a href={`#/DU/${a.newer.year}/${a.newer.pos}`} className="link">Dz.U. {a.newer.year} poz.&nbsp;{a.newer.pos}</a>
            </p>
          )}

          {!a.dead && <EntryPlan act={a} />}
          <AiSummary key={a.id} act={a} />
        </div>

        <aside className="mt-10 lg:mt-1 lg:w-[290px] lg:shrink-0">
          <dl className="border-t border-ink">
            <Fact label="Sygnatura">{a.journalNumber}</Fact>
            <Fact label="Ogłoszenie">{a.publicationKnown ? publishedFull(a.publicationDate) : 'brak daty w ISAP'}</Fact>
            <Fact label="Rodzaj">{kind}</Fact>
            {status.length > 0 && <Fact label="Status w ISAP">{status.join(' ')}</Fact>}
            <Fact label="Organ">
              <button type="button" onClick={() => onBody(a.issuingBody)} className="link text-left" title="Pokaż wszystkie akty tego organu">{a.issuingBody}</button>
            </Fact>
            <Fact label="Źródło"><a href={isapPage(a)} target="_blank" rel="noopener noreferrer" className="link">Strona aktu w ISAP</a></Fact>
          </dl>

          {tags.length > 0 && (
            <section className="mt-8" aria-labelledby="tematy">
              <h2 id="tematy" className="h2 rule !text-[19px]">Tematy</h2>
              <ul>
                {tags.map(t => {
                  const on = topics.includes(t.toLowerCase());
                  return (
                    <li key={t} className="flex items-start justify-between gap-4 border-b border-line py-2.5">
                      <button type="button" onClick={() => onTag(t)} className="link min-w-0 text-left" title="Pokaż akty z tym tematem">{t}</button>
                      <button type="button" onClick={() => onToggleTopic(t)} aria-pressed={on} aria-label={`Obserwuj temat: ${t}`} className={`shrink-0 ${on ? 'font-bold' : 'text-muted hover:text-ink'}`}>
                        {on ? 'Obserwujesz' : 'Obserwuj'}
                      </button>
                    </li>
                  );
                })}
              </ul>
              <p role="status" className="small mt-2.5">
                {watching ? <a href="#/obserwowane" className="link">{pushOn ? 'Zobacz obserwowane' : 'Włącz powiadomienia'}</a> : 'Obserwuj temat, a zobaczysz kolejne akty w jednym miejscu.'}
              </p>
            </section>
          )}
        </aside>
      </div>
    </article>
  );
}

/** Terminy przepisów, które wchodzą w życie wcześniej albo później niż reszta aktu. */
function EntryPlan({ act: a }: { act: LegalAct }) {
  if (!a.entryPlan.length && !a.entryNote) return null;
  return (
    <section aria-labelledby="etapy" className="mt-9">
      <h2 id="etapy" className="h2 rule">Kiedy wchodzi w życie</h2>
      {a.entryNote ? (
        <p className="mt-3">{a.entryNote} <span className="text-muted">(za ISAP)</span></p>
      ) : (
        <ol>
          {a.entryPlan.map(p => (
            <li key={p.date} className="border-b border-line py-3 sm:flex sm:gap-7">
              <span className="block shrink-0 sm:w-[190px]"><b>{fmtLong(p.date)}</b><span className="small block">{effectiveShort(p.date)}</span></span>
              <span className="block min-w-0">{p.what ?? 'pozostałe przepisy'}</span>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}
