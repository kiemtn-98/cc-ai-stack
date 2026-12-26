// Every text of the screens comes from here, in the languages of "config.ts".
import { useTranslations } from 'next-intl';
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

/** A key without a message is shown as it is. */
export function useT() {
  const t = useTranslations();
  return (key: MessageKey, values?: Values): string => (t.has(key) ? t(key, values) : key);
}
