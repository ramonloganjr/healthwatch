/** vercel.json: Vercel rejects a whole deployment if one header `source` pattern is invalid. */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const config = JSON.parse(readFileSync('vercel.json', 'utf8')) as { headers: { source: string }[] };

/** Vercel parses sources with path-to-regexp, which does not allow a capturing group inside a group. */
function hasNestedCapture(source: string) {
  let depth = 0;
  for (let i = 0; i < source.length; i++) {
    if (source[i] === '\\') i++;
    else if (source[i] === '(') {
      if (depth > 0 && source[i + 1] !== '?') return true;
      depth++;
    } else if (source[i] === ')') depth--;
  }
  return false;
}

describe('vercel.json', () => {
  it.each(config.headers.map(h => h.source))('has no nested capturing group in %s', source => {
    expect(hasNestedCapture(source)).toBe(false);
  });

  it('revalidates the service worker and both manifests, and nothing else', () => {
    const source = config.headers.find(h => h.source.startsWith('/(sw'))!.source;
    const re = new RegExp(`^${source}$`);
    for (const path of ['/sw.js', '/workbox-1a2b3c.js', '/manifest.webmanifest', '/fil/manifest.webmanifest']) expect(re.test(path), path).toBe(true);
    for (const path of ['/swxjs', '/index.html', '/_astro/app.js']) expect(re.test(path), path).toBe(false);
  });
});
