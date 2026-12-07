/**
 * HTTP handling for the REST API and the MCP endpoint, written against the
 * Web Request/Response API so the same code runs as a Vercel function
 * (api/v1.ts, api/mcp.ts), in the local server (scripts/api-dev.ts) and in
 * tests. Routing and parameter checks follow ENDPOINTS in api-spec.ts, so
 * the documentation and the behaviour cannot drift apart.
 */
import { WebStandardStreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js';
import { API_BASE, ENDPOINTS, type EndpointSpec } from './api-spec.js';
import { CACHE_CONTROL, RATE_LIMIT } from './limits.js';
import { createMcpServer } from './mcp.js';
import { ApiError, envelope, toCsv, type Result, type Store } from './query.js';

/** Query parameter added by the rewrite in vercel.json to carry the sub-path. */
export const PATH_PARAM = '__path';
/**
 * Vercel's rewrite (/api/v1/:path* → /api/v1?__path=:path*) passes the captured
 * segments as a "path" query parameter, and the function may see the original URL
 * with only that parameter. No endpoint takes "path", so a value that repeats the
 * request's own sub-path is dropped instead of being rejected as unknown.
 */
const VERCEL_ROUTE_PARAM = 'path';
const trimSlashes = (s: string) => s.replace(/^\/+|\/+$/g, '');

function dropRouteParam(url: URL) {
  const values = url.searchParams.getAll(VERCEL_ROUTE_PARAM);
  if (!values.length) return;
  const sub = trimSlashes(url.searchParams.get(PATH_PARAM) ?? (url.pathname.startsWith(API_BASE) ? url.pathname.slice(API_BASE.length) : url.pathname));
  const captured = trimSlashes(values.join('/'));
  if (url.searchParams.has(PATH_PARAM) || captured === sub || captured === decodeURIComponent(sub)) url.searchParams.delete(VERCEL_ROUTE_PARAM);
}

const CORS: Record<string, string> = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, HEAD, OPTIONS',
  'Access-Control-Allow-Headers': 'Accept, Content-Type, If-None-Match',
  'Access-Control-Expose-Headers': 'ETag, Retry-After, X-RateLimit-Limit, X-RateLimit-Remaining, X-RateLimit-Reset, X-Data-Version',
  'Access-Control-Max-Age': '86400',
};
const SECURITY: Record<string, string> = {
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
  'Content-Security-Policy': "default-src 'none'; frame-ancestors 'none'",
};

// ------------------------------------------------------------ rate limit
// Per function instance and per client address: a fair-use guard, not a
// quota. Instances do not share counts, so the effective limit can be
// higher under load; the edge cache absorbs most repeat traffic anyway.
const windows = new Map<string, { count: number; reset: number }>();

export function rateLimit(key: string, now = Date.now()) {
  const ms = RATE_LIMIT.windowSeconds * 1000;
  let w = windows.get(key);
  if (!w || w.reset <= now) {
    w = { count: 0, reset: now + ms };
    windows.set(key, w);
    if (windows.size > 10_000) for (const [k, v] of windows) if (v.reset <= now) windows.delete(k);
  }
  w.count += 1;
  return { ok: w.count <= RATE_LIMIT.requests, limit: RATE_LIMIT.requests, remaining: Math.max(0, RATE_LIMIT.requests - w.count), reset: Math.ceil(w.reset / 1000), retryAfter: Math.max(1, Math.ceil((w.reset - now) / 1000)) };
}

export function clientKey(req: Request): string {
  const fwd = req.headers.get('x-forwarded-for');
  return (fwd ? fwd.split(',')[0]!.trim() : req.headers.get('x-real-ip')) || 'local';
}

// --------------------------------------------------------------- helpers
async function etagOf(body: string): Promise<string> {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(body));
  return `"${[...new Uint8Array(buf).slice(0, 12)].map(b => b.toString(16).padStart(2, '0')).join('')}"`;
}

function errorResponse(e: ApiError, extra: Record<string, string> = {}): Response {
  return new Response(JSON.stringify({ error: { status: e.status, code: e.code, message: e.message, ...(e.hint ? { hint: e.hint } : {}) } }, null, 2), {
    status: e.status,
    headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...CORS, ...SECURITY, ...extra },
  });
}

/** Match a sub-path ("regions/ncr") against the documented endpoints. */
export function route(sub: string): { e: EndpointSpec; params: Record<string, string> } | null {
  const parts = sub.split('/').filter(Boolean).map(decodeURIComponent);
  for (const e of ENDPOINTS) {
    const pat = e.path.split('/').filter(Boolean);
    if (pat.length !== parts.length) continue;
    const params: Record<string, string> = {};
    if (pat.every((p, k) => (p.startsWith('{') ? ((params[p.slice(1, -1)] = parts[k]!), true) : p === parts[k]))) return { e, params };
  }
  return null;
}

function dispatch(store: Store, e: EndpointSpec, p: Record<string, string>, q: URLSearchParams): Result {
  const g = (k: string) => q.get(k);
  switch (e.id) {
    case 'index':
      return store.index();
    case 'metadata':
      return store.metadata();
    case 'health-indicators':
      return store.listIndicators({ topic: g('topic'), q: g('q'), estimate_type: g('estimate_type'), international: g('international'), page: g('page'), per_page: g('per_page') });
    case 'health-indicator':
      return store.indicator(p.id!);
    case 'statistics':
      return store.statistics({ indicator: g('indicator'), geo: g('geo'), breakdown: g('breakdown'), period: g('period'), from: g('from'), to: g('to'), status: g('status'), all_breakdowns: g('all_breakdowns'), page: g('page'), per_page: g('per_page') });
    case 'trends':
      return store.trends({ indicator: g('indicator'), geo: g('geo'), breakdown: g('breakdown'), window: g('window') });
    case 'regions':
      return store.regionsList();
    case 'region':
      return store.region(p.code!);
    case 'mortality':
      return store.mortality({ geo: g('geo'), year: g('year'), measure: g('measure'), cause: g('cause'), level: g('level') });
    case 'hospitals':
      return store.hospitals({ geo: g('geo'), year: g('year') });
    case 'funding-hfep':
      return store.fundingSummary({ geo: g('geo') });
    case 'funding-hfep-facilities':
      return store.fundingFacilities({ geo: g('geo'), component: g('component'), status: g('status'), q: g('q'), sort: g('sort'), page: g('page'), per_page: g('per_page') });
    case 'diseases':
      return store.diseases({ category: g('category') });
    case 'disease':
      return store.disease(p.slug!);
    case 'compare':
      return store.compare({ causes: g('causes'), geo: g('geo'), year: g('year') });
    case 'datasets':
      return store.datasetsList({ publisher: g('publisher'), q: g('q'), page: g('page'), per_page: g('per_page') });
    case 'dataset':
      return store.dataset(p.id!);
    case 'sources':
      return store.sources();
    case 'quality':
      return store.quality({ dataset: g('dataset'), indicator: g('indicator') });
    case 'methodology':
      return store.methodology({ topic: g('topic') });
  }
  throw new ApiError(404, 'not_found', 'No such endpoint.');
}

function validate(e: EndpointSpec, q: URLSearchParams) {
  const allowed = new Map(e.params.filter(p => p.in === 'query').map(p => [p.name, p]));
  for (const k of new Set(q.keys())) {
    if (k === PATH_PARAM) continue;
    const spec = allowed.get(k);
    if (!spec) throw new ApiError(400, 'unknown_parameter', `Unknown parameter “${k}” for ${e.path}.`, allowed.size ? `Parameters: ${[...allowed.keys()].join(', ')}.` : 'This endpoint takes no query parameters.');
    const v = q.get(k)!;
    if (v.length > 500) throw new ApiError(400, 'bad_parameter', `Parameter “${k}” is too long.`);
    if (spec.enum && v !== '' && !spec.enum.includes(v)) throw new ApiError(400, 'bad_parameter', `“${v}” is not a valid value for ${k}.`, `One of: ${spec.enum.join(', ')}.`);
    if (spec.type === 'integer' && v !== '' && !/^\d+$/.test(v)) throw new ApiError(400, 'bad_parameter', `Parameter “${k}” must be a whole number.`);
    if (spec.type === 'integer' && v !== '' && ((spec.minimum !== undefined && Number(v) < spec.minimum) || (spec.maximum !== undefined && Number(v) > spec.maximum)))
      throw new ApiError(400, 'bad_parameter', `Parameter “${k}” is out of range.`, `Between ${spec.minimum ?? '…'} and ${spec.maximum ?? '…'}.`);
  }
  for (const p of e.params) if (p.in === 'query' && p.required && !q.get(p.name)) throw new ApiError(400, 'missing_parameter', `The ${p.name} parameter is required.`, p.description);
}

// --------------------------------------------------------------- REST API
export async function handleApi(req: Request, store: Store): Promise<Response> {
  const url = new URL(req.url);
  dropRouteParam(url);
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: { ...CORS, ...SECURITY } });
  if (req.method !== 'GET' && req.method !== 'HEAD') return errorResponse(new ApiError(405, 'method_not_allowed', 'The API is read-only: use GET.'), { Allow: 'GET, HEAD, OPTIONS' });

  const rl = rateLimit(clientKey(req));
  const rlHeaders = { 'X-RateLimit-Limit': String(rl.limit), 'X-RateLimit-Remaining': String(rl.remaining), 'X-RateLimit-Reset': String(rl.reset) };
  if (!rl.ok) return errorResponse(new ApiError(429, 'rate_limited', `More than ${RATE_LIMIT.requests} requests in ${RATE_LIMIT.windowSeconds} seconds.`, 'Wait and retry, or download the static files for bulk use.'), { ...rlHeaders, 'Retry-After': String(rl.retryAfter) });

  try {
    const sub = url.searchParams.get(PATH_PARAM) ?? (url.pathname.startsWith(API_BASE) ? url.pathname.slice(API_BASE.length) : url.pathname);
    const match = route(sub);
    if (!match) throw new ApiError(404, 'not_found', `No endpoint at ${API_BASE}/${sub.replace(/^\//, '')}.`, `See ${API_BASE}/ for the list, or /openapi.json.`);
    validate(match.e, url.searchParams);

    // The public URL of this request, without the internal rewrite parameter.
    const self = new URL(url);
    self.searchParams.delete(PATH_PARAM);
    self.pathname = `${API_BASE}${match.e.path === '/' ? '/' : `/${sub.replace(/^\/+|\/+$/g, '')}`}`;

    const result = dispatch(store, match.e, match.params, url.searchParams);
    const csv = match.e.csv && url.searchParams.get('format') === 'csv';
    const body = csv ? toCsv((result as Result & { rows: Record<string, unknown>[] }).rows ?? (result.data as Record<string, unknown>[])) : JSON.stringify(envelope(store, result, self), null, 2);
    const etag = await etagOf(body);
    const headers: Record<string, string> = {
      'Content-Type': csv ? 'text/csv; charset=utf-8' : 'application/json; charset=utf-8',
      'Cache-Control': CACHE_CONTROL,
      ETag: etag,
      'X-Data-Version': store.site.version,
      ...(csv ? { 'Content-Disposition': `attachment; filename="healthwatch-${url.searchParams.get('indicator') ?? 'data'}.csv"`, Link: `<${self.origin}${API_BASE}/datasets>; rel="describedby"` } : {}),
      ...CORS,
      ...SECURITY,
      ...rlHeaders,
    };
    const inm = req.headers.get('if-none-match');
    if (inm && inm.split(',').some(t => t.trim().replace(/^W\//, '') === etag)) return new Response(null, { status: 304, headers });
    return new Response(req.method === 'HEAD' ? null : body, { status: 200, headers });
  } catch (e) {
    if (e instanceof ApiError) return errorResponse(e, rlHeaders);
    console.error(e);
    return errorResponse(new ApiError(500, 'internal_error', 'Something went wrong on our side.', 'Please report it at /report-issue/.'), rlHeaders);
  }
}

// --------------------------------------------------------------- MCP
/**
 * Stateless Streamable HTTP: a fresh server and transport per request, JSON
 * responses (no long-lived streams), so it runs on serverless functions.
 */
export async function handleMcp(req: Request, store: Store): Promise<Response> {
  const mcpCors = { ...CORS, 'Access-Control-Allow-Methods': 'GET, POST, DELETE, OPTIONS', 'Access-Control-Allow-Headers': 'Accept, Content-Type, Mcp-Session-Id, Mcp-Protocol-Version, Last-Event-ID', 'Access-Control-Expose-Headers': 'Mcp-Session-Id, Mcp-Protocol-Version, Retry-After' };
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: mcpCors });
  if (req.method === 'GET' && !(req.headers.get('accept') ?? '').includes('text/event-stream')) {
    // A browser visiting the URL: explain instead of returning a protocol error.
    const origin = new URL(req.url).origin;
    return new Response(JSON.stringify({ name: 'HealthWatch MCP server', transport: 'Streamable HTTP (stateless)', endpoint: `${origin}/mcp`, documentation: `${origin}/developers/#mcp`, tools: store.tools.map(t => t.name) }, null, 2), {
      status: 200,
      headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'public, max-age=3600', ...mcpCors, ...SECURITY },
    });
  }
  const rl = rateLimit(`mcp:${clientKey(req)}`);
  if (!rl.ok) return new Response(JSON.stringify({ jsonrpc: '2.0', error: { code: -32000, message: 'Rate limit exceeded; retry later.' }, id: null }), { status: 429, headers: { 'Content-Type': 'application/json', 'Retry-After': String(rl.retryAfter), ...mcpCors } });

  const server = createMcpServer(store, new URL(req.url).origin);
  const transport = new WebStandardStreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true });
  await server.connect(transport);
  try {
    const res = await transport.handleRequest(req);
    const headers = new Headers(res.headers);
    for (const [k, v] of Object.entries({ ...mcpCors, ...SECURITY })) headers.set(k, v);
    headers.set('Cache-Control', 'no-store');
    return new Response(res.body, { status: res.status, statusText: res.statusText, headers });
  } finally {
    // JSON mode resolves after the response body is complete.
    void transport.close();
    void server.close();
  }
}
