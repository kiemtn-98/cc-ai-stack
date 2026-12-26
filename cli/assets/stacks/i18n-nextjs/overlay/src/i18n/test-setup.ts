// A component test has no page around it that knows the language: it reads the default one.
import { vi } from 'vitest';

vi.mock('next-intl', async (importOriginal) => {
  const actual = await importOriginal<typeof import('next-intl')>();
  const { defaultLocale } = await import('./config');
  const all = { en: await import('./messages/en.json'), vi: await import('./messages/vi.json') };
  const translator = actual.createTranslator({ locale: defaultLocale, messages: all[defaultLocale].default });
  return { ...actual, useTranslations: () => translator, useLocale: () => defaultLocale };
});
