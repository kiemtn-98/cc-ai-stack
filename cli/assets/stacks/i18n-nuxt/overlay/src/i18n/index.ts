// Every text of the screens comes from here, in the languages of "config.ts".
import { getCurrentInstance } from 'vue';
import { createI18n } from 'vue-i18n';
import { defaultLocale, type Locale } from './config';
import en from './messages/en.json';
import vi from './messages/vi.json';

/** The type check fails when a language misses a key. */
export const all = { en, vi } satisfies Record<Locale, typeof en>;

/** The default language: what a test reads, and what is shown before anything else is known. */
export const locale: string = defaultLocale;
export const messages = all[defaultLocale];

type Keys<T> = { [K in keyof T & string]: T[K] extends string ? K : `${K}.${Keys<T[K]>}` }[keyof T & string];
/** A key that is not in the messages fails the type check. */
export type MessageKey = Keys<typeof en>;
type Values = Record<string, string | number>;

// For a component mounted without the app, as in a test: it reads the default language.
const alone = createI18n({ legacy: false, locale: defaultLocale, messages: all });

/** Call it in "setup". A key without a message is shown as it is. */
export function useT() {
  const inApp = getCurrentInstance()?.appContext.config.globalProperties.$t as ((key: string, values: Values) => string) | undefined;
  return (key: MessageKey, values: Values = {}): string => (inApp ?? (alone.global.t as (key: string, values: Values) => string))(key, values);
}
