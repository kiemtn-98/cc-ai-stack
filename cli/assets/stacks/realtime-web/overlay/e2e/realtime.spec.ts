import { expect, test } from './fixtures';

test('[RT-10] an item added in one tab appears in another', async ({ page, context }) => {
  const title = `live-${Date.now()}`;
  const other = await context.newPage();
  const listening = other.waitForResponse((response) => response.url().endsWith('/api/events'));
  await other.goto('/');
  await listening;
  await page.goto('/');
  const answer = await page.request.post('/api/items', { data: { title } });
  expect(answer.status()).toBe(201);
  // Without a reload of the other tab.
  await expect(other.getByText(title)).toBeVisible({ timeout: 5000 });
});
