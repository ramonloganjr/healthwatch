/**
 * Serve the built site with the REST API and MCP server, as on Vercel:
 *
 *   npm run build && npm run serve      # http://localhost:4322
 *
 * Static files come from dist/, /api/v1/* and /mcp from the same handlers as
 * the Vercel functions, and the security headers from vercel.json, so the
 * API playground, the CSP and the MCP endpoint can be tried locally.
 */
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { extname, join, normalize } from 'node:path';
import { handleApi, handleMcp, PATH_PARAM } from '../src/lib/api-handler.js';
import { loadStore } from '../src/lib/load-store.js';

const DIST = join(process.cwd(), 'dist');
const PORT = Number(process.env.PORT ?? 4322);
const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.txt': 'text/plain; charset=utf-8',
  '.xml': 'application/xml; charset=utf-8',
  '.csv': 'text/csv; charset=utf-8',
  '.geojson': 'application/geo+json',
  '.parquet': 'application/vnd.apache.parquet',
  '.xlsx': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
};

const vercel = JSON.parse(readFileSync(join(process.cwd(), 'vercel.json'), 'utf8')) as { headers: { source: string; headers: { key: string; value: string }[] }[] };
// Over plain http, HSTS and upgrade-insecure-requests would break the local site.
const pageHeaders = (vercel.headers.find(r => r.source.startsWith('/((?!api'))?.headers ?? [])
  .filter(h => h.key !== 'Strict-Transport-Security')
  .map(h => (h.key === 'Content-Security-Policy' ? { ...h, value: h.value.replace(/;\s*upgrade-insecure-requests/, '') } : h));
const store = loadStore();

async function toRequest(req: IncomingMessage): Promise<Request> {
  const chunks: Buffer[] = [];
  if (req.method !== 'GET' && req.method !== 'HEAD') for await (const c of req) chunks.push(c as Buffer);
  const headers = new Headers();
  for (const [k, v] of Object.entries(req.headers)) if (v !== undefined) headers.set(k, Array.isArray(v) ? v.join(', ') : v);
  return new Request(`http://${req.headers.host ?? `localhost:${PORT}`}${req.url}`, { method: req.method, headers, ...(chunks.length ? { body: Buffer.concat(chunks) } : {}) });
}

async function send(res: ServerResponse, r: Response) {
  res.statusCode = r.status;
  r.headers.forEach((v, k) => res.setHeader(k, v));
  res.end(r.body ? Buffer.from(await r.arrayBuffer()) : undefined);
}

function file(pathname: string): string | null {
  const p = normalize(join(DIST, decodeURIComponent(pathname)));
  if (!p.startsWith(DIST)) return null;
  if (existsSync(p) && statSync(p).isFile()) return p;
  if (existsSync(join(p, 'index.html'))) return join(p, 'index.html');
  return null;
}

createServer(async (req, res) => {
  try {
    const url = new URL(req.url ?? '/', 'http://x');
    if (url.pathname === '/mcp' || url.pathname === '/api/mcp') return await send(res, await handleMcp(await toRequest(req), store));
    if (url.pathname === '/api/v1' || url.pathname.startsWith('/api/v1/')) {
      const r = await toRequest(req);
      const u = new URL(r.url);
      u.searchParams.set(PATH_PARAM, url.pathname.slice('/api/v1'.length) || '/');
      return await send(res, await handleApi(new Request(u, r), store));
    }
    for (const h of pageHeaders) res.setHeader(h.key, h.value);
    const f = file(url.pathname);
    if (!f) {
      res.statusCode = 404;
      res.setHeader('Content-Type', TYPES['.html']!);
      return res.end(readFileSync(join(DIST, '404.html')));
    }
    res.setHeader('Content-Type', TYPES[extname(f)] ?? 'application/octet-stream');
    res.end(readFileSync(f));
  } catch (e) {
    console.error(e);
    res.statusCode = 500;
    res.end('Internal error');
  }
}).listen(PORT, () => console.log(`HealthWatch: http://localhost:${PORT}/  (API ${`http://localhost:${PORT}/api/v1/`}, MCP http://localhost:${PORT}/mcp)`));
