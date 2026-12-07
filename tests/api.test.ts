/**
 * API contract tests: every documented endpoint answers its documented
 * example with the documented envelope, and errors follow the spec.
 */
import { describe, expect, it } from 'vitest';
import { API_BASE, ENDPOINTS, openApi } from '../src/lib/api-spec';
import { handleApi, PATH_PARAM, rateLimit, route } from '../src/lib/api-handler';
import { RATE_LIMIT } from '../src/lib/limits';
import { loadStore } from '../src/lib/load-store';

const store = loadStore();
let ip = 0;
// A fresh client address per request keeps the rate limiter out of the way.
const get = (path: string, headers: Record<string, string> = {}, method = 'GET') => {
  const u = new URL(path, 'https://healthwatch.test');
  // As Vercel's rewrite delivers it: the sub-path in __path, and again in "path".
  if (u.pathname.startsWith(API_BASE)) {
    const sub = u.pathname.slice(API_BASE.length) || '/';
    u.searchParams.set(PATH_PARAM, sub);
    if (sub.replace(/^\/+/, '')) u.searchParams.set('path', sub.replace(/^\/+/, ''));
  }
  return handleApi(new Request(u, { method, headers: { 'x-forwarded-for': `10.0.${Math.floor(ip / 250)}.${ip++ % 250}`, ...headers } }), store);
};

describe('routing', () => {
  it('accepts requests as Vercel delivers them: the original path plus a "path" parameter', async () => {
    for (const p of ['/api/v1/metadata?path=metadata', '/api/v1/funding/hfep?path=funding%2Fhfep', '/api/v1/funding/hfep?path=funding&path=hfep', '/api/v1/statistics?indicator=crude_death_rate&geo=PH&path=statistics']) {
      const res = await handleApi(new Request(new URL(p, 'https://healthwatch.test')), store);
      expect(res.status, p).toBe(200);
    }
    // A "path" that is not the request's own sub-path is still an unknown parameter.
    expect((await handleApi(new Request('https://healthwatch.test/api/v1/metadata?path=regions'), store)).status).toBe(400);
  });

  it('matches every documented path', () => {
    for (const e of ENDPOINTS) {
      const path = e.path.replace(/\{(\w+)\}/g, (_, n: string) => String(e.params.find(p => p.name === n)?.example ?? 'x'));
      expect(route(path)?.e.id, e.path).toBe(e.id);
    }
  });
});

describe.each(ENDPOINTS.map(e => [e.id, e] as const))('GET %s', (_id, e) => {
  it('answers its documented example with data, meta and sources', async () => {
    const res = await get(e.example);
    const body = await res.json();
    expect(res.status, JSON.stringify(body).slice(0, 300)).toBe(200);
    expect(res.headers.get('content-type')).toMatch(/application\/json/);
    expect(res.headers.get('etag')).toMatch(/^"[0-9a-f]{24}"$/);
    expect(res.headers.get('access-control-allow-origin')).toBe('*');
    expect(res.headers.get('x-ratelimit-limit')).toBe(String(RATE_LIMIT.requests));
    expect(body).toHaveProperty('data');
    expect(body.meta.api_version).toBeTruthy();
    expect(body.meta.data_version).toBe(store.site.version);
    expect(Array.isArray(body.meta.sources)).toBe(true);
    expect(body.meta.notes.join(' ')).toMatch(/not medical advice/);
    expect(body.links.self.startsWith(API_BASE)).toBe(true);
    for (const s of body.meta.sources) {
      expect(s.citation).toBeTruthy();
      expect(s.url).toMatch(/^https:\/\//);
      expect(s.license).toBeTruthy();
    }
  });
});

describe('statistics', () => {
  it('never reports a missing value as zero', async () => {
    const body = await (await get(`${API_BASE}/statistics?indicator=deaths_registered&per_page=1000`)).json();
    for (const r of body.data) {
      if (r.value === null) expect(['not_available', 'not_applicable', 'not_yet_available', 'suppressed']).toContain(r.status);
      if (r.status === 'zero') expect(r.value).toBe(0);
      if (r.value === 0) expect(r.status).toBe('zero');
    }
  });
  it('lists only the datasets behind the rows returned', async () => {
    const body = await (await get(`${API_BASE}/statistics?indicator=crude_death_rate&geo=PH`)).json();
    const used = new Set(body.data.map((r: { dataset: string }) => r.dataset));
    expect(new Set(body.meta.sources.map((s: { dataset: string }) => s.dataset))).toEqual(used);
  });
  it('includes the census denominator of the 2024 bed rate', async () => {
    const body = await (await get(`${API_BASE}/statistics?indicator=beds_per_10k&geo=PH&period=2024`)).json();
    expect(body.data[0].value).toBe(10.17);
    expect(body.meta.sources.map((s: { dataset: string }) => s.dataset).sort()).toEqual(['psa-bed-capacity', 'psa-census-population']);
  });
  it('publishes a geographic download for the boundary dataset', async () => {
    const body = await (await get(`${API_BASE}/datasets/boundaries-regions-2023`)).json();
    expect(body.data.download_url).toBe('/geo/regions.topo.json');
  });
  it('returns CSV with every filtered row', async () => {
    const res = await get(`${API_BASE}/statistics?indicator=crude_death_rate&geo=PH&format=csv`);
    expect(res.headers.get('content-type')).toMatch(/text\/csv/);
    const lines = (await res.text()).trim().split('\n');
    expect(lines[0]).toMatch(/^indicator,geo,geo_name,period/);
    expect(lines.length).toBeGreaterThan(10);
  });
  it('paginates with next and prev links', async () => {
    const body = await (await get(`${API_BASE}/health-indicators?per_page=5&page=2`)).json();
    expect(body.data).toHaveLength(5);
    expect(body.meta.pagination).toMatchObject({ page: 2, per_page: 5 });
    expect(body.links.prev).toContain('page=1');
    expect(body.links.next).toContain('page=3');
  });
});

describe('errors', () => {
  it.each([
    [`${API_BASE}/statistics`, 400, 'missing_parameter'],
    [`${API_BASE}/statistics?indicator=crude_death_rate&bogus=1`, 400, 'unknown_parameter'],
    [`${API_BASE}/statistics?indicator=crude_death_rate&format=xml`, 400, 'bad_parameter'],
    [`${API_BASE}/statistics?indicator=crude_death_rate&per_page=abc`, 400, 'bad_parameter'],
    [`${API_BASE}/statistics?indicator=no_such_thing`, 404, 'unknown_indicator'],
    [`${API_BASE}/regions/atlantis`, 404, 'unknown_geo'],
    [`${API_BASE}/no/such/path`, 404, 'not_found'],
  ])('%s → %i %s', async (path, status, code) => {
    const res = await get(path);
    expect(res.status).toBe(status);
    const body = await res.json();
    expect(body.error).toMatchObject({ status, code });
    expect(body.error.message).toBeTruthy();
    expect(res.headers.get('cache-control')).toBe('no-store');
  });
  it('is read-only', async () => {
    const res = await get(`${API_BASE}/regions`, {}, 'POST');
    expect(res.status).toBe(405);
    expect(res.headers.get('allow')).toContain('GET');
  });
  it('answers CORS preflight', async () => {
    const res = await get(`${API_BASE}/regions`, {}, 'OPTIONS');
    expect(res.status).toBe(204);
    expect(res.headers.get('access-control-allow-methods')).toContain('GET');
  });
});

describe('caching and limits', () => {
  it('returns 304 for a matching ETag', async () => {
    const first = await get(`${API_BASE}/regions`);
    const res = await get(`${API_BASE}/regions`, { 'if-none-match': first.headers.get('etag')! });
    expect(res.status).toBe(304);
  });
  it('limits requests per client and window', () => {
    const now = 1_000_000;
    let last = rateLimit('limit-test', now);
    for (let k = 1; k < RATE_LIMIT.requests; k++) last = rateLimit('limit-test', now);
    expect(last.ok).toBe(true);
    const over = rateLimit('limit-test', now);
    expect(over.ok).toBe(false);
    expect(over.retryAfter).toBeGreaterThan(0);
    expect(rateLimit('limit-test', now + RATE_LIMIT.windowSeconds * 1000 + 1).ok).toBe(true);
  });
});

describe('OpenAPI', () => {
  const doc = openApi('https://healthwatch.test', store.site.version) as { openapi: string; paths: Record<string, { get: { parameters: { name: string }[] } }> };
  it('is OpenAPI 3.1 and documents every endpoint and parameter', () => {
    expect(doc.openapi).toBe('3.1.0');
    for (const e of ENDPOINTS) {
      const op = doc.paths[e.path === '/' ? '/' : e.path]?.get;
      expect(op, e.path).toBeTruthy();
      expect(op!.parameters.map(p => p.name).sort()).toEqual(e.params.map(p => p.name).sort());
    }
  });
});
