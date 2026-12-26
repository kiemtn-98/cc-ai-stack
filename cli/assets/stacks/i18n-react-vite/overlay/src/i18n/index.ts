// Every text of the screens comes from here, in the languages of "config.ts".
import { createTranslator } from 'use-intl/core';
import { type Locale } from './config';
import en from './messages/en.json';
import vi from './messages/vi.json';

/** The type check fails when a language misses a key. */
import { defaultLocale } from './config';
import { useLocale } from './store';

export const all = { en, vi } satisfies Record<Locale, typeof en>;

/** The default language: what a test reads, and what is shown before anything else is known. */
export const locale: string = defaultLocale;
export const messages = all[defaultLocale];

type Keys<T> = { [K in keyof T & string]: T[K] extends string ? K : `${K}.${Keys<T[K]>}` }[keyof T & string];
/** A key that is not in the messages fails the type check. */
export type MessageKey = Keys<typeof en>;
type Values = Record<string, string | number>;

const translator = (locale: Locale) => createTranslator({ locale, messages: all[locale] });
const translators: Record<Locale, ReturnType<typeof translator>> = { en: translator('en'), vi: translator('vi') };

/** A key without a message is shown as it is. */
export function translate(locale: Locale, key: MessageKey, values?: Values): string {
  const t = translators[locale];
  return t.has(key) ? t(key, values) : key;
}

export function useT() {
  const locale = useLocale();
  return (key: MessageKey, values?: Values): string => translate(locale, key, values);
}
