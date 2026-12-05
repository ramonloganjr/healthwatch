import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';
import { acknowledge, watchErrors } from './helpers';

const PAGES = ['/', '/overview/', '/mortality/', '/regions/ncr/', '/explorer/', '/trends/', '/compare/', '/indicators/under5_mortality_rate/', '/conditions/dengue/', '/data/', '/developers/', '/methodology/', '/disclaimer/', '/fil/', '/fil/healthcare-capacity/', '/healthcare-capacity/facility-funding/', '/fil/healthcare-capacity/facility-funding/'];

for (const theme of ['light', 'dark'] as const) {
  test.describe(`accessibility (${theme})`, () => {
    for (const path of PAGES) {
      test(`${path} has no WCAG 2.2 A/AA violations and no CSP or script errors`, async ({ page }) => {
        await acknowledge(page, theme);
        const errors = watchErrors(page);
        await page.goto(path);
        await expect(page.locator('html')).toHaveAttribute('data-theme', theme);
        // Let islands hydrate and charts render.
        await page.waitForLoadState('networkidle');
        // @axe-core/playwright types its page against its own playwright-core copy; the runtime object is the same.
        const results = await new AxeBuilder({ page: page as unknown as ConstructorParameters<typeof AxeBuilder>[0]['page'] }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']).analyze();
        const summary = results.violations.map(v => `${v.id} (${v.impact}): ${v.nodes.length} × ${v.nodes[0]?.target.join(' ')}`);
        expect(summary).toEqual([]);
        expect(errors).toEqual([]);
      });
    }
  });
}

test('pages have one h1, a skip link and landmarks', async ({ page }) => {
  await acknowledge(page);
  await page.goto('/mortality/');
  await expect(page.locator('h1')).toHaveCount(1);
  await page.keyboard.press('Tab');
  await expect(page.locator(':focus')).toHaveText(/skip/i);
  await expect(page.getByRole('main')).toHaveCount(1);
  await expect(page.getByRole('navigation').first()).toBeVisible();
});
