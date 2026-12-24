// Powiadomienia push o nowych aktach w obserwowanych tematach.
// Na serwer trafia tylko adres subskrypcji przeglądarki i lista tematów – bez konta i danych osobowych.

import { topicLabel } from '../../shared/ustawy.js';

const WORKER = 'https://ai.zmiennikprawny.pl';
const TIMEOUT_MS = 15000;

export type PushState =
  | 'unsupported'   // przeglądarka nie obsługuje powiadomień
  | 'ios-install'   // iPhone/iPad: najpierw trzeba dodać aplikację do ekranu początkowego
  | 'denied'        // użytkownik zablokował powiadomienia w przeglądarce
  | 'off'
  | 'on';

const isIOS = () =>
  /iPad|iPhone|iPod/.test(navigator.userAgent) ||
  (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);

const isStandalone = () =>
  window.matchMedia?.('(display-mode: standalone)').matches ||
  (navigator as Navigator & { standalone?: boolean }).standalone === true;

function supported(): PushState | null {
  const ok = 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
  if (ok) return null;
  return isIOS() && !isStandalone() ? 'ios-install' : 'unsupported';
}

async function call(path: string, init?: RequestInit) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), TIMEOUT_MS);
  try {
    const res = await fetch(`${WORKER}${path}`, { ...init, signal: ctrl.signal });
    if (!res.ok) throw new Error(`push ${path}: HTTP ${res.status}`);
    return res.json();
  } finally {
    clearTimeout(timer);
  }
}

const post = (path: string, body: unknown) =>
  call(path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });

function keyToBytes(b64url: string): ArrayBuffer {
  const b64 = b64url.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((b64url.length + 3) % 4);
  return Uint8Array.from(atob(b64), c => c.charCodeAt(0)).buffer as ArrayBuffer;
}

async function currentSubscription(): Promise<PushSubscription | null> {
  const reg = await navigator.serviceWorker.getRegistration('/');
  return (await reg?.pushManager.getSubscription()) ?? null;
}

export async function getPushState(): Promise<PushState> {
  const unsupported = supported();
  if (unsupported) return unsupported;
  if (Notification.permission === 'denied') return 'denied';
  try {
    return (await currentSubscription()) && Notification.permission === 'granted' ? 'on' : 'off';
  } catch {
    return 'off';
  }
}

/** Prosi o zgodę, zapisuje subskrypcję i wysyła tematy. Musi być wywołane po kliknięciu. */
export async function enablePush(topics: string[], weekly = false): Promise<PushState> {
  const unsupported = supported();
  if (unsupported) return unsupported;
  const permission = await Notification.requestPermission();
  if (permission === 'denied') return 'denied';
  if (permission !== 'granted') return 'off';

  const reg = await navigator.serviceWorker.register('/sw.js', { scope: '/' });
  await navigator.serviceWorker.ready;
  let sub = await reg.pushManager.getSubscription();
  if (!sub) {
    const { key } = await call('/push/key');
    sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyToBytes(key) });
  }
  await post('/push/subscribe', { endpoint: sub.endpoint, topics, weekly });
  return 'on';
}

/** Pierwsze powiadomienie zaraz po włączeniu: pokazuje je samo urządzenie, żeby było widać, że wszystko działa. */
export async function showWelcome(topics: string[]): Promise<void> {
  try {
    const reg = await navigator.serviceWorker.ready;
    const more = topics.length - 3;
    await reg.showNotification('Powiadomienia działają', {
      body: `Damy znać o nowych aktach z tematów: ${topics.slice(0, 3).map(topicLabel).join(', ')}${more > 0 ? ` i ${more} ${more === 1 ? 'innego' : 'innych'}` : ''}.`,
      icon: '/icon-192.png', tag: 'zp-start', data: { url: '/#/obserwowane' },
    });
  } catch (e) { console.warn('Powiadomienie powitalne', e); }
}

/** Aktualizuje tematy i podsumowanie tygodnia na serwerze (gdy powiadomienia są włączone). */
export async function syncPushTopics(topics: string[], weekly = false): Promise<void> {
  const sub = await currentSubscription();
  if (sub) await post('/push/subscribe', { endpoint: sub.endpoint, topics, weekly });
}

export async function disablePush(): Promise<PushState> {
  const sub = await currentSubscription();
  if (sub) {
    const endpoint = sub.endpoint;
    await sub.unsubscribe();
    await post('/push/unsubscribe', { endpoint }).catch(() => { /* wpis i tak wygaśnie przy pierwszej wysyłce */ });
  }
  return 'off';
}
