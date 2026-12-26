// The languages of the app. To add one: list it here, add "messages/<code>.json" and import it in "index.ts".
export type Locale = 'vi' | 'en';

export const locales = '__APP_LOCALES__'.split(',') as Locale[];
export const defaultLocale = '__APP_LOCALE__' as Locale;

/** Each language by its own name. */
export const names: Record<Locale, string> = { vi: 'Tiếng Việt', en: 'English' };
/** What a screen reader calls the language switcher. */
export const switcherLabel: Record<Locale, string> = { vi: 'Ngôn ngữ', en: 'Language' };
