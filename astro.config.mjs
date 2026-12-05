// @ts-check
import { defineConfig } from 'astro/config';
import react from '@astrojs/react';
import sitemap from '@astrojs/sitemap';
import tailwindcss from '@tailwindcss/vite';
import { AstroPWAIntegration } from '@vite-pwa/astro';
import { DEFAULT_LANG, LANG_TAG, LOCALES } from './src/i18n/index.ts';
import { webManifest } from './src/lib/pwa.ts';
import { SITE_URL_DEFAULT } from './src/lib/brand.ts';

// Set SITE_URL in the deployment environment so canonical URLs, Open Graph
// tags, structured data and the sitemap point at the real domain.
const site = process.env.SITE_URL || SITE_URL_DEFAULT;

export default defineConfig({
  site,
  trailingSlash: 'always',
  build: { format: 'directory' },
  prefetch: { prefetchAll: false, defaultStrategy: 'hover' },
  // English is served unprefixed; Filipino under /fil/ (src/pages/fil).
  i18n: {
    locales: [...LOCALES],
    defaultLocale: DEFAULT_LANG,
    routing: { prefixDefaultLocale: false, redirectToDefaultLocale: false },
  },
  integrations: [
    react(),
    sitemap({
      filter: page => !/\/(offline|404)\/?$/.test(new URL(page).pathname),
      i18n: { defaultLocale: DEFAULT_LANG, locales: LANG_TAG },
      changefreq: 'weekly',
    }),
    AstroPWAIntegration({
      registerType: 'autoUpdate',
      injectRegister: false,
      // English manifest; the Filipino one is src/pages/fil/manifest.webmanifest.ts.
      manifest: webManifest('en'),
      generateSW: {
        // Precache only the shell, the Latin font subsets, the home and
        // offline pages and the map: everything else is cached when first
        // opened, so installing stays light on slow and metered connections.
        globPatterns: [
          '_astro/*.{js,css,svg}',
          '_astro/*-latin-wght-normal.*.woff2',
          'favicon.svg',
          'favicon.ico',
          'icons/icon-192.png',
          'index.html',
          '{overview,offline,fil,fil/offline}/index.html',
          'geo/regions.topo.json',
        ],
        navigateFallback: null,
        runtimeCaching: [
          // The match functions are serialized into the worker and must be self-contained.
          .../** @type {{ match: (o: { request: Request, url: URL }) => boolean, fallback: string }[]} */ ([
            { match: ({ request, url }) => request.mode === 'navigate' && /^\/fil(?:\/|$)/.test(url.pathname), fallback: '/fil/offline/' },
            { match: ({ request, url }) => request.mode === 'navigate' && !/^\/(fil|api|mcp)(\/|$)/.test(url.pathname), fallback: '/offline/' },
          ]).map(({ match, fallback }) => ({
            urlPattern: match,
            handler: /** @type {const} */ ('NetworkFirst'),
            options: {
              cacheName: 'pages',
              networkTimeoutSeconds: 4,
              expiration: { maxEntries: 200 },
              precacheFallback: { fallbackURL: fallback },
            },
          })),
          {
            urlPattern: ({ url }) => url.pathname.startsWith('/_astro/') || url.pathname.startsWith('/icons/'),
            handler: 'CacheFirst',
            options: { cacheName: 'assets', expiration: { maxEntries: 80, maxAgeSeconds: 60 * 60 * 24 * 365 } },
          },
          {
            // Open-data files: served from cache at once, refreshed in the background.
            // Pages show a "may be out of date" notice when offline (see Base.astro).
            urlPattern: ({ url }) => /^\/(data|geo)\//.test(url.pathname) && !/\.(parquet|xlsx|csv)$/.test(url.pathname),
            handler: 'StaleWhileRevalidate',
            options: { cacheName: 'datasets', expiration: { maxEntries: 120 } },
          },
        ],
      },
    }),
  ],
  vite: {
    plugins: [tailwindcss()],
    build: {
      // Never inline fonts as data: URLs: the Content-Security-Policy allows
      // fonts only from the site itself (font-src 'self').
      assetsInlineLimit: filePath => (/\.(woff2?|ttf|otf)$/i.test(filePath) ? false : undefined),
    },
  },
});
