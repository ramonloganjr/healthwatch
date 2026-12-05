import { expect, test } from '@playwright/test';
import { DISCLAIMER_KEY } from './helpers';

test.describe('first-visit disclaimer', () => {
  test('blocks the page until acknowledged, then stays out of the way', async ({ page }) => {
    await page.goto('/');
    const dialog = page.getByRole('dialog', { name: /disclaimer/i });
    await expect(dialog).toBeVisible();
    await expect(dialog).toContainText('does not provide medical advice');
    const agree = dialog.getByRole('button', { name: 'Agree and continue' });
    await expect(agree).toBeDisabled();
    await dialog.getByRole('checkbox').check();
    await expect(agree).toBeEnabled();
    await agree.click();
    await expect(dialog).toBeHidden();
    const rec = await page.evaluate(k => JSON.parse(localStorage.getItem(k) ?? 'null'), DISCLAIMER_KEY);
    expect(rec).toMatchObject({ version: expect.any(String), acceptedAt: expect.any(String) });
    expect(Object.keys(rec).sort()).toEqual(['acceptedAt', 'version']);
    await page.reload();
    await expect(page.getByRole('dialog', { name: /disclaimer/i })).toBeHidden();
  });

  test('can be completed with the keyboard and cannot be dismissed with Escape', async ({ page, isMobile }) => {
    test.skip(isMobile, 'keyboard path');
    await page.goto('/overview/');
    const dialog = page.getByRole('dialog', { name: /disclaimer/i });
    await expect(dialog).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(dialog).toBeVisible();
    const box = dialog.getByRole('checkbox');
    await box.focus();
    await page.keyboard.press('Space');
    await expect(box).toBeChecked();
    await dialog.getByRole('button', { name: 'Agree and continue' }).focus();
    await page.keyboard.press('Enter');
    await expect(dialog).toBeHidden();
  });

  test('declining stores nothing', async ({ page }) => {
    await page.goto('/');
    await page.getByRole('dialog', { name: /disclaimer/i }).getByRole('button', { name: 'Leave' }).click();
    await page.waitForURL(/about:blank/);
    await page.goto('/');
    expect(await page.evaluate(k => localStorage.getItem(k), DISCLAIMER_KEY)).toBeNull();
  });

  test('is shown in Filipino on the Filipino edition', async ({ page }) => {
    await page.goto('/fil/');
    await expect(page.getByRole('dialog')).toContainText('911');
    await expect(page.locator('html')).toHaveAttribute('lang', 'fil');
  });
});
