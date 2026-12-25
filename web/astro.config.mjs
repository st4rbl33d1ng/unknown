import { defineConfig } from 'astro/config';

export default defineConfig({
  site: 'https://unknown-f0b.pages.dev',
  base: '/',
  output: 'static',
  vite: {
    build: {
      // Los fonts autoalojados deben servirse como archivos propios (/_astro)
      // para cumplir `font-src 'self'`; nunca como data: URIs inline.
      assetsInlineLimit: 0,
    },
  },
});
