import { defineConfig, loadEnv, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';
import pkg from './package.json' with { type: 'json' };
import { BRAND } from './src/config/brand.ts';
import { CATEGORY_LABEL } from './src/copy.ts';

/**
 * GitHub Pages serves project sites from /<repo>/ (user sites and custom
 * domains from /). CI sets VITE_BASE from actions/configure-pages'
 * base_path. Defaults to '/'. Always starts and ends with a slash.
 */
function resolveBase(): string {
  const raw = (process.env.VITE_BASE ?? '/').trim();
  const withLead = raw.startsWith('/') ? raw : `/${raw}`;
  return withLead.endsWith('/') ? withLead : `${withLead}/`;
}

const base = resolveBase();

/**
 * Content-Security-Policy as a <meta> tag (GitHub Pages can't set headers).
 * Build only: the dev server injects inline scripts for hot reload. The app
 * loads nothing from other origins; blob: is for backup/CSV downloads.
 * E2E runs against the production build, so it exercises this policy.
 */
/**
 * With cloud sync built in (HANDOFF_E9), the page must also reach the Dexie
 * Cloud database: its HTTPS API and its WebSocket. Only that one database.
 */
function syncOrigins(mode: string): string[] {
  const env = loadEnv(mode, process.cwd(), 'VITE_');
  const url = env.VITE_DEXIE_CLOUD_URL?.trim() ?? '';
  if (env.VITE_SYNC_ENABLED !== 'true' || !/^https:\/\/[a-z0-9.-]+$/i.test(url)) return [];
  return [url, url.replace(/^https:/, 'wss:')];
}

const csp = (mode: string) => [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self'",
  "img-src 'self' data: blob:",
  [`connect-src 'self'`, ...syncOrigins(mode)].join(' '),
  "font-src 'self'",
  "manifest-src 'self'",
  "worker-src 'self'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
].join('; ');

function contentSecurityPolicy(mode: string): Plugin {
  return {
    name: 'talakita-csp',
    apply: 'build',
    transformIndexHtml: () => [
      { tag: 'meta', attrs: { 'http-equiv': 'Content-Security-Policy', content: csp(mode) }, injectTo: 'head-prepend' },
    ],
  };
}

/**
 * Brand meta tags and <title> from src/config/brand.ts (HANDOFF_v3 §3.1), so
 * index.html never hard-codes the app or developer name. Runs in dev too.
 */
function brandMeta(): Plugin {
  return {
    name: 'talakita-brand-meta',
    transformIndexHtml: (html) => ({
      html: html.replace('<title></title>', `<title>${BRAND.appName}</title>`),
      tags: [
        { tag: 'meta', attrs: { name: 'description', content: BRAND.appTagline }, injectTo: 'head' },
        { tag: 'meta', attrs: { name: 'author', content: BRAND.developerName }, injectTo: 'head' },
        { tag: 'meta', attrs: { name: 'application-name', content: BRAND.appName }, injectTo: 'head' },
        { tag: 'meta', attrs: { name: 'apple-mobile-web-app-title', content: BRAND.appName }, injectTo: 'head' },
      ],
    }),
  };
}

/** Manila date of this build (shown in Settings → About). */
const buildDate = new Date(Date.now() + 8 * 3_600_000).toISOString().slice(0, 10);

export default defineConfig(({ mode }) => ({
  base,
  // The E9 spike preview reaches phones through a temporary Cloudflare tunnel (npm run spike:serve).
  preview: { allowedHosts: ['.trycloudflare.com'] },
  define: {
    __APP_VERSION__: JSON.stringify(pkg.version),
    __BUILD_DATE__: JSON.stringify(buildDate),
  },
  plugins: [
    react(),
    contentSecurityPolicy(mode),
    brandMeta(),
    VitePWA({
      registerType: 'prompt',
      injectRegister: false, // registered by UpdatePrompt via virtual:pwa-register/react
      includeAssets: ['icons/icon.svg', 'icons/apple-touch-icon.png'],
      manifest: {
        name: `${BRAND.appName}: ${CATEGORY_LABEL}`,
        short_name: BRAND.appName,
        description: BRAND.appTagline,
        lang: 'en',
        start_url: base,
        scope: base,
        display: 'standalone',
        orientation: 'portrait',
        background_color: '#ffffff',
        theme_color: '#0b5d3b',
        icons: [
          { src: 'icons/icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icons/icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'icons/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
          { src: 'icons/icon.svg', sizes: 'any', type: 'image/svg+xml' },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,svg,png,ico,webmanifest}'],
        navigateFallback: 'index.html',
        cleanupOutdatedCaches: true,
      },
    }),
  ],
}));
