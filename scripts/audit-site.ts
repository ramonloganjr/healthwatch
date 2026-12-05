/**
 * Post-build audit of dist/ (runs after every `npm run build`). Fails the
 * build when:
 *
 *  - the author's name appears anywhere a visitor can see it (it belongs in
 *    metadata only: <meta>, JSON-LD, humans.txt-style files);
 *  - a page lacks lang, title, description, canonical URL or exactly one h1;
 *  - an internal link or asset points at a file that was not built;
 *  - an inline script is not allowed by the Content-Security-Policy in
 *    vercel.json (the CSP lists each inline script's SHA-256 hash).
 *
 * After changing an inline script, run `npm run csp:update` to rewrite the
 * hashes in vercel.json, review the diff and commit it.
 */
import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join, relative } from 'node:path';

const DIST = join(process.cwd(), 'dist');
const VERCEL = join(process.cwd(), 'vercel.json');
const WRITE_CSP = process.argv.includes('--write-csp');
const AUTHOR = /ramon\s+logan/i;
// Served by functions or generated outside dist, so not checked as files.
const DYNAMIC = /^\/(api\/|mcp(\/|$))/;

function walk(dir: string): string[] {
  return readdirSync(dir).flatMap(f => {
    const p = join(dir, f);
    return statSync(p).isDirectory() ? walk(p) : [p];
  });
}

if (!existsSync(DIST)) {
  console.error('audit-site: dist/ not found; run the build first.');
  process.exit(1);
}

const files = walk(DIST);
const html = files.filter(f => f.endsWith('.html'));
const problems: string[] = [];
const hashes = new Set<string>();

const visibleText = (h: string) =>
  h
    .replace(/<head[\s\S]*?<\/head>/i, ' ')
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<template[\s\S]*?<\/template>/gi, ' ')
    .replace(/<!--[\s\S]*?-->/g, ' ');

function resolves(href: string): boolean {
  const path = decodeURI(href.split(/[?#]/)[0]!);
  if (!path || DYNAMIC.test(path)) return true;
  const p = join(DIST, path);
  return existsSync(p) && (statSync(p).isFile() || existsSync(join(p, 'index.html')));
}

for (const f of html) {
  const h = readFileSync(f, 'utf8');
  const page = `/${relative(DIST, f)}`;

  // 1. Author name: never in visible text or in visible attributes.
  const body = visibleText(h);
  const text = body.replace(/<[^>]+>/g, ' ');
  const attrs = [...body.matchAll(/\s(?:alt|title|aria-label|placeholder|value|content)="([^"]*)"/gi)].map(m => m[1]!);
  if (AUTHOR.test(text) || attrs.some(a => AUTHOR.test(a))) problems.push(`${page}: author name is visible`);

  // 2. Page basics (skip redirect stubs).
  if (!/http-equiv="refresh"/i.test(h)) {
    if (!/<html[^>]+lang="[a-z-]+"/i.test(h)) problems.push(`${page}: no lang on <html>`);
    if (!/<title>[^<]{5,}<\/title>/i.test(h)) problems.push(`${page}: missing or short <title>`);
    if (!/<meta name="description" content="[^"]{30,}"/i.test(h)) problems.push(`${page}: missing or short meta description`);
    if (!/<link rel="canonical" href="https?:\/\/[^"]+"/i.test(h) && !/404\.html$/.test(page)) problems.push(`${page}: no canonical URL`);
    const h1 = (h.match(/<h1[\s>]/gi) ?? []).length;
    if (h1 !== 1) problems.push(`${page}: ${h1} <h1> elements (expected 1)`);
  }

  // 3. Internal links and assets.
  for (const m of h.matchAll(/\s(?:href|src)="(\/[^"]*)"/g)) {
    const href = m[1]!;
    if (href.startsWith('//')) continue;
    if (!resolves(href)) problems.push(`${page}: broken link ${href}`);
  }

  // 4. Inline scripts (JSON-LD and other data blocks are not executed, so CSP ignores them).
  for (const m of h.matchAll(/<script([^>]*)>([\s\S]*?)<\/script>/gi)) {
    const attrs = m[1]!;
    if (/\ssrc=/.test(attrs) || /type="application\/(ld\+)?json"/.test(attrs)) continue;
    hashes.add(`'sha256-${createHash('sha256').update(m[2]!).digest('base64')}'`);
  }
}

// CSP check / update.
const vercel = JSON.parse(readFileSync(VERCEL, 'utf8')) as { headers: { source: string; headers: { key: string; value: string }[] }[] };
const cspHeader = vercel.headers.flatMap(r => r.headers).find(h => h.key === 'Content-Security-Policy');
if (!cspHeader) problems.push('vercel.json: no Content-Security-Policy header');
else {
  const directives = cspHeader.value.split(';').map(s => s.trim());
  const i = directives.findIndex(d => d.startsWith('script-src '));
  const listed = new Set(directives[i]!.split(/\s+/).filter(t => t.startsWith("'sha256-")));
  const missing = [...hashes].filter(x => !listed.has(x));
  const stale = [...listed].filter(x => !hashes.has(x));
  if (WRITE_CSP) {
    directives[i] = ['script-src', "'self'", ...[...hashes].sort()].join(' ');
    cspHeader.value = directives.join('; ');
    writeFileSync(VERCEL, `${JSON.stringify(vercel, null, 2)}\n`);
    console.log(`audit-site: wrote ${hashes.size} script hashes to vercel.json (${missing.length} added, ${stale.length} removed).`);
  } else {
    if (missing.length) problems.push(`vercel.json: CSP does not allow ${missing.length} inline script(s); run \`npm run csp:update\` and commit vercel.json`);
    if (stale.length) console.warn(`audit-site: ${stale.length} CSP hash(es) no longer used; \`npm run csp:update\` removes them.`);
  }
}

if (problems.length) {
  console.error(`audit-site: ${problems.length} problem(s) in ${html.length} pages:`);
  for (const p of problems.slice(0, Number(process.env.AUDIT_SHOW ?? 60))) console.error(`  - ${p}`);
  if (problems.length > 60) console.error(`  … and ${problems.length - 60} more`);
  process.exit(1);
}
console.log(`audit-site: ${html.length} pages OK (author name not visible, page basics, internal links, ${hashes.size} inline scripts allowed by CSP).`);
