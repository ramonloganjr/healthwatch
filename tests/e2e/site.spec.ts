import { expect, test } from '@playwright/test';
import { acknowledge } from './helpers';

test.beforeEach(async ({ page }) => acknowledge(page));

test('search opens with the keyboard and goes to a result', async ({ page }) => {
  await page.goto('/');
  // The search island hydrates when the browser is idle.
  await page.waitForFunction(() => !document.querySelector('astro-island[component-url*="SiteSearch"]')?.hasAttribute('ssr'));
  await page.keyboard.press('/');
  const input = page.getByRole('combobox', { name: /Search indicators/ });
  await expect(input).toBeFocused();
  await input.fill('dengue');
  await expect(page.getByRole('option').first()).toBeVisible();
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(/dengue/);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Dengue');
});

test('language switch keeps the page', async ({ page }) => {
  await page.goto('/mortality/');
  await page.getByRole('link', { name: /Filipino/ }).first().click();
  await expect(page).toHaveURL(/\/fil\/mortality\/$/);
});

test('theme toggle switches to dark and remembers it', async ({ page }) => {
  await page.goto('/');
  const html = page.locator('html');
  await page.getByRole('radio', { name: 'Dark' }).first().check({ force: true });
  await expect(html).toHaveAttribute('data-theme', 'dark');
  await page.reload();
  await expect(html).toHaveAttribute('data-theme', 'dark');
});

test('the map explorer keeps its state in the URL', async ({ page }) => {
  await page.goto('/explorer/?i=beds_per_10k');
  const map = page.getByRole('group', { name: /beds/i }).first();
  await expect(map.locator('path').first()).toBeVisible();
  await expect(page).toHaveURL(/i=beds_per_10k/);
});

test('every chart offers its data as a table', async ({ page }) => {
  await page.goto('/overview/');
  const tables = page.locator('table');
  expect(await tables.count()).toBeGreaterThan(3);
});

test('unknown pages return the 404 page', async ({ page }) => {
  const res = await page.goto('/no-such-page/');
  expect(res?.status()).toBe(404);
  await expect(page.locator('h1')).toBeVisible();
});

test('the service worker registers', async ({ page }) => {
  await page.goto('/');
  const ok = await page.evaluate(async () => {
    const reg = await navigator.serviceWorker.ready;
    return !!reg.active;
  });
  expect(ok).toBe(true);
});

test('uncached pages show the offline fallback in the requested language with its logos', async ({ page, context }) => {
  await page.goto('/');
  await page.evaluate(() => navigator.serviceWorker.ready.then(() => true));
  await page.waitForFunction(() => !!navigator.serviceWorker.controller);
  await context.setOffline(true);
  for (const [path, title, lang] of [
    ['/conditions/dengue/', 'You are offline', 'en'],
    ['/fil/conditions/dengue/', 'Offline ka', 'fil'],
  ] as const) {
    await page.goto(path);
    await expect(page.locator('html')).toHaveAttribute('lang', lang);
    await expect(page.locator('h1')).toHaveText(title);
    for (const logo of await page.locator('header img:visible, footer img:visible').all()) {
      await logo.scrollIntoViewIfNeeded();
      await expect.poll(() => logo.evaluate(el => (el as HTMLImageElement).naturalWidth)).toBeGreaterThan(0);
    }
  }
});

test('number tiles do not compare survey rounds', async ({ page }) => {
  // Regional NDHS rates cover overlapping 10-year windows and have no published
  // interval, so a "+90% vs 2022" label would overstate a change that may be noise.
  await page.goto('/regions/ncr/');
  const survey = page.locator('a[href="/indicators/under5_mortality_rate/"]').first();
  await expect(survey).toContainText('2025');
  await expect(survey).not.toContainText(/vs 20\d\d/);
  await expect(page.locator('a[href="/indicators/deaths_registered/"]').first()).toContainText(/vs 2023/);
});

test('the author is credited in metadata only', async ({ page }) => {
  await page.goto('/about/');
  await expect(page.locator('meta[name="author"]')).toHaveAttribute('content', /.+/);
  const visible = await page.locator('body').innerText();
  const author = await page.locator('meta[name="author"]').getAttribute('content');
  expect(visible).not.toContain(author!);
});
