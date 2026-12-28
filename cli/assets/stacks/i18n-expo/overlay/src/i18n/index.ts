// Every text of the screens comes from here, in the language of the device when the app has it.
import './plural';
import { useLocales } from 'expo-localization';
import { useCallback } from 'react';
import { createTranslator } from 'use-intl/core';
import { useChoice } from './choice';
import { defaultLocale, locales, type Locale } from './config';
import en from './messages/en.json';
import vi from './messages/vi.json';

/** The type check fails when a language misses a key. */
export const all = { en, vi } satisfies Record<Locale, typeof en>;

/** The default language: what a test reads. */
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

/** The first language of the device that the app has, or the default one. */
export function pickLocale(preferred: { languageCode: string | null }[]): Locale {
  const found = preferred.map((item) => item.languageCode).find((code) => locales.includes(code as Locale));
  return (found as Locale | undefined) ?? defaultLocale;
}

/** Renders again when the language of the device changes: Android does not restart the app for that. */
export function useT() {
  const device = pickLocale(useLocales());
  const current = useChoice() ?? device;
  return useCallback((key: MessageKey, values?: Values) => translate(current, key, values), [current]);
}
