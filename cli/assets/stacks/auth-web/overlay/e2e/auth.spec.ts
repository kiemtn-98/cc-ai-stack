import { existsSync, readdirSync, readFileSync } from 'node:fs';
import AxeBuilder from '@axe-core/playwright';
import { expect, newEmail, PASSWORD, test } from './fixtures';

test.describe('without a session', () => {
  test.use({ storageState: { cookies: [], origins: [] } });

  test('[C-WEB-01] the home page asks for a sign-in and shows no items', async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 640 });
    await page.goto('/');
    await expect(page.getByLabel('__T_AUTH_EMAIL__')).toBeVisible();
    await expect(page.getByLabel('__T_ITEMS_NEW_ITEM__')).toHaveCount(0);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
    const { violations } = await new AxeBuilder({ page }).analyze();
    expect(violations.filter(({ impact }) => impact === 'serious' || impact === 'critical')).toEqual([]);
  });

  // Through the switcher, which a project with one language does not have: Next.js puts the language in the
  // address, Vite keeps the choice of the visitor.
  test('[C-WEB-11] the sign-in screen speaks the chosen language, also after a reload', async ({ page }) => {
    const texts = 'src/i18n/messages';
    test.skip(!existsSync(texts), 'no translations');
    const names: Record<string, string> = { vi: 'Tiếng Việt', en: 'English' };
    const signIn = (locale: string) => {
      const { auth } = JSON.parse(readFileSync(`${texts}/${locale}.json`, 'utf8')) as { auth: { signIn: string } };
      return page.getByRole('button', { name: auth.signIn, exact: true });
    };
    await page.goto('/');
    await expect(page.getByLabel('__T_AUTH_EMAIL__')).toBeVisible();
    const shown = (await page.locator('html').getAttribute('lang'))!;
    for (const locale of readdirSync(texts).map((file) => file.replace('.json', ''))) {
      if (locale === shown) continue;
      const switcher = page.getByRole('link', { name: names[locale] }).or(page.getByRole('button', { name: names[locale] }));
      test.skip((await switcher.count()) === 0, 'one language');
      const href = await switcher.getAttribute('href');
      await switcher.click();
      await expect(signIn(locale)).toBeVisible();
      // The address changes after the language does: a reload before that asks for the old page.
      if (href) await expect.poll(() => new URL(page.url()).pathname).toBe(href);
      await page.reload();
      await expect(page.locator('html')).toHaveAttribute('lang', locale);
      await expect(signIn(locale)).toBeVisible();
    }
  });

  test('[C-WEB-02] [C-WEB-03] creates an account, stays signed in, signs out and in again', async ({ page }) => {
    const email = newEmail();
    const title = `auth ${Date.now()}`;
    await page.goto('/');
    await page.getByRole('button', { name: '__T_AUTH_NO_ACCOUNT__' }).click();
    await page.getByLabel('__T_AUTH_EMAIL__').fill(email);
    await page.getByLabel('__T_AUTH_PASSWORD__').fill(PASSWORD);
    await page.getByRole('button', { name: '__T_AUTH_CREATE_ACCOUNT__', exact: true }).dblclick();
    await page.getByLabel('__T_ITEMS_NEW_ITEM__').fill(title);
    await page.getByRole('button', { name: '__T_ITEMS_ADD__' }).click();
    // Saved first: a reload while the request is still on its way cancels it.
    await expect(page.getByText(title)).toBeVisible();
    await page.reload();
    await expect(page.getByText(title)).toBeVisible();

    await page.getByRole('button', { name: '__T_AUTH_SIGN_OUT__' }).click();
    await expect(page.getByLabel('__T_AUTH_EMAIL__')).toBeVisible();
    await page.reload();
    await expect(page.getByLabel('__T_AUTH_EMAIL__')).toBeVisible();

    await page.getByLabel('__T_AUTH_EMAIL__').fill(email);
    await page.getByLabel('__T_AUTH_PASSWORD__').fill('not-the-password');
    await page.getByRole('button', { name: '__T_AUTH_SIGN_IN__', exact: true }).click();
    await expect(page.getByText('__T_AUTH_INVALID__')).toBeVisible();
    await page.getByLabel('__T_AUTH_PASSWORD__').fill(PASSWORD);
    await page.getByRole('button', { name: '__T_AUTH_SIGN_IN__', exact: true }).click();
    await expect(page.getByText(title)).toBeVisible();
  });
});

test('the tokens are out of reach of scripts and sent over HTTP too', async ({ page, context }) => {
  await page.goto('/');
  await expect(page.getByLabel('__T_ITEMS_NEW_ITEM__')).toBeVisible();
  const cookies = await context.cookies();
  expect(cookies.map(({ name, httpOnly, path }) => ({ name, httpOnly, path })).sort((a, b) => a.name.localeCompare(b.name))).toEqual([
    { name: 'access_token', httpOnly: true, path: '/api' },
    { name: 'refresh_token', httpOnly: true, path: '/api/auth' },
  ]);
  expect(await page.evaluate(() => document.cookie)).not.toContain('token');
});

test('[C-WEB-04] [C-WEB-10] an expired access token is renewed once, without the user noticing', async ({ page, context }) => {
  await page.goto('/');
  await expect(page.getByLabel('__T_ITEMS_NEW_ITEM__')).toBeVisible();
  let refreshes = 0;
  page.on('request', (request) => {
    if (request.url().endsWith('/api/auth/refresh')) refreshes += 1;
  });
  await context.clearCookies({ name: 'access_token' });
  const title = `renewed ${Date.now()}`;
  await page.getByLabel('__T_ITEMS_NEW_ITEM__').fill(title);
  await page.getByRole('button', { name: '__T_ITEMS_ADD__' }).click();
  await expect(page.getByText(title)).toBeVisible();
  expect(refreshes).toBe(1);

  // Without any token left, the form comes back.
  await context.clearCookies();
  // A list that updates by itself can find this out first, and the page is left before the click.
  await page
    .getByLabel('__T_ITEMS_NEW_ITEM__')
    .fill(title, { timeout: 2000 })
    .catch(() => undefined);
  await page
    .getByRole('button', { name: '__T_ITEMS_ADD__' })
    .click({ timeout: 2000 })
    .catch(() => undefined);
  await expect(page.getByLabel('__T_AUTH_EMAIL__')).toBeVisible();
});
