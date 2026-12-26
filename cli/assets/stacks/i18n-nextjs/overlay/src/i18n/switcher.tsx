'use client';

import { useLocale } from 'next-intl';
import { locales, names, switcherLabel, type Locale } from './config';
import { Link, usePathname } from './link';

// It keeps the path, not the query string: a page with filters in the address has to pass "useSearchParams" on.
export function LanguageSwitcher() {
  const current = useLocale() as Locale;
  const pathname = usePathname();
  if (locales.length < 2) return null;
  return (
    <nav aria-label={switcherLabel[current]} className="flex gap-3 text-sm">
      {locales.map((locale) => (
        <Link
          key={locale}
          href={pathname}
          locale={locale}
          hrefLang={locale}
          lang={locale}
          aria-current={locale === current ? 'true' : undefined}
          className="underline-offset-4 hover:underline aria-[current]:font-semibold aria-[current]:underline"
        >
          {names[locale]}
        </Link>
      ))}
    </nav>
  );
}
