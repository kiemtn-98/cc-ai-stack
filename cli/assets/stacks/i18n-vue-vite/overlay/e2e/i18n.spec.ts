import { expect, test } from '@playwright/test';
import { defaultLocale, locales, names, type Locale } from '../src/i18n/config';
import en from '../src/i18n/messages/en.json' with { type: 'json' };
import vi from '../src/i18n/messages/vi.json' with { type: 'json' };

const messages = { en, vi };
const next = locales.find((locale) => locale !== defaultLocale) ?? defaultLocale;
const tag = (locale: Locale) => (locale === 'vi' ? 'vi-VN' : 'en-US');

const shows = async (page: import('@playwright/test').Page, locale: Locale) => {
  await expect(page.locator('html')).toHaveAttribute('lang', locale);
  await expect(page.getByLabel(messages[locale].items.newItem)).toBeVisible();
};

test.describe('a browser set to the other language', () => {
  test.use({ locale: tag(next) });

  test('[I18N-09] starts in it, and keeps the choice of the visitor over a reload', async ({ page }) => {
    test.skip(locales.length < 2, 'one language');
    const errors: string[] = [];
    page.on('console', (message) => {
      if (message.type() === 'error') errors.push(message.text());
    });
    page.on('pageerror', (error) => errors.push(error.message));
    await page.setViewportSize({ width: 320, height: 640 });
    await page.goto('/');
    await shows(page, next);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
    await page.getByRole('button', { name: names[defaultLocale] }).press('Enter');
    await shows(page, defaultLocale);
    await page.reload();
    await shows(page, defaultLocale);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
    expect(errors).toEqual([]);
  });
});

test('[I18N-14] one language: no switcher', async ({ page }) => {
  test.skip(locales.length > 1, 'two languages');
  await page.goto('/');
  await shows(page, defaultLocale);
  await expect(page.getByRole('button', { name: names[defaultLocale] })).toHaveCount(0);
});

test.describe('a browser set to a language the app does not have', () => {
  test.use({ locale: 'fr-FR' });

  test('[I18N-13] gets the default one, also with a broken saved value', async ({ page }) => {
    await page.addInitScript(() => localStorage.setItem('locale', 'xx'));
    await page.goto('/');
    await shows(page, defaultLocale);
  });

  test('[I18N-13] works with the storage refused', async ({ page }) => {
    await page.addInitScript(() => {
      const refuse = () => {
        throw new DOMException('denied', 'SecurityError');
      };
      Storage.prototype.getItem = refuse;
      Storage.prototype.setItem = refuse;
    });
    await page.goto('/');
    await shows(page, defaultLocale);
  });
});
