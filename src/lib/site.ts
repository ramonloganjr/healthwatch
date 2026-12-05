/**
 * Build-time data access for Astro pages. Reads the bundle produced by
 * `npm run data:build` (src/generated/site.json). Never import this into a
 * client island: islands receive the slice they need as props, or load the
 * static open-data files under /data/v1/.
 */
import siteJson from '../generated/site.json';
import type { ChartMeta, Indicator, IndicatorLite, Observation, Point, SiteData } from './types';
import { formatDate, formatPeriod } from './format';
import { getI18n, type Lang } from '../i18n';
import { PUBLISHER, REPOSITORY_URL_DEFAULT } from './brand';

export const site = siteJson as unknown as SiteData;
export const REPO_URL: string = (import.meta.env.PUBLIC_REPO_URL as string | undefined) || REPOSITORY_URL_DEFAULT;
export const ISSUES_URL = `${REPO_URL}/issues`;

export const indicators = new Map(site.indicators.map(i => [i.id, i]));
export const regions = site.regions.regions;
export const mappedRegions = regions.filter(r => r.mapped);
export const regionByPsgc = new Map(regions.map(r => [r.psgc, r]));
export const regionBySlug = new Map(regions.map(r => [r.slug, r]));
export const comparators = new Map(site.regions.comparators.map(c => [c.code, c.name]));
export const datasets = new Map(site.datasets.map(d => [d.id, d]));
export const conditions = site.conditions;
export const conditionBySlug = new Map(conditions.map(c => [c.slug, c]));
export const organisations = site.sources.organisations;
export const licenses = site.licenses;

const byIndicator = new Map<string, Observation[]>();
for (const o of site.observations) {
  const a = byIndicator.get(o.i);
  if (a) a.push(o);
  else byIndicator.set(o.i, [o]);
}

export function ind(id: string): Indicator {
  const i = indicators.get(id);
  if (!i) throw new Error(`Unknown indicator ${id}`);
  return i;
}

export function lite(i: Indicator | string): IndicatorLite {
  const x = typeof i === 'string' ? ind(i) : i;
  return { id: x.id, label: x.label, short: x.short, unit: x.unit, measure: x.measure, decimals: x.decimals, estimateType: x.estimateType };
}

/** The breakdown value shown by default: the total, or the first value. */
export function defaultBreakdown(i: Indicator): string | undefined {
  if (!i.breakdown) return undefined;
  return i.breakdown.total ?? i.breakdown.values[0]?.id;
}

export function observations(i: string, filter: { g?: string; b?: string; p?: string } = {}): Observation[] {
  const all = byIndicator.get(i) ?? [];
  return all.filter(o => (filter.g === undefined || o.g === filter.g) && (filter.b === undefined || o.b === filter.b) && (filter.p === undefined || o.p === filter.p));
}

const toPoint = (o: Observation): Point => ({ p: o.p, v: o.v, s: o.s, ...(o.lo !== undefined ? { lo: o.lo, hi: o.hi } : {}), ...(o.f ? { f: o.f } : {}) });

/** A time series for one area and breakdown, oldest first. */
export function series(i: string, g = 'PH', b?: string): Point[] {
  const indicator = ind(i);
  const bd = b ?? defaultBreakdown(indicator);
  return observations(i, { g, ...(bd !== undefined ? { b: bd } : {}) })
    .sort((a, c) => a.p.localeCompare(c.p))
    .map(toPoint);
}

/** The latest observation with a value. */
export function latest(i: string, g = 'PH', b?: string): Observation | undefined {
  const indicator = ind(i);
  const bd = b ?? defaultBreakdown(indicator);
  return observations(i, { g, ...(bd !== undefined ? { b: bd } : {}) })
    .filter(o => o.v !== null)
    .sort((a, c) => a.p.localeCompare(c.p))
    .at(-1);
}

/** The observation for the period before `p` with a value (for change). */
export function previous(i: string, g: string, p: string, b?: string): Observation | undefined {
  const indicator = ind(i);
  const bd = b ?? defaultBreakdown(indicator);
  return observations(i, { g, ...(bd !== undefined ? { b: bd } : {}) })
    .filter(o => o.v !== null && o.p < p)
    .sort((a, c) => a.p.localeCompare(c.p))
    .at(-1);
}

/** The latest period in which at least `min` regions have a value. */
export function latestRegionalPeriod(i: string, b?: string, min = 10): string | null {
  const indicator = ind(i);
  const bd = b ?? defaultBreakdown(indicator);
  const counts = new Map<string, number>();
  for (const o of observations(i, bd !== undefined ? { b: bd } : {})) if (o.v !== null && regionByPsgc.has(o.g)) counts.set(o.p, (counts.get(o.p) ?? 0) + 1);
  return [...counts].filter(([, n]) => n >= min).map(([p]) => p).sort().at(-1) ?? null;
}

/** Regional values for one period: geo → observation (regions only). */
export function regional(i: string, p: string, b?: string): Observation[] {
  const indicator = ind(i);
  const bd = b ?? defaultBreakdown(indicator);
  return observations(i, { p, ...(bd !== undefined ? { b: bd } : {}) }).filter(o => regionByPsgc.has(o.g));
}

export function geoName(g: string, lang: Lang = 'en'): string {
  if (g === 'PH') return getI18n(lang).t('common.philippines');
  return regionByPsgc.get(g)?.name ?? comparators.get(g) ?? g;
}

export function geoShort(g: string, lang: Lang = 'en'): string {
  if (g === 'PH') return getI18n(lang).t('common.philippines');
  return regionByPsgc.get(g)?.short ?? comparators.get(g) ?? g;
}

export function breakdownLabel(i: Indicator, b: string | undefined): string {
  if (!b) return '';
  return i.breakdown?.values.find(v => v.id === b)?.label ?? b;
}

export function publisherName(id: string): string {
  return site.originators[id] ?? id;
}

/** Source line, period, unit, coverage, dates, method and caveat for a chart of this indicator. */
export function chartMeta(i: Indicator, lang: Lang, opts: { period?: string; coverage?: string; datasets?: string[]; notes?: string[] } = {}): ChartMeta {
  const ds = (opts.datasets ?? i.datasets).map(d => datasets.get(d)!).filter(Boolean);
  const updated = ds.map(d => d.sourceLastUpdated).filter((x): x is string => !!x).sort().at(-1);
  const retrieved = ds.map(d => d.retrievedAt).filter((x): x is string => !!x).sort().at(-1);
  const cov = i.coverage;
  return {
    sources: ds.map(d => ({ label: d.sourceLine ?? d.title, href: d.webUrl })),
    period: opts.period ?? (cov?.first && cov.latest ? (cov.first === cov.latest ? formatPeriod(cov.first, lang) : `${formatPeriod(cov.first, lang)} – ${formatPeriod(cov.latest, lang)}`) : '—'),
    unit: i.unit,
    ...(opts.coverage ? { coverage: opts.coverage } : {}),
    ...(updated ? { updated: formatDate(updated, lang) } : {}),
    ...(retrieved ? { retrieved: formatDate(retrieved, lang) } : {}),
    ...(i.formula ? { method: [i.formula] } : {}),
    notes: [...(i.caveat ? [i.caveat] : []), ...(opts.notes ?? [])],
  };
}

export function indicatorsForCondition(slug: string): Indicator[] {
  const c = conditionBySlug.get(slug);
  const ids = new Set([...(c?.related ?? []).map(r => r.indicator), ...site.indicators.filter(i => i.conditions?.includes(slug)).map(i => i.id)]);
  return [...ids].map(id => indicators.get(id)).filter((x): x is Indicator => !!x);
}

/** The latest date a source updated any table, and the latest retrieval. */
export const freshness = site.latest;

export const TOPIC_LABEL: Record<string, string> = {
  mortality: 'Mortality',
  'maternal-child': 'Maternal and child health',
  infectious: 'Infectious diseases',
  ncd: 'Non-communicable diseases',
  injury: 'Injuries',
  capacity: 'Health system capacity',
  immunization: 'Immunization',
  nutrition: 'Nutrition',
  financing: 'Health financing',
  environment: 'Environment',
  population: 'Population',
};

export { PUBLISHER };
