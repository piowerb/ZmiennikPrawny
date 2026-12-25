import { useEffect, useRef } from 'react';
import type { ReactNode } from 'react';
import { LockIcon } from 'lucide-react';
import logo from '../../imports/logo_zmiennikprawny_144.webp';

// Obrazkowa instrukcja instalacji w Safari na Macu.
// Rysunki są odtworzone w HTML/CSS na wzór systemu – bez logo Apple i bez ikon cudzych aplikacji
// (w Docku stoją neutralne szare kafelki).

const SYS = { fontFamily: '-apple-system, "Hanken Grotesk", system-ui, sans-serif' };
const WALL = { background: '#c5d3cb' };
const GREEN = '#005130';

// Neutralne „ikony aplikacji”: zwykłe szare kafelki, żeby wyróżniała się tylko ikona ZmiennikaPrawnego
const TILES = ['#8fa399', '#a9b8b0', '#9aaba2', '#b6c3bc'];
const Tile = ({ i, size }: { i: number; size: number }) => (
  <span className="block flex-none" style={{ width: size, height: size, borderRadius: size * 0.23, background: TILES[i % TILES.length] }} />
);
const AppIcon = ({ size }: { size: number }) => (
  <img src={logo} alt="" className="block flex-none shadow-sm" style={{ width: size, height: size }} />
);

// Kursor myszy wskazuje, gdzie kliknąć
const Cursor = ({ className = '' }: { className?: string }) => (
  <svg viewBox="0 0 12 18" className={`absolute w-[9px] h-[14px] drop-shadow ${className}`} aria-hidden>
    <path d="M1 1v14l3.6-3.4 2.3 5.2 2.2-1-2.3-5.1H12z" fill="#000" stroke="#fff" strokeWidth="1.2" strokeLinejoin="round" />
  </svg>
);
// ── Mac ─────────────────────────────────────────────────────────────

function MenuBar({ open }: { open?: boolean }) {
  return (
    <div className="relative flex items-center gap-[7px] h-[15px] px-2 bg-white/75 backdrop-blur text-[8px] text-black/85" style={SYS}>
      <span className="font-bold">Safari</span>
      <span className={`px-[4px] rounded-[3px] ${open ? 'text-white' : ''}`} style={open ? { background: GREEN } : undefined}>Plik</span>
      <span>Edycja</span><span>Widok</span><span className="hidden sm:inline">Historia</span>
    </div>
  );
}

function SafariWindow() {
  return (
    <div className="absolute left-3 right-3 top-[24px] bottom-[-6px] rounded-t-[6px] bg-white shadow-lg overflow-hidden" style={SYS}>
      <div className="flex items-center gap-[3px] h-[16px] px-[6px] bg-[#f3f3f3] border-b border-black/10">
        <span className="w-[5px] h-[5px] rounded-full bg-[#ff5f57]" /><span className="w-[5px] h-[5px] rounded-full bg-[#febc2e]" /><span className="w-[5px] h-[5px] rounded-full bg-[#28c840]" />
        <span className="mx-auto flex items-center gap-[2px] rounded-[4px] bg-black/[.06] px-[6px] h-[10px] text-[6.5px] text-black/60"><LockIcon className="w-[6px] h-[6px]" aria-hidden />app.zmiennikprawny.pl</span>
      </div>
      <div className="p-[6px] space-y-[3px]">
        <span className="block h-[4px] w-1/2 rounded bg-[#005130]/70" /><span className="block h-[3px] w-4/5 rounded bg-black/10" /><span className="block h-[3px] w-3/5 rounded bg-black/10" />
      </div>
    </div>
  );
}

function MacStep1() {
  return (
    <div className="relative h-full" style={WALL}>
      <SafariWindow />
      <div className="absolute inset-x-0 top-0"><MenuBar open /></div>
      <Cursor className="left-[60px] top-[9px]" />
    </div>
  );
}

function MacStep2() {
  const Item = ({ children, k, hl }: { children: ReactNode; k?: string; hl?: boolean }) => (
    <div className={`flex items-center justify-between h-[12px] px-[6px] mx-[3px] rounded-[3px] ${hl ? 'text-white' : 'text-black/85'}`} style={hl ? { background: GREEN } : undefined}>
      <span>{children}</span>{k && <span className={hl ? 'text-white/80' : 'text-black/40'}>{k}</span>}
    </div>
  );
  return (
    <div className="relative h-full" style={WALL}>
      <SafariWindow />
      <div className="absolute inset-x-0 top-0"><MenuBar open /></div>
      <div className="absolute left-[30px] top-[15px] w-[118px] py-[3px] rounded-[5px] bg-white/95 backdrop-blur shadow-xl ring-1 ring-black/10 text-[7.5px]" style={SYS}>
        <Item k="⌘N">Nowe okno</Item>
        <Item k="⌘T">Nowa karta</Item>
        <div className="my-[2px] mx-[8px] h-px bg-black/10" />
        <Item>Udostępnij</Item>
        <Item hl>Dodaj do Docka…</Item>
        <Item k="⌘P">Drukuj…</Item>
      </div>
      <Cursor className="left-[118px] top-[66px]" />
    </div>
  );
}

function MacStep3() {
  return (
    <div className="relative h-full" style={WALL}>
      <div className="absolute left-4 right-4 top-[10px] h-[54px] rounded-[6px] bg-white shadow-lg overflow-hidden" style={SYS}>
        <div className="flex items-center gap-[3px] h-[14px] px-[6px] bg-[#f3f3f3] border-b border-black/10">
          <span className="w-[5px] h-[5px] rounded-full bg-[#ff5f57]" /><span className="w-[5px] h-[5px] rounded-full bg-[#febc2e]" /><span className="w-[5px] h-[5px] rounded-full bg-[#28c840]" />
          <span className="mx-auto text-[7px] font-semibold text-black/70">ZmiennikPrawny</span>
        </div>
        <div className="p-[6px] space-y-[3px]">
          <span className="block h-[4px] w-1/2 rounded bg-[#005130]/70" /><span className="block h-[3px] w-4/5 rounded bg-black/10" />
        </div>
      </div>
      <div className="absolute inset-x-0 bottom-[4px] flex justify-center">
        <div className="flex items-end gap-[4px] px-[5px] pt-[4px] pb-[5px] rounded-[9px] bg-white/35 backdrop-blur ring-1 ring-white/40">
          <Tile i={0} size={17} /><Tile i={2} size={17} /><Tile i={3} size={17} />
          <span className="relative"><AppIcon size={17} /><span className="absolute left-1/2 -bottom-[4px] -translate-x-1/2 w-[3px] h-[3px] rounded-full bg-black/60" /></span>
          <Tile i={5} size={17} /><Tile i={4} size={17} />
        </div>
      </div>
    </div>
  );
}

const STEPS: { pic: ReactNode; text: string }[] = [
  { pic: <MacStep1 />, text: 'Otwórz menu Plik' },
  { pic: <MacStep2 />, text: 'Wybierz „Dodaj do Docka”' },
  { pic: <MacStep3 />, text: 'Otwieraj z Docka' },
];

/** Okienko z instrukcją. Zamyka je przycisk, Esc i kliknięcie obok. */
export function InstallGuide({ onClose }: { onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => { ref.current?.showModal(); }, []);
  const close = () => ref.current?.close();
  return (
    <dialog ref={ref} className="arkusz arkusz-instalacja text-ink" aria-labelledby="instalacja" onClose={onClose} onClick={e => { if (e.target === e.currentTarget) close(); }}>
      <div className="p-5 pb-[max(20px,env(safe-area-inset-bottom))] sm:p-8">
        <h2 id="instalacja" className="h2">Zainstaluj na Macu</h2>
        <p className="small mt-1">ZmiennikPrawny otworzy się wtedy jak zwykła aplikacja, we własnym oknie.</p>
        <ol className="mt-6 grid grid-cols-3 gap-2.5 sm:gap-4">
          {STEPS.map((s, i) => (
            <li key={i}>
              <div className="h-28 w-full select-none overflow-hidden rounded-xl border border-line" aria-hidden>{s.pic}</div>
              <p className="mt-3 text-[15px] leading-snug"><b className="font-semibold">{i + 1}.</b> {s.text}</p>
            </li>
          ))}
        </ol>
        <div className="mt-7 flex sm:justify-end"><button type="button" onClick={close} className="btn btn-main max-sm:flex-1">Gotowe</button></div>
      </div>
    </dialog>
  );
}
