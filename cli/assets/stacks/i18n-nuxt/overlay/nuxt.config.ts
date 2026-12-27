import tailwindcss from '@tailwindcss/vite';
import { defaultLocale, locales, names } from './src/i18n/config';

// Read when the app is built (production) or started (development): the proxy rule is fixed in the build.
const apiUrl = process.env.API_URL ?? 'http://localhost:3001';

export default defineNuxtConfig({
  compatibilityDate: '2025-07-15',
  devtools: { enabled: false },
  telemetry: false,
  css: ['~/assets/css/main.css'],
  vite: { plugins: [tailwindcss()] },
  // Same origin for the browser, so the API needs no CORS.
  routeRules: {
    '/api/**': { proxy: `${apiUrl}/api/**` },
    // Spring Boot answers with a redirect to the page. The browser has to follow it, not the proxy, or the files of
    // that page are looked for next to /api/docs.
    '/api/docs': { proxy: { to: `${apiUrl}/api/docs`, fetchOptions: { redirect: 'manual' } } },
  },
  // NUXT_PUBLIC_SENTRY_DSN, built into the image: changing it needs a new build. Empty disables error reporting.
  runtimeConfig: { public: { sentryDsn: process.env.NUXT_PUBLIC_SENTRY_DSN ?? '' } },
  // The code outside app/ is type-checked too.
  typescript: { tsConfig: { include: ['../src/**/*'] } },
  modules: ['@nuxtjs/i18n'],
  // The default language has no prefix. The address alone says the language: the same link shows everyone the same page.
  i18n: {
    // Search engines want full addresses in the "hreflang" links: add "baseUrl: 'https://<your domain>'".
    restructureDir: 'src/i18n',
    langDir: 'messages',
    strategy: 'prefix_except_default',
    defaultLocale,
    locales: locales.map((code) => ({ code, language: code, name: names[code], file: `${code}.json` })),
    detectBrowserLanguage: false,
  },
});
