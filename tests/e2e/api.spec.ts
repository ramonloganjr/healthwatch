import { expect, test } from '@playwright/test';
import { MCP_TOOLS } from '../../src/lib/api-spec';
import { acknowledge } from './helpers';

test('REST API answers with provenance and security headers', async ({ request }) => {
  const res = await request.get('/api/v1/statistics?indicator=under5_mortality_rate&geo=PH,barmm');
  expect(res.status()).toBe(200);
  expect(res.headers()['x-content-type-options']).toBe('nosniff');
  const body = await res.json();
  expect(body.meta.sources.length).toBeGreaterThan(0);
  expect(body.data.every((r: { unit: string }) => r.unit)).toBe(true);
});

test('MCP endpoint lists its tools', async ({ request }) => {
  const res = await request.post('/mcp', {
    headers: { accept: 'application/json, text/event-stream', 'content-type': 'application/json', 'mcp-protocol-version': '2025-06-18' },
    data: { jsonrpc: '2.0', id: 1, method: 'tools/list' },
  });
  expect(res.status()).toBe(200);
  expect((await res.json()).result.tools.length).toBe(MCP_TOOLS.length);
});

test('pages send a strict Content-Security-Policy', async ({ request }) => {
  const csp = (await request.get('/overview/')).headers()['content-security-policy'];
  expect(csp).toContain("default-src 'self'");
  expect(csp).toContain("frame-ancestors 'none'");
  expect(csp).not.toMatch(/script-src[^;]*'unsafe-inline'/);
});

test('the API playground sends a request', async ({ page }) => {
  await acknowledge(page);
  await page.goto('/developers/#playground');
  await page.getByRole('button', { name: 'Send request' }).click();
  await expect(page.getByText(/Response · 200/)).toBeVisible();
});
