import { expect, test } from '@playwright/test';
import { acknowledge } from './helpers';

test.beforeEach(async ({ page }) => acknowledge(page));

const PAGES = ['/', '/overview/', '/surveillance/', '/infectious-diseases/', '/non-communicable-diseases/', '/mortality/', '/healthcare-capacity/', '/regions/', '/regions/barmm/', '/explorer/', '/trends/', '/compare/', '/indicators/', '/indicators/beds_per_10k/', '/conditions/tuberculosis/', '/data/', '/datasets/', '/developers/', '/methodology/', '/sources/', '/fil/healthcare-capacity/', '/healthcare-capacity/facility-funding/'];

for (const path of PAGES) {
  test(`${path} does not scroll sideways`, async ({ page }) => {
    await page.goto(path);
    await page.waitForLoadState('networkidle');
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow).toBeLessThanOrEqual(1);
  });
}
