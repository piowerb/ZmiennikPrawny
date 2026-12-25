import { useState } from 'react';
import { Bell, BellRing, CalendarPlus, Check, FileText, Link, Share } from 'lucide-react';
import { canShare, shareOrCopy } from '../lib/share';
import { LegalAct } from '../types/LegalAct';
import type { PushState } from '../services/pushService';
import { AiSummary } from './AiSummary';
import { WatchDialog } from './WatchDialog';
import { BackBar, Fact, titleClass } from './ui';
import { comparedLaws, lawTopic, namedLikeLaw } from '../../shared/ustawy.js';
import { Highlight, daysFromToday, effectiveShort, fmtLong, publishedFull } from '../lib/text';

interface Props {
  act: LegalAct;
  /** Akty z ostatnich tygodni: z nich powstaje podgląd w oknie obserwowania */
  recent: LegalAct[];
  search: string;
  /** Obserwowane tematy (małymi literami) */
  topics: string[];
  push: PushState | 'loading';
  pushBusy: boolean;
  pushError: boolean;
  onPush: () => void;
  onBack: () => void;
  /** quiet: bez potwierdzenia na dole ekranu, bo zmianę widać w oknie wyboru */
  onToggleTopic: (topic: string, quiet?: boolean) => void;
  onTag: (tag: string) => void;
  onBody: (body: string) => void;
}

const isapPage = (a: LegalAct) =>
  `https://isap.sejm.gov.pl/isap.nsf/DocDetails.xsp?id=WDU${a.year}${String(a.position).padStart(7, '0')}`;

// Publiczna strona aktu (app.zmiennikprawny.pl/akt/2026/1586) – ładny podgląd linku i dobra dla Google
const PUBLIC = 'https://app.zmiennikprawny.pl';
const actPage = (a: LegalAct) => `${PUBLIC}/akt/${a.year}/${a.position}`;

/** Co pokazuje tablica: zdanie, najważniejsza data i dopisek. Bez daty zostaje samo zdanie. */
function entry(a: LegalAct): { label: string; date?: string; note?: string } {
  if (a.dead) return { label: a.status === 'nieaktualny tekst jednolity' ? 'To nieaktualny tekst jednolity.' : 'Ten akt już nie obowiązuje.' };
  if (!a.effectiveDate) return { label: 'ISAP nie podaje daty wejścia w życie.' };
  const plan = a.entryPlan.map(p => p.date);
  const left = (iso: string) => ({ 0: 'dziś', 1: 'jutro' }[daysFromToday(iso)] ?? effectiveShort(iso));
  if (daysFromToday(a.effectiveDate) <= 0) return {
    label: 'Obowiązuje od', date: a.effectiveDate, note: plan.some(d => daysFromToday(d) > 0) ? 'Część przepisów wejdzie w życie później.' : undefined,
  };
  if (plan.some(d => daysFromToday(d) <= 0)) return { label: 'Część przepisów już obowiązuje, reszta od', date: a.effectiveDate, note: left(a.effectiveDate) };
  if (plan.length) return { label: `Wchodzi w życie w ${plan.length} etapach, pierwszy`, date: plan[0] }; // ile zostało, mówi lista etapów pod datą
  return { label: 'Wchodzi w życie', date: a.effectiveDate, note: left(a.effectiveDate) };
}

export function ActDetail({ act: a, recent, search, topics, push, pushBusy, pushError, onPush, onBack, onToggleTopic, onTag, onBody }: Props) {
  const compared = comparedLaws(a.changes, a.effectiveDate);
  const [choosing, setChoosing] = useState(false);
  const [copied, setCopied] = useState<'sig' | 'link' | null>(null);
  const tags = a.tags.filter(t => t !== 'ogólne');
  // Najbliższy przyszły termin: główny albo jednego z etapów
  const upcoming = [...a.entryPlan.map(p => p.date), a.effectiveDate].some(d => d && daysFromToday(d) >= 0);
  const [kind, ...status] = a.summary.split(' · ');
  // Najpierw ustawy, które ten akt zmienia, potem tematy; temat nazwany jak ustawa zostaje tylko wtedy, gdy ktoś już go obserwuje
  const laws = compared.slice(0, 2);
  const doubled = (t: string) => (a.law ? [a.law] : laws).some(l => namedLikeLaw(t, l)) && !topics.includes(t.toLowerCase());
  const options = [...(a.law ? [a.law.topic] : laws.map(lawTopic)), ...tags.filter(t => !doubled(t))];
  const watching = options.some(t => topics.includes(t.toLowerCase()));

  const flash = (what: 'sig' | 'link') => { setCopied(what); setTimeout(() => setCopied(null), 1800); };
  const copySignature = async () => {
    try { await navigator.clipboard.writeText(a.journalNumber); flash('sig'); } catch { /* schowek niedostępny */ }
  };
  // Na telefonie systemowe menu udostępniania, na komputerze kopiowanie linku
  const share = async () => {
    if (await shareOrCopy({ title: `${a.journalNumber} – ${a.title}`, url: actPage(a) }) === 'copied') flash('link');
  };
  // Jeden temat obserwuje się od razu, przy kilku otwiera się okno z wyborem
  const watch = () => (options.length === 1 ? onToggleTopic(options[0]) : setChoosing(true));

  return (
    <article>
      <BackBar onBack={onBack} />
      <div className="wejscie lg:flex lg:items-start lg:gap-16">
        <div className="min-w-0 lg:flex-1">
          <p className="small mb-1.5 lg:hidden">{a.journalNumber}</p>
          <h1 className={titleClass(a.title)}><Highlight text={a.title.replace(/ - /g, ' – ').replace(/(\d{1,2}) (?=\p{L}+ \d{4} r\.)/gu, '$1\u00a0').replace(/(\d{4}) (?=r\.)/g, '$1\u00a0')} query={search} /></h1>
          <EntryBoard act={a} />

          <div className="mt-3 grid auto-cols-fr grid-flow-col gap-2 sm:flex sm:flex-wrap">
            {a.pdfUrl && <a href={a.pdfUrl} target="_blank" rel="noopener noreferrer" className={`btn-main ${ACTION}`}><FileText size={22} aria-hidden />Tekst (PDF)</a>}
            {upcoming && !a.dead && <a href={`${actPage(a)}/kalendarz.ics`} aria-label="Dodaj do kalendarza" className={ACTION}><CalendarPlus size={22} aria-hidden /><span><span className="max-sm:hidden">Do kalendarza</span><span className="sm:hidden">Kalendarz</span></span></a>}
            {options.length > 0 && <button type="button" onClick={watch} aria-pressed={options.length === 1 ? watching : undefined} aria-haspopup={options.length > 1 ? 'dialog' : undefined} className={ACTION}>{watching ? <BellRing size={22} aria-hidden /> : <Bell size={22} aria-hidden />}{watching ? 'Obserwujesz' : 'Obserwuj'}</button>}
            <button type="button" onClick={share} className={ACTION}>{copied === 'link' ? <Check size={22} aria-hidden /> : canShare() ? <Share size={22} aria-hidden /> : <Link size={22} aria-hidden />}{copied === 'link' ? 'Skopiowano' : canShare() ? 'Udostępnij' : 'Kopiuj link'}</button>
          </div>

          {a.newer && (
            <p className="mt-6 rounded-[10px] bg-soft px-5 py-4">
              {a.newer.kind === 'consolidated' ? 'To pierwotna wersja, bez późniejszych zmian. Najnowszy tekst jednolity: ' : 'Nowszy tekst znajdziesz przy ustawie: '}
              <a href={`#/DU/${a.newer.year}/${a.newer.pos}`} className="link">Dz.U. {a.newer.year} poz.&nbsp;{a.newer.pos}</a>
            </p>
          )}

          {a.law && (
            <div className="mt-6 rounded-[10px] bg-soft px-5 py-4">
              <p><a href={`${PUBLIC}/ustawa/${a.law.slug}`} className="link">{a.law.name}: historia zmian</a> i to, co się dopiero zmieni.</p>
              <button type="button" onClick={() => onToggleTopic(a.law!.topic)} aria-pressed={topics.includes(a.law.topic)} className="-mb-2 flex min-h-[44px] items-center gap-1.5 font-semibold text-green hover:underline">
                {topics.includes(a.law.topic) ? <><Check size={18} aria-hidden />Obserwujesz tę ustawę</> : <><Bell size={18} aria-hidden />Obserwuj tę ustawę</>}
              </button>
            </div>
          )}

          {compared.length > 0 && (
            <p className="mt-6 rounded-[10px] bg-soft px-5 py-4">
              Stare i nowe brzmienie przepisów obok siebie: {compared.map((l, i) => <span key={l.slug}>{i > 0 && ', '}<a href={`${PUBLIC}/ustawa/${l.slug}/porownanie`} className="link">{l.short || l.name}</a></span>)}
            </p>
          )}

          <AiSummary key={a.id} act={a} />
        </div>

        <aside className="mt-12 flex flex-col gap-12 lg:mt-1 lg:w-[300px] lg:shrink-0">
          <dl className="order-2 border-b border-line lg:order-1">
            <Fact label="Sygnatura">
              <span className="flex items-center justify-between gap-4">{a.journalNumber}
                <button type="button" onClick={copySignature} aria-label="Kopiuj sygnaturę" className="link -my-2 min-h-[40px]">{copied === 'sig' ? 'Skopiowano' : 'Kopiuj'}</button>
              </span>
            </Fact>
            <Fact label="Ogłoszenie">{a.publicationKnown ? publishedFull(a.publicationDate) : 'brak daty w ISAP'}</Fact>
            <Fact label="Rodzaj">{kind}</Fact>
            {status.length > 0 && <Fact label="Status">{status.join(' ')}</Fact>}
            <Fact label="Organ">
              <button type="button" onClick={() => onBody(a.issuingBody)} className="link text-left" title="Pokaż wszystkie akty tego organu">{a.issuingBody}</button>
            </Fact>
            <Fact label="Źródło"><a href={isapPage(a)} target="_blank" rel="noopener noreferrer" className="link">Strona aktu w ISAP</a></Fact>
          </dl>

          {tags.length > 0 && (
            <section className="order-1 lg:order-2" aria-labelledby="tematy">
              <h2 id="tematy" className="h2 mb-3">Tematy</h2>
              <ul className="border-b border-line">
                {tags.map(t => {
                  const on = topics.includes(t.toLowerCase());
                  return (
                    <li key={t} className="flex items-center justify-between gap-4 border-t border-line">
                      <button type="button" onClick={() => onTag(t)} className="min-h-[48px] min-w-0 py-2 text-left hover:text-green hover:underline" title="Pokaż akty z tym tematem">{t}</button>
                      <button type="button" onClick={() => onToggleTopic(t)} aria-pressed={on} aria-label={`${on ? 'Obserwujesz' : 'Obserwuj'} temat: ${t}`} className={`flex min-h-[44px] shrink-0 items-center gap-1.5 text-green hover:underline ${on ? 'font-semibold' : ''}`}>
                        {on && <Check size={18} aria-hidden />}{on ? 'Obserwujesz' : 'Obserwuj'}
                      </button>
                    </li>
                  );
                })}
              </ul>
              <p role="status" className="small mt-3">
                {watching ? <a href="#/obserwowane" className="link">{push === 'on' ? 'Zobacz obserwowane' : 'Włącz powiadomienia'}</a> : 'Obserwuj temat, a zobaczysz kolejne akty w jednym miejscu.'}
              </p>
            </section>
          )}
        </aside>
      </div>
      {choosing && <WatchDialog options={options} recent={recent} topics={topics} push={push} pushBusy={pushBusy} pushError={pushError} onToggle={t => onToggleTopic(t, true)} onPush={onPush} onClose={() => setChoosing(false)} />}
    </article>
  );
}

// Na telefonie ikona nad podpisem, cztery w rzędzie; od 640 px zwykły przycisk z ikoną obok
const ACTION = 'btn max-sm:min-h-[66px] max-sm:min-w-0 max-sm:flex-col max-sm:gap-1.5 max-sm:px-0.5 max-sm:text-[12px] max-sm:font-normal max-sm:leading-tight max-sm:tracking-[-.01em] sm:[&>svg]:size-[19px]';

/** Tablica z datą: najważniejsza informacja o akcie. Pod nią terminy przepisów, które wchodzą w życie wcześniej albo później. */
function EntryBoard({ act: a }: { act: LegalAct }) {
  const { label, date, note } = entry(a);
  if (!date) return <p className="mt-6 rounded-2xl bg-soft px-5 py-5 text-lg sm:px-8">{label}</p>;
  const year = date.slice(0, 4);
  return (
    <section aria-labelledby="etapy" className="mt-6 rounded-2xl bg-green px-5 py-5 text-white sm:px-8 sm:py-7">
      <h2 id="etapy" className="sr-only">Kiedy wchodzi w życie</h2>
      <p>
        <span>{label}</span>
        <strong className="mt-1 block text-[clamp(32px,10.4vw,46px)] font-semibold leading-[1.05] tracking-[-.035em] sm:text-[56px] lg:text-[64px]">{fmtLong(date, false)} <span className="text-na-zieleni">{year}</span></strong>
        {note && <span className="mt-2 block text-na-zieleni">{note}</span>}
      </p>
      {a.entryNote ? <p className="mt-5 border-t border-white/25 pt-4">{a.entryNote} <span className="text-na-zieleni">(za ISAP)</span></p>
        : a.entryPlan.length > 0 && (
          <ol className="mt-5">
            {a.entryPlan.map(p => (
              <li key={p.date} className="border-t border-white/25 py-3 last:pb-0 sm:flex sm:gap-6">
                <span className="block shrink-0 font-semibold sm:w-[190px]">{fmtLong(p.date)}<span className="block text-[15px] font-normal text-na-zieleni">{effectiveShort(p.date)}</span></span>
                <span className="block min-w-0">{p.what ?? 'pozostałe przepisy'}</span>
              </li>
            ))}
          </ol>
        )}
    </section>
  );
}
