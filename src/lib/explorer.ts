/**
 * Build-time option lists for the explorer islands: which indicators can
 * be mapped, charted over time or downloaded, with the labels, breakdowns,
 * areas and source block each needs. The islands fetch the values
 * themselves from the static series files.
 */
import type { Lang } from '../i18n';
import type { ExplorerOption } from '../components/islands/GeoExplorer';
import type { TrendOption } from '../components/islands/TrendExplorer';
import { TOPIC_LABEL, chartMeta, comparators, datasets, defaultBreakdown, geoName, lite, regions, site } from './site';
import { regionalPeriods } from './charts';

const TOPIC_ORDER = Object.keys(TOPIC_LABEL);
const sorted = () => [...site.indicators].sort((a, b) => TOPIC_ORDER.indexOf(a.topic) - TOPIC_ORDER.indexOf(b.topic) || a.label.localeCompare(b.label));

/** Indicators with regional values that can be compared on a map (rates and shares, not counts). */
export function explorerOptions(lang: Lang): ExplorerOption[] {
  return sorted()
    .filter(i => i.mappable && !i.international && regionalPeriods(i.id, defaultBreakdown(i), 5).length > 0)
    .map(i => {
      const d = defaultBreakdown(i);
      const bds = i.breakdown?.values.filter(v => regionalPeriods(i.id, v.id, 5).length > 0).map(v => ({ id: v.id, label: v.label }));
      return {
        id: i.id,
        label: i.label,
        group: TOPIC_LABEL[i.topic] ?? i.topic,
        ind: lite(i),
        ...(bds && bds.length ? { breakdowns: bds } : {}),
        ...(d ? { defaultB: d } : {}),
        meta: chartMeta(i, lang),
        ...(i.caveat ? { caveat: i.caveat } : {}),
      };
    });
}

/** Every indicator with a time series (two or more periods). */
export function trendOptions(lang: Lang, opts: { minPeriods?: number } = {}): TrendOption[] {
  return sorted()
    .filter(i => (i.coverage?.periods.length ?? 0) >= (opts.minPeriods ?? 2))
    .map(i => {
      const d = defaultBreakdown(i);
      return {
        id: i.id,
        label: i.label,
        group: TOPIC_LABEL[i.topic] ?? i.topic,
        ind: lite(i),
        geos: i.coverage?.geos ?? ['PH'],
        ...(i.breakdown ? { breakdowns: i.breakdown.values.map(v => ({ id: v.id, label: v.label })) } : {}),
        ...(d ? { defaultB: d } : {}),
        meta: chartMeta(i, lang),
        ...(i.caveat ? { caveat: i.caveat } : {}),
      };
    });
}

/** Display names for every area code used in the data. */
export function geoNames(lang: Lang): Record<string, string> {
  return {
    PH: geoName('PH', lang),
    ...Object.fromEntries(regions.map(r => [r.psgc, r.name])),
    ...Object.fromEntries([...comparators].map(([code, name]) => [code, name])),
  };
}

export function datasetNames(): Record<string, string> {
  return Object.fromEntries([...datasets.values()].map(d => [d.id, d.sourceLine ?? d.title]));
}
