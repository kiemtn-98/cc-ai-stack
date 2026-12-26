import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';

for (const colorScheme of ['light', 'dark'] as const) {
  test(`a blank title is explained next to the input, accessibly, and not sent (${colorScheme})`, async ({ page }) => {
    let posts = 0;
    page.on('request', (request) => {
      if (request.method() === 'POST') posts += 1;
    });
    await page.emulateMedia({ colorScheme });
    await page.goto('/');
    // Colors are read once the page is still: a button fading in would be measured half transparent.
    await page.addStyleTag({ content: '*, *::before, *::after { transition: none !important; animation: none !important; }' });
    await page.getByRole('button', { name: '__T_ITEMS_ADD__' }).click();
    await expect(page.getByText('__T_FORM_TITLE_REQUIRED__')).toBeVisible();
    await expect(page.getByLabel('__T_ITEMS_NEW_ITEM__')).toBeFocused();
    await expect(page.getByLabel('__T_ITEMS_NEW_ITEM__')).toHaveAttribute('aria-invalid', 'true');
    const { violations } = await new AxeBuilder({ page }).analyze();
    expect(violations.filter(({ impact }) => impact === 'serious' || impact === 'critical')).toEqual([]);
    expect(posts).toBe(0);
  });
}

// The form must not let through what the API refuses, nor stop short of what it accepts.
test('the API has the same limit of 200 characters as the form', async ({ page, request }) => {
  await page.goto('/');
  await expect(page.getByLabel('__T_ITEMS_NEW_ITEM__')).toHaveAttribute('maxlength', '200');
  const create = (title: string) => request.post('/api/items', { data: { title } });
  const stamp = `${Date.now()}`;
  expect((await create(stamp.padEnd(200, 'x'))).status()).toBe(201);
  const refused = (await create(stamp.padEnd(201, 'x'))).status();
  expect(refused).toBeGreaterThanOrEqual(400);
  expect(refused).toBeLessThan(500);
});
