import { useState } from 'react';
import { BellIcon, BellRingIcon, CalendarPlusIcon, CheckIcon, ChevronRightIcon, CopyIcon, ExternalLinkIcon, FileTextIcon, LinkIcon, Share2Icon } from 'lucide-react';
import { canShare, shareOrCopy } from '../lib/share';
import { LegalAct } from '../types/LegalAct';
import { TopicIcon } from '../lib/topicIcon';
import { AiSummary } from './AiSummary';
import { CATEGORY_META, Highlight, daysFromToday, effectiveShort, fmt, publishedFull } from '../lib/text';

interface Props {
  act: LegalAct;
  search: string;
  /** Obserwowane tematy (małymi literami) */
  topics: string[];
  pushOn: boolean;
  onToggleTopic: (topic: string) => void;
  onTag: (tag: string) => void;
  onBody: (body: string) => void;
}

const isapPage = (a: LegalAct) =>
  `https://isap.sejm.gov.pl/isap.nsf/DocDetails.xsp?id=WDU${a.year}${String(a.position).padStart(7, '0')}`;

// Publiczna strona aktu (app.zmiennikprawny.pl/akt/2026/1586) – ładny podgląd linku i dobra dla Google
const PUBLIC = 'https://app.zmiennikprawny.pl';
const actPage = (a: LegalAct) => `${PUBLIC}/akt/${a.year}/${a.position}`;

export function ActDetail({ act: a, search, topics, pushOn, onToggleTopic, onTag, onBody }: Props) {
  const [copied, setCopied] = useState<'sig' | 'link' | null>(null);
  const cat = CATEGORY_META[a.category];
  const tags = a.tags.filter(t => t !== 'ogólne');
  // Najbliższy przyszły termin: główny albo jednego z etapów
  const calendarDate = [...a.entryPlan.map(p => p.date), a.effectiveDate].find(d => d && daysFromToday(d) >= 0);
  const watching = tags.filter(t => topics.includes(t.toLowerCase())).join(', ');

  const copy = async (text: string, what: 'sig' | 'link') => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(what);
      setTimeout(() => setCopied(null), 1800);
    } catch {
      /* schowek niedostępny – nic nie robimy */
    }
  };

  // Na telefonie systemowe menu udostępniania, na komputerze kopiowanie linku
  const sharing = canShare();
  const share = async () => {
    const r = await shareOrCopy({ title: `${a.journalNumber} – ${a.title}`, url: actPage(a) });
    if (r === 'copied') {
      setCopied('link');
      setTimeout(() => setCopied(null), 1800);
    }
  };

  const secondaryBtn =
    'flex items-center justify-center gap-2 min-h-[44px] px-4 rounded-xl border border-gray-200 text-sm font-medium text-gray-800 hover:border-[#005130] hover:text-[#005130] dark:border-[#3a4640] dark:text-[#f0f3f1] dark:hover:border-[#6fd3a2] dark:hover:text-[#6fd3a2] transition-colors';

  return (
    <article className="p-5 space-y-5">
      <div className="flex flex-wrap items-center gap-1.5">
        <span className={`text-xs px-2.5 py-1 rounded-full font-medium ${cat.cls}`}>{cat.label}</span>
        {a.isNew && (
          <span className="text-xs px-2.5 py-1 rounded-full font-medium bg-[#e6f4ed] text-[#005130] dark:bg-[#1d4631] dark:text-[#6fd3a2]">Nowy</span>
        )}
      </div>

      <h1 className="text-lg sm:text-2xl font-bold leading-snug text-gray-900 dark:text-[#f0f3f1]">
        <Highlight text={a.title} query={search} />
      </h1>

      <dl className="grid grid-cols-2 gap-2 sm:gap-3">
        <Info label="Sygnatura" value={a.journalNumber} />
        <Info label="Publikacja" value={a.publicationKnown ? publishedFull(a.publicationDate) : 'brak danych w ISAP'} />
        <Info
          label="Wejście w życie"
          value={a.effectiveDate ? `${fmt(a.effectiveDate)} (${a.dead ? 'już nie obowiązuje' : effectiveShort(a.effectiveDate)})` : 'brak danych w ISAP'}
        />
        <div className="p-3 sm:p-4 rounded-xl bg-gray-50 dark:bg-[#202825]">
          <dt className="text-xs text-gray-500 dark:text-[#b4beb8] mb-1">Organ wydający</dt>
          <dd className="text-sm sm:text-base">
            <button onClick={() => onBody(a.issuingBody)} className="text-sm sm:text-base font-semibold text-left text-[#005130] dark:text-[#6fd3a2] hover:underline underline-offset-2" title="Pokaż wszystkie akty tego organu">
              {a.issuingBody}
            </button>
          </dd>
        </div>
      </dl>

      {!a.dead && <EntryPlan act={a} />}

      {a.newer && (
        <a href={`#/DU/${a.newer.year}/${a.newer.pos}`} className="flex items-center gap-3 p-3 sm:p-4 rounded-xl border border-amber-200 bg-amber-50 text-amber-900 hover:border-amber-400 dark:border-amber-900/60 dark:bg-amber-950/40 dark:text-amber-200 dark:hover:border-amber-700 transition-colors">
          <span className="flex-1 text-sm">
            <span className="block font-semibold">
              {a.newer.kind === 'consolidated' ? 'Najnowszy tekst jednolity' : 'Ustawa, której dotyczył ten tekst'}: Dz.U. {a.newer.year} poz.&nbsp;{a.newer.pos}
            </span>
            {a.newer.kind === 'consolidated' ? 'Tu widzisz pierwotną wersję, bez późniejszych zmian.' : 'Ten tekst jednolity jest już nieaktualny. Nowszy znajdziesz przy ustawie.'}
          </span>
          <ChevronRightIcon className="w-5 h-5 shrink-0" aria-hidden />
        </a>
      )}

      <AiSummary key={a.id} act={a} />

      {tags.length > 0 && (
        <div>
          <h2 className="text-sm font-semibold text-gray-500 dark:text-[#b4beb8]">Tematy</h2>
          <p className="text-xs mt-0.5 mb-2 text-gray-500 dark:text-[#b4beb8]">Dzwonek dodaje temat do obserwowanych.</p>
          <div className="flex flex-wrap gap-2">
            {tags.map(t => {
              const on = topics.includes(t.toLowerCase());
              return (
                <span key={t} className="inline-flex items-stretch rounded-full bg-[#e6f4ed] text-[#005130] dark:bg-[#1d4631] dark:text-[#6fd3a2]">
                  <button onClick={() => onTag(t)} className="inline-flex items-center gap-1.5 min-h-[40px] pl-3 pr-2 rounded-l-full text-sm hover:bg-[#d3ecdf] dark:hover:bg-[#25573e]" title="Pokaż akty z tym tematem">
                    <TopicIcon topic={t} />
                    {t}
                  </button>
                  <button onClick={() => onToggleTopic(t)} aria-pressed={on} aria-label={`Obserwuj temat: ${t}`} title={on ? 'Przestań obserwować' : 'Obserwuj ten temat'}
                    className={`grid place-items-center w-10 rounded-r-full border-l border-white dark:border-[#151a18] ${on ? 'bg-[#005130] text-white dark:bg-[#1f7a52]' : 'hover:bg-[#d3ecdf] dark:hover:bg-[#25573e]'}`}>
                    {on ? <BellRingIcon className="w-4 h-4" aria-hidden /> : <BellIcon className="w-4 h-4" aria-hidden />}
                  </button>
                </span>
              );
            })}
          </div>
          <p role="status" className="text-sm text-gray-600 dark:text-[#b4beb8]">
            {watching && (
              <span className="block mt-2">
                Obserwujesz: {watching}.{' '}
                <a href="#/obserwowane" className="font-medium text-[#005130] dark:text-[#6fd3a2] underline underline-offset-2">{pushOn ? 'Zobacz obserwowane' : 'Włącz powiadomienia'}</a>
              </span>
            )}
          </p>
        </div>
      )}

      <div>
        <h2 className="text-sm font-semibold text-gray-500 dark:text-[#b4beb8] mb-1">Rodzaj i status</h2>
        <p className="text-gray-800 dark:text-[#d8dfda]">{a.summary}</p>
      </div>

      <div className="space-y-2 pt-1">
        {a.pdfUrl && (
          <a href={a.pdfUrl} target="_blank" rel="noopener noreferrer" className="flex items-center justify-center gap-2 w-full min-h-[48px] rounded-xl font-medium text-white bg-[#005130] hover:bg-[#003d24] dark:bg-[#1f7a52] dark:hover:bg-[#25905f] shadow-sm transition-colors">
            <FileTextIcon className="w-5 h-5" /> Pobierz PDF
          </a>
        )}
        {calendarDate && (
          <a href={`${actPage(a)}/kalendarz.ics`} className={`${secondaryBtn} w-full`} title="Wydarzenie w dniu wejścia w życie, z przypomnieniem dzień wcześniej">
            <CalendarPlusIcon className="w-4 h-4" /> {a.entryPlan.length ? 'Dodaj terminy do kalendarza' : `Dodaj do kalendarza (${fmt(calendarDate)})`}
          </a>
        )}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
          <a href={isapPage(a)} target="_blank" rel="noopener noreferrer" className={secondaryBtn}>
            <ExternalLinkIcon className="w-4 h-4" /> Strona w ISAP
          </a>
          <button onClick={() => copy(a.journalNumber, 'sig')} className={secondaryBtn}>
            {copied === 'sig' ? <CheckIcon className="w-4 h-4" /> : <CopyIcon className="w-4 h-4" />}
            {copied === 'sig' ? 'Skopiowano' : 'Kopiuj sygnaturę'}
          </button>
          <button onClick={share} className={secondaryBtn}>
            {copied === 'link' ? <CheckIcon className="w-4 h-4" /> : sharing ? <Share2Icon className="w-4 h-4" /> : <LinkIcon className="w-4 h-4" />}
            {copied === 'link' ? 'Skopiowano' : sharing ? 'Udostępnij' : 'Kopiuj link'}
          </button>
        </div>
      </div>
    </article>
  );
}

/** Terminy przepisów, które wchodzą w życie wcześniej albo później niż reszta aktu. */
function EntryPlan({ act: a }: { act: LegalAct }) {
  if (!a.entryPlan.length && !a.entryNote) return null;
  return (
    <section aria-labelledby="etapy">
      <h2 id="etapy" className="text-base font-semibold text-gray-900 dark:text-[#f0f3f1]">{a.entryPlan.length ? 'Wejście w życie etapami' : 'Uwaga o wejściu w życie'}</h2>
      {a.entryNote ? (
        <p className="mt-1 text-sm sm:text-base text-gray-700 dark:text-[#d8dfda]">{a.entryNote} <span className="text-gray-500 dark:text-[#b4beb8]">(za ISAP)</span></p>
      ) : (
        <ol className="mt-2 border-t border-gray-900 dark:border-[#b4beb8]">
          {a.entryPlan.map(p => (
            <li key={p.date} className="py-2.5 sm:flex sm:gap-6 border-b border-gray-200 dark:border-[#3a4640] text-sm sm:text-base">
              <span className="block sm:w-56 shrink-0">
                <strong className="font-semibold text-gray-900 dark:text-[#f0f3f1]">{fmt(p.date)}</strong>{' '}
                <span className="text-gray-500 dark:text-[#b4beb8]">{effectiveShort(p.date)}</span>
              </span>
              <span className="text-gray-700 dark:text-[#d8dfda]">{p.what ?? 'pozostałe przepisy'}</span>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}

function Info({ label, value }: { label: string; value: string }) {
  return (
    <div className="p-3 sm:p-4 rounded-xl bg-gray-50 dark:bg-[#202825]">
      <dt className="text-xs text-gray-500 dark:text-[#b4beb8] mb-1">{label}</dt>
      <dd className="text-sm sm:text-base font-semibold text-gray-900 dark:text-[#f0f3f1]">{value}</dd>
    </div>
  );
}
