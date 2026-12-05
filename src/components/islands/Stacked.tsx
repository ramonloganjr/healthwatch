/**
 * Parts of a whole, two forms sharing one legend and colour order:
 * - `bars`: one horizontal stacked bar per row (hospitals by ownership in
 *   each region), as counts or as shares of the row total, with a 2px
 *   surface gap between segments;
 * - `area`: stacked areas over time (registered deaths by sex), counts only,
 *   with a crosshair readout and the total.
 * Missing parts are shown as missing (table and readout), not as zero.
 *
 * Motion: each stack grows from the baseline as one bar, and switching
 * between counts and shares eases every segment to its new extent.
 */
import { useState } from 'react';
import { getI18n, type Lang } from '../../i18n';
import type { ChartMeta, IndicatorLite } from '../../lib/types';
import { compactNumber, formatNumber, formatPeriod, formatValue } from '../../lib/format';
import { isNum, niceTicks, periodStart } from '../../lib/stats';
import { AXIS, GRID, INK, INK_3, SURFACE, seriesColor } from '../../lib/viz';
import { ChartFrame, Legend, Segmented, TipRow, TipTitle, Tooltip, barX, cell, fmt, lineStyle, linear, rowY, stagger, useWidth, yearTicks, type TableData } from '../charts/core';

export interface StackedProps {
  lang: Lang;
  title: string;
  subtitle?: string;
  measure?: string;
  ind: IndicatorLite;
  kind: 'bars' | 'area';
  parts: { id: string; label: string }[];
  /** For bars: one row per category; for area: one row per period (id = period). */
  rows: { id: string; label: string; href?: string; values: (number | null)[]; note?: string }[];
  meta?: ChartMeta;
  notes?: string;
  rowHeader: string;
  /** Short totals beside the bars (₱15.5B); the table and tooltip keep the exact value. */
  compactTotals?: boolean;
}

export default function Stacked({ lang, title, subtitle, measure, ind, kind, parts, rows, meta, notes, rowHeader, compactTotals = false }: StackedProps) {
  const { t } = getI18n(lang);
  const [ref, width] = useWidth<HTMLDivElement>();
  const [mode, setMode] = useState<'count' | 'share'>('count');
  const [hover, setHover] = useState<number | null>(null);
  const colors = parts.map((_, i) => seriesColor(i));
  const total = (r: StackedProps['rows'][number]) => r.values.reduce<number>((s, v) => s + (isNum(v) ? v : 0), 0);
  const complete = (r: StackedProps['rows'][number]) => r.values.every(isNum);

  const table: TableData = {
    columns: [{ label: rowHeader }, ...parts.map(p => ({ label: p.label, num: true })), { label: t('chart.total'), num: true }],
    rows: rows.map(r => ({
      key: r.id,
      cells: [cell(r.label), ...r.values.map(v => cell(v, isNum(v) ? fmt(v, ind, lang) : '—')), cell(complete(r) ? total(r) : null, complete(r) ? fmt(total(r), ind, lang) : '—')],
    })),
  };
  const legend = <Legend lang={lang} items={parts.map((p, i) => ({ id: p.id, label: p.label, color: colors[i]!, shape: 'square' }))} />;

  let body: React.ReactNode;
  let tip: React.ReactNode = null;

  if (kind === 'bars') {
    const sorted = rows;
    const labelW = Math.min(190, Math.max(100, width * 0.28));
    const valueW = 64;
    const iw = Math.max(60, width - labelW - valueW);
    const max = Math.max(1, ...rows.map(total));
    const ticks = mode === 'share' ? (iw < 200 ? [0, 50, 100] : [0, 25, 50, 75, 100]) : niceTicks(0, max, Math.min(4, Math.max(1, Math.floor(iw / 64))));
    const x = linear([0, ticks.at(-1)!], [0, iw]);
    const ROW = 30;
    const BAR = 16;
    const top = 22;
    const height = top + sorted.length * ROW + 4;
    body = (
      <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} className="block hw-chart-svg" role={sorted.some(r => r.href) ? 'group' : 'img'} aria-label={title} onPointerLeave={() => setHover(null)}>
        <g transform={`translate(${labelW},0)`}>
          {ticks.map(v => (
            <g key={v} transform={`translate(${x(v)},0)`}>
              <line y1={top - 6} y2={height} stroke={v === 0 ? AXIS : GRID} />
              <text y={top - 10} textAnchor="middle" fontSize={11} fill={INK_3}>
                {mode === 'share' ? `${v}%` : compactNumber(v, lang)}
              </text>
            </g>
          ))}
        </g>
        <rect className="hw-row" x={0} y={0} width={width} height={ROW} fill="var(--hw-navy-tint)" opacity={hover === null ? 0 : 0.7} style={rowY(top + (hover ?? 0) * ROW)} pointerEvents="none" />
        {sorted.map((r, i) => {
          const tot = total(r);
          let acc = 0;
          const yy = top + i * ROW;
          return (
            <g key={r.id} onPointerEnter={() => setHover(i)}>
              <rect x={0} y={yy} width={width} height={ROW} fill="transparent" />
              <text x={labelW - 10} y={yy + ROW / 2} dy="0.32em" textAnchor="end" fontSize={13} fill="var(--hw-ink-2)">
                {r.href ? <a href={r.href}>{r.label}</a> : r.label}
              </text>
              <g transform={`translate(${labelW},0)`}>
                {r.values.map((v, j) => {
                  if (!isNum(v) || v <= 0) return null;
                  const val = mode === 'share' ? (tot ? (v / tot) * 100 : 0) : v;
                  const x0 = x(acc);
                  acc += val;
                  // A 2px surface gap between segments.
                  const w = Math.max(0, x(acc) - x0 - (j < r.values.length - 1 ? 2 : 0));
                  return <rect key={j} className="hw-bar-x" x={0} y={yy + (ROW - BAR) / 2} width={1} height={BAR} fill={colors[j]} style={barX(x0, w, i, x(0))} />;
                })}
                <text x={iw + 8} y={yy + ROW / 2} dy="0.32em" fontSize={13} fontWeight={600} fill={INK} className="tabular-nums">
                  {complete(r) ? (mode === 'share' ? '100%' : compactTotals ? formatValue(tot, ind, lang, { compact: true }) : fmt(tot, ind, lang)) : '—'}
                </text>
              </g>
            </g>
          );
        })}
      </svg>
    );
    if (hover !== null) {
      const r = sorted[hover]!;
      const tot = total(r);
      tip = (
        <Tooltip x={labelW + x(mode === 'share' ? 50 : tot / 2)} y={top + hover * ROW - 10} width={width}>
          <TipTitle>{r.label}</TipTitle>
          {parts.map((p, j) => (
            <TipRow key={p.id} color={colors[j]} label={p.label} value={isNum(r.values[j]) ? `${fmt(r.values[j], ind, lang)} (${formatNumber(tot ? (r.values[j]! / tot) * 100 : 0, 0, lang)}%)` : t('chart.noValue')} muted={!isNum(r.values[j])} />
          ))}
          {r.note && <p className="m-0 mt-1 text-[12px] text-ink-3">{r.note}</p>}
        </Tooltip>
      );
    }
  } else {
    const height = 300;
    const M = { l: 56, r: 14, t: 12, b: 28 };
    const iw = width - M.l - M.r;
    const ih = height - M.t - M.b;
    const xs = rows.map(r => periodStart(r.id));
    const x = linear([Math.min(...xs), Math.max(...xs)], [0, iw]);
    const ticks = niceTicks(0, Math.max(1, ...rows.map(total)), 4);
    const y = linear([0, ticks.at(-1)!], [ih, 0]);
    const layers = parts.map((_, j) => {
      const top: number[] = [];
      const bot: number[] = [];
      rows.forEach(r => {
        const below = r.values.slice(0, j).reduce<number>((s, v) => s + (isNum(v) ? v : 0), 0);
        bot.push(below);
        top.push(below + (isNum(r.values[j]) ? r.values[j]! : 0));
      });
      return { top, bot };
    });
    body = (
      <svg
        width={width}
        height={height} viewBox={`0 0 ${width} ${height}`}
        className="block hw-chart-svg"
        role="img"
        aria-label={title}
        onPointerMove={e => {
          const rect = e.currentTarget.getBoundingClientRect();
          const tx = x.invert(e.clientX - rect.left - M.l);
          let best = 0;
          xs.forEach((v, i) => Math.abs(v - tx) < Math.abs(xs[best]! - tx) && (best = i));
          setHover(best);
        }}
        onPointerLeave={() => setHover(null)}
      >
        <g transform={`translate(${M.l},${M.t})`}>
          {ticks.map(v => (
            <g key={v} transform={`translate(0,${y(v)})`}>
              <line x2={iw} stroke={v === 0 ? AXIS : GRID} />
              <text x={-8} dy="0.32em" textAnchor="end" fontSize={11} fill={INK_3}>
                {compactNumber(v, lang)}
              </text>
            </g>
          ))}
          {yearTicks(x.domain[0], x.domain[1], Math.floor(iw / 80)).map(v => (
            <text key={v} x={x(v)} y={ih + 20} textAnchor="middle" fontSize={11} fill={INK_3}>
              {v}
            </text>
          ))}
          {layers.map((l, j) => {
            const d = `M${xs.map((v, i) => `${x(v).toFixed(1)},${y(l.top[i]!).toFixed(1)}`).join('L')}L${[...xs].map((v, i) => [v, i] as const).reverse().map(([v, i]) => `${x(v).toFixed(1)},${y(l.bot[i]!).toFixed(1)}`).join('L')}Z`;
            return <path key={parts[j]!.id} className="hw-area" d={d} style={{ ...lineStyle(d), ...stagger(j * 4) }} fill={colors[j]} fillOpacity={0.85} stroke={SURFACE} strokeWidth={1.5} strokeLinejoin="round" />;
          })}
          {hover !== null && <line x1={x(xs[hover]!)} x2={x(xs[hover]!)} y1={0} y2={ih} stroke={AXIS} strokeDasharray="3 3" />}
        </g>
      </svg>
    );
    if (hover !== null) {
      const r = rows[hover]!;
      tip = (
        <Tooltip x={M.l + x(xs[hover]!)} y={M.t} width={width}>
          <TipTitle>{formatPeriod(r.id, lang)}</TipTitle>
          {[...parts].map((p, j) => ({ p, j })).reverse().map(({ p, j }) => (
            <TipRow key={p.id} color={colors[j]} label={p.label} value={isNum(r.values[j]) ? fmt(r.values[j], ind, lang) : t('chart.noValue')} muted={!isNum(r.values[j])} />
          ))}
          <TipRow label={t('chart.total')} value={complete(r) ? fmt(total(r), ind, lang) : '—'} />
        </Tooltip>
      );
    }
  }

  return (
    <ChartFrame
      lang={lang}
      title={title}
      subtitle={subtitle}
      measure={measure}
      meta={meta}
      table={table}
      legend={legend}
      notes={notes}
      file={`${ind.id}-stacked`}
      controls={
        kind === 'bars' ? (
          <Segmented
            label={t('chart.view')}
            value={mode}
            onChange={setMode}
            options={[
              { value: 'count', label: t('chart.values') },
              { value: 'share', label: t('chart.share') },
            ]}
          />
        ) : undefined
      }
    >
      <div ref={ref} className="relative">
        {body}
        {tip}
      </div>
    </ChartFrame>
  );
}
