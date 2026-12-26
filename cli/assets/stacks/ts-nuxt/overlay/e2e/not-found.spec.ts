import { expect, test } from '@playwright/test';

test('an unknown address answers 404 and links back to the home page', async ({ page }) => {
  const response = await page.goto('/no-such-page');
  expect(response?.status()).toBe(404);
  await expect(page.locator('html')).toHaveAttribute('lang', 'en');
  await page.getByRole('link', { name: 'Back to the home page' }).click();
  await expect(page.getByLabel('New item')).toBeVisible();
});
