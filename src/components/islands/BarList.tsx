/**
 * Ranked horizontal bars: one value per region (or cause, or group), with
 * the national figure as a dashed reference line, optional 95% interval
 * whiskers, and rows without a published figure kept in place and labelled
 * (hatched), never drawn as zero. Thin square bars anchored at the baseline,
 * values as text beside each bar.
 *
 * Motion: rows glide to their new place when re-sorted and bars ease to new
 * lengths; a highlight band follows the pointer or keyboard focus. The mark
 * layer is memoised, so hovering re-renders only the band and the tooltip.
 */
import { useId, useMemo, useState } from 'react';
import { getI18n, type Key, type Lang } from '../../i18n';
import type { ChartMeta, Flag, IndicatorLite, Status } from '../../lib/types';
import { compactNumber } from '../../lib/format';
import { isNum, niceTicks } from '../../lib/stats';
import { AXIS, GRID, INK, INK_3, NATIONAL, seriesColor } from '../../lib/viz';
import { ChartFrame, ChartMessage, barX, clip, dot, Legend, rowY, Segmented, TipRow, TipTitle, Tooltip, cell, fmt, linear, useWidth, type LegendItem, type TableData } from '../charts/core';

export interface BarRow {
  id: string;
  label: string;
  href?: string;
  v: number | null;
  s: Status;
  lo?: number;
  hi?: number;
  f?: Flag[];
  /** Note shown in the tooltip and table (e.g. "17-region boundaries"). */
  note?: string;
}

export interface BarListProps {
  lang: Lang;
  title: string;
  subtitle?: string;
  measure?: string;
  ind: IndicatorLite;
  rows: BarRow[];
  reference?: { label: string; v: number | null };
  meta?: ChartMeta;
  /** Initial order. */
  sort?: 'value' | 'name' | 'given';
  allowSort?: boolean;
  color?: string;
  highlight?: string;
  notes?: string;
  file?: string;
}

const ROW = 30;
const BAR = 16;
const TOP = 22;

export default function BarList({ lang, title, subtitle, measure, ind, rows, reference, meta, sort = 'value', allowSort = true, color = seriesColor(0), highlight, notes, file }: BarListProps) {
  const { t } = getI18n(lang);
  const [ref, width] = useWidth<HTMLDivElement>();
  const [order, setOrder] = useState<'value' | 'name' | 'given'>(sort);
  const [hover, setHover] = useState<string | null>(null);
  const hatchId = `hw-hatch-${useId().replace(/[^a-zA-Z0-9]/g, '')}`;

  const sorted = useMemo(() => {
    const r = [...rows];
    if (order === 'name') r.sort((a, b) => a.label.localeCompare(b.label));
    else if (order === 'value') r.sort((a, b) => (isNum(b.v) ? b.v : -Infinity) - (isNum(a.v) ? a.v : -Infinity));
    return r;
  }, [rows, order]);

  const hasCi = rows.some(r => isNum(r.lo));
  const geo = useMemo(() => {
    const vals = rows.flatMap(r => [r.v, r.hi]).filter(isNum);
    if (reference && isNum(reference.v)) vals.push(reference.v);
    if (!vals.length) return null;
    const labelW = Math.min(240, Math.max(110, width * 0.34));
    const valueW = 74;
    const innerW = Math.max(60, width - labelW - valueW - 8);
    const ticks = niceTicks(Math.min(0, ...vals), Math.max(...vals), Math.min(4, Math.max(1, Math.floor(innerW / 64))));
    const x = linear([ticks[0]!, ticks.at(-1)!], [0, innerW]);
    return { labelW, innerW, ticks, x, height: TOP + rows.length * ROW + 4 };
  }, [rows, reference, width]);

  // Row positions by id, so rows keep their identity (and glide) when re-sorted.
  const rank = useMemo(() => new Map(sorted.map((r, i) => [r.id, i])), [sorted]);

  const marks = useMemo(() => {
    if (!geo) return null;
    const { labelW, innerW, ticks, x, height } = geo;
    const x0 = x(0);
    return (
      <>
        <g transform={`translate(${labelW},0)`}>
          {ticks.map(v => (
            <g key={v} transform={`translate(${x(v)},0)`}>
              <line y1={TOP - 6} y2={height} stroke={v === 0 ? AXIS : GRID} />
              <text y={TOP - 10} textAnchor="middle" fontSize={11} fill={INK_3} className="tabular-nums">
                {ind.measure === 'percent' ? `${compactNumber(v, lang)}%` : compactNumber(v, lang)}
              </text>
            </g>
          ))}
        </g>
        {rows.map(r => {
          const i = rank.get(r.id) ?? 0;
          const by = (ROW - BAR) / 2;
          const emphasis = highlight === r.id;
          const label = (
            <text x={labelW - 10} y={ROW / 2} dy="0.32em" textAnchor="end" fontSize={13} fill={emphasis ? INK : 'var(--hw-ink-2)'} fontWeight={emphasis ? 600 : 400}>
              {clip(r.label, labelW - 14)}
            </text>
          );
          return (
            <g key={r.id} className="hw-row" style={rowY(TOP + i * ROW)} onPointerEnter={() => setHover(r.id)}>
              <rect x={0} y={0} width={width} height={ROW} fill="transparent" />
              {r.href ? (
                <a href={r.href} aria-label={`${r.label}: ${isNum(r.v) ? fmt(r.v, ind, lang) : t(`status.${r.s}` as Key)}`} onFocus={() => setHover(r.id)} onBlur={() => setHover(null)}>
                  {label}
                </a>
              ) : (
                label
              )}
              <g transform={`translate(${labelW},0)`}>
                {isNum(r.v) ? (
                  <>
                    <rect className="hw-bar-x" x={0} y={by} width={1} height={BAR} fill={color} opacity={highlight && !emphasis ? 0.45 : 1} style={barX(x0, x(r.v) - x0, i)} />
                    {isNum(r.lo) && isNum(r.hi) && (
                      <g fill={INK}>
                        <rect className="hw-bar-x" x={0} y={by + BAR / 2 - 0.75} width={1} height={1.5} style={barX(x(r.lo!), x(r.hi!) - x(r.lo!), i)} />
                        <rect className="hw-dot" x={-0.75} y={-(BAR - 6) / 2} width={1.5} height={BAR - 6} style={dot(x(r.lo!), by + BAR / 2, 1, i)} />
                        <rect className="hw-dot" x={-0.75} y={-(BAR - 6) / 2} width={1.5} height={BAR - 6} style={dot(x(r.hi!), by + BAR / 2, 1, i)} />
                      </g>
                    )}
                    <text x={innerW + 8} y={ROW / 2} dy="0.32em" fontSize={13} fill={INK} fontWeight={600} className="tabular-nums">
                      {fmt(r.v, ind, lang)}
                      {r.f?.includes('small_numbers') ? '*' : ''}
                    </text>
                  </>
                ) : (
                  <>
                    <rect className="hw-fade" x={0} y={by} width={Math.min(innerW, 64)} height={BAR} fill={`url(#${hatchId})`} />
                    <text x={Math.min(innerW, 64) + 8} y={ROW / 2} dy="0.32em" fontSize={12} fill={INK_3}>
                      {t(`status.short.${r.s}` as Key) || t('chart.noValue')}
                    </text>
                  </>
                )}
              </g>
            </g>
          );
        })}
        {reference && isNum(reference.v) && (
          <g className="hw-move" style={dot(labelW + x(reference.v), 0)} pointerEvents="none">
            <line y1={TOP - 4} y2={height} stroke={NATIONAL} strokeWidth={2} strokeDasharray="5 4" />
          </g>
        )}
      </>
    );
  }, [geo, rows, rank, highlight, color, reference, hatchId, ind, lang, width]);

  if (!geo)
    return (
      <ChartFrame lang={lang} title={title} subtitle={subtitle} measure={measure} meta={meta}>
        <ChartMessage>{t('chart.empty')}</ChartMessage>
      </ChartFrame>
    );

  const { labelW, x, height } = geo;
  const hovered = sorted.find(r => r.id === hover);
  const hoveredIndex = hovered ? rank.get(hovered.id)! : -1;

  const table: TableData = {
    columns: [{ label: t('common.region') }, { label: `${ind.short} (${ind.unit})`, num: true }, ...(hasCi ? [{ label: t('chart.interval'), num: true }] : []), { label: t('common.status') }],
    rows: sorted.map(r => ({
      key: r.id,
      cells: [
        cell(r.label),
        cell(r.v, isNum(r.v) ? fmt(r.v, ind, lang) : '—'),
        ...(hasCi ? [cell(isNum(r.lo) ? `${r.lo}–${r.hi}` : null, isNum(r.lo) ? `${fmt(r.lo, ind, lang)}–${fmt(r.hi, ind, lang)}` : '—')] : []),
        cell(r.s, [t(`status.${r.s}` as Key), ...(r.f ?? []).filter(f => f === 'small_numbers' || f === 'preliminary').map(f => t(`flag.${f}` as Key)), r.note ?? ''].filter(Boolean).join('; ')),
      ],
    })),
  };
  if (reference) table.rows.unshift({ key: '_ref', cells: [cell(reference.label), cell(reference.v, fmt(reference.v, ind, lang)), ...(hasCi ? [cell(null)] : []), cell('')] });

  const legend: LegendItem[] = [];
  if (reference && isNum(reference.v)) legend.push({ id: 'ref', label: reference.label, color: NATIONAL, shape: 'dash' });
  if (rows.some(r => !isNum(r.v))) legend.push({ id: 'na', label: t('chart.noValue'), color: '', shape: 'hatch' });

  return (
    <ChartFrame
      lang={lang}
      title={title}
      subtitle={subtitle}
      measure={measure}
      meta={meta}
      table={table}
      file={file ?? ind.id}
      legend={legend.length ? <Legend items={legend} lang={lang} /> : undefined}
      controls={
        allowSort ? (
          <Segmented
            label={t('chart.sortBy')}
            value={order}
            onChange={setOrder}
            options={[
              { value: 'value', label: t('chart.sortValue') },
              { value: 'name', label: t('chart.sortName') },
            ]}
          />
        ) : undefined
      }
      notes={
        <>
          {hasCi && <p className="m-0">{t('chart.interval.note')}</p>}
          {notes && <p className="m-0">{notes}</p>}
        </>
      }
    >
      <div ref={ref} className="relative">
        <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} className="hw-chart-svg block overflow-visible" role="group" aria-label={title} onPointerLeave={() => setHover(null)}>
          <defs>
            <pattern id={hatchId} width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
              <line x1="0" y1="0" x2="0" y2="6" stroke="var(--hw-rule-strong)" strokeWidth="2" />
            </pattern>
          </defs>
          {/* The highlight band: one rect that glides to the hovered row. */}
          <rect className="hw-row" x={0} y={0} width={width} height={ROW} fill="var(--hw-navy-tint)" opacity={hovered ? 0.7 : 0} style={rowY(TOP + Math.max(0, hoveredIndex) * ROW)} pointerEvents="none" />
          {marks}
        </svg>
        {hovered && (
          <Tooltip x={labelW + (isNum(hovered.v) ? x(hovered.v) : 40)} y={TOP + hoveredIndex * ROW - 8} width={width}>
            <TipTitle>{hovered.label}</TipTitle>
            <TipRow color={color} label={ind.short} value={isNum(hovered.v) ? fmt(hovered.v, ind, lang) : t(`status.${hovered.s}` as Key)} muted={!isNum(hovered.v)} />
            {isNum(hovered.lo) && <TipRow label={t('chart.interval')} value={`${fmt(hovered.lo, ind, lang)}–${fmt(hovered.hi, ind, lang)}`} muted />}
            {reference && isNum(reference.v) && <TipRow color={NATIONAL} dashed label={reference.label} value={fmt(reference.v, ind, lang)} muted />}
            {hovered.f?.includes('small_numbers') && <p className="m-0 mt-1 text-[12px] text-ink-3">* {t('flag.small_numbers')}</p>}
            {hovered.note && <p className="m-0 mt-1 text-[12px] text-ink-3">{hovered.note}</p>}
          </Tooltip>
        )}
      </div>
    </ChartFrame>
  );
}
