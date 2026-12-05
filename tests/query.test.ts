import { describe, expect, it } from 'vitest';
import { ApiError, envelope, toCsv } from '../src/lib/query';
import { elapsedYears } from '../src/lib/stats';
import { loadStore } from '../src/lib/load-store';

const s = loadStore();

describe('area names', () => {
  it.each([
    ['PH', 'PH'],
    ['philippines', 'PH'],
    ['1300000000', '1300000000'],
    ['ncr', '1300000000'],
    ['NCR', '1300000000'],
    ['Central Visayas', '0700000000'],
    ['barmm', '1900000000'],
  ])('%s → %s', (input, code) => expect(s.resolveGeo(input)).toBe(code));
  it('rejects unknown areas with a hint', () => {
    expect(() => s.resolveGeo('atlantis')).toThrow(ApiError);
  });
});

describe('trends', () => {
  it('uses elapsed days for weekly growth and start years for annual series', () => {
    expect(elapsedYears('2023-12-31', '2024-01-07')).toBeCloseTo(7 / 365.2425, 12);
    expect(elapsedYears('2023', '2024')).toBe(1);
    const r = s.trends({ indicator: 'dengue_cases_weekly', geo: 'PH' }).data as { series: { summary: { years: number; cagr_percent: number } }[] };
    expect(r.series[0]!.summary.years).toBeCloseTo(10.885918, 5);
    expect(r.series[0]!.summary.cagr_percent).toBe(-0.854);
  });

  it('computes change only between published values and states the window', () => {
    const r = s.trends({ indicator: 'crude_birth_rate', geo: 'PH', window: 3 }).data as { moving_average_window: number; series: { points: { value: number | null; change_from_previous: number | null }[] }[] };
    expect(r.moving_average_window).toBe(3);
    const pts = r.series[0]!.points;
    pts.forEach((p, k) => {
      if (k === 0 || p.value === null || pts[k - 1]!.value === null) expect(p.change_from_previous).toBeNull();
      else expect(p.change_from_previous).toBeCloseTo(p.value - pts[k - 1]!.value!, 3);
    });
  });
});

describe('compare', () => {
  it('reads overlapping intervals as possibly chance', () => {
    const r = s.compare({ causes: '1-067,1-069', geo: 'PH,ncr' }).data as { comparisons: { intervals_overlap: boolean | null; reading: string }[] };
    for (const c of r.comparisons) {
      if (c.intervals_overlap === true) expect(c.reading).toMatch(/may be due to chance/);
      if (c.intervals_overlap === false) expect(c.reading).toMatch(/unlikely to be chance/);
    }
  });
  it('accepts cause names', () => {
    const r = s.compare({ causes: 'pneumonia' }).data as { rows: { cause: string }[] };
    expect(r.rows[0]!.cause).toBe('1-074');
  });
});

describe('cause hierarchy', () => {
  type Row = { cause: string; level: string; chapter: string | null; parent: string | null; value: number | null };
  const rows = (q: Record<string, string>) => (s.mortality(q).data as { rows: Row[] }).rows;
  const values = s.site.indicators.find(i => i.id === 'deaths_by_cause')!.breakdown!.values;

  it('files each transport sub-cause under transport accidents, not beside it', () => {
    for (const id of ['1-096a', '1-096b', '1-096c', '1-096d']) {
      const v = values.find(x => x.id === id);
      if (v) expect(v.parent).toBe('1-096');
    }
  });

  it('lists causes once, without their own sub-causes', () => {
    const causes = rows({ geo: 'PH', year: '2024', level: 'cause' });
    expect(causes.filter(r => r.level === 'subcause')).toEqual([]);
    expect(causes.some(r => r.cause === '1-096')).toBe(true);
    expect(causes.some(r => /^1-096[a-d]$/.test(r.cause))).toBe(false);
    const all = rows({ geo: 'PH', year: '2024', level: 'all' });
    const sub = all.filter(r => r.level === 'subcause');
    expect(sub.length).toBeGreaterThan(0);
    for (const r of sub) {
      // A sub-cause sits under a cause (transport accidents) or a special code (COVID-19),
      // and names the chapter or special code at the top.
      expect(all.find(x => x.cause === r.parent)?.level).toMatch(/^(cause|special)$/);
      expect(all.find(x => x.cause === r.chapter)?.level).toMatch(/^(chapter|special)$/);
    }
  });

  it('never makes a chapter smaller than the causes filed under it', () => {
    const all = rows({ geo: 'PH', year: '2024', level: 'all' });
    const value = new Map(all.map(r => [r.cause, r.value ?? 0]));
    for (const level of ['chapter', 'cause'] as const) {
      const parents = all.filter(r => r.level === (level === 'chapter' ? 'chapter' : 'cause'));
      for (const p of parents) {
        const kids = all.filter(r => r.parent === p.cause).reduce((t, r) => t + (r.value ?? 0), 0);
        expect(kids).toBeLessThanOrEqual(value.get(p.cause)!);
      }
    }
  });
});

describe('mortality', () => {
  it('rejects an unknown cause instead of returning no rows', () => {
    expect(() => s.mortality({ cause: 'nope' })).toThrow(ApiError);
    expect(() => s.mortality({ cause: '1-074,nope' })).toThrow(/Unknown cause “nope”/);
    expect((s.mortality({ cause: '1-074' }).data as { rows: unknown[] }).rows.length).toBeGreaterThan(0);
  });
});

describe('envelope', () => {
  it('cites each dataset once with its licence', () => {
    const e = envelope(s, { data: [], datasets: ['psa-deaths-region', 'psa-deaths-region'] });
    expect(e.meta.sources).toHaveLength(1);
    expect(e.meta.sources[0]!.license).toBeTruthy();
  });
});

describe('CSV', () => {
  it('quotes commas, quotes and line breaks, and leaves nulls empty', () => {
    expect(toCsv([{ a: 'x,y', b: 'say "hi"', c: null, d: ['p', 'q'] }])).toBe('a,b,c,d\n"x,y","say ""hi""",,p;q\n');
  });
});
