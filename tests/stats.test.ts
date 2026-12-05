import { describe, expect, it } from 'vitest';
import { cagr, directStandardise, movingAverage, pctChange, quantileBreaks, WHO_STANDARD_POPULATION } from '../src/lib/stats';

describe('WHO World Standard Population', () => {
  it('has the 18 census age groups, in order, with 85+ combined', () => {
    expect(WHO_STANDARD_POPULATION.map(([a]) => a)).toEqual(['0-4', '5-9', '10-14', '15-19', '20-24', '25-29', '30-34', '35-39', '40-44', '45-49', '50-54', '55-59', '60-64', '65-69', '70-74', '75-79', '80-84', '85-plus']);
    expect(WHO_STANDARD_POPULATION.at(-1)![1]).toBe(440 + 150 + 40 + 5);
  });
  it('normalised, equals the WHO 2000–2025 standard per million (SEER "World (WHO 2000-2025) Std Million", 85+ combined)', () => {
    // The published percentages are rounded to two decimals and sum to 100.035%,
    // which is why HealthWatch normalises the weights before use.
    const total = WHO_STANDARD_POPULATION.reduce((s, [, w]) => s + w, 0);
    expect(total).toBe(100_035);
    const perMillion = WHO_STANDARD_POPULATION.map(([, w]) => Math.round((w / total) * 1e6));
    expect(perMillion).toEqual([88569, 86870, 85970, 84670, 82171, 79272, 76073, 71475, 65877, 60379, 53681, 45484, 37187, 29590, 22092, 15195, 9097, 6348]);
  });
});

describe('directStandardise', () => {
  it('returns the common rate when every age group has the same rate', () => {
    const groups = WHO_STANDARD_POPULATION.map(([, w], k) => ({ deaths: 5 * (k + 1), population: 1000 * (k + 1), weight: w }));
    expect(directStandardise(groups).rate).toBeCloseTo(500, 10); // 5 per 1,000 = 500 per 100,000
  });

  it('matches a hand-worked two-group example', () => {
    // Weights 0.6 / 0.4; rates 10/1,000 and 50/500 → 0.6·0.01 + 0.4·0.1 = 0.046 → 4,600 per 100,000.
    const r = directStandardise([
      { deaths: 10, population: 1000, weight: 60 },
      { deaths: 50, population: 500, weight: 40 },
    ]);
    expect(r.rate).toBeCloseTo(4600, 8);
    // Var = 0.36·10/1000² + 0.16·50/500² = 3.6e-6 + 3.2e-5 = 3.56e-5; SE = 0.0059666 → 596.66 per 100,000.
    expect(r.se).toBeCloseTo(Math.sqrt(3.56e-5) * 1e5, 6);
    expect(r.lower).toBeCloseTo(4600 - 1.96 * r.se, 6);
    expect(r.upper).toBeCloseTo(4600 + 1.96 * r.se, 6);
    expect(r.events).toBe(60);
  });

  it('does not depend on the scale of the weights', () => {
    const g = [
      { deaths: 3, population: 700, weight: 1 },
      { deaths: 9, population: 400, weight: 3 },
    ];
    expect(directStandardise(g).rate).toBeCloseTo(directStandardise(g.map(x => ({ ...x, weight: x.weight * 1234 }))).rate, 10);
  });

  it('clamps the lower bound at zero and gives zero for no deaths', () => {
    expect(directStandardise([{ deaths: 1, population: 10, weight: 1 }]).lower).toBeGreaterThanOrEqual(0);
    const none = directStandardise([{ deaths: 0, population: 100, weight: 1 }]);
    expect([none.rate, none.lower, none.upper, none.events]).toEqual([0, 0, 0, 0]);
  });

  it('refuses a group with no population rather than dividing by zero', () => {
    expect(() => directStandardise([{ deaths: 1, population: 0, weight: 1 }])).toThrow();
  });
});

describe('trend helpers', () => {
  it('computes percent change and leaves missing values missing', () => {
    expect(pctChange(100, 110)).toBeCloseTo(10);
    expect(pctChange(null, 110)).toBeNull();
    expect(pctChange(0, 5)).toBeNull();
  });
  it('computes compound annual growth', () => {
    expect(cagr(100, 121, 2)).toBeCloseTo(10);
  });
  it('moving average needs a full window of values', () => {
    expect(movingAverage([1, 2, 3, null, 5, 6, 7], 3)).toEqual([null, null, 2, null, null, null, 6]);
  });
  it('quantile breaks are increasing', () => {
    const b = quantileBreaks([1, 2, 3, 4, 5, 6, 7, 8, 9, 10], 5);
    expect([...b].sort((x, y) => x - y)).toEqual(b);
  });
});
