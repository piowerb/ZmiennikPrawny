// ZmiennikPrawny – service worker tylko do powiadomień push (nie zapisuje stron w pamięci podręcznej).
//
// Serwer wysyła „pusty” sygnał push; po jego otrzymaniu pytamy Workera, co pokazać.
// Gdy to się nie uda, i tak pokazujemy ogólne powiadomienie (przeglądarki tego wymagają).

const WORKER = 'https://ai.zmiennikprawny.pl';

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', event => event.waitUntil(self.clients.claim()));

async function pushId(endpoint) {
  const h = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(endpoint));
  return [...new Uint8Array(h)].slice(0, 16).map(b => b.toString(16).padStart(2, '0')).join('');
}

// 1 nowy akt, 2–4 nowe akty, 5+ nowych aktów
function plural(n) {
  if (n === 1) return '1 nowy akt';
  const d = n % 10, dd = n % 100;
  return `${n} ${d >= 2 && d <= 4 && (dd < 12 || dd > 14) ? 'nowe akty' : 'nowych aktów'}`;
}

// Podsumowanie tygodnia (poniedziałek rano, tylko gdy ktoś je włączył)
function weeklyNotification(d) {
  const total = d.total || 0;
  const ustawy = d.ustawy || 0;
  const u = ustawy === 1 ? '1 ustawa' : `${ustawy} ${ustawy % 10 >= 2 && ustawy % 10 <= 4 && (ustawy % 100 < 12 || ustawy % 100 > 14) ? 'ustawy' : 'ustaw'}`;
  const mine = d.mine || 0;
  const body = `${plural(total)} w Dzienniku Ustaw${ustawy ? `, w tym ${u}` : ''}.`
    + (mine ? ` W Twoich tematach: ${mine} (${(d.topics || []).join(', ')}).` : ' W Twoich tematach nic nowego.');
  return { title: 'Podsumowanie tygodnia', body, url: mine ? '/#/obserwowane' : '/', tag: 'zp-tydzien' };
}

async function buildNotification() {
  const fallback = {
    title: 'Nowe akty w obserwowanych tematach',
    body: 'Otwórz ZmiennikPrawny, żeby zobaczyć szczegóły.',
    url: '/#/obserwowane',
  };
  try {
    const sub = await self.registration.pushManager.getSubscription();
    if (!sub) return fallback;
    const res = await fetch(`${WORKER}/push/new?id=${await pushId(sub.endpoint)}`);
    if (!res.ok) return fallback;
    const data = await res.json();
    if (data.weekly) return weeklyNotification(data);
    const acts = data.acts || [];
    const total = Math.max(data.total || 0, acts.length);
    if (total === 1) {
      return { title: `Nowy akt: ${acts[0].topic}`, body: acts[0].title, url: `/#/${acts[0].eli}` };
    }
    if (total > 1) {
      const topics = [...new Set(acts.map(a => a.topic))].slice(0, 3).join(', ');
      return { title: `${plural(total)} w Twoich tematach`, body: `${topics}: ${acts[0].title}`, url: '/#/obserwowane' };
    }
  } catch {
    /* brak sieci – zostaje ogólne powiadomienie */
  }
  return fallback;
}

self.addEventListener('push', event => {
  event.waitUntil(buildNotification().then(n =>
    self.registration.showNotification(n.title, {
      body: n.body.length > 180 ? `${n.body.slice(0, 177)}…` : n.body,
      icon: '/icon-192.png',
      tag: n.tag || 'zp-nowe-akty',
      renotify: true,
      lang: 'pl',
      data: { url: n.url },
    }),
  ));
});

self.addEventListener('notificationclick', event => {
  event.notification.close();
  const url = new URL(event.notification.data?.url || '/', self.location.origin).href;
  event.waitUntil((async () => {
    const wins = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    const win = wins.find(w => new URL(w.url).origin === self.location.origin);
    if (win) {
      await win.focus();
      return win.navigate(url).catch(() => self.clients.openWindow(url));
    }
    return self.clients.openWindow(url);
  })());
});
