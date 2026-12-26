import { defaultLocale, locales, type Locale } from './config';

const KEY = 'locale';
const known = (tag: string | null | undefined) => locales.find((locale) => locale === tag?.toLowerCase().split('-')[0]);

/** The saved choice, then the first language of the browser the app has, then the default one. */
export const detectLocale = (saved: string | null, preferred: readonly string[]): Locale =>
  locales.find((locale) => locale === saved) ?? preferred.map(known).find(Boolean) ?? defaultLocale;

// The browser may refuse the storage, such as in a private window: the app then works without remembering.
export function savedLocale(): string | null {
  try {
    return localStorage.getItem(KEY);
  } catch {
    return null;
  }
}

export function saveLocale(locale: Locale): void {
  try {
    localStorage.setItem(KEY, locale);
  } catch {
    // Not remembered.
  }
}
