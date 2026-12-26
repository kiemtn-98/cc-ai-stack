'use client';

import { NextIntlClientProvider } from 'next-intl';
import type { ReactNode } from 'react';
import { defaultLocale, locales, type Locale } from './config';
import { all } from './index';
import { timeZone } from './time-zone';

const localeOfAddress = (): Locale => {
  const first = typeof window === 'undefined' ? '' : window.location.pathname.split('/')[1];
  return locales.find((locale) => locale === first) ?? defaultLocale;
};

/** For the page that replaces the root layout: it has nothing around it that knows the language. */
export function Standalone({ children }: { children: (locale: string) => ReactNode }) {
  const locale = localeOfAddress();
  return (
    <NextIntlClientProvider locale={locale} messages={all[locale]} timeZone={timeZone}>
      {children(locale)}
    </NextIntlClientProvider>
  );
}
