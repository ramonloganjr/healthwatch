/**
 * Small, tested statistical helpers used by charts and pages. Anything that
 * changes a published figure (derived indicators) is computed in
 * scripts/build-data.ts instead, where it is validated and documented.
 */

export const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);

/** Round, readable axis ticks covering [min, max]: 0, 250, 500, 750… */
export function niceTicks(min: number, max: number, count = 4): number[] {
  if (!isNum(min) || !isNum(max)) return [0, 1];
  if (max === min) {
    if (max === 0) return [0, 1];
    min = Math.min(0, min);
    max = max * 1.1;
  }
  const span = max - min;
  const raw = span / Math.max(1, count);
  const mag = Math.pow(10, Math.floor(Math.log10(raw)));
  const norm = raw / mag;
  const step = (norm <= 1 ? 1 : norm <= 2 ? 2 : norm <= 2.5 ? 2.5 : norm <= 5 ? 5 : 10) * mag;
  const start = Math.floor(min / step) * step;
  const end = Math.ceil(max / step) * step;
  const out: number[] = [];
  for (let v = start; v <= end + step / 2; v += step) out.push(Number(v.toPrecision(12)));
  return out;
}

/**
 * Class breaks that split the values into up to `k` groups of about equal
 * size (quantiles), de-duplicated, so each map colour holds a similar
 * number of regions. Returns k−1 upper bounds.
 */
export function quantileBreaks(values: readonly number[], k = 5): number[] {
  const v = values.filter(isNum).sort((a, b) => a - b);
  if (v.length < 2) return [];
  const out: number[] = [];
  for (let i = 1; i < k; i++) {
    const q = v[Math.min(v.length - 1, Math.floor((i / k) * v.length))]!;
    if (!out.includes(q) && q < v[v.length - 1]!) out.push(q);
  }
  return out;
}

/** Index of the class a value falls in, given upper bounds (value ≤ bound → that class). */
export function classOf(v: number, breaks: readonly number[]): number {
  let i = 0;
  while (i < breaks.length && v > breaks[i]!) i++;
  return i;
}

/** Trailing moving average over `n` points; null where fewer than n values are available or any is missing. */
export function movingAverage(values: (number | null)[], n: number): (number | null)[] {
  return values.map((_, i) => {
    if (i < n - 1) return null;
    const w = values.slice(i - n + 1, i + 1);
    if (w.some(x => x === null)) return null;
    return (w as number[]).reduce((s, x) => s + x, 0) / n;
  });
}

/** Percent change from a to b; null if a is zero or either is missing. */
export function pctChange(a: number | null | undefined, b: number | null | undefined): number | null {
  if (!isNum(a) || !isNum(b) || a === 0) return null;
  return ((b - a) / Math.abs(a)) * 100;
}

/** Compound annual growth rate between two values `years` apart, in percent. */
export function cagr(a: number | null | undefined, b: number | null | undefined, years: number): number | null {
  if (!isNum(a) || !isNum(b) || a <= 0 || b <= 0 || years <= 0) return null;
  return (Math.pow(b / a, 1 / years) - 1) * 100;
}

/** Annual and multi-year labels use their start year. Weekly dates use elapsed UTC days. */
export function elapsedYears(first: string, last: string): number {
  if (first.length === 10 && last.length === 10) {
    return (Date.parse(last) - Date.parse(first)) / (86_400_000 * 365.2425);
  }
  return Number(last.slice(0, 4)) - Number(first.slice(0, 4));
}

/** Numeric start year of a period: "2023" → 2023, "2010-2015" → 2010, "2023-10-22" → 2023.8. */
export function periodStart(p: string): number {
  const d = /^(\d{4})-(\d{2})-(\d{2})$/.exec(p);
  if (d) return Number(d[1]) + (Number(d[2]) - 1) / 12 + (Number(d[3]) - 1) / 365;
  return Number(p.slice(0, 4));
}

/** Pearson correlation of paired values (pairs with a missing side are dropped). */
export function correlation(pairs: [number | null, number | null][]): { r: number; n: number } | null {
  const p = pairs.filter((x): x is [number, number] => isNum(x[0]) && isNum(x[1]));
  if (p.length < 3) return null;
  const mx = p.reduce((s, [x]) => s + x, 0) / p.length;
  const my = p.reduce((s, [, y]) => s + y, 0) / p.length;
  let sxy = 0;
  let sxx = 0;
  let syy = 0;
  for (const [x, y] of p) {
    sxy += (x - mx) * (y - my);
    sxx += (x - mx) ** 2;
    syy += (y - my) ** 2;
  }
  if (!sxx || !syy) return null;
  return { r: sxy / Math.sqrt(sxx * syy), n: p.length };
}

/** ISO week-of-year (1–53) for a date string "YYYY-MM-DD". */
export function isoWeek(date: string): { year: number; week: number } {
  const d = new Date(`${date}T00:00:00Z`);
  const day = (d.getUTCDay() + 6) % 7;
  d.setUTCDate(d.getUTCDate() - day + 3);
  const firstThursday = new Date(Date.UTC(d.getUTCFullYear(), 0, 4));
  const week = 1 + Math.round(((d.getTime() - firstThursday.getTime()) / 86400000 - 3 + ((firstThursday.getUTCDay() + 6) % 7)) / 7);
  return { year: d.getUTCFullYear(), week };
}

/**
 * WHO World Standard Population (2000–2025), per 100,000, in the age groups
 * of the Philippine census tables: 85–89, 90–94, 95–99 and 100+ are combined
 * as 85+. Used for direct age standardisation (weights are normalised).
 */
export const WHO_STANDARD_POPULATION: readonly (readonly [string, number])[] = [
  ['0-4', 8860],
  ['5-9', 8690],
  ['10-14', 8600],
  ['15-19', 8470],
  ['20-24', 8220],
  ['25-29', 7930],
  ['30-34', 7610],
  ['35-39', 7150],
  ['40-44', 6590],
  ['45-49', 6040],
  ['50-54', 5370],
  ['55-59', 4550],
  ['60-64', 3720],
  ['65-69', 2960],
  ['70-74', 2210],
  ['75-79', 1520],
  ['80-84', 910],
  ['85-plus', 440 + 150 + 40 + 5],
];

export interface StandardisedRate {
  /** Age-standardised rate per `per` population. */
  rate: number;
  /** Standard error of the rate, per `per`. */
  se: number;
  /** Approximate 95% interval (normal approximation to the Poisson variance), lower bound clamped at 0. */
  lower: number;
  upper: number;
  /** Total events (deaths) in the age groups used. */
  events: number;
}

/**
 * Direct age standardisation: Σ wᵢ·dᵢ/nᵢ with weights normalised to sum to 1,
 * and variance Σ wᵢ²·dᵢ/nᵢ² (deaths treated as Poisson). See the
 * methodology page, "Age-standardised death rates".
 */
export function directStandardise(groups: readonly { deaths: number; population: number; weight: number }[], per = 1e5): StandardisedRate {
  const total = groups.reduce((s, g) => s + g.weight, 0);
  if (!(total > 0)) throw new Error('directStandardise: weights must sum to more than 0');
  let rate = 0;
  let variance = 0;
  let events = 0;
  for (const g of groups) {
    if (!(g.population > 0)) throw new Error('directStandardise: every age group needs a population above 0');
    const w = g.weight / total;
    rate += (w * g.deaths) / g.population;
    variance += (w * w * g.deaths) / (g.population * g.population);
    events += g.deaths;
  }
  const se = Math.sqrt(variance) * per;
  return { rate: rate * per, se, lower: Math.max(0, rate * per - 1.96 * se), upper: rate * per + 1.96 * se, events };
}
