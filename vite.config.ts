import { defineConfig, type Plugin } from 'vite';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';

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

export default defineConfig({ plugins: [react(), tailwindcss(), inlineCss()] });
