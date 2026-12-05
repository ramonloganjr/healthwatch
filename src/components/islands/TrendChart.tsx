/**
 * Time series: one or more lines on one y-axis (never two), with a
 * crosshair readout, keyboard reading (arrow keys), optional 95% interval
 * bands, an "indexed" view (each series = 100 in the first common period)
 * for comparing shapes rather than levels, and an optional trailing moving
 * average. Missing values break the line; they are never drawn as zero.
 * Preliminary values get hollow markers and "(p)" in the readout.
 *
 * Motion: lines draw in once and morph (with their square markers) when the
 * view changes between values and indexed; the crosshair snaps to periods.
 * The mark layer is memoised, so moving the crosshair redraws only itself.
 */
import { useMemo, useState } from 'react';
import { getI18n, type Lang } from '../../i18n';
import type { ChartMeta, IndicatorLite, Point } from '../../lib/types';
import { compactNumber, formatPeriod } from '../../lib/format';
import { isNum, movingAverage, niceTicks, periodStart } from '../../lib/stats';
import { AXIS, GRID, INK_3, NATIONAL, SURFACE, seriesColor } from '../../lib/viz';
import { ChartFrame, ChartMessage, Legend, Segmented, TipRow, TipTitle, Tooltip, cell, dot, fmt, linePath, lineStyle, linear, pointText, useWidth, yearTicks, type LegendItem, type TableData } from '../charts/core';

export interface TrendSeries {
  id: string;
  label: string;
  points: Point[];
  /** Fixed colour (CSS value). Defaults to the series' slot in the categorical palette. */
  color?: string;
  /** The national reference series: drawn in neutral grey, dashed, under the others. */
  reference?: boolean;
}

export interface TrendChartProps {
  lang: Lang;
  title: string;
  subtitle?: string;
  measure?: string;
  ind: IndicatorLite;
  series: TrendSeries[];
  meta?: ChartMeta;
  height?: number;
  /** Offer the indexed view (only for 2+ series). */
  allowIndex?: boolean;
  /** Offer a trailing moving average of this many periods (single series). */
  movingAverage?: number;
  /** Start the y-axis at zero (default true unless indexed). */
  zero?: boolean;
  notes?: string;
  notesLang?: Lang;
  file?: string;
}

const M = { top: 12, right: 16, bottom: 30, left: 52 };

export default function TrendChart({ lang, title, subtitle, measure, ind, series, meta, height = 320, allowIndex = false, movingAverage: maN, zero = true, notes, notesLang, file }: TrendChartProps) {
  const { t } = getI18n(lang);
  const [ref, width] = useWidth<HTMLDivElement>();
  const [mode, setMode] = useState<'values' | 'indexed'>('values');
  const [showMa, setShowMa] = useState(false);
  const [hover, setHover] = useState<number | null>(null);

  const periods = useMemo(() => [...new Set(series.flatMap(s => s.points.map(p => p.p)))].sort((a, b) => periodStart(a) - periodStart(b)), [series]);
  const colored = useMemo(() => {
    let slot = 0;
    return series.map(s => ({ ...s, color: s.color ?? (s.reference ? NATIONAL : seriesColor(slot++)) }));
  }, [series]);
  const byPeriod = useMemo(() => colored.map(s => new Map(s.points.map(p => [p.p, p]))), [colored]);

  const indexBase = useMemo(() => {
    if (mode !== 'indexed') return null;
    const common = periods.find(p => byPeriod.every(m => isNum(m.get(p)?.v)));
    return common ?? null;
  }, [mode, periods, byPeriod]);

  const value = (si: number, p: string): number | null => {
    const v = byPeriod[si]!.get(p)?.v;
    if (!isNum(v)) return null;
    if (indexBase) {
      const b = byPeriod[si]!.get(indexBase)!.v!;
      return b ? (v / b) * 100 : null;
    }
    return v;
  };

  const ma = useMemo(() => {
    if (!maN || !showMa || colored.length !== 1) return null;
    return movingAverage(periods.map(p => value(0, p)), maN);
  }, [maN, showMa, periods, colored, indexBase]);

  const geo = useMemo(() => {
    if (!periods.length || !colored.some(s => s.points.some(p => isNum(p.v)))) return null;
    const allVals: number[] = [];
    colored.forEach((_, si) =>
      periods.forEach(p => {
        const v = value(si, p);
        if (v !== null) allVals.push(v);
        const pt = byPeriod[si]!.get(p);
        if (!indexBase && pt && isNum(pt.hi)) allVals.push(pt.hi!, pt.lo!);
      })
    );
    const vmin = allVals.length ? Math.min(...allVals) : 0;
    const vmax = allVals.length ? Math.max(...allVals) : 1;
    const yTicks = niceTicks(zero && !indexBase ? Math.min(0, vmin) : vmin - (vmax - vmin) * 0.08, vmax);
    const innerW = Math.max(80, width - M.left - M.right);
    const innerH = height - M.top - M.bottom;
    const xs = periods.map(periodStart);
    const x = linear([Math.min(...xs), Math.max(...xs) === Math.min(...xs) ? Math.min(...xs) + 1 : Math.max(...xs)], [0, innerW]);
    const y = linear([yTicks[0]!, yTicks.at(-1)!], [innerH, 0]);
    const xTicks = yearTicks(x.domain[0], x.domain[1], Math.max(2, Math.floor(innerW / 80)));
    return { yTicks, innerW, innerH, xs, x, y, xTicks, dense: periods.length > 40 };
  }, [periods, colored, byPeriod, indexBase, zero, width, height]);

  // Everything that does not depend on the hovered period, drawn once per data/size change.
  const marks = useMemo(() => {
    if (!geo) return null;
    const { yTicks, innerW, innerH, x, y, xTicks, dense } = geo;
    return (
      <>
        {yTicks.map(v => (
          <g key={v} transform={`translate(0,${y(v)})`}>
            <line x1={0} x2={innerW} stroke={v === 0 ? AXIS : GRID} strokeWidth={1} />
            <text x={-8} dy="0.32em" textAnchor="end" fontSize={11} fill={INK_3} className="tabular-nums">
              {indexBase ? compactNumber(v, lang) : ind.measure === 'percent' ? `${compactNumber(v, lang)}%` : compactNumber(v, lang)}
            </text>
          </g>
        ))}
        {xTicks.map(v => (
          <text key={v} x={x(v)} y={innerH + 20} textAnchor="middle" fontSize={11} fill={INK_3} className="tabular-nums">
            {v}
          </text>
        ))}
        {/* interval bands */}
        {!indexBase &&
          colored.map((s, si) => {
            const pts = periods.map(p => byPeriod[si]!.get(p)).filter((p): p is Point => !!p && isNum(p.lo) && isNum(p.hi));
            if (pts.length < 2) return null;
            const d = `M${pts.map(p => `${x(periodStart(p.p)).toFixed(1)},${y(p.hi!).toFixed(1)}`).join('L')}L${[...pts].reverse().map(p => `${x(periodStart(p.p)).toFixed(1)},${y(p.lo!).toFixed(1)}`).join('L')}Z`;
            return <path key={`ci-${s.id}`} className="hw-area" d={d} style={lineStyle(d)} fill={s.color} opacity={0.16} />;
          })}
        {/* single-period intervals as whiskers */}
        {!indexBase &&
          colored.map((s, si) =>
            periods.map(p => {
              const pt = byPeriod[si]!.get(p);
              if (!pt || !isNum(pt.lo) || !isNum(pt.hi)) return null;
              const n = s.points.filter(q => isNum(q.lo)).length;
              if (n > 1) return null;
              const cx = x(periodStart(p));
              return <rect key={`w-${s.id}-${p}`} className="hw-fade" x={cx - 1} y={y(pt.hi!)} width={2} height={Math.max(0, y(pt.lo!) - y(pt.hi!))} fill={s.color} />;
            })
          )}
        {/* lines: reference first */}
        {[...colored.map((s, si) => ({ s, si }))]
          .sort((a, b) => Number(!!b.s.reference) - Number(!!a.s.reference))
          .map(({ s, si }) => {
            const d = linePath(periods.map(p => (value(si, p) === null ? null : { x: x(periodStart(p)), y: y(value(si, p)!) })));
            return (
              <path
                key={s.id}
                className={s.reference ? 'hw-line' : 'hw-line hw-draw'}
                pathLength={s.reference ? undefined : 1}
                d={d}
                style={lineStyle(d)}
                fill="none"
                stroke={s.color}
                strokeWidth={2}
                strokeDasharray={s.reference ? '5 4' : undefined}
                strokeLinejoin="round"
              />
            );
          })}
        {ma && (() => {
          const d = linePath(periods.map((p, i) => (ma[i] === null ? null : { x: x(periodStart(p)), y: y(ma[i]!) })));
          return <path className="hw-line" d={d} style={lineStyle(d)} fill="none" stroke={INK_3} strokeWidth={2} strokeDasharray="6 4" />;
        })()}
        {/* markers: square; hollow for preliminary values and projections */}
        {colored.map((s, si) =>
          periods.map((p, pi) => {
            const v = value(si, p);
            if (v === null) return null;
            const isolated = value(si, periods[pi - 1] ?? '') === null && value(si, periods[pi + 1] ?? '') === null;
            if (dense && !isolated) return null;
            const pre = byPeriod[si]!.get(p)?.f?.includes('preliminary') || byPeriod[si]!.get(p)?.f?.includes('projection');
            return <rect key={`${s.id}-${p}`} className="hw-dot" x={-3.5} y={-3.5} width={7} height={7} fill={pre ? SURFACE : s.color} stroke={pre ? s.color : SURFACE} strokeWidth={pre ? 1.5 : 1} style={dot(x(periodStart(p)), y(v), 1, pi)} />;
          })
        )}
      </>
    );
  }, [geo, colored, periods, byPeriod, indexBase, ma, ind, lang]);

  if (!geo)
    return (
      <ChartFrame lang={lang} title={title} subtitle={subtitle} measure={measure} meta={meta}>
        <ChartMessage height={height}>{t('chart.empty')}</ChartMessage>
      </ChartFrame>
    );

  const { innerH, xs, x, y } = geo;

  const onMove = (clientX: number, rect: DOMRect) => {
    const px = clientX - rect.left - M.left;
    const target = x.invert(px);
    let best = 0;
    xs.forEach((v, i) => Math.abs(v - target) < Math.abs(xs[best]! - target) && (best = i));
    setHover(best);
  };

  const legend: LegendItem[] = colored.map(s => ({ id: s.id, label: s.label, color: s.color, shape: s.reference ? 'dash' : 'line' }));
  if (ma) legend.push({ id: 'ma', label: t('chart.movingAverage', { n: maN! }), color: INK_3, shape: 'dash' });
  if (colored.some(s => s.points.some(p => isNum(p.lo))) && !indexBase) legend.push({ id: 'ci', label: t('chart.interval'), color: colored[0]!.color, shape: 'band' });

  const table: TableData = {
    columns: [{ label: t('common.period') }, ...colored.map(s => ({ label: s.label, num: true }))],
    rows: periods.map(p => ({
      key: p,
      cells: [cell(p, formatPeriod(p, lang)), ...colored.map((_, si) => {
        const pt = byPeriod[si]!.get(p);
        return cell(pt?.v ?? null, pointText(pt, ind, lang));
      })],
    })),
  };

  const hp = hover !== null ? periods[hover]! : null;
  const latestLabel = (() => {
    const s = colored.find(c => !c.reference) ?? colored[0];
    const last = s?.points.filter(p => isNum(p.v)).at(-1);
    return last ? t('chart.latest', { label: s!.label, value: fmt(last.v, ind, lang), year: formatPeriod(last.p, lang) }) : '';
  })();

  const controls =
    (allowIndex && colored.length > 1) || (maN && colored.length === 1) ? (
      <>
        {allowIndex && colored.length > 1 && (
          <Segmented
            label={t('chart.view')}
            value={mode}
            onChange={setMode}
            options={[
              { value: 'values', label: t('chart.values') },
              { value: 'indexed', label: t('chart.indexed') },
            ]}
          />
        )}
        {maN && colored.length === 1 && (
          <label className="inline-flex min-h-10 cursor-pointer items-center gap-2 text-[13px] text-ink-2">
            <input type="checkbox" checked={showMa} onChange={e => setShowMa(e.target.checked)} className="size-4 accent-navy" />
            {t('chart.movingAverage', { n: maN })}
          </label>
        )}
      </>
    ) : undefined;

  return (
    <ChartFrame
      lang={lang}
      title={title}
      subtitle={subtitle}
      measure={measure}
      controls={controls}
      legend={colored.length > 1 || ma || legend.some(l => l.id === 'ci') ? <Legend items={legend} lang={lang} /> : undefined}
      table={table}
      meta={meta}
      file={file ?? ind.id}
      notes={
        <>
          {indexBase && <p className="m-0">{t('chart.indexedNote', { year: formatPeriod(indexBase, lang) })}</p>}
          {notes && <p lang={notesLang} className="m-0">{notes}</p>}
        </>
      }
    >
      <div ref={ref} className="relative" style={{ height }}>
        <svg
          width={width}
          height={height} viewBox={`0 0 ${width} ${height}`}
          role="img"
          aria-label={`${title}. ${latestLabel}`}
          tabIndex={0}
          className="hw-chart-svg block overflow-visible outline-none focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-navy"
          onPointerMove={e => onMove(e.clientX, e.currentTarget.getBoundingClientRect())}
          onPointerLeave={() => setHover(null)}
          onBlur={() => setHover(null)}
          onKeyDown={e => {
            if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
              e.preventDefault();
              setHover(h => Math.max(0, Math.min(periods.length - 1, (h ?? (e.key === 'ArrowLeft' ? periods.length : -1)) + (e.key === 'ArrowRight' ? 1 : -1))));
            } else if (e.key === 'Home') setHover(0);
            else if (e.key === 'End') setHover(periods.length - 1);
          }}
        >
          <title>{t('chart.keys')}</title>
          <g transform={`translate(${M.left},${M.top})`}>
            {marks}
            {hp && (
              <g pointerEvents="none">
                <line x1={x(periodStart(hp))} x2={x(periodStart(hp))} y1={0} y2={innerH} stroke={AXIS} strokeWidth={1} strokeDasharray="3 3" />
                {colored.map((s, si) => {
                  const v = value(si, hp);
                  if (v === null) return null;
                  const pre = byPeriod[si]!.get(hp)?.f?.includes('preliminary') || byPeriod[si]!.get(hp)?.f?.includes('projection');
                  return <rect key={s.id} x={x(periodStart(hp)) - 5} y={y(v) - 5} width={10} height={10} fill={pre ? SURFACE : s.color} stroke={pre ? s.color : SURFACE} strokeWidth={2} />;
                })}
              </g>
            )}
          </g>
        </svg>
        {hp && (
          <Tooltip x={M.left + x(periodStart(hp))} y={M.top + 4} width={width}>
            <TipTitle>{formatPeriod(hp, lang)}</TipTitle>
            {colored.map((s, si) => {
              const pt = byPeriod[si]!.get(hp);
              const v = value(si, hp);
              const text = indexBase ? (v === null ? t('chart.noValue') : compactNumber(Math.round(v * 10) / 10, lang)) : pointText(pt, ind, lang);
              const ci = !indexBase && pt && isNum(pt.lo) ? ` (${fmt(pt.lo, ind, lang)}–${fmt(pt.hi, ind, lang)})` : '';
              return <TipRow key={s.id} color={s.color} dashed={s.reference} label={s.label} value={text + ci} muted={v === null} />;
            })}
            {ma && hover !== null && ma[hover] !== null && <TipRow color={INK_3} dashed label={t('chart.movingAverage', { n: maN! })} value={fmt(ma[hover]!, ind, lang)} />}
          </Tooltip>
        )}
      </div>
    </ChartFrame>
  );
}
