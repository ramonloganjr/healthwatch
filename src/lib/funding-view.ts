/**
 * Page data for health facility funding (HFEP 2027), computed at build time
 * from site.funding. Every figure is a sum of published rows; the two bridges
 * (NEP → House bill, House bill → Senate committee report) are checked to
 * close exactly on the version totals, or the build stops.
 */
import { localizePath, type Lang } from '../i18n';
import { site, regions } from './site';
import { BETTERGOV_CREDIT, COMPONENT_LABEL, FUNDING_COMPONENTS, FUNDING_STAGES, STAGE_LABEL, STATUS_LABEL } from './funding';
import type { ChartMeta, FundingRow, FundingStage, IndicatorLite } from './types';
import type { MapLayer } from '../components/islands/RegionMap';

export const funding = site.funding;

/** Pesos, for charts: a currency in whole pesos. */
export const PESOS: IndicatorLite = { id: 'hfep_2027', label: 'HFEP allocation', short: 'Allocation', unit: 'pesos', measure: 'currency', decimals: 0, estimateType: 'budget' };

const total = (rows: FundingRow[], s: FundingStage) => rows.reduce((t, r) => t + (r[s] ?? 0), 0);

export function fundingMeta(extra: Partial<ChartMeta> = {}): ChartMeta {
  const ds = funding.datasets.map(id => site.datasets.find(d => d.id === id)!).filter(Boolean);
  return {
    sources: ds.map(d => ({ label: d.sourceLine ?? d.title, href: d.webUrl })),
    period: 'FY2027 budget',
    unit: 'pesos',
    retrieved: ds[0]?.retrievedAt?.slice(0, 10),
    method: [
      `Allocations as printed in each version of the FY2027 budget, as compiled by ${BETTERGOV_CREDIT}; HealthWatch checked every amount against the page that prints it and every total against the printed total.`,
    ],
    ...extra,
  };
}

/** One bridge step: a group of rows that moves the total from one version to the next. */
export interface BridgeStep {
  id: string;
  label: string;
  value: number;
  rows: number;
}

/** NEP → House bill: how BetterGov pairs NEP and House rows (by facility and component). */
export function nepToHouse(): { start: number; end: number; steps: BridgeStep[] } {
  const g = { up: { v: 0, n: 0 }, down: { v: 0, n: 0 }, dropped: { v: 0, n: 0 }, inserted: { v: 0, n: 0 } };
  for (const r of funding.rows) {
    if (r.nep !== null && r.house !== null) {
      const d = r.house - r.nep;
      if (d > 0) (g.up.v += d), g.up.n++;
      else if (d < 0) (g.down.v += d), g.down.n++;
    } else if (r.nep !== null) (g.dropped.v -= r.nep), g.dropped.n++;
    else if (r.house !== null) (g.inserted.v += r.house), g.inserted.n++;
  }
  const start = total(funding.rows, 'nep');
  const end = total(funding.rows, 'house');
  const steps: BridgeStep[] = [
    { id: 'inserted', label: 'Only in the House bill', value: g.inserted.v, rows: g.inserted.n },
    { id: 'up', label: 'Raised', value: g.up.v, rows: g.up.n },
    { id: 'down', label: 'Reduced', value: g.down.v, rows: g.down.n },
    { id: 'dropped', label: 'Only in the NEP', value: g.dropped.v, rows: g.dropped.n },
  ];
  if (start + steps.reduce((t, s) => t + s.value, 0) !== end) throw new Error('HFEP: NEP → House bridge does not close');
  return { start, end, steps };
}

/** House bill → Senate committee report, by what the report does to each row. */
export function houseToSenate(): { start: number; end: number; steps: BridgeStep[] } {
  const order = ['added', 'restored', 'raised', 'reduced', 'cut'] as const;
  const steps: BridgeStep[] = order.map(st => {
    const rs = funding.rows.filter(r => r.status === st);
    return { id: st, label: st === 'added' ? 'Added' : STATUS_LABEL[st], value: rs.reduce((t, r) => t + (r.senate ?? 0) - (r.house ?? 0), 0), rows: rs.length };
  });
  const start = total(funding.rows, 'house');
  const end = total(funding.rows, 'senate');
  if (start + steps.reduce((t, s) => t + s.value, 0) !== end) throw new Error('HFEP: House → Senate bridge does not close');
  return { start, end, steps };
}

export interface VersionRow {
  id: string;
  label: string;
  href?: string;
  values: [number, number, number];
  rows: number;
}

export function byRegion(lang: Lang): VersionRow[] {
  return regions
    .map(r => {
      const rs = funding.rows.filter(x => x.region === r.psgc);
      return { id: r.psgc, label: r.short, href: localizePath(`/regions/${r.slug}/`, lang), values: FUNDING_STAGES.map(s => total(rs, s)) as [number, number, number], rows: rs.length };
    })
    .filter(r => r.rows);
}

export function byCategory(): VersionRow[] {
  const cats = [...new Set(funding.rows.map(r => r.category))].sort((a, b) => a.localeCompare(b, 'en', { numeric: true }));
  return cats.map(c => {
    const rs = funding.rows.filter(r => r.category === c);
    return { id: c, label: c.replace(/^\d+\.\s*/, ''), values: FUNDING_STAGES.map(s => total(rs, s)) as [number, number, number], rows: rs.length };
  });
}

export function byComponent() {
  return FUNDING_STAGES.map(s => ({
    id: s,
    label: STAGE_LABEL[s],
    values: FUNDING_COMPONENTS.map(c => total(funding.rows.filter(r => r.component === c), s)),
  }));
}

export const componentParts = FUNDING_COMPONENTS.map(c => ({ id: c, label: COMPONENT_LABEL[c] }));

/** Bubble-map layers: allocations by region in each version. */
export function mapLayers(): MapLayer[] {
  return FUNDING_STAGES.map(s => ({
    id: `hfep-${s}`,
    label: STAGE_LABEL[s],
    ind: PESOS,
    byPeriod: { '2027': Object.fromEntries(regions.map(r => [r.psgc, { v: total(funding.rows.filter(x => x.region === r.psgc), s), s: 'ok' as const }])) },
    national: { '2027': total(funding.rows, s) },
    meta: fundingMeta(),
    defaultPeriod: '2027',
  }));
}

/** Largest changes between the House bill and the Senate committee report, by facility component. */
export function largestChanges(n = 12) {
  return [...funding.rows]
    .filter(r => r.senate !== null && r.senate !== r.house)
    .sort((a, b) => Math.abs((b.senate ?? 0) - (b.house ?? 0)) - Math.abs((a.senate ?? 0) - (a.house ?? 0)) || a.facility.localeCompare(b.facility))
    .slice(0, n);
}
