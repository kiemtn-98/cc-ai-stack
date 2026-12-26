import { expect, test } from '@playwright/test';
import { defaultLocale, locales, names, type Locale } from '../src/i18n/config';
import en from '../src/i18n/messages/en.json' with { type: 'json' };
import vi from '../src/i18n/messages/vi.json' with { type: 'json' };

const messages = { en, vi };
const home = (locale: Locale) => (locale === defaultLocale ? '/' : `/${locale}`);
const other = (locale: Locale) => locales.find((candidate) => candidate !== locale) ?? locale;

for (const locale of locales) {
  test.describe(`${locale}, asked by a browser set to another language`, () => {
    test.use({ locale: other(locale) === 'vi' ? 'vi-VN' : 'en-US' });

    test('[I18N-10] [I18N-12] the address says the language, without errors in the console', async ({ page }) => {
      const errors: string[] = [];
      page.on('console', (message) => {
        if (message.type() === 'error') errors.push(message.text());
      });
      page.on('pageerror', (error) => errors.push(error.message));
      await page.setViewportSize({ width: 320, height: 640 });
      await page.goto(home(locale));
      await expect(page.locator('html')).toHaveAttribute('lang', locale);
      await expect(page.getByLabel(messages[locale].items.newItem)).toBeEnabled();
      expect(new URL(page.url()).pathname).toBe(home(locale));
      expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
      expect(errors).toEqual([]);
    });

    test('[I18N-08] an unknown address answers 404 in that language', async ({ page }) => {
      const response = await page.goto(`${home(locale).replace(/\/$/, '')}/no-such-page`);
      expect(response?.status()).toBe(404);
      await expect(page.locator('html')).toHaveAttribute('lang', locale);
      await expect(page.getByText(messages[locale].notFound.title)).toBeVisible();
      await page.getByRole('link', { name: messages[locale].notFound.home }).click();
      await expect(page.getByLabel(messages[locale].items.newItem)).toBeVisible();
      expect(new URL(page.url()).pathname).toBe(home(locale));
    });
  });
}

test('[I18N-09] [I18N-17] the switcher works from the keyboard, and a reload keeps the choice', async ({ page }) => {
  test.skip(locales.length < 2, 'one language');
  const next = other(defaultLocale);
  await page.goto('/');
  await page.getByRole('navigation').getByRole('link', { name: names[next] }).press('Enter');
  await expect(page.locator('html')).toHaveAttribute('lang', next);
  await expect(page.getByLabel(messages[next].items.newItem)).toBeVisible();
  // The address changes after the language does: a reload before that asks for the old page.
  await expect.poll(() => new URL(page.url()).pathname).toBe(`/${next}`);
  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('lang', next);
  await page.getByRole('navigation').getByRole('link', { name: names[defaultLocale] }).click();
  await expect(page.locator('html')).toHaveAttribute('lang', defaultLocale);
  await expect.poll(() => new URL(page.url()).pathname).toBe('/');
});

test('[I18N-14] one language: no switcher and no prefix', async ({ page, request }) => {
  test.skip(locales.length > 1, 'two languages');
  await page.goto('/');
  await expect(page.getByLabel(messages[defaultLocale].items.newItem)).toBeVisible();
  await expect(page.getByRole('link', { name: names[defaultLocale] })).toHaveCount(0);
  expect((await request.get(`/${defaultLocale}`, { maxRedirects: 0 })).status()).not.toBe(200);
});

// [I18N-11] A page whose name only starts like "api" is a page: it speaks the default language.
test('[I18N-11] an address that only starts like the API is a page', async ({ page }) => {
  await page.goto('/api-keys');
  await expect(page.locator('html')).toHaveAttribute('lang', defaultLocale);
  await expect(page.getByText(messages[defaultLocale].notFound.title)).toBeVisible();
});

test('[I18N-10] a language the app does not have is an unknown address', async ({ request }) => {
  expect((await request.get('/fr')).status()).toBe(404);
});

test('[I18N-11] the API and files get no language prefix and no redirect', async ({ request }) => {
  const api = await request.get('/api/items', { maxRedirects: 0 });
  expect(api.status()).toBe(200);
  expect((await api.json()).items).toBeDefined();
  expect((await request.get('/favicon.ico', { maxRedirects: 0 })).status()).toBe(200);
});
