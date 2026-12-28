import { readFile } from 'node:fs/promises';
import { expect, test, type Page } from './fixtures';

// The first bytes of a PDF and something after them.
const pdf = Buffer.concat([Buffer.from('%PDF-1.7\n'), Buffer.from(Array.from({ length: 2000 }, (_, i) => i % 256))]);

// A server-rendered page shows the field before it works: it is enabled once the screen runs.
async function choose(page: Page, file: { name: string; mimeType: string; buffer: Buffer }) {
  const input = page.locator('input[type="file"]');
  await expect(input).toBeEnabled();
  await input.setInputFiles(file);
}

test('[ST-01] uploads a file, downloads the same bytes and deletes it', async ({ page }) => {
  const name = `report-${Date.now()}.pdf`;
  await page.goto('/');
  await choose(page, { name, mimeType: 'application/pdf', buffer: pdf });
  const row = page.getByRole('listitem').filter({ hasText: name });
  await expect(row).toBeVisible();

  const [download] = await Promise.all([page.waitForEvent('download'), row.getByRole('button').first().click()]);
  expect(download.suggestedFilename()).toBe(name);
  expect(await readFile(await download.path())).toEqual(pdf);

  page.once('dialog', (dialog) => void dialog.accept());
  await row.getByRole('button').last().click();
  await expect(row).toHaveCount(0);
});

test('[ST-04] refuses a page named like a picture', async ({ page }) => {
  await page.goto('/');
  await choose(page, { name: 'photo.png', mimeType: 'image/png', buffer: Buffer.from('<html></html>') });
  // Inside the section: Next.js has an alert of its own, which announces page changes.
  await expect(page.locator('section[aria-labelledby="files-title"]').getByRole('alert')).toBeVisible();
});

test('[ST-03] a file of several megabytes reaches the API whole through the web server', async ({ page }) => {
  const size = 9 * 1024 * 1024;
  await page.goto('/');
  const answer = await page.request.post('/api/files?name=big.pdf', {
    headers: { 'content-type': 'application/octet-stream' },
    data: Buffer.concat([pdf, Buffer.alloc(size - pdf.length)]),
  });
  expect(answer.status()).toBe(201);
  const stored = (await answer.json()) as { id: number; size: number };
  expect(stored.size).toBe(size);
  await page.request.delete(`/api/files/${stored.id}`);
});

test('keeps a long name readable on a narrow screen', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 });
  await page.goto('/');
  const name = `a very long name of a report that has to wrap ${Date.now()}.pdf`;
  await choose(page, { name, mimeType: 'application/pdf', buffer: pdf });
  // The name takes a line of its own here, instead of a narrow column next to the buttons.
  const box = await page.getByText(name).boundingBox();
  expect(box!.width).toBeGreaterThan(200);
  page.once('dialog', (dialog) => void dialog.accept());
  await page.getByRole('listitem').filter({ hasText: name }).getByRole('button').last().click();
});
