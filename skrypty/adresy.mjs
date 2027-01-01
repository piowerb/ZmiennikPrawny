// Adresy strony w plikach: który program z api/ odpowiada za adres i do jakiego pliku trafia odpowiedź.

import { FIRST_YEAR } from '../api/_lib.js';

/** @param {{source:string, destination:string}[]} rewrites */
export function compileRoutes(rewrites) {
  const routes = rewrites.map(({ source, destination }) => {
    const names = [];
    // „:rok(\\d{4})” to nazwa i wzór wartości; reszta adresu jest dosłowna, poza grupami w nawiasach
    const re = source.split(/(:[a-z]+(?:\([^()]*\))?)/i).map(part => {
      const m = /^:([a-z]+)(?:\(([^()]*)\))?$/i.exec(part);
      if (!m) return part.replace(/[\\.+*?^${}()|[\]]/g, '\\$&');
      names.push(m[1]);
      return `(${m[2] || '[^/]+'})`;
    }).join('');
    return { re: new RegExp(`^${re}$`), names, destination };
  });
  return path => {
    const [clean, search = ''] = path.split('?');
    for (const { re, names, destination } of routes) {
      const m = re.exec(clean);
      if (!m) continue;
      const values = Object.fromEntries(names.map((n, i) => [n, decodeURIComponent(m[i + 1])]));
      const url = new URL(destination, 'https://x');
      const query = Object.fromEntries([...url.searchParams].map(([k, v]) => [k, v.replace(/^:([a-z]+)$/i, (_, n) => values[n])]));
      return { name: url.pathname.split('/').pop(), query: { ...Object.fromEntries(new URLSearchParams(search)), ...query } };
    }
    return null;
  };
}

/** /akt/2026/1 → akt/2026/1.html, bo GitHub Pages pokazuje taki plik pod adresem bez końcówki. */
export function filePath(path, type) {
  const clean = decodeURIComponent(path.split('?')[0]).replace(/^\/+/, '');
  if (type.startsWith('text/html')) return `${clean || 'index'}.html`;
  if (type.startsWith('image/png')) return `${clean}.png`;
  return clean;
}

const LINK = /\b(?:href|src|content)="([^"]+)"/g;
const local = (link, site) => {
  const s = link.replace(/&amp;/g, '&');
  const path = s.startsWith(`${site}/`) ? s.slice(site.length) : s;
  return path.startsWith('/') && !path.startsWith('//') && !path.startsWith('/#') ? path.split('#')[0] : null;
};

/** Adresy na tej samej stronie, bez tych z parametrami. */
export const linksIn = (html, site) => [...new Set([...html.matchAll(LINK)].map(m => local(m[1], site)).filter(p => p && !p.includes('?')))];

const shift = (iso, days) => new Date(Date.parse(`${iso}T12:00:00Z`) + days * 864e5).toISOString().slice(0, 10);

/**
 * Które strony przygotowujemy: akty i miesiące od 2025 roku (zostają na stałe, żeby Google ich nie gubił) oraz dni od miesiąca wstecz do dwóch lat naprzód.
 * Bez tego „poprzedni dzień” i „poprzedni miesiąc” prowadziłyby generator w nieskończoność.
 * @param {string} path @param {string} today
 */
export function inRange(path, today) {
  const year = /^\/(?:(?:og\/)?akt|akty|vacatio-legis|(?:wyjasnienie|tekst|stare)\/DU)\/(\d{4})(?:\/|$)/.exec(path)?.[1];
  if (year) return Number(year) >= FIRST_YEAR && Number(year) <= Number(today.slice(0, 4)) + 1;
  const day = /^\/kalendarz\/(\d{4}-\d{2}-\d{2})$/.exec(path)?.[1];
  return !day || (day >= shift(today, -31) && day <= shift(today, 730));
}

/** Linki do stron, których nie przygotowujemy: stary akt otwiera aplikacja, a miesiąc albo dzień prowadzi do strony głównej działu. */
export const rewriteLinks = (html, site, today) => html
  .replace(/href="((?:https:\/\/app\.zmiennikprawny\.pl)?)(\/(?:akt|akty|vacatio-legis|kalendarz)\/[\d/-]+)"/g, (all, host, path) => {
    if (inRange(path, today)) return all;
    const [, section, rest] = path.split(/^\/([a-z-]+)\//);
    return section === 'akt' ? `href="${host}/#/DU/${rest}"` : `href="${host}/${section}"`;
  })
  .replaceAll(new RegExp(`(content="${site}/og/[a-z0-9/-]+)"`, 'g'), '$1.png"');

/** GitHub Pages nie pozwala ustawić nagłówków, więc zasady bezpieczeństwa idą do <meta>. */
export function withCsp(html, csp) {
  if (!csp) return html;
  const rules = csp.split(';').map(r => r.trim()).filter(r => r && !r.startsWith('frame-ancestors')).join('; ');
  return html.replace(/<head>/i, `<head><meta http-equiv="Content-Security-Policy" content="${rules.replace(/"/g, '&quot;')}">`);
}

/** Mapa witryny bez stron z noindex i bez takich, których nie ma. @param {string} xml @param {string} site @param {Set<string>} indexed */
export const onlyIndexed = (xml, site, indexed) => xml.replace(/ *<url><loc>([^<]+)<\/loc>.*?<\/url>\n?/g, (row, loc) => (indexed.has(loc.slice(site.length) || '/') ? row : ''));
