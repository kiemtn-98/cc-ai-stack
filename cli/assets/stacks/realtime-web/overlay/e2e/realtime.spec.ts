import { expect, test } from './fixtures';

test('[RT-10] an item added in one tab appears in another', async ({ page, context }) => {
  const title = `live-${Date.now()}`;
  const other = await context.newPage();
  let listening = false;
  let reads = 0;
  other.on('response', (response) => {
    const { pathname } = new URL(response.url());
    if (pathname === '/api/events') listening = true;
    else if (listening && pathname === '/api/items') reads += 1;
  });
  await other.goto('/');
  // The list is read once more when the stream opens. Only after that can a new item arrive by an event alone.
  await expect.poll(() => reads).toBeGreaterThan(0);
  await other.waitForTimeout(1000);
  await page.goto('/');
  const answer = await page.request.post('/api/items', { data: { title } });
  expect(answer.status()).toBe(201);
  // Without a reload of the other tab.
  await expect(other.getByText(title)).toBeVisible({ timeout: 3000 });
});
