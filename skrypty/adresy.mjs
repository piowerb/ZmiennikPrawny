// Adresy strony w plikach: który program z api/ odpowiada za adres i do jakiego pliku trafia odpowiedź.

/** @param {{source:string, destination:string}[]} rewrites */
export function compileRoutes(rewrites) {
  const routes = rewrites.map(({ source, destination }) => {
    const names = [];
    const re = source.replace(/\./g, '\\.').replace(/:([a-z]+)(\((?:[^()]|\\.)*\))?/gi, (_, n, pattern) => { names.push(n); return pattern?.replace(/\\\\\./g, '\\.') || '([^/]+)'; });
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
  if (clean === 'rss') return 'rss.xml';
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

/** Akty sprzed `firstYear` nie mają własnej strony, więc linki prowadzą do nich w aplikacji. */
export const rewriteLinks = (html, site, firstYear) => html
  .replace(/href="(?:https:\/\/app\.zmiennikprawny\.pl)?\/akt\/(\d{4})\/(\d{1,5})"/g, (all, y, p) => (Number(y) < firstYear ? `href="/#/DU/${y}/${p}"` : all))
  .replace(/(href="(?:https:\/\/app\.zmiennikprawny\.pl)?)\/rss"/g, '$1/rss.xml"')
  .replaceAll(new RegExp(`(content="${site}/og/[a-z0-9/-]+)"`, 'g'), '$1.png"');

/** GitHub Pages nie pozwala ustawić nagłówków, więc zasady bezpieczeństwa idą do <meta>. */
export function withCsp(html, csp) {
  if (!csp) return html;
  const rules = csp.split(';').map(r => r.trim()).filter(r => r && !r.startsWith('frame-ancestors')).join('; ');
  return html.replace(/<head>/i, `<head><meta http-equiv="Content-Security-Policy" content="${rules.replace(/"/g, '&quot;')}">`);
}
