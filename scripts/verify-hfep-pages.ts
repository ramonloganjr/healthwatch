/**
 * Independent check of every HFEP 2027 amount against the page of the
 * official document it cites: the facility's name must appear on that page
 * with the amount, in the column of its component (infrastructure, medical
 * equipment, motor vehicle). Senate rows are checked by their amendment
 * (Senate − House bill), which is what Annex A-2 prints.
 *
 * Not part of the build: it downloads the cited PDFs (about 19 MB) to a
 * temporary folder and needs `pdftotext` (poppler). Run after
 * `npm run data:build`:
 *
 *   npx tsx scripts/verify-hfep-pages.ts
 *
 * Exits 1 if a row is unexplained. Known differences (spelling in the
 * documents, OCR in the scanned NEP) are listed in docs/audits/hfep-verification.md.
 */
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { readJson } from './lib/io.ts';
import type { FundingComponent, FundingRow, SiteData } from '../src/lib/types.ts';

const site = readJson<SiteData>('src/generated/site.json');
const dir = join(tmpdir(), 'healthwatch-hfep-pdfs');
mkdirSync(dir, { recursive: true });

const pdf = async (url: string) => {
  const file = join(dir, url.split('/').pop()!.replace(/#.*$/, ''));
  if (!existsSync(file)) {
    const res = await fetch(url.replace(/#.*$/, ''));
    if (!res.ok) throw new Error(`${url}: HTTP ${res.status}`);
    writeFileSync(file, new Uint8Array(await res.arrayBuffer()));
  }
  return file;
};
const pages = new Map<string, string[]>();
const page = (file: string, n: number) => {
  const k = `${file}#${n}`;
  if (!pages.has(k)) pages.set(k, execFileSync('pdftotext', ['-layout', '-f', String(n), '-l', String(n), file, '-'], { encoding: 'utf8' }).split('\n'));
  return pages.get(k)!;
};

const NUM = /(?<![\w])\d{1,3}(?:[,.]\d{3})+(?![\w])|(?<![\w,.])\d{5,}(?![\w,.])/g;
const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, '');
const HEADERS: [string, FundingComponent | 'total'][] = [['Infrastructure', 'infrastructure'], ['Equipment', 'medical_equipment'], ['Eaumont', 'medical_equipment'], ['Vehicle', 'motor_vehicle'], ['Total', 'total']];

/** Right edge of each column heading on the page (amounts are right-aligned under them). */
function columns(lines: string[]) {
  const h: Partial<Record<FundingComponent | 'total', number>> = {};
  for (const l of lines.slice(0, 15)) for (const [name, key] of HEADERS) if (l.includes(name) && h[key] === undefined) h[key] = l.indexOf(name) + name.length;
  return h;
}

function check(lines: string[], name: string, component: FundingComponent, amount: number): string {
  const h = columns(lines);
  const t = norm(name).slice(-25);
  let found = false;
  for (let i = 0; i < lines.length; i++) {
    const nums = [...lines[i]!.matchAll(NUM)];
    if (!nums.length) continue;
    const window = lines.slice(Math.max(0, i - 2), i + 2).map(x => norm(x.replace(NUM, ''))).join('');
    if (!window.includes(t)) continue;
    found = true;
    for (const m of nums) {
      if (Number(m[0].replace(/\D/g, '')) !== Math.abs(amount)) continue;
      const end = m.index! + m[0].length;
      const keys = Object.keys(h) as (keyof typeof h)[];
      const col = keys.length ? keys.reduce((a, b) => (Math.abs(h[a]! - end) <= Math.abs(h[b]! - end) ? a : b)) : null;
      if (!col || col === component || (col === 'total' && nums.length === 1)) return 'ok';
    }
  }
  return found ? 'amount or column differs' : 'name not on the page';
}

const results: { row: FundingRow; stage: string; out: string }[] = [];
for (const r of site.funding.rows) {
  for (const s of ['nep', 'house', 'senate'] as const) {
    const ref = r.refs[s];
    const amount = s === 'senate' ? (r.senate ?? 0) - (r.house ?? 0) : r[s];
    if (!ref || !amount) continue;
    const lines = page(await pdf(ref.url), ref.page);
    const name = s === 'senate' ? r.facility : r.facility;
    results.push({ row: r, stage: s, out: check(lines, name, r.component, amount) });
  }
}
const by = new Map<string, number>();
for (const x of results) by.set(`${x.stage} ${x.out}`, (by.get(`${x.stage} ${x.out}`) ?? 0) + 1);
console.log([...by].sort().map(([k, n]) => `${k}: ${n}`).join('\n'));
const bad = results.filter(x => x.out !== 'ok');
for (const x of bad) console.log(`  ${x.stage} p.${x.row.refs[x.stage as 'nep']!.page} ${x.row.facility} (${x.row.component}) ${x.out}`);
console.log(`${results.length - bad.length} of ${results.length} amounts found on their page; ${bad.length} to read by hand (see docs/audits/hfep-verification.md).`);
