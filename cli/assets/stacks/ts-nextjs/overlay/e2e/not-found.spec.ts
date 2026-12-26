import { expect, test } from '@playwright/test';

test('an unknown address answers 404 and links back to the home page', async ({ page }) => {
  const response = await page.goto('/no-such-page');
  expect(response?.status()).toBe(404);
  await page.getByRole('link', { name: '__T_NOT_FOUND_HOME__' }).click();
  await expect(page.getByLabel('__T_ITEMS_NEW_ITEM__')).toBeVisible();
});
