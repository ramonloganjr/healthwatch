/**
 * Source trace: every published figure is checked against the archived
 * source file it came from, with a reader written independently of the
 * build's parsers (scripts/lib/px.ts, scripts/build-data.ts), so a parsing
 * mistake in the build cannot also hide here. Every figure HealthWatch
 * computes is recomputed from the source files with its own constants.
 *
 * Runs on src/generated/site.json and data/raw/, so `npm run data:build`
 * must run first (CI does). See docs/audits/data-qa.md.
 */
import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { unzipSync } from 'fflate';
import { describe, expect, it } from 'vitest';
import { loadStore } from '../src/lib/load-store';
import type { Observation } from '../src/lib/types';

const { site } = loadStore();
const RAW = 'data/raw';
const indicators = new Map(site.indicators.map(i => [i.id, i]));
const regions = site.regions.regions;
const REGION_CODES = regions.map(r => r.psgc);
const byKey = new Map<string, Observation>();
for (const o of site.observations) byKey.set(`${o.i}|${o.g}|${o.p}|${o.b ?? ''}`, o);
const obs = (i: string, g: string, p: string, b = '') => byKey.get(`${i}|${g}|${p}|${b}`);
const derived = (o: Observation) => (o.f ?? []).includes('derived') || indicators.get(o.i)?.estimateType === 'derived';

// ---------------------------------------------------------------- PX reader
interface Px {
  dims: string[];
  values: string[][];
  cell: (labels: string[]) => string;
  cells: () => Generator<[string[], string]>;
  notes: string;
}
const cache = new Map<string, Px>();
function readPx(id: string): Px {
  if (cache.has(id)) return cache.get(id)!;
  const bytes = readFileSync(join(RAW, 'psa-openstat', `${id}.px`));
  let text: string;
  try {
    text = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    text = new TextDecoder('windows-1252').decode(bytes);
  }
  const at = text.indexOf('DATA=');
  const head = text.slice(0, at);
  const list = (key: string, arg?: string) => {
    const re = new RegExp(`${key}${arg !== undefined ? `\\("${arg.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}"\\)` : ''}=([\\s\\S]*?);\\s*\\n`);
    const m = re.exec(head);
    return m ? [...m[1]!.matchAll(/"((?:[^"]|"")*)"/g)].map(x => x[1]!) : [];
  };
  const dims = [...list('STUB'), ...list('HEADING')];
  const values = dims.map(d => list('VALUES', d));
  const tokens = [...text.slice(at + 5).split(';')[0]!.matchAll(/"[^"]*"|[^\s"]+/g)].map(m => m[0].replace(/^"|"$/g, ''));
  const size = values.reduce((n, v) => n * v.length, 1);
  if (tokens.length !== size) throw new Error(`${id}: ${tokens.length} data cells, expected ${size}`);
  const stride = values.map((_, k) => values.slice(k + 1).reduce((n, v) => n * v.length, 1));
  const index = values.map(v => new Map(v.map((l, i) => [l, i])));
  const px: Px = {
    dims,
    values,
    cell: labels => tokens[labels.reduce((n, l, k) => n + index[k]!.get(l)! * stride[k]!, 0)]!,
    *cells() {
      for (let n = 0; n < size; n++) yield [values.map((v, k) => v[Math.floor(n / stride[k]!) % v.length]!), tokens[n]!];
    },
    notes: [...head.matchAll(/NOTEX?(?:\("[^"]*"\))?=([\s\S]*?);\s*\n/g)].map(m => [...m[1]!.matchAll(/"([^"]*)"/g)].map(x => x[1]).join('')).join(' '),
  };
  cache.set(id, px);
  return px;
}
/** A cell as a number: "-" is the PSA's nil or zero; other symbols are not numbers. */
const num = (t: string): number | null => (t === '-' ? 0 : /^-?\d+(\.\d+)?$/.test(t.replace(/,/g, '')) ? Number(t.replace(/,/g, '')) : null);
const near = (a: number, b: number) => Math.abs(a - b) <= Math.max(1e-6, 1e-9 * Math.abs(b));

/** Region labels as the PSA tables print them, matched independently of scripts/lib/geo.ts. */
function regionOf(label: string): string | null {
  const l = label.replace(/^[.\s…]+/, '').replace(/\s+\d+\/\s*$/, '').replace(/[*]+$/, '').trim().toUpperCase().replace(/\s+/g, ' ');
  const rules: [RegExp, string][] = [
    [/^(PHILIPPINES|TOTAL|TOTAL NUMBER OF HOSPITALS)$/, 'PH'],
    [/CARAGA|REGION XIII\b|^XIII$/, '1600000000'],
    [/NATIONAL CAPITAL|^NCR\b/, '1300000000'],
    [/CORDILLERA|^CAR$|\(CAR\)/, '1400000000'],
    [/MIMA-? ?ROPA|IV-B/, '1700000000'],
    [/NEGROS ISLAND|\(NIR\)|^NIR$/, '1800000000'],
    [/BANGSAMORO|BARMM|ARMM/, '1900000000'],
    [/(^|REGION )XII\b|SOCCSKSARGEN/, '1200000000'],
    [/(^|REGION )XI\b|DAVAO/, '1100000000'],
    [/(^|REGION )X\b|NORTHERN MINDANAO/, '1000000000'],
    [/(^|REGION )IX\b|ZAMBOANGA/, '0900000000'],
    [/(^|REGION )VIII\b|EASTERN VISAYAS/, '0800000000'],
    [/(^|REGION )VII\b|CENTRAL VISAYAS/, '0700000000'],
    [/(^|REGION )VI\b|WESTERN VISAYAS/, '0600000000'],
    [/(^|REGION )V\b|BICOL/, '0500000000'],
    [/IV-A|CALABARZON/, '0400000000'],
    [/(^|REGION )III\b|CENTRAL LUZON/, '0300000000'],
    [/(^|REGION )II\b|CAGAYAN VALLEY/, '0200000000'],
    [/(^|REGION )I\b|ILOCOS/, '0100000000'],
  ];
  return rules.find(([re]) => re.test(l))?.[1] ?? null;
}
const NON_REGION = /^(FOREIGN|FOREIGN COUNTRY|FOREIGN COUNTRIES|NOT STATED)$/i;

const pxIds = readdirSync(join(RAW, 'psa-openstat')).filter(f => f.endsWith('.px')).map(f => f.replace(/\.px$/, ''));
const byDataset = new Map<string, Observation[]>();
for (const o of site.observations) {
  const a = byDataset.get(o.d);
  if (a) a.push(o);
  else byDataset.set(o.d, [o]);
}

describe('archived sources', () => {
  it('are the files their provenance records describe', () => {
    for (const d of site.datasets) {
      const prov = JSON.parse(readFileSync(join(RAW, 'provenance', `${d.id}.json`), 'utf8')) as { file: string; sha256: string; bytes: number };
      const bytes = readFileSync(join(RAW, prov.file));
      expect(createHash('sha256').update(bytes).digest('hex'), d.id).toBe(prov.sha256);
      expect(bytes.length, d.id).toBe(prov.bytes);
      expect(d.sha256, d.id).toBe(prov.sha256);
    }
  });
});

describe('PSA OpenSTAT figures', () => {
  it.each(pxIds)('%s: every published value is a cell of the table, under its region', id => {
    const px = readPx(id);
    const geoDim = px.dims.findIndex(d => /^(region|regions|geolocation|geographic location)$/i.test(d));
    const anywhere = new Set<number>();
    const inRegion = new Map<string, Set<number>>();
    for (const [labels, t] of px.cells()) {
      const v = num(t);
      if (v === null) continue;
      anywhere.add(v);
      if (geoDim >= 0) {
        const g = regionOf(labels[geoDim]!);
        if (g) (inRegion.get(g) ?? inRegion.set(g, new Set()).get(g)!).add(v);
      }
    }
    const has = (set: Set<number> | undefined, v: number) => !!set && [...set].some(x => near(x, v));
    const missing = (byDataset.get(id) ?? []).filter(o => o.v !== null && !derived(o)).filter(o => !(geoDim >= 0 && o.g !== 'PH' && REGION_CODES.includes(o.g) ? has(inRegion.get(o.g), o.v!) : anywhere.has(o.v!) || has(anywhere, o.v!)));
    expect(missing.map(o => `${o.i} ${o.g} ${o.p} ${o.b ?? ''} ${o.v}`)).toEqual([]);
  });

  it('places male and female values under the right sex', () => {
    const wrong: string[] = [];
    for (const id of pxIds) {
      const px = readPx(id);
      const bySex = { male: new Set<number>(), female: new Set<number>() };
      for (const [labels, t] of px.cells()) {
        const v = num(t);
        if (v === null) continue;
        for (const s of ['male', 'female'] as const) if (labels.some(l => l.replace(/^[.\s]+/, '').trim().toLowerCase() === s)) bySex[s].add(v);
      }
      if (!bySex.male.size) continue;
      for (const o of byDataset.get(id) ?? []) {
        const s = /(^|[_-])female$/.test(o.b ?? '') ? 'female' : /(^|[_-])male$/.test(o.b ?? '') ? 'male' : null;
        if (s && o.v !== null && !derived(o) && ![...bySex[s]].some(x => near(x, o.v!))) wrong.push(`${o.i} ${o.g} ${o.p} ${o.b} ${o.v}`);
      }
    }
    expect(wrong).toEqual([]);
  });

  it('copies the key tables cell for cell', () => {
    let checked = 0;
    const diff: string[] = [];
    const check = (i: string, g: string, p: string, b: string, t: string) => {
      const v = num(t);
      const o = obs(i, g, p, b);
      if (v === null) return;
      checked++;
      if (!o || o.v === null || !near(o.v, v)) diff.push(`${i} ${g} ${p} ${b}: source ${t}, published ${o?.v ?? 'none'}`);
    };
    for (const [id, year] of [['psa-deaths-cause-region-2024', '2024'], ['psa-deaths-cause-region-2023', '2023']] as const) {
      const px = readPx(id);
      for (const [[gl, cl, age, sex], t] of px.cells()) {
        if (age !== 'Total' || sex !== 'Both Sexes') continue;
        const g = regionOf(gl!);
        const m = /^[.…\s]*(1-\d{3}[a-z]?)\b/.exec(cl!);
        const b = /^[.\s]*total$/i.test(cl!) ? 'total' : m?.[1];
        if (g && b) check('deaths_by_cause', g, year, b, t);
      }
    }
    for (const [id, ind, row, b] of [
      ['psa-deaths-region', 'deaths_registered', 'Number', 'both'],
      ['psa-deaths-region', 'crude_death_rate', 'Rate', ''],
      ['psa-births-region', 'births_registered', 'Number', ''],
      ['psa-births-region', 'crude_birth_rate', 'Rate', ''],
    ] as const) {
      for (const [[gl, kind, year], t] of readPx(id).cells()) {
        const g = regionOf(gl!);
        if (g && kind === row) check(ind, g, year!, b, t);
      }
    }
    const vital: Record<string, [string, string]> = { 'Live Births': ['births_registered', ''], 'Total Deaths': ['deaths_registered', 'both'], 'Deaths under 1 year': ['infant_deaths_registered', ''], 'Maternal Deaths': ['maternal_deaths_registered', ''], 'Fetal Deaths': ['fetal_deaths_registered', ''] };
    for (const [[event, year], t] of readPx('psa-vital-events').cells()) check(vital[event!]![0], 'PH', year!, vital[event!]![1], t);
    for (const [[gl, kind, year], t] of readPx('psa-bed-capacity').cells()) check('hospital_beds', regionOf(gl!)!, year!, kind!.toLowerCase(), t);
    const census = readPx('psa-census-population');
    for (const [[gl, param], t] of census.cells()) {
      const y = /Total Population \(.*?(\d{4})\)/.exec(param!)?.[1];
      if (y && (gl === 'PHILIPPINES' || /^\.\.[^.]/.test(gl!))) check('population', regionOf(gl!)!, y, '', t);
    }
    expect(diff).toEqual([]);
    // Every numeric cell of these tables (cells holding a symbol such as "..." have no number to compare).
    expect(checked).toBeGreaterThanOrEqual(6775);
  });

  it('accounts for every difference between national totals and the sum of regions', () => {
    // A national total is the regions plus the table's non-regional rows (residence abroad or
    // not stated); for the census, the Filipinos in embassies the table's notes count.
    const unexplained: string[] = [];
    for (const id of ['psa-deaths-region', 'psa-births-region', 'psa-infant-deaths-region']) {
      const px = readPx(id);
      const geo = px.dims.findIndex(d => /^region$/i.test(d));
      const groups = new Map<string, { national?: number; regions: number; other: number }>();
      for (const [labels, t] of px.cells()) {
        const v = num(t);
        if (v === null) continue;
        const key = labels.filter((_, k) => k !== geo).join('|');
        const gr = groups.get(key) ?? groups.set(key, { regions: 0, other: 0 }).get(key)!;
        const g = regionOf(labels[geo]!);
        if (g === 'PH') gr.national = v;
        else if (g) gr.regions += v;
        else if (NON_REGION.test(labels[geo]!.trim())) gr.other += v;
      }
      for (const [k, gr] of groups) if (gr.national !== undefined && !/Rate/.test(k) && Math.round(gr.regions + gr.other) !== Math.round(gr.national)) unexplained.push(`${id} ${k}: ${gr.national} ≠ ${gr.regions} + ${gr.other}`);
    }
    const census = readPx('psa-census-population');
    const abroad = new Map([...census.notes.matchAll(/Includes ([\d,]+) Filipinos in Philippine embassies/g)].map((m, n) => [['2010', '2015', '2020', '2024'][n]!, Number(m[1]!.replace(/,/g, ''))]));
    for (const y of ['2010', '2015', '2020', '2024']) {
      const nat = obs('population', 'PH', y)!.v!;
      const sum = REGION_CODES.reduce((t, g) => t + (obs('population', g, y)?.v ?? 0), 0);
      if (nat - sum !== abroad.get(y)) unexplained.push(`population ${y}: ${nat} − ${sum} ≠ ${abroad.get(y)} abroad`);
    }
    expect(unexplained).toEqual([]);
  });
});

describe('World Bank and WHO figures', () => {
  it('equal the archived API responses, country by year', () => {
    const diff: string[] = [];
    for (const f of readdirSync(join(RAW, 'world-bank'))) {
      const id = f.replace(/\.json$/, '');
      const rows = JSON.parse(readFileSync(join(RAW, 'world-bank', f), 'utf8'))[1] as { countryiso3code: string; date: string; value: number | null }[];
      const src = new Map(rows.map(r => [`${r.countryiso3code === 'PHL' ? 'PH' : r.countryiso3code}|${r.date}`, r.value]));
      const published = byDataset.get(id) ?? [];
      for (const o of published) {
        const v = src.get(`${o.g}|${o.p}`);
        if (v === undefined || (v === null) !== (o.v === null) || (v !== null && !near(o.v!, v))) diff.push(`${id} ${o.g} ${o.p}: source ${v}, published ${o.v}`);
      }
      const keys = new Set(published.map(o => `${o.g}|${o.p}`));
      for (const [k, v] of src) if (v !== null && !keys.has(k)) diff.push(`${id} ${k}: in the source, not published`);
    }
    const SEX: Record<string, string> = { SEX_BTSX: 'both', SEX_MLE: 'male', SEX_FMLE: 'female' };
    for (const f of readdirSync(join(RAW, 'who-gho'))) {
      const id = f.replace(/\.json$/, '');
      const rows = (JSON.parse(readFileSync(join(RAW, 'who-gho', f), 'utf8')) as { value: { TimeDim: number; Dim1: string | null; NumericValue: number; Low: number | null; High: number | null }[] }).value;
      const published = byDataset.get(id) ?? [];
      expect(published.length, id).toBe(rows.length);
      for (const r of rows) {
        const o = obs(published[0]!.i, 'PH', String(r.TimeDim), r.Dim1 ? SEX[r.Dim1] ?? '' : '');
        if (!o || !near(o.v!, r.NumericValue) || (r.Low !== null && !near(o.lo!, r.Low)) || (r.High !== null && !near(o.hi!, r.High))) diff.push(`${id} ${r.TimeDim} ${r.Dim1}`);
      }
    }
    expect(diff).toEqual([]);
  });

  it('OpenDengue counts equal the archived extract', () => {
    const zip = unzipSync(readFileSync(join(RAW, 'files', 'opendengue-national.zip')));
    const csv = new TextDecoder().decode(Object.values(zip)[0]!);
    const [head, ...lines] = csv.split(/\r?\n/).filter(Boolean);
    const cols = head!.split(',').map(c => c.replace(/"/g, ''));
    const at = (c: string) => cols.indexOf(c);
    let checked = 0;
    for (const line of lines) {
      const c = line.split(',').map(x => x.replace(/"/g, ''));
      if (c[at('ISO_A0')] !== 'PHL' || c[at('T_res')] === 'Month') continue;
      const v = c[at('dengue_total')] === 'NA' ? null : Number(c[at('dengue_total')]);
      const o = c[at('T_res')] === 'Week' ? obs('dengue_cases_weekly', 'PH', c[at('calendar_start_date')]!) : obs('dengue_cases_annual', 'PH', c[at('Year')]!);
      expect(o?.v ?? null, line.slice(0, 80)).toBe(v);
      checked++;
    }
    expect(checked).toBe((byDataset.get('opendengue-national') ?? []).length);
  });
});

describe('figures HealthWatch computes', () => {
  // WHO World Standard Population 2000–2025, per 100,000; 85+ is 85–89, 90–94, 95–99 and 100+.
  const WHO = [8860, 8690, 8600, 8470, 8220, 7930, 7610, 7150, 6590, 6040, 5370, 4550, 3720, 2960, 2210, 1520, 910, 440 + 150 + 40 + 5];
  const W = WHO.map(w => w / WHO.reduce((a, b) => a + b, 0));
  const AGES = ['0-4', '5-9', '10-14', '15-19', '20-24', '25-29', '30-34', '35-39', '40-44', '45-49', '50-54', '55-59', '60-64', '65-69', '70-74', '75-79', '80-84', '85+'];
  const age = (l: string) => {
    const k = l.replace(/\s/g, '').toLowerCase();
    return k === 'under1' || k === '1-4' || k === 'under5' ? '0-4' : k === '85andover' ? '85+' : k;
  };
  const cause = (l: string) => (/^[.\s]*total$/i.test(l) ? 'total' : /^[.…\s]*(1-\d{3}[a-z]?)\b/.exec(l)?.[1] ?? l.replace(/^[.…\s]+/, '').replace(/\s+U\d.*$/, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, ''));

  const deaths = new Map<string, number>(); // g|cause|age
  const totals = new Map<string, number>(); // g|cause
  for (const [[gl, cl, al, sl], t] of readPx('psa-deaths-cause-region-2024').cells()) {
    const g = regionOf(gl!);
    const v = num(t);
    if (!g || sl !== 'Both Sexes' || v === null) continue;
    const c = cause(cl!);
    if (al === 'Total') totals.set(`${g}|${c}`, v);
    else if (al !== 'Not Stated') deaths.set(`${g}|${c}|${age(al!)}`, (deaths.get(`${g}|${c}|${age(al!)}`) ?? 0) + v);
  }
  const pop = new Map<string, number>(); // g|age
  for (const [[al, gl, sl], t] of readPx('psa-household-population-age-sex-2024').cells()) {
    if (sl !== 'Both Sexes' || al === 'All Ages' || !(gl === 'PHILIPPINES' || /^\.\.[^.]/.test(gl!))) continue;
    const g = regionOf(gl!)!;
    pop.set(`${g}|${age(al!)}`, (pop.get(`${g}|${age(al!)}`) ?? 0) + num(t)!);
  }
  const census = new Map<string, number>(); // g|year
  const provinces = new Map<string, number>();
  for (const [[gl, param], t] of readPx('psa-census-population').cells()) {
    const y = /Total Population \(.*?(\d{4})\)/.exec(param!)?.[1];
    if (!y) continue;
    if (gl === 'PHILIPPINES' || /^\.\.[^.]/.test(gl!)) census.set(`${regionOf(gl!)}|${y}`, num(t)!);
    // Provinces and highly urbanised cities only (four dots): a municipality can share a province's name (Siquijor).
    else if (/^\.{4}[^.]/.test(gl!)) provinces.set(`${gl!.replace(/^[.\s]+/, '').replace(/\s+\d+\/\*?\s*$/, '').trim()}|${y}`, num(t)!);
  }

  it('crude death rates by cause are deaths ÷ the 2024 census × 100,000', () => {
    let n = 0;
    for (const o of site.observations.filter(x => x.i === 'cause_death_rate')) {
      const d = totals.get(`${o.g}|${o.b}`)!;
      expect(o.v, `${o.g} ${o.b}`).toBeCloseTo((d / census.get(`${o.g}|2024`)!) * 1e5, 9);
      expect(o.s).toBe(d === 0 ? 'zero' : 'ok');
      n++;
    }
    expect(n).toBeGreaterThan(2000);
  });

  it('age-standardised rates, intervals and small-number flags recompute exactly', () => {
    let n = 0;
    for (const o of site.observations.filter(x => x.i === 'age_standardized_death_rate')) {
      const area = o.g;
      let rate = 0;
      let variance = 0;
      let events = 0;
      AGES.forEach((a, k) => {
        // The national numerator is the sum of the regions (residents abroad excluded).
        const d = area === 'PH' ? REGION_CODES.reduce((t, g) => t + (deaths.get(`${g}|${o.b}|${a}`) ?? 0), 0) : deaths.get(`${area}|${o.b}|${a}`) ?? 0;
        const p = pop.get(`${area}|${a}`)!;
        rate += (W[k]! * d) / p;
        variance += (W[k]! ** 2 * d) / p ** 2;
        events += d;
      });
      rate *= 1e5;
      const se = 1e5 * Math.sqrt(variance);
      expect(o.v!, `${o.g} ${o.b}`).toBeCloseTo(rate, 6);
      if (events > 0) {
        expect(o.lo!).toBeCloseTo(Math.max(0, rate - 1.96 * se), 6);
        expect(o.hi!).toBeCloseTo(rate + 1.96 * se, 6);
      }
      expect((o.f ?? []).includes('small_numbers'), `${o.g} ${o.b}`).toBe(events > 0 && events < 20);
      n++;
    }
    expect(n).toBeGreaterThan(2000);
  });

  it('beds per 10,000 use the census population of the bed table’s regions', () => {
    // The bed tables keep the 17-region structure: Regions VI and VII include the Negros provinces
    // (Negros Occidental and Bacolod City; Negros Oriental and Siquijor) in both census years.
    const extra = (g: string, y: string) =>
      g === '0600000000'
        ? [...provinces].filter(([k]) => /^(Negros Occidental|City of Bacolod)/.test(k) && k.endsWith(`|${y}`)).reduce((t, [, v]) => t + v, 0)
        : g === '0700000000'
          ? [...provinces].filter(([k]) => /^(Negros Oriental|Siquijor)/.test(k) && k.endsWith(`|${y}`)).reduce((t, [, v]) => t + v, 0)
          : 0;
    let n = 0;
    for (const o of site.observations.filter(x => x.i === 'beds_per_10k')) {
      const beds = obs('hospital_beds', o.g, o.p, o.b ?? '')!.v!;
      const p = census.get(`${o.g}|${o.p}`)! + extra(o.g, o.p);
      expect(o.v, `${o.g} ${o.p} ${o.b}`).toBeCloseTo((beds / p) * 1e4, 2);
      n++;
    }
    expect(n).toBe(108);
  });
});

it('reads every archived PSA table', () => {
  for (const id of pxIds) expect(existsSync(join(RAW, 'psa-openstat', `${id}.px`))).toBe(true);
  expect(pxIds.length).toBe(45);
});
