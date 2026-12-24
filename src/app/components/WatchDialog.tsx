import { useEffect, useRef } from 'react';
import type { PushState } from '../services/pushService';

const SAVED: Record<PushState | 'loading', string> = {
  on: 'Zapisane. Damy znać, gdy pojawi się nowy akt.',
  off: 'Zapisane. Możemy też wysłać powiadomienie, gdy pojawi się nowy akt.',
  denied: 'Zapisane. Powiadomienia są zablokowane w ustawieniach przeglądarki.',
  'ios-install': 'Zapisane. Jak włączyć powiadomienia na iPhonie, przeczytasz w „Tematach”.',
  unsupported: 'Zapisane.',
  loading: 'Zapisane.',
};

/** Wybór tematów aktu: na telefonie wysuwa się z dołu, na komputerze stoi na środku. */
export function WatchDialog({ tags, topics, push, pushBusy, pushError, onToggle, onPush, onClose }: {
  tags: string[]; topics: string[]; push: PushState | 'loading'; pushBusy: boolean; pushError: boolean;
  onToggle: (topic: string) => void; onPush: () => void; onClose: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => { ref.current?.showModal(); }, []);
  const watching = tags.some(t => topics.includes(t.toLowerCase()));
  const close = () => ref.current?.close();

  return (
    <dialog ref={ref} className="arkusz" aria-labelledby="co-obserwowac" onClose={onClose} onClick={e => { if (e.target === e.currentTarget) close(); }}>
      <div className="p-5 pb-[max(20px,env(safe-area-inset-bottom))] sm:p-6">
        <h2 id="co-obserwowac" className="h2">Co chcesz obserwować?</h2>
        <p className="small mb-4 mt-1">Nowe akty z wybranych tematów zobaczysz w zakładce „Tematy”.</p>
        <ul className="border-b border-line">
          {tags.map(t => (
            <li key={t} className="border-t border-line">
              <label className="flex min-h-[56px] cursor-pointer items-center justify-between gap-5 py-2">
                {t}<input type="checkbox" className="switch" checked={topics.includes(t.toLowerCase())} onChange={() => onToggle(t)} />
              </label>
            </li>
          ))}
        </ul>
        <p role="status" className="small min-h-[44px] pt-3">
          {!watching ? 'Bez konta i bez e-maila.' : pushError ? 'Nie udało się włączyć powiadomień. Spróbuj ponownie za chwilę.' : SAVED[push]}
        </p>
        <div className="mt-2 flex flex-wrap gap-2 [&>*]:flex-1">
          {watching && push === 'off' && <button type="button" onClick={onPush} disabled={pushBusy} className="btn whitespace-nowrap">Włącz powiadomienia</button>}
          <button type="button" onClick={close} className="btn btn-main">Gotowe</button>
        </div>
      </div>
    </dialog>
  );
}
