import { defineRouting } from 'next-intl/routing';
import { defaultLocale, locales } from './config';

// The default language has no prefix. The address alone says the language: the same link shows everyone the same page.
export const routing = defineRouting({ locales, defaultLocale, localePrefix: 'as-needed', localeDetection: false, localeCookie: false });
