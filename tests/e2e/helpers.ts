import type { Page } from '@playwright/test';

export const DISCLAIMER_KEY = 'healthwatch.disclaimer';

/** Pretend the disclaimer was acknowledged (tests other than the gate's own). */
export async function acknowledge(page: Page, theme?: 'light' | 'dark') {
  const { DISCLAIMER_VERSION } = await import('../../src/lib/disclaimer');
  await page.addInitScript(
    ([key, version, t]) => {
      localStorage.setItem(key!, JSON.stringify({ version, acceptedAt: new Date().toISOString() }));
      if (t) localStorage.setItem('healthwatch.theme', t);
    },
    [DISCLAIMER_KEY, DISCLAIMER_VERSION, theme ?? ''] as const
  );
}

/** Collect CSP violations and uncaught errors raised by the page. */
export function watchErrors(page: Page) {
  const errors: string[] = [];
  page.on('console', m => {
    if (m.type() === 'error' && /Content Security Policy|Refused to/i.test(m.text())) errors.push(m.text());
  });
  page.on('pageerror', e => {
    // Chromium aborts a cross-document view transition when a dialog opens during reveal; not a site error.
    if (!/Transition was aborted/.test(e.message)) errors.push(e.message);
  });
  return errors;
}
