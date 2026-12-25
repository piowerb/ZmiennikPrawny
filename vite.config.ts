import { defineConfig, type Plugin } from 'vite';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { notFoundPage } from './api/_lib.js';

/** Style (9 KB po kompresji) trafiają prosto do index.html, więc ekran nie czeka na osobny plik. */
const inlineCss = (): Plugin => ({
  name: 'inline-css',
  apply: 'build',
  enforce: 'post',
  generateBundle(_, bundle) {
    const html = bundle['index.html'];
    if (html?.type !== 'asset') return;
    html.source = String(html.source).replace(/<link rel="stylesheet"[^>]*href="\/([^"]+\.css)"[^>]*>/g, (tag, file) => {
      const css = bundle[file];
      if (css?.type !== 'asset') return tag;
      delete bundle[file];
      return `<style>${css.source}</style>`;
    });
  },
});

/** Strona 404 powstaje z tego samego szablonu co strony publiczne, więc menu i stopka są zawsze aktualne. */
const notFoundHtml = (): Plugin => ({
  name: '404-html',
  apply: 'build',
  generateBundle() {
    this.emitFile({ type: 'asset', fileName: '404.html', source: notFoundPage() });
  },
});

export default defineConfig({ plugins: [react(), tailwindcss(), inlineCss(), notFoundHtml()] });
