/**
 * Icons and sharing images, generated from the official artwork in branding/.
 * Run after the artwork changes: `npm run icons`. Outputs are committed.
 *
 *   public/favicon.svg                    scalable favicon
 *   public/favicon.ico                    16, 32 and 48 px for older browsers
 *   public/apple-touch-icon.png           180 px, opaque (iOS adds its own mask)
 *   public/icons/icon-{192,512}.png       PWA icons: the rounded tile as drawn
 *   public/icons/icon-maskable-512.png    PWA maskable icon, full bleed
 *   public/og.png, public/og-fil.png      1200×630 sharing images, per language
 *
 * The artwork is never redrawn, recoloured, cropped or distorted: it is
 * scaled uniformly and placed on a background. Its markup is tidied only
 * (XML prolog, ids and the class stylesheet become plain fill attributes)
 * so it renders the same everywhere, including as an <img> with no CSS.
 */
import sharp from 'sharp';
import { resolve } from 'node:path';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { ROOT } from './lib/io.ts';

const SRC = resolve(ROOT, 'branding');
const PUBLIC = resolve(ROOT, 'public');
/** The mark's red, as drawn in the artwork (fill: red). */
const MARK_RED = '#FF0000';
/** BetterGov / CrimeWatch masthead blue. */
const MASTHEAD = '#274FD8';
const INK = '#0C1B33';

/** Inline the artwork's class styles as fill attributes and drop editor metadata. */
export function tidySvg(svg: string): string {
  const fills = new Map<string, string>();
  for (const m of svg.matchAll(/\.([\w-]+)\{fill:([^;}]+);?\}/gi)) fills.set(m[1]!, m[2]!.trim());
  return (
    svg
      .replace(/<\?xml[^>]*\?>/, '')
      .replace(/<defs>\s*<style>[\s\S]*?<\/style>\s*<\/defs>/, '')
      .replace(/\s+id="Layer_1"/, '')
      .replace(/ class="([\w-]+)"/g, (_, c: string) => (fills.has(c) ? ` fill="${fills.get(c)}"` : ''))
      .trim() + '\n'
  );
}

const viewBox = (svg: string) => {
  const m = /viewBox="([\d.\s-]+)"/.exec(svg);
  if (!m) throw new Error('Artwork has no viewBox');
  const [, , w, h] = m[1]!.trim().split(/\s+/).map(Number);
  return { w: w!, h: h! };
};
const inner = (svg: string) => svg.replace(/^[\s\S]*?<svg[^>]*>/, '').replace(/<\/svg>\s*$/, '');

/**
 * The favicon is a red tile with the cross-and-sun cut out of it, so the
 * cut-out shows whatever is behind it. A white rounded square, inset so the
 * tile's edge always covers it, fills the cut-out with white (as the mark
 * appears in the artwork's PNG) while the corners stay transparent.
 */
function solidFavicon(tidy: string): string {
  const { w } = viewBox(tidy);
  const inset = w * 0.03;
  const r = w * 0.25;
  return tidy.replace(/(<svg[^>]*>)/, `$1<rect x="${inset.toFixed(2)}" y="${inset.toFixed(2)}" width="${(w - 2 * inset).toFixed(2)}" height="${(w - 2 * inset).toFixed(2)}" rx="${r.toFixed(2)}" fill="#FFFFFF"/>`);
}

/** The tile at `size` px, scaled by `scale` and centred on `background` (or transparent). */
function tile(fav: string, size: number, scale = 1, background?: string): string {
  const { w } = viewBox(fav);
  const s = (size * scale) / w;
  const off = (size - w * s) / 2;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}">${
    background ? `<rect width="${size}" height="${size}" fill="${background}"/>` : ''
  }<g transform="translate(${off} ${off}) scale(${s})">${inner(fav)}</g></svg>`;
}

/** An ICO file holding PNG images (supported by every browser that reads .ico). */
function ico(pngs: { size: number; data: Buffer }[]): Buffer {
  const header = Buffer.alloc(6);
  header.writeUInt16LE(0, 0);
  header.writeUInt16LE(1, 2);
  header.writeUInt16LE(pngs.length, 4);
  let offset = 6 + 16 * pngs.length;
  const entries = pngs.map(({ size, data }) => {
    const e = Buffer.alloc(16);
    e.writeUInt8(size >= 256 ? 0 : size, 0);
    e.writeUInt8(size >= 256 ? 0 : size, 1);
    e.writeUInt16LE(1, 4);
    e.writeUInt16LE(32, 6);
    e.writeUInt32LE(data.length, 8);
    e.writeUInt32LE(offset, 12);
    offset += data.length;
    return e;
  });
  return Buffer.concat([header, ...entries, ...pngs.map(p => p.data)]);
}

const OG_COPY = {
  en: {
    tagline: 'Advancing Public Health Through Open Data.',
    lines: ['Philippine health statistics, disease surveillance and', 'healthcare capacity, every figure traced to its source.'],
    footer: 'INDEPENDENT · OPEN SOURCE · BY BETTERGOV.PH',
  },
  fil: {
    tagline: 'Advancing Public Health Through Open Data.',
    lines: ['Estadistika ng kalusugan sa Pilipinas, pagbabantay sa sakit', 'at kapasidad ng kalusugan, bawat numero may pinagmulan.'],
    footer: 'INDEPENDIYENTE · OPEN SOURCE · NG BETTERGOV.PH',
  },
} as const;

/** Sharing image: the header wordmark on white, the promise, a masthead-blue band. */
function og(logo: string, copy: (typeof OG_COPY)[keyof typeof OG_COPY]): string {
  const { w, h } = viewBox(logo);
  const logoW = 560;
  const s = logoW / w;
  const font = 'Figtree, Inter, Segoe UI, Helvetica Neue, Helvetica, Arial, sans-serif';
  const y0 = 80 + h * s;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630" viewBox="0 0 1200 630">
  <rect width="1200" height="630" fill="#FFFFFF"/>
  <g transform="translate(80 80) scale(${s})">${inner(logo)}</g>
  <text x="80" y="${y0 + 96}" font-family="${font}" font-size="50" font-weight="700" fill="${INK}" letter-spacing="-1">${copy.tagline}</text>
  <text x="80" y="${y0 + 156}" font-family="${font}" font-size="30" fill="#2B3A55">${copy.lines[0]}</text>
  <text x="80" y="${y0 + 198}" font-family="${font}" font-size="30" fill="#2B3A55">${copy.lines[1]}</text>
  <rect y="540" width="1200" height="90" fill="${MASTHEAD}"/>
  <text x="80" y="594" font-family="Menlo, Consolas, monospace" font-size="21" letter-spacing="3" fill="#FFFFFF">${copy.footer}</text>
  <text x="1120" y="594" text-anchor="end" font-family="${font}" font-size="24" font-weight="600" fill="#FFFFFF">healthwatch.bettergov.ph</text>
</svg>`;
}

async function main() {
  mkdirSync(resolve(PUBLIC, 'icons'), { recursive: true });
  const logo = tidySvg(readFileSync(resolve(SRC, 'healthwatch_healthwatch-logo.svg'), 'utf8'));
  const fav = solidFavicon(tidySvg(readFileSync(resolve(SRC, 'healthwatch_favicon.svg'), 'utf8')));
  writeFileSync(resolve(PUBLIC, 'favicon.svg'), fav);

  const png = (svg: string) => sharp(Buffer.from(svg)).png({ compressionLevel: 9 });
  const icoPngs = await Promise.all([16, 32, 48].map(async size => ({ size, data: await png(tile(fav, size)).toBuffer() })));
  writeFileSync(resolve(PUBLIC, 'favicon.ico'), ico(icoPngs));

  // iOS fills transparency with black and rounds corners itself: full-bleed red with the mark.
  await png(tile(fav, 180, 1, MARK_RED)).toFile(resolve(PUBLIC, 'apple-touch-icon.png'));
  await png(tile(fav, 192)).toFile(resolve(PUBLIC, 'icons', 'icon-192.png'));
  await png(tile(fav, 512)).toFile(resolve(PUBLIC, 'icons', 'icon-512.png'));
  // Maskable: launchers may crop to a circle of 80% diameter, so the mark sits well inside it.
  await png(tile(fav, 512, 0.8, MARK_RED)).toFile(resolve(PUBLIC, 'icons', 'icon-maskable-512.png'));

  await png(og(logo, OG_COPY.en)).toFile(resolve(PUBLIC, 'og.png'));
  await png(og(logo, OG_COPY.fil)).toFile(resolve(PUBLIC, 'og-fil.png'));
  console.log('Icons and sharing images written to public/');
}

main().catch(err => {
  console.error(err);
  process.exit(1);
});
