import { locales, names, switcherLabel } from './config';
import { saveLocale } from './detect';
import { setLocale, useLocale } from './store';

export function LanguageSwitcher() {
  const current = useLocale();
  if (locales.length < 2) return null;
  return (
    <div role="group" aria-label={switcherLabel[current]} className="flex gap-3 text-sm">
      {locales.map((locale) => (
        <button
          key={locale}
          type="button"
          lang={locale}
          aria-pressed={locale === current}
          className="cursor-pointer underline-offset-4 hover:underline aria-pressed:font-semibold aria-pressed:underline"
          onClick={() => {
            setLocale(locale);
            saveLocale(locale);
          }}
        >
          {names[locale]}
        </button>
      ))}
    </div>
  );
}
