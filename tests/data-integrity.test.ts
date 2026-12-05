/**
 * Integrity of the published data bundle: every figure is attributed,
 * labelled and internally consistent. Runs on src/generated/site.json, so
 * `npm run data:build` must run first (CI does).
 */
import { describe, expect, it } from 'vitest';
import { formatValue } from '../src/lib/format';
import { loadStore } from '../src/lib/load-store';
import { directStandardise, WHO_STANDARD_POPULATION } from '../src/lib/stats';

const { site } = loadStore();
const indicators = new Map(site.indicators.map(i => [i.id, i]));
const datasets = new Map(site.datasets.map(d => [d.id, d]));
const geos = new Set(['PH', ...site.regions.regions.map(r => r.psgc), ...site.regions.comparators.map(c => c.code)]);
const STATUSES = new Set(['ok', 'zero', 'not_applicable', 'not_available', 'not_yet_available', 'suppressed']);
const FLAGS = new Set(['preliminary', 'revised', 'projection', 'survey', 'modelled', 'derived', 'small_numbers', 'boundary_change']);

describe('observations', () => {
  it('reference known indicators, areas, breakdowns and datasets', () => {
    const bad: string[] = [];
    for (const o of site.observations) {
      const i = indicators.get(o.i);
      if (!i) bad.push(`indicator ${o.i}`);
      else {
        if (!i.datasets.includes(o.d)) bad.push(`${o.i}: dataset ${o.d} not registered for the indicator`);
        if (o.b !== undefined && !i.breakdown?.values.some(v => v.id === o.b)) bad.push(`${o.i}: breakdown ${o.b}`);
      }
      if (!geos.has(o.g)) bad.push(`geo ${o.g}`);
      if (!datasets.has(o.d)) bad.push(`dataset ${o.d}`);
    }
    expect(bad.slice(0, 20)).toEqual([]);
  });

  it('keep missing values missing: null only with a reason, zero only as "zero"', () => {
    for (const o of site.observations) {
      expect(STATUSES.has(o.s), o.s).toBe(true);
      if (o.v === null) expect(['ok', 'zero']).not.toContain(o.s);
      else expect(['ok', 'zero']).toContain(o.s);
      if (o.s === 'zero') expect(o.v).toBe(0);
    }
  });

  it('preserves rare mortality rates and distinguishes them from zero events', () => {
    const counts = new Map(site.observations.filter(o => o.i === 'deaths_by_cause' && o.p === '2024').map(o => [`${o.g}|${o.b}`, o.v]));
    for (const o of site.observations.filter(o => o.i === 'cause_death_rate')) {
      const count = counts.get(`${o.g}|${o.b}`);
      expect(o.s).toBe(count === 0 ? 'zero' : 'ok');
      expect(o.v === 0).toBe(count === 0);
    }
    for (const rate of site.observations.filter(o => o.i === 'age_standardized_death_rate' && o.hi != null)) {
      expect(rate.v).toBeGreaterThan(0);
      expect(rate.hi).toBeGreaterThan(0);
      expect(rate.s).toBe('ok');
    }
    const diphtheria = site.observations.find(o => o.i === 'cause_death_rate' && o.g === 'PH' && o.p === '2024' && o.b === '1-009')!;
    expect(diphtheria.v).toBeCloseTo(33 / 112729484 * 1e5, 10);
    const ind = indicators.get(diphtheria.i)!;
    expect(formatValue(diphtheria.v, ind)).toBe('<0.1');
    expect(formatValue(0, ind)).toBe('0.0');
  });

  it('never shows an unreported region, or a total that leaves one out, as a figure', () => {
    // The barangay health station table marks non-reporting regions with "-" (defined as
    // nil or zero); in those years the national total is the sum of the other regions only.
    const bhs = (g: string, p: string) => site.observations.find(o => o.i === 'barangay_health_stations' && o.g === g && o.p === p)!;
    for (const [g, p] of [['PH', '2009'], ['0200000000', '2009'], ['1700000000', '2009'], ['1100000000', '2010'], ['PH', '2010'], ['1600000000', '2013'], ['PH', '2013']]) {
      expect(bhs(g!, p!), `${g} ${p}`).toMatchObject({ v: null, s: 'not_available' });
    }
    expect(bhs('PH', '2008').v).toBe(17018);
    for (const p of new Set(site.observations.filter(o => o.i === 'barangay_health_stations').map(o => o.p))) {
      const year = site.observations.filter(o => o.i === 'barangay_health_stations' && o.p === p);
      const national = year.find(o => o.g === 'PH')!;
      if (national.v === null) continue;
      expect(year.filter(o => o.g !== 'PH').every(o => o.v !== null), p).toBe(true);
      expect(year.filter(o => o.g !== 'PH').reduce((t, o) => t + o.v!, 0), p).toBe(national.v);
    }
  });

  it('use only known flags, and intervals that contain the value', () => {
    for (const o of site.observations) {
      for (const f of o.f ?? []) expect(FLAGS.has(f), f).toBe(true);
      if (o.lo != null && o.hi != null && o.v != null) {
        expect(o.lo).toBeLessThanOrEqual(o.v + 1e-9);
        expect(o.hi).toBeGreaterThanOrEqual(o.v - 1e-9);
      }
    }
  });

  it('have no duplicate keys', () => {
    const seen = new Set<string>();
    const dup: string[] = [];
    for (const o of site.observations) {
      const k = `${o.i}|${o.g}|${o.p}|${o.b ?? ''}`;
      if (seen.has(k)) dup.push(k);
      seen.add(k);
    }
    expect(dup.slice(0, 10)).toEqual([]);
  });

  it('label survey, modelled and derived indicators on every value', () => {
    for (const o of site.observations) {
      const i = indicators.get(o.i)!;
      if (o.v === null) continue;
      if (i.estimateType === 'survey') expect(o.f ?? [], o.i).toContain('survey');
      if (i.estimateType === 'modelled') expect(o.f ?? [], o.i).toContain('modelled');
      if (i.estimateType === 'derived') expect(o.f ?? [], o.i).toContain('derived');
    }
  });
});

describe('indicators and datasets', () => {
  it('every derived indicator states its formula', () => {
    for (const i of site.indicators.filter(x => x.estimateType === 'derived')) expect(i.formula, i.id).toBeTruthy();
  });
  it('every dataset has a source page, publisher, licence and retrieval record', () => {
    for (const d of site.datasets) {
      expect(d.webUrl, d.id).toMatch(/^https:\/\//);
      expect(d.publisher, d.id).toBeTruthy();
      expect(site.licenses[d.license], `${d.id}: licence ${d.license}`).toBeTruthy();
      expect(d.retrievedAt, d.id).toBeTruthy();
    }
  });
  it('excludes from bulk downloads any dataset whose licence does not allow it', () => {
    const notBulk = site.datasets.filter(d => !site.licenses[d.license]!.bulk).map(d => d.id);
    expect(notBulk).toContain('opendengue-national');
  });
});

describe('age-standardised death rates', () => {
  const asdr = site.observations.filter(o => o.i === 'age_standardized_death_rate');
  it('cover the nation and all 18 regions for 2024', () => {
    const g = new Set(asdr.filter(o => o.b === 'total').map(o => o.g));
    expect(g.size).toBe(19);
  });
  it('flag rates based on fewer than 20 deaths', () => {
    const deaths = new Map(site.observations.filter(o => o.i === 'deaths_by_cause' && o.p === '2024').map(o => [`${o.g}|${o.b}`, o.v]));
    let checked = 0;
    for (const o of asdr) {
      const n = deaths.get(`${o.g}|${o.b}`);
      if (o.g === 'PH' || n == null) continue;
      checked++;
      // Deaths with age not stated are excluded from the rate, so the flag can only be stricter.
      if (n >= 20 && (o.f ?? []).includes('small_numbers')) continue;
      if (n > 0 && n < 20) expect(o.f ?? [], `${o.g} ${o.b} (${n} deaths)`).toContain('small_numbers');
    }
    expect(checked).toBeGreaterThan(500);
  });
  it('equal the crude rate when the standard is the population itself (sanity check of the method)', () => {
    const groups = WHO_STANDARD_POPULATION.map((_, k) => ({ deaths: 2 * (k + 1), population: 1000 * (k + 1), weight: 1000 * (k + 1) }));
    const crude = (groups.reduce((s, g) => s + g.deaths, 0) / groups.reduce((s, g) => s + g.population, 0)) * 1e5;
    expect(directStandardise(groups).rate).toBeCloseTo(crude, 8);
  });
});
