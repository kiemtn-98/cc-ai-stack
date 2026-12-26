import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';

for (const colorScheme of ['light', 'dark'] as const) {
  test(`the home page has no serious accessibility problem in the ${colorScheme} theme`, async ({ page }) => {
    await page.emulateMedia({ colorScheme });
    await page.goto('/');
    // Colors are read once the page is still: a button fading back in would be measured half transparent.
    await page.addStyleTag({ content: '*, *::before, *::after { transition: none !important; animation: none !important; }' });
    await page.getByLabel('__T_ITEMS_NEW_ITEM__').fill(`a11y ${colorScheme} ${Date.now()}`);
    await page.getByRole('button', { name: '__T_ITEMS_ADD__' }).click();
    // Checked with the message of the saved item on screen.
    await expect(page.getByText('__T_ITEMS_ADDED__')).toBeVisible();
    await expect(page.getByRole('button', { name: '__T_ITEMS_ADD__' })).toBeEnabled();
    const { violations } = await new AxeBuilder({ page }).analyze();
    expect(violations.filter((v) => v.impact === 'serious' || v.impact === 'critical').map((v) => `${v.id}: ${v.nodes[0]?.html}`)).toEqual([]);
  });
}
