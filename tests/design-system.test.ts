/**
 * Design-system guard rails (see the header of src/styles/global.css):
 * - square-edged: no rounded-corner utilities, no SVG corner radii, every
 *   radius token and border-radius declaration is zero;
 * - one type scale: fixed interface sizes in px come from the scale, chart
 *   text from the smaller chart scale, display sizes are fluid (clamp);
 * - motion is opt-in: every chart transition sits behind
 *   prefers-reduced-motion: no-preference.
 * These read source files only; they do not render anything.
 */
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { describe, expect, it } from 'vitest';

const ROOT = join(__dirname, '..');
const SRC = join(ROOT, 'src');
const CSS = readFileSync(join(SRC, 'styles/global.css'), 'utf8');

/** Interface type scale (px). */
const SCALE = new Set([12, 13, 14, 15, 17, 18, 20, 24, 30]);
/** Text drawn inside charts: axis ticks, cell values, labels (px). */
const CHART_SCALE = new Set([11, 12, 13]);

function walk(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) walk(p, out);
    else if (/\.(astro|tsx|ts)$/.test(name)) out.push(p);
  }
  return out;
}
const files = walk(SRC).map(p => ({ path: relative(ROOT, p), text: readFileSync(p, 'utf8') }));

/** Every class string: class="…", className="…", className={`…`}, class:list={[…]}. */
function classStrings(text: string): string[] {
  const out: string[] = [];
  for (const m of text.matchAll(/\b(?:class|className)=(?:"([^"]*)"|'([^']*)'|\{`([^`]*)`\})/g)) out.push(m[1] ?? m[2] ?? m[3] ?? '');
  for (const m of text.matchAll(/class:list=\{\[([\s\S]*?)\]\}/g)) out.push(m[1]!);
  return out;
}

describe('square-edged components', () => {
  it('uses no rounded-corner utility classes', () => {
    const hits = files.flatMap(f => classStrings(f.text).flatMap(c => (c.match(/(?<![\w-])rounded(?:-[\w./[\]-]+)?(?![\w-])/g) ?? []).map(r => `${f.path}: ${r}`)));
    expect(hits).toEqual([]);
  });

  it('draws no SVG rectangles with corner radii', () => {
    const hits = files.flatMap(f => [...f.text.matchAll(/\s(rx|ry)=(?:\{|"|')\s*([^}"'\s]+)/g)].filter(m => Number(m[2]) !== 0).map(m => `${f.path}: ${m[0].trim()}`));
    expect(hits).toEqual([]);
  });

  it('sets every radius token and border-radius to zero', () => {
    const tokens = [...CSS.matchAll(/--radius-[\w-]+:\s*([^;]+);/g)];
    expect(tokens.length).toBeGreaterThan(0);
    for (const [decl, v] of tokens) expect(v!.trim(), decl).toBe('0');
    for (const [decl, v] of CSS.matchAll(/border-radius:\s*([^;]+);/g)) expect(v!.trim(), decl).toBe('0');
  });
});

describe('type scale', () => {
  it('uses only scale sizes for fixed pixel text utilities', () => {
    const off = files.flatMap(f => [...f.text.matchAll(/text-\[(\d+(?:\.\d+)?)px\]/g)].filter(m => !SCALE.has(Number(m[1]))).map(m => `${f.path}: ${m[0]}`));
    expect(off).toEqual([]);
  });

  it('uses only fluid clamp() sizes for other arbitrary text sizes', () => {
    const off = files.flatMap(f => [...f.text.matchAll(/text-\[(\d[^\]]*)\]/g)].filter(m => !/^\d+(\.\d+)?px$/.test(m[1]!)).map(m => `${f.path}: ${m[0]}`));
    expect(off).toEqual([]);
    for (const f of files) for (const m of f.text.matchAll(/text-\[clamp\((\d+)px,[^,]+,(\d+)px\)\]/g)) expect(Number(m[1]), `${f.path}: ${m[0]}`).toBeGreaterThanOrEqual(24);
  });

  it('avoids Tailwind named text sizes, which sit off the scale', () => {
    const off = files.flatMap(f => classStrings(f.text).flatMap(c => (c.match(/(?<![\w-])text-(?:xs|sm|base|lg|xl|[2-9]xl)(?![\w-])/g) ?? []).map(r => `${f.path}: ${r}`)));
    expect(off).toEqual([]);
  });

  it('uses the chart scale for SVG text', () => {
    const off = files.flatMap(f => [...f.text.matchAll(/fontSize=\{(\d+(?:\.\d+)?)\}/g)].filter(m => !CHART_SCALE.has(Number(m[1]))).map(m => `${f.path}: ${m[0]}`));
    expect(off).toEqual([]);
  });

  it('uses only scale sizes for pixel font sizes in the stylesheet', () => {
    const off = [...CSS.matchAll(/font-size:\s*(\d+(?:\.\d+)?)px/g)].filter(m => !SCALE.has(Number(m[1]))).map(m => m[0]);
    expect(off).toEqual([]);
  });
});

describe('chart motion', () => {
  it('keeps every chart transition and animation behind reduced-motion: no-preference', () => {
    const start = CSS.indexOf('@media screen and (prefers-reduced-motion: no-preference)');
    expect(start).toBeGreaterThan(-1);
    // Rules that move chart marks must not appear outside that block.
    const outside = CSS.slice(0, start).split('\n').filter(l => /\[data-reveal=/.test(l) && /transition|animation/.test(l));
    expect(outside).toEqual([]);
  });

  it('shows the final state when no reveal state is set', () => {
    // Static (server-rendered or reduced-motion) charts read the custom
    // properties directly: the armed state is the only one that hides marks.
    expect(CSS).toMatch(/\.hw-bar-x\s*\{\s*transform:\s*translateX\(var\(--b\)\)\s*scaleX\(var\(--w\)\)/);
    const hiding = [...CSS.matchAll(/\[data-reveal='(\w+)'\][^{]*\{[^}]*(?:opacity:\s*0;|scale[XY]?\(0\))/g)].map(m => m[1]);
    expect(new Set(hiding)).toEqual(new Set(['armed']));
  });
});
