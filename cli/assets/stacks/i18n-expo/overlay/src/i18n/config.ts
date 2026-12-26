// The languages of the app. To add one: list it here and in "supportedLocales" of app.json, add "messages/<code>.json",
// import it and its plural rules in "index.ts".
export type Locale = 'vi' | 'en';

export const locales = '__APP_LOCALES__'.split(',') as Locale[];
export const defaultLocale = '__APP_LOCALE__' as Locale;
