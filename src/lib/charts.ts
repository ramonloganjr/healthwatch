/**
 * Build-time props for chart islands: each function slices the data bundle
 * into exactly what one chart needs, with its source block, so islands never
 * load the whole bundle and every chart carries its provenance.
 */
import type { Lang } from '../i18n';
import { getI18n, localizePath } from '../i18n';
import type { MapLayer, MapRegion, MapValue } from '../components/islands/RegionMap';
import type { BarRow } from '../components/islands/BarList';
import type { TreeGroup } from '../components/islands/Treemap';
import type { TrendSeries } from '../components/islands/TrendChart';
import type { PanelSeries } from '../components/islands/SmallMultiples';
import type { Indicator, Observation, Point } from './types';
import { chartMeta, defaultBreakdown, geoName, geoShort, ind, latest, latestRegionalPeriod, observations, regionByPsgc, regions, series } from './site';
import { formatPeriod } from './format';

const toValue = (o: Observation): MapValue => ({ v: o.v, s: o.s, ...(o.f ? { f: o.f } : {}), ...(o.lo !== undefined ? { lo: o.lo, hi: o.hi } : {}) });

export function mapRegions(lang: Lang): MapRegion[] {
  return regions.map(r => ({ psgc: r.psgc, name: r.name, short: r.short, mapped: r.mapped, href: localizePath(`/regions/${r.slug}/`, lang) }));
}

/** Periods in which at least `min` regions have a value. */
export function regionalPeriods(id: string, b?: string, min = 10): string[] {
  const i = ind(id);
  const bd = b ?? defaultBreakdown(i);
  const counts = new Map<string, number>();
  for (const o of observations(id, bd !== undefined ? { b: bd } : {})) if (o.v !== null && regionByPsgc.has(o.g)) counts.set(o.p, (counts.get(o.p) ?? 0) + 1);
  return [...counts].filter(([, n]) => n >= min).map(([p]) => p).sort();
}

/** A map layer with every regional period of an indicator (or the last `keep`). */
export function mapLayer(id: string, lang: Lang, opts: { b?: string; label?: string; keep?: number; note?: string } = {}): MapLayer {
  const i = ind(id);
  const bd = opts.b ?? defaultBreakdown(i);
  const periods = regionalPeriods(id, bd).slice(-(opts.keep ?? 12));
  const byPeriod: MapLayer['byPeriod'] = {};
  const national: Record<string, number | null> = {};
  for (const p of periods) {
    byPeriod[p] = {};
    for (const o of observations(id, { p, ...(bd !== undefined ? { b: bd } : {}) })) {
      if (regionByPsgc.has(o.g)) byPeriod[p]![o.g] = toValue(o);
      if (o.g === 'PH') national[p] = o.v;
    }
  }
  const boundary = periods.some(p => Object.values(byPeriod[p] ?? {}).some(v => v.f?.includes('boundary_change')));
  const notes = [opts.note, boundary ? getI18n(lang).t('map.boundaryNote') : ''].filter(Boolean).join(' ');
  return {
    id: `${id}${bd ? `:${bd}` : ''}`,
    label: opts.label ?? (bd && i.breakdown && bd !== i.breakdown.total ? `${i.label} — ${i.breakdown.values.find(v => v.id === bd)?.label}` : i.label),
    ind: { id: i.id, label: i.label, short: i.short, unit: i.unit, measure: i.measure, decimals: i.decimals, estimateType: i.estimateType },
    byPeriod,
    national,
    meta: chartMeta(i, lang),
    ...(notes ? { note: notes } : {}),
  };
}

/** Bars for every region (NIR included) in one period, with the national reference. */
export function regionalBars(id: string, lang: Lang, opts: { b?: string; period?: string } = {}): { rows: BarRow[]; reference: { label: string; v: number | null }; period: string } {
  const i = ind(id);
  const { t } = getI18n(lang);
  const bd = opts.b ?? defaultBreakdown(i);
  const period = opts.period ?? latestRegionalPeriod(id, bd) ?? i.coverage?.latest ?? '';
  const obs = observations(id, { p: period, ...(bd !== undefined ? { b: bd } : {}) });
  const byGeo = new Map(obs.map(o => [o.g, o]));
  const rows: BarRow[] = regions.map(r => {
    const o = byGeo.get(r.psgc);
    return {
      id: r.psgc,
      label: r.short,
      href: localizePath(`/regions/${r.slug}/`, lang),
      v: o?.v ?? null,
      s: o?.s ?? 'not_available',
      ...(o?.lo !== undefined ? { lo: o.lo, hi: o.hi } : {}),
      ...(o?.f ? { f: o.f } : {}),
      ...(o?.f?.includes('boundary_change') ? { note: t('flag.boundary_change') } : {}),
    };
  });
  return { rows, reference: { label: t('chart.nationalRef'), v: byGeo.get('PH')?.v ?? null }, period };
}

/** National series (and optional other geos / breakdowns) for a trend chart. */
export function trendSeries(id: string, lang: Lang, opts: { geos?: string[]; breakdowns?: string[]; reference?: boolean } = {}): TrendSeries[] {
  const i = ind(id);
  const { t } = getI18n(lang);
  if (opts.breakdowns) {
    return opts.breakdowns.map(b => ({ id: b, label: i.breakdown?.values.find(v => v.id === b)?.label ?? b, points: series(id, opts.geos?.[0] ?? 'PH', b) }));
  }
  const geos = opts.geos ?? ['PH'];
  return geos.map(g => ({
    id: g,
    label: g === 'PH' ? t('common.philippines') : geoName(g, lang),
    points: series(id, g),
    ...(opts.reference && g === 'PH' && geos.length > 1 ? { reference: true } : {}),
  }));
}

/** Small multiples: one panel per region with a series. */
export function regionPanels(id: string, lang: Lang, b?: string): { panels: PanelSeries[]; national: Point[] } {
  const i = ind(id);
  const bd = b ?? defaultBreakdown(i);
  return {
    panels: regions
      .map(r => ({ id: r.psgc, label: r.short, href: localizePath(`/regions/${r.slug}/`, lang), points: series(id, r.psgc, bd) }))
      .filter(p => p.points.some(q => q.v !== null)),
    national: series(id, 'PH', bd),
  };
}

/** Registered deaths by cause, as ICD-10 chapters → causes, for a treemap. */
export function causeTree(year: string, geo = 'PH'): { groups: TreeGroup[]; total: number | null } {
  const i = ind('deaths_by_cause');
  const vals = i.breakdown!.values;
  const m = new Map(observations('deaths_by_cause', { g: geo, p: year }).map(o => [o.b, o.v]));
  const chapters = vals.filter(v => !v.parent && /^[A-Z]\d\d-[A-Z]\d\d$/.test(v.icd10 ?? ''));
  const groups: TreeGroup[] = chapters
    .map(c => {
      const kids = vals.filter(v => v.parent === c.id).map(k => ({ id: k.id, label: k.label, code: k.icd10, v: m.get(k.id) ?? 0 })).filter(k => k.v > 0);
      const chapterTotal = m.get(c.id) ?? 0;
      const rest = chapterTotal - kids.reduce((s, k) => s + k.v, 0);
      if (!kids.length) return { id: c.id, label: c.label, children: chapterTotal > 0 ? [{ id: `${c.id}-all`, label: c.label, code: c.icd10, v: chapterTotal }] : [] };
      if (rest > 0) kids.push({ id: `${c.id}-rest`, label: `Other: ${c.label}`, code: c.icd10, v: rest });
      return { id: c.id, label: c.label, children: kids };
    })
    .filter(g => g.children.length);
  const special = vals.filter(v => !v.parent && /^U/.test(v.icd10 ?? '')).map(v => ({ id: v.id, label: v.label, code: v.icd10, v: m.get(v.id) ?? 0 })).filter(v => v.v > 0);
  if (special.length) groups.push({ id: 'U', label: 'Codes for special purposes (COVID-19)', children: special });
  return { groups, total: m.get('total') ?? null };
}

/** Age–sex pyramid data from a `${sex}_${age}` breakdown. */
export function pyramid(id: 'deaths_by_age_sex' | 'household_population_age_sex', geo: string, period: string) {
  const i = ind(id);
  const ages = [...new Set(i.breakdown!.values.map(v => v.id.split('_')[1]!))].filter(a => a !== 'total' && a !== 'not-stated');
  const label = (a: string) => a.replace('under-1', '<1').replace('85-plus', '85+');
  const m = new Map(observations(id, { g: geo, p: period }).map(o => [o.b, o.v]));
  // Deaths are published with under-1 and 1–4 separately; merge into 0–4 for a regular pyramid.
  const merged = ages.includes('under-1') ? ['0-4', ...ages.filter(a => a !== 'under-1' && a !== '1-4')] : ages;
  const get = (sex: string, a: string) => {
    if (a === '0-4' && ages.includes('under-1')) {
      const u = m.get(`${sex}_under-1`);
      const o = m.get(`${sex}_1-4`);
      return u == null || o == null ? null : u + o;
    }
    return m.get(`${sex}_${a}`) ?? null;
  };
  return {
    ages: merged.map(a => ({ id: a, label: label(a) })),
    male: merged.map(a => get('male', a)),
    female: merged.map(a => get('female', a)),
    notStated: m.get('both_not-stated') ?? null,
  };
}

/** Rows of an indicator by region (rows) × period (cols), for a heatmap. */
export function regionMatrix(id: string, lang: Lang, b?: string) {
  const i = ind(id);
  const bd = b ?? defaultBreakdown(i);
  const periods = regionalPeriods(id, bd);
  const rows = regions.map(r => ({ id: r.psgc, label: r.short, href: localizePath(`/regions/${r.slug}/`, lang) }));
  const m = new Map(observations(id, bd !== undefined ? { b: bd } : {}).map(o => [`${o.g}|${o.p}`, o.v]));
  return {
    rows,
    cols: periods.map(p => ({ id: p, label: formatPeriod(p, lang) })),
    values: rows.map(r => periods.map(p => m.get(`${r.id}|${p}`) ?? null)),
  };
}

/** Latest national value of an indicator, as a stat-tile model. */
export function tile(id: string, lang: Lang, opts: { g?: string; b?: string; label?: string } = {}) {
  const i = ind(id);
  const o = latest(id, opts.g ?? 'PH', opts.b);
  return { indicator: i, obs: o ?? null, label: opts.label ?? i.short, geo: geoShort(opts.g ?? 'PH', lang) };
}

export type { Indicator };

/** The Philippines beside ASEAN neighbours for an international series, in its latest well-covered year. */
export function countryBars(id: string, lang: Lang, min = 8): { rows: BarRow[]; period: string } {
  const i = ind(id);
  const counts = new Map<string, number>();
  for (const o of observations(id)) if (o.v !== null) counts.set(o.p, (counts.get(o.p) ?? 0) + 1);
  const period = [...counts].filter(([, n]) => n >= min).map(([p]) => p).sort().at(-1) ?? i.coverage?.latest ?? '';
  const rows: BarRow[] = observations(id, { p: period }).map(o => ({ id: o.g, label: geoName(o.g, lang), v: o.v, s: o.s, ...(o.f ? { f: o.f } : {}) }));
  return { rows, period };
}

/** Breakdown values (e.g. causes) by id, with labels, for building series. */
export function causeLabel(id: string, causeId: string): string {
  return ind(id).breakdown?.values.find(v => v.id === causeId)?.label ?? causeId;
}

/** Observations for one geo/period across all breakdown values, as a map. */
export function byBreakdown(id: string, g: string, p: string): Map<string, Observation> {
  return new Map(observations(id, { g, p }).map(o => [o.b ?? '', o]));
}
