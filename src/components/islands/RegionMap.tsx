/**
 * Regional map of the Philippines (2023 boundaries, 17 regions; the Negros
 * Island Region, created in 2024, is not drawn and is listed in the table).
 *
 * - `choropleth`: rates and shares only (never counts), five quantile
 *   classes of one hue, light → dark; regions without a published figure
 *   are hatched, never coloured as zero.
 * - `bubble`: counts, as squares sized by area at each region's centre.
 *
 * Each region is a link to its profile, focusable by keyboard; the table
 * view lists every region, NIR included.
 */
import { useId, useMemo, useState } from 'react';
import { geoMercator, geoPath } from 'd3-geo';
import { feature } from 'topojson-client';
import type { Topology, GeometryCollection } from 'topojson-specification';
import type { Feature, FeatureCollection, Geometry } from 'geojson';
import { getI18n, type Key, type Lang } from '../../i18n';
import type { ChartMeta, Flag, IndicatorLite, Status } from '../../lib/types';
import { formatPeriod } from '../../lib/format';
import { classOf, isNum, quantileBreaks } from '../../lib/stats';
import { NODATA, SEQUENTIAL, SURFACE, seriesColor } from '../../lib/viz';
import { ChartFrame, ChartMessage, ChartSkeleton, Legend, SelectField, TipRow, TipTitle, Tooltip, cell, fmt, useJson, useWidth, type TableData, dot, stagger } from '../charts/core';

export interface MapRegion {
  psgc: string;
  name: string;
  short: string;
  href: string;
  mapped: boolean;
}
export interface MapValue {
  v: number | null;
  s: Status;
  f?: Flag[];
  lo?: number;
  hi?: number;
}
export interface MapLayer {
  id: string;
  label: string;
  ind: IndicatorLite;
  /** period → region code → value */
  byPeriod: Record<string, Record<string, MapValue>>;
  /** period → national value */
  national?: Record<string, number | null>;
  meta?: ChartMeta;
  note?: string;
  defaultPeriod?: string;
}

export interface RegionMapProps {
  lang: Lang;
  title: string;
  subtitle?: string;
  measure?: string;
  regions: MapRegion[];
  layers: MapLayer[];
  mode?: 'choropleth' | 'bubble';
  height?: number;
  file?: string;
  /** Label of the layer selector (default "Indicator"). */
  layerLabel?: string;
  /** Replaces the default note on the 17-region boundaries, where it does not fit the data. */
  boundaryNote?: string;
}

type Topo = Topology<{ regions: GeometryCollection }>;

export default function RegionMap({ lang, title, subtitle, measure, regions, layers, mode = 'choropleth', height: heightProp, file, layerLabel, boundaryNote }: RegionMapProps) {
  const { t } = getI18n(lang);
  const [ref, width] = useWidth<HTMLDivElement>(560);
  const { data: topo, error, retry } = useJson<Topo>('/geo/regions.topo.json');
  const [layerId, setLayerId] = useState(layers[0]!.id);
  const layer = layers.find(l => l.id === layerId) ?? layers[0]!;
  const periods = useMemo(() => Object.keys(layer.byPeriod).sort(), [layer]);
  const [periodSel, setPeriod] = useState<string | null>(null);
  const period = periodSel && layer.byPeriod[periodSel] ? periodSel : (layer.defaultPeriod ?? periods.at(-1)!);
  const values = layer.byPeriod[period] ?? {};
  const [hover, setHover] = useState<string | null>(null);
  const hatchId = `hw-hatch-${useId().replace(/[^a-zA-Z0-9]/g, '')}`;
  const ind = layer.ind;

  const height = heightProp ?? Math.round(Math.min(680, Math.max(420, width * 1.25)));
  const features = useMemo(() => {
    if (!topo) return null;
    return (feature(topo, topo.objects.regions) as FeatureCollection<Geometry>).features as Feature<Geometry>[];
  }, [topo]);
  const path = useMemo(() => {
    if (!features) return null;
    const proj = geoMercator().fitExtent(
      [
        [8, 8],
        [width - 8, height - 8],
      ],
      { type: 'FeatureCollection', features }
    );
    return geoPath(proj);
  }, [features, width, height]);

  const mappedVals = regions.filter(r => r.mapped).map(r => values[r.psgc]?.v).filter(isNum);
  const breaks = useMemo(() => quantileBreaks(mappedVals, 5), [mappedVals.join(',')]);
  const colorOfClass = (i: number) => SEQUENTIAL[Math.round((i * (SEQUENTIAL.length - 1)) / Math.max(1, breaks.length))]!;
  const classColor = (v: number) => colorOfClass(classOf(v, breaks));
  const maxV = Math.max(1, ...mappedVals);
  const radius = (v: number) => Math.sqrt(Math.max(0, v) / maxV) * Math.min(42, width / 12);
  const byCode = new Map(regions.map(r => [r.psgc, r]));
  const national = layer.national?.[period];

  const table: TableData = {
    columns: [{ label: t('common.region') }, { label: `${ind.short} (${ind.unit})`, num: true }, { label: t('common.status') }],
    rows: [
      ...(isNum(national) ? [{ key: 'PH', cells: [cell(t('chart.nationalRef')), cell(national, fmt(national, ind, lang)), cell('')] }] : []),
      ...regions.map(r => {
        const mv = values[r.psgc];
        const flags = (mv?.f ?? []).filter(f => f === 'small_numbers' || f === 'boundary_change' || f === 'preliminary').map(f => t(`flag.${f}` as Key));
        return {
          key: r.psgc,
          cells: [cell(r.name), cell(mv?.v ?? null, isNum(mv?.v) ? fmt(mv!.v, ind, lang) : '—'), cell(mv?.s ?? 'not_available', [t(`status.${mv?.s ?? 'not_available'}` as Key), ...flags, r.mapped ? '' : t('common.notMapped')].filter(Boolean).join('; '))],
        };
      }),
    ],
  };

  const legendClasses =
    mode === 'choropleth' && mappedVals.length
      ? Array.from({ length: breaks.length + 1 }, (_, i) => ({
          lo: i === 0 ? Math.min(...mappedVals) : breaks[i - 1]!,
          hi: i < breaks.length ? breaks[i]! : Math.max(...mappedVals),
          color: colorOfClass(i),
        }))
      : [];

  const hovered = hover ? byCode.get(hover) : null;
  const hoveredV = hover ? values[hover] : undefined;
  const hoveredFeature = hover && features ? features.find(f => f.id === hover) : null;
  const tip = hoveredFeature && path ? path.centroid(hoveredFeature) : null;

  // The map is drawn once per data/size change; hovering only moves the outline overlay.
  const shapes = useMemo(() => {
    if (!features || !path) return null;
    return features.map((f, i) => {
      const code = String(f.id);
      const r = byCode.get(code);
      const mv = values[code];
      const has = isNum(mv?.v);
      const fill = mode === 'bubble' ? 'var(--hw-paper-3)' : has ? classColor(mv!.v!) : `url(#${hatchId})`;
      const label = `${r?.name ?? code}: ${has ? fmt(mv!.v, ind, lang) : t(`status.${mv?.s ?? 'not_available'}` as Key)}`;
      return (
        <a
          key={code}
          href={r?.href}
          aria-label={label}
          onPointerEnter={() => setHover(code)}
          onPointerLeave={() => setHover(h => (h === code ? null : h))}
          onFocus={() => setHover(code)}
          onBlur={() => setHover(null)}
          className="outline-none"
        >
          <path className="hw-fill" style={stagger(i)} d={path(f) ?? ''} fill={fill} stroke={SURFACE} strokeWidth={1} strokeLinejoin="bevel" />
        </a>
      );
    });
  }, [features, path, values, mode, breaks, hatchId, ind, lang, regions]);

  const bubbles = useMemo(() => {
    if (mode !== 'bubble' || !features || !path) return null;
    return features
      .map(f => ({ f, mv: values[String(f.id)], c: path.centroid(f) }))
      .filter(x => isNum(x.mv?.v))
      .sort((a, b) => b.mv!.v! - a.mv!.v!)
      .map(({ f, mv, c }, i) => (
        // Proportional squares: side chosen so the area matches a circle of the same radius.
        <rect key={String(f.id)} className="hw-dot" x={-0.5} y={-0.5} width={1} height={1} fill={seriesColor(0)} fillOpacity={0.55} stroke={SURFACE} strokeWidth={1.5} vectorEffect="non-scaling-stroke" pointerEvents="none" style={dot(c[0], c[1], Math.max(6, radius(mv!.v!) * Math.sqrt(Math.PI)), i)} />
      ));
  }, [mode, features, path, values, maxV, width]);

  const controls = (
    <>
      {layers.length > 1 && <SelectField label={layerLabel ?? t('chart.select.indicator')} value={layerId} onChange={setLayerId} options={layers.map(l => ({ value: l.id, label: l.label }))} className="min-w-[14rem] max-w-full" />}
      {periods.length > 1 && <SelectField label={t('chart.select.period')} value={period} onChange={setPeriod} options={[...periods].reverse().map(p => ({ value: p, label: formatPeriod(p, lang) }))} />}
    </>
  );

  return (
    <ChartFrame
      lang={lang}
      title={title}
      subtitle={subtitle}
      measure={measure ?? `${ind.short} · ${formatPeriod(period, lang)}`}
      controls={layers.length > 1 || periods.length > 1 ? controls : undefined}
      meta={layer.meta}
      table={table}
      file={file ?? `${ind.id}-${period}`}
      notes={
        <>
          <p className="m-0">{boundaryNote ?? t('map.nirNote')}</p>
          {mode === 'choropleth' && <p className="m-0">{t('chart.classes')} {t('chart.hatchedNote')}</p>}
          {layer.note && <p className="m-0">{layer.note}</p>}
        </>
      }
      legend={
        mode === 'choropleth' ? (
          <div className="mb-3 flex flex-wrap items-center gap-x-5 gap-y-2 text-[12px] text-ink-2">
            <ul className="m-0 flex list-none flex-wrap gap-x-3 gap-y-1 p-0" aria-label={t('chart.legend')}>
              {legendClasses.map((c, i) => (
                <li key={i} className="inline-flex items-center gap-1.5">
                  <span className="inline-block h-3 w-5" style={{ background: c.color }} aria-hidden="true" />
                  <span className="tabular-nums">
                    {fmt(c.lo, ind, lang)}–{fmt(c.hi, ind, lang)}
                  </span>
                </li>
              ))}
              <li className="inline-flex items-center gap-1.5">
                <span className="no-data-swatch inline-block h-3 w-5 border border-rule-strong" aria-hidden="true" />
                {t('chart.noValue')}
              </li>
            </ul>
            {isNum(national) && (
              <span className="bg-paper-2 px-2.5 py-0.5">
                {t('chart.nationalRef')}: <strong className="tabular-nums text-ink">{fmt(national, ind, lang)}</strong>
              </span>
            )}
          </div>
        ) : (
          <Legend items={[{ id: 'b', label: `${ind.short} (${t('common.region').toLowerCase()})`, color: seriesColor(0), shape: 'dot' }]} lang={lang} />
        )
      }
    >
      <div ref={ref} className="relative">
        {error ? (
          <ChartMessage height={height} action={<button type="button" onClick={retry} className="hw-btn hw-btn-secondary">{t('common.retry')}</button>}>
            {t('chart.loadError')}
          </ChartMessage>
        ) : !features || !path ? (
          <ChartSkeleton height={height} />
        ) : !mappedVals.length && mode === 'choropleth' ? (
          <ChartMessage height={height}>{t('chart.empty')}</ChartMessage>
        ) : (
          <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} className="block hw-chart-svg" role="group" aria-label={title}>
            <defs>
              <pattern id={hatchId} width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
                <rect width="6" height="6" fill={NODATA} />
                <line x1="0" y1="0" x2="0" y2="6" stroke="var(--hw-rule-strong)" strokeWidth="1.6" />
              </pattern>
            </defs>
            {shapes}
            {bubbles}
            {hoveredFeature && <path d={path(hoveredFeature) ?? ''} fill="none" stroke="var(--hw-ink)" strokeWidth={2} strokeLinejoin="bevel" pointerEvents="none" />}
          </svg>
        )}
        {hovered && tip && (
          <Tooltip x={tip[0]} y={Math.max(0, tip[1] - 40)} width={width}>
            <TipTitle>{hovered.name}</TipTitle>
            <TipRow label={`${ind.short}, ${formatPeriod(period, lang)}`} value={isNum(hoveredV?.v) ? fmt(hoveredV!.v, ind, lang) : t(`status.${hoveredV?.s ?? 'not_available'}` as Key)} muted={!isNum(hoveredV?.v)} />
            {isNum(hoveredV?.lo) && <TipRow label={t('chart.interval')} value={`${fmt(hoveredV!.lo, ind, lang)}–${fmt(hoveredV!.hi, ind, lang)}`} muted />}
            {isNum(national) && <TipRow label={t('chart.nationalRef')} value={fmt(national, ind, lang)} muted />}
            {hoveredV?.f?.includes('small_numbers') && <p className="m-0 mt-1 text-[12px] text-ink-3">{t('flag.small_numbers')}</p>}
            {hoveredV?.f?.includes('boundary_change') && <p className="m-0 mt-1 text-[12px] text-ink-3">{t('flag.boundary_change')}</p>}
          </Tooltip>
        )}
      </div>
    </ChartFrame>
  );
}
