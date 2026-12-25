import { useEffect, useRef } from 'react';
import { lawIdOf, topicLabel } from '../../shared/ustawy.js';
import { fitsTopic, fmtLong, listTitle } from '../lib/text';
import type { PushState } from '../services/pushService';
import type { LegalAct } from '../types/LegalAct';

const SAVED: Record<PushState | 'loading', string> = {
  on: 'Zapisane. Damy znać, gdy pojawi się nowy akt.',
  off: 'Zapisane. Możemy też wysłać powiadomienie, gdy pojawi się nowy akt.',
  denied: 'Zapisane. Powiadomienia są zablokowane w ustawieniach przeglądarki.',
  'ios-install': 'Zapisane. Jak włączyć powiadomienia na iPhonie, przeczytasz w „Tematach”.',
  unsupported: 'Zapisane.',
  loading: 'Zapisane.',
};

/** Wybór tego, co obserwować: na telefonie wysuwa się z dołu, na komputerze obok stoi podgląd ostatnich aktów. */
export function WatchDialog({ intro = 'Nowe akty zobaczysz w zakładce „Tematy”.', nameOf = topicLabel, options, recent, topics, push, pushBusy, pushError, onToggle, onPush, onClose }: {
  intro?: string; nameOf?: (topic: string) => string; options: string[]; recent: LegalAct[]; topics: string[]; push: PushState | 'loading'; pushBusy: boolean; pushError: boolean;
  onToggle: (topic: string) => void; onPush: () => void; onClose: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => { ref.current?.showModal(); }, []);
  const chosen = options.filter(t => topics.includes(t.toLowerCase()));
  const close = () => ref.current?.close();
  const preview = recent.filter(a => (chosen.length ? chosen : options).some(t => fitsTopic(a, t.toLowerCase()))).slice(0, 4);

  return (
    <dialog ref={ref} className="arkusz arkusz-szeroki" aria-labelledby="co-obserwowac" onClose={onClose} onClick={e => { if (e.target === e.currentTarget) close(); }}>
      <div className="lg:grid lg:min-h-[440px] lg:grid-cols-2">
        <div className="flex flex-col p-5 pb-[max(20px,env(safe-area-inset-bottom))] sm:p-6 lg:p-8">
          <h2 id="co-obserwowac" className="h2">Co chcesz obserwować?</h2>
          <p className="small mb-4 mt-1">{intro}</p>
          <ul className="border-b border-line">
            {options.map(t => (
              <li key={t} className="border-t border-line">
                <label className="flex min-h-[56px] cursor-pointer items-center justify-between gap-5 py-2">
                  <span>{nameOf(t)}{lawIdOf(t) && <span className="small block">każda zmiana tej ustawy</span>}</span>
                  <input type="checkbox" className="switch" checked={topics.includes(t.toLowerCase())} onChange={() => onToggle(t)} />
                </label>
              </li>
            ))}
          </ul>
          <p role="status" className="small min-h-[60px] pt-3">
            {!chosen.length ? 'Bez konta i bez e-maila.' : pushError ? 'Nie udało się włączyć powiadomień. Spróbuj ponownie za chwilę.' : SAVED[push]}
          </p>
          <div className="mt-2 flex flex-wrap gap-2 lg:mt-auto lg:pt-4 [&>*]:flex-1">
            {chosen.length > 0 && push === 'off' && <button type="button" onClick={onPush} disabled={pushBusy} className="btn whitespace-nowrap">Włącz powiadomienia</button>}
            <button type="button" onClick={close} className="btn btn-main">Gotowe</button>
          </div>
        </div>
        <section aria-labelledby="podglad" className="hidden bg-soft p-8 lg:block">
          <h3 id="podglad" className="small">{chosen.length ? 'Ostatnio w tym, co obserwujesz' : 'Ostatnio w tych tematach'}</h3>
          {preview.length > 0 ? (
            <ul className="mt-2">
              {preview.map(a => (
                <li key={a.id} className="border-t border-line py-3 first:border-0">
                  <span className="line-clamp-2">{listTitle(a.title)}</span>
                  <span className="small">{fmtLong(a.publicationDate)}</span>
                </li>
              ))}
            </ul>
          ) : recent.length > 0 && <p className="mt-3">Przez ostatnie 30 dni nic nowego nie ogłoszono.</p>}
        </section>
      </div>
    </dialog>
  );
}
