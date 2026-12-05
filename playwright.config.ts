import { defineConfig, devices } from '@playwright/test';

/**
 * End-to-end tests against the built site served with the API and MCP
 * server (`npm run serve`). Build first: `npm run build`.
 * Browsers: `npx playwright install chromium`, or use an installed Chrome
 * with PW_CHANNEL=chrome.
 */
const channel = process.env.PW_CHANNEL;
const PORT = Number(process.env.E2E_PORT ?? 4330);

export default defineConfig({
  testDir: 'tests/e2e',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [['github'], ['html', { open: 'never' }]] : 'list',
  use: { baseURL: `http://localhost:${PORT}`, trace: 'retain-on-failure', ...(channel ? { channel } : {}) },
  projects: [
    { name: 'desktop', use: { ...devices['Desktop Chrome'], ...(channel ? { channel } : {}) } },
    { name: 'mobile', use: { ...devices['Pixel 7'], ...(channel ? { channel } : {}) }, testMatch: /(responsive|gate)\.spec\.ts/ },
  ],
  webServer: { command: `PORT=${PORT} npm run serve`, url: `http://localhost:${PORT}/`, reuseExistingServer: !process.env.CI, timeout: 60_000 },
});
