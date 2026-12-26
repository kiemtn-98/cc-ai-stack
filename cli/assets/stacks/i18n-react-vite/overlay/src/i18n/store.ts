import { useSyncExternalStore } from 'react';
import { defaultLocale, type Locale } from './config';

let current: Locale = defaultLocale;
const listeners = new Set<() => void>();

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => void listeners.delete(listener);
};

export function setLocale(locale: Locale): void {
  current = locale;
  document.documentElement.lang = locale;
  listeners.forEach((listener) => listener());
}

export const useLocale = (): Locale => useSyncExternalStore(subscribe, () => current, () => defaultLocale);
