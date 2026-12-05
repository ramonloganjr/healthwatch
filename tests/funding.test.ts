/**
 * Health facility funding (HFEP 2027): the published rows add up to the
 * totals printed in the official documents, amounts and signs match the
 * documents where they were checked by hand, the pipeline refuses altered
 * input, and the site, API and MCP server answer from the same rows.
 */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { unzipSync } from 'fflate';
import { buildHfep, KNOWN_PRINTED_DIFFERENCES, parseCsv, PRINTED } from '../scripts/lib/hfep';
import { loadStore } from '../src/lib/load-store';
import { handleApi } from '../src/lib/api-handler';
import { houseToSenate, nepToHouse } from '../src/lib/funding-view';

const store = loadStore();
const f = store.site.funding;
const row = (id: string) => f.rows.find(r => r.id === id)!;
const regions = store.site.regions.regions;

describe('HFEP 2027 rows', () => {
  it('add up to the totals printed in the official documents', () => {
    for (const s of ['house', 'senate'] as const) {
      expect(f.totals[s].total).toBe(PRINTED[s].total);
      for (const c of ['infrastructure', 'medical_equipment', 'motor_vehicle'] as const) expect(f.totals[s].byComponent[c]).toBe(PRINTED[s][c]);
    }
    // The NEP's own Metro Manila subtotal is ₱140,000 more than its rows; the rows are published.
    expect(PRINTED.nep.total - f.totals.nep.total).toBe(KNOWN_PRINTED_DIFFERENCES.find(k => k.component === 'total')!.difference);
    expect(f.totals.nep.byComponent.infrastructure).toBe(PRINTED.nep.infrastructure);
    expect(f.totals.nep.byComponent.motor_vehicle).toBe(PRINTED.nep.motor_vehicle);
    expect(f.checks.filter(c => !c.ok).map(c => `${c.stage} ${c.component}`).sort()).toEqual(['nep medical_equipment', 'nep total']);
  });

  it('keep each row consistent, attributed and traceable to a printed page', () => {
    const ids = new Set<string>();
    for (const r of f.rows) {
      expect(ids.has(r.id), r.id).toBe(false);
      ids.add(r.id);
      expect(regions.some(x => x.psgc === r.region), r.id).toBe(true);
      for (const s of ['nep', 'house', 'senate'] as const) {
        const v = r[s];
        expect(v === null || (Number.isInteger(v) && v >= 0), `${r.id} ${s}`).toBe(true);
        if (v && (s !== 'senate' || v !== r.house)) expect(r.refs[s]?.url, `${r.id} ${s} page`).toMatch(/^https:\/\/budget-assets\.bettergov\.ph\/.+\.pdf#page=\d+$/);
      }
    }
  });

  it('carry the Senate committee’s signs as Annex A-2 prints them', () => {
    // Annex A-2 p. 5 prints (100,000,000) for both hospitals' infrastructure, and +200,000,000 equipment for Valenzuela.
    const rodriguez = f.rows.find(r => /Rodriguez Memorial/.test(r.facility) && r.component === 'infrastructure')!;
    expect([rodriguez.house, rodriguez.senate, rodriguez.status]).toEqual([610_000_000, 510_000_000, 'reduced']);
    const valenzuela = f.rows.filter(r => r.facility === 'Valenzuela Medical Center');
    expect(valenzuela.find(r => r.component === 'infrastructure')).toMatchObject({ house: 100_000_000, senate: 0, status: 'cut' });
    expect(valenzuela.find(r => r.component === 'medical_equipment')).toMatchObject({ house: null, senate: 200_000_000, status: 'added' });
    expect(f.rows.find(r => r.facility === 'City of Navotas, Tangos Health Center')).toMatchObject({ nep: 140_000, house: 140_000 });
  });

  it('correct an unreadable name from the document without touching the amounts', () => {
    const r = row('nep_hfep:p10:r16|infrastructure');
    expect(r.facility).toBe('Governor Benjamin T. Romualdez General Hospital and Schistosomiasis Center');
    expect([r.nep, r.correction]).toEqual([10_000_000, expect.stringContaining('NEP p. 10')]);
    expect(row('nep_hfep:p10:r16|medical_equipment').nep).toBe(30_000_000);
  });

  it('bridge each version to the next exactly', () => {
    const a = nepToHouse();
    const b = houseToSenate();
    expect(a.start + a.steps.reduce((t, s) => t + s.value, 0)).toBe(f.totals.house.total);
    expect(b.start + b.steps.reduce((t, s) => t + s.value, 0)).toBe(f.totals.senate.total);
    expect(b.steps.reduce((t, s) => t + s.value, 0)).toBe(5_491_400_000);
  });
});

describe('HFEP pipeline guards', () => {
  const zip = readFileSync('data/raw/files/bettergov-hfep-2027.zip');
  const csv = new TextDecoder().decode(unzipSync(zip, { filter: x => x.name.endsWith('senate-2027-projects.csv') })['senate-2027-dataset/senate-2027-projects.csv']!);
  const input = (text: string) => ({ csv: text, regionCode: (s: string) => regions.find(r => r.short === s)?.psgc, datasets: ['bettergov-hfep-2027'], sourceBuiltAt: null, sourceCommit: null, underCitizenReview: true });

  it('accept the archived file', () => {
    expect(buildHfep(input(csv)).data.rows.length).toBe(f.rows.length);
  });
  /** The file with one field of one row changed, written back as CSV. */
  const table = parseCsv(csv);
  const head = table[0]!;
  const write = (rows: string[][]) => rows.map(r => r.map(v => (/[",\n\r]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v)).join(',')).join('\n') + '\n';
  const change = (id: string, col: string, value: (old: string) => string) =>
    write(table.map(r => (r[head.indexOf('id')] === id ? r.map((v, i) => (head[i] === col ? value(v) : v)) : r)));

  it('accept the file as written back unchanged', () => {
    expect(buildHfep(input(write(table))).data.rows.length).toBe(f.rows.length);
  });
  it('refuse a changed amount, a wrong status or a duplicated row', () => {
    // One more peso in an unchanged House row: the row's arithmetic and the printed House total no longer hold.
    const id = f.rows.find(r => r.status === 'unchanged')!.id;
    expect(() => buildHfep(input(change(id, 'house_php', v => String(Number(v) + 1))))).toThrow();
    expect(() => buildHfep(input(change(id, 'status', () => 'raised')))).toThrow(/status/);
    expect(() => buildHfep(input(write([...table, table.find(r => r[0] === 'hfep')!])))).toThrow(/duplicate id/);
  });
});

describe('HFEP API', () => {
  const get = async (p: string) => (await handleApi(new Request(`http://localhost/api/v1${p}`), store)).json();

  it('reports each version’s total, never a sum of versions, with its sources', async () => {
    const b = await get('/funding/hfep');
    expect(b.data.not_additive_across_versions).toBe(true);
    expect(b.data.versions.map((v: { total_php: number }) => v.total_php)).toEqual([f.totals.nep.total, f.totals.house.total, f.totals.senate.total]);
    expect(b.meta.sources.map((s: { dataset: string }) => s.dataset).sort()).toEqual(['bettergov-hfep-2027', 'senate-cr-2027-annex-a2']);
    expect(b.meta.notes.join(' ')).toMatch(/not what was released or spent/);
    expect(b.meta.notes.join(' ')).toMatch(/does not establish irregularity/);
  });

  it('filters facilities consistently with the regional summary', async () => {
    const s = await get('/funding/hfep?geo=barmm');
    const list = await get('/funding/hfep/facilities?geo=barmm&per_page=1000');
    const sum = (k: string) => list.data.reduce((t: number, r: Record<string, number | null>) => t + (r[k] ?? 0), 0);
    expect([sum('nep_php'), sum('house_php'), sum('senate_php')]).toEqual(s.data.versions.map((v: { total_php: number }) => v.total_php));
    const bad = await handleApi(new Request('http://localhost/api/v1/funding/hfep/facilities?component=roads'), store);
    expect(bad.status).toBe(400);
  });
});
