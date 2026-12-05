/**
 * The home page's leading-diseases dashboard (src/lib/diseases.ts): every
 * figure equals its source observation, the ranking follows the stated
 * method, and the method reproduces the PSA's own ranking of leading causes
 * where the two overlap. Runs on src/generated/site.json.
 */
import { describe, expect, it } from 'vitest';
import { DISEASE_GROUPS, diseaseDashboard } from '../src/lib/diseases';
import { loadStore } from '../src/lib/load-store';

const { site } = loadStore();
const data = diseaseDashboard('en');
const obs = (i: string, p: string, b: string, g = 'PH') => site.observations.find(o => o.i === i && o.g === g && o.p === p && o.b === b);
const causes = site.indicators.find(i => i.id === 'deaths_by_cause')!.breakdown!.values;

describe('leading-diseases dashboard', () => {
  it('ranks within disjoint groups, with contiguous ranks', () => {
    const c = new Set(DISEASE_GROUPS.communicable);
    expect(DISEASE_GROUPS.ncd.filter(id => c.has(id))).toEqual([]);
    for (const g of ['communicable', 'ncd'] as const) {
      const rows = data.groups[g];
      expect(rows.map(r => r.rank.deaths).sort((a, b) => a - b).slice(0, 10)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
      const byDeaths = [...rows].sort((a, b) => a.rank.deaths - b.rank.deaths);
      for (let i = 1; i < byDeaths.length; i++) expect(byDeaths[i - 1]!.deaths).toBeGreaterThanOrEqual(byDeaths[i]!.deaths);
      const byRate = rows.filter(r => r.rank.asdr !== null).sort((a, b) => a.rank.asdr! - b.rank.asdr!);
      for (let i = 1; i < byRate.length; i++) expect(byRate[i - 1]!.asdr!).toBeGreaterThanOrEqual(byRate[i]!.asdr!);
    }
  });

  it('never ranks sepsis, residual groups or ill-defined causes', () => {
    const ranked = [...DISEASE_GROUPS.communicable, ...DISEASE_GROUPS.ncd].map(id => causes.find(v => v.id === id)!);
    expect(ranked.every(Boolean)).toBe(true);
    expect(ranked.filter(v => /^(Remainder|Other heart|Sepsis|Symptoms)/i.test(v.label) || v.icd10 === 'R00-R99').map(v => v.label)).toEqual([]);
  });

  it('takes every figure from its source observation', () => {
    for (const g of ['communicable', 'ncd'] as const) {
      for (const r of data.groups[g]) {
        expect(r.deaths).toBe(obs('deaths_by_cause', data.year, r.id)!.v);
        if (data.prev) expect(r.deathsPrev).toBe(obs('deaths_by_cause', data.prev, r.id)?.v ?? null);
        expect(r.crude).toBe(obs('cause_death_rate', data.year, r.id)?.v ?? null);
        const a = obs('age_standardized_death_rate', data.year, r.id);
        expect([r.asdr, r.lo, r.hi]).toEqual([a?.v ?? null, a?.lo ?? null, a?.hi ?? null]);
        expect(r.share).toBeCloseTo((r.deaths / data.total) * 100, 1);
        if (r.deathsPrev) expect(r.change).toBeCloseTo(((r.deaths - r.deathsPrev) / r.deathsPrev) * 100, 1);
      }
    }
    expect(data.total).toBe(obs('deaths_by_cause', data.year, 'total')!.v);
  });

  it('splices the trend only where both PSA tables agree, and marks sums', () => {
    for (const r of [...data.groups.communicable, ...data.groups.ncd].filter(r => r.trend)) {
      for (const p of r.trend!) {
        if (p.p >= data.causeFirst) expect(p.v).toBe(obs('deaths_by_cause', p.p, r.id)!.v);
        if (p.v === null) expect(p.s).not.toBe('ok');
      }
    }
    const covid = data.groups.communicable.find(r => r.id === 'covid-19')?.trend?.find(p => p.p === '2021');
    if (covid?.v !== null && covid) {
      expect(covid.v).toBe(obs('leading_causes_deaths', '2021', 'covid-19-virus-identified_both')!.v! + obs('leading_causes_deaths', '2021', 'covid-19-virus-not-identified_both')!.v!);
      expect(covid.f).toContain('derived');
    }
  });

  it('gives every related figure its own period, unit and linked source', () => {
    for (const r of [...data.groups.communicable, ...data.groups.ncd]) {
      for (const f of r.related ?? []) {
        expect(f.period).toMatch(/^\d{4}/);
        expect(f.unit).not.toBe('');
        expect(f.source.href).toMatch(/^https:\/\//);
      }
    }
  });

  it('reproduces the PSA’s own order of leading causes for the year both tables cover', () => {
    // The PSA ranks its ten leading causes by registered deaths (Table 9.7); applying the
    // dashboard's method to the full cause table for the same year must give the same order.
    const years = [...new Set(site.observations.filter(o => o.i === 'leading_causes_deaths').map(o => o.p))];
    const shared = years.filter(y => site.observations.some(o => o.i === 'deaths_by_cause' && o.p === y)).sort().at(-1);
    expect(shared).toBeDefined();
    const slug: Record<string, string> = {
      '1-067': 'ischaemic-heart-diseases',
      '1-026': 'neoplasms',
      '1-069': 'cerebrovascular-diseases',
      '1-052': 'diabetes-mellitus',
      '1-066': 'hypertensive-diseases',
      '1-074': 'pneumonia',
      '1-005': 'respiratory-tuberculosis',
      '1-076': 'chronic-lower-respiratory-diseases',
    };
    for (const g of ['communicable', 'ncd'] as const) {
      const ours = DISEASE_GROUPS[g]
        .filter(id => slug[id])
        .map(id => ({ id, v: obs('deaths_by_cause', shared!, id)?.v ?? null }))
        .filter(x => x.v !== null)
        .sort((a, b) => b.v! - a.v!)
        .map(x => x.id);
      const psa = ours
        .map(id => ({ id, v: obs('leading_causes_deaths', shared!, `${slug[id]}_both`)?.v ?? null }))
        .filter(x => x.v !== null)
        .sort((a, b) => b.v! - a.v!)
        .map(x => x.id);
      expect(ours.filter(id => psa.includes(id))).toEqual(psa);
    }
  });
});
