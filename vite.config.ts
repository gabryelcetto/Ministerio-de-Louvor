import { readFileSync } from 'node:fs';
import { fileURLToPath, URL } from 'node:url';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';
import { securityHeaders } from './scripts/security-headers.mjs';
import { brand, brandTitle } from './src/config/brand';

/** "0.1.0 (2026-12-07, abc1234)": vai junto no Fale com a gente, se a pessoa autorizar. */
function appVersion(): string {
  const pkg = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8')) as {
    version: string;
  };
  const date = new Date().toISOString().slice(0, 10);
  // Preenchida pelo build da Cloudflare; fora dele, fica só a data.
  const commit = process.env.WORKERS_CI_COMMIT_SHA?.slice(0, 7);
  return `${pkg.version} (${[date, commit].filter(Boolean).join(', ')})`;
}

// https://vite.dev/config/
export default defineConfig({
  define: { __APP_VERSION__: JSON.stringify(appVersion()) },
  plugins: [
    // Título da aba vem de src/config/brand.ts (index.html usa %BRAND_TITLE%).
    {
      name: 'brand-title',
      transformIndexHtml: (html) => html.replaceAll('%BRAND_TITLE%', brandTitle),
    },
    react(),
    tailwindcss(),
    // Preenche o dist/_headers (CSP com a origem do Supabase e o hash do script do index.html).
    securityHeaders(),
    VitePWA({
      // Service worker próprio (src/sw.ts): controle total sobre cache e, no futuro, Web Push.
      strategies: 'injectManifest',
      srcDir: 'src',
      filename: 'sw.ts',
      registerType: 'prompt',
      injectRegister: false,
      includeAssets: ['favicon.svg', 'apple-touch-icon.png'],
      manifest: {
        name: brand.shortName,
        short_name: brand.iconLabel,
        description: brand.description,
        lang: 'pt-BR',
        start_url: '/',
        scope: '/',
        display: 'standalone',
        orientation: 'portrait',
        // Fundo da chama (tela de abertura do app instalado e barra do sistema).
        background_color: '#121214',
        theme_color: '#121214',
        icons: [
          { src: 'pwa-192x192.png', sizes: '192x192', type: 'image/png' },
          { src: 'pwa-512x512.png', sizes: '512x512', type: 'image/png' },
          { src: 'maskable-512x512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      injectManifest: {
        globPatterns: ['**/*.{js,css,html,svg,png,ico,woff2}'],
      },
      devOptions: { enabled: false },
    }),
  ],
  resolve: {
    alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) },
  },
});
