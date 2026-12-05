/**
 * Matrix heatmap: rows (regions or causes) × columns (years or regions),
 * one sequential hue in five quantile classes over the whole matrix, so
 * every cell is comparable with every other. Empty cells are hatched,
 * never coloured as zero. Values are printed in cells wide enough to hold
 * them; every value is in the table. Cells fade in once; one outline
 * follows the hovered cell, so hovering does not redraw the grid.
 */
import { useId, useMemo, useState } from 'react';
import { getI18n, type Lang } from '../../i18n';
import type { ChartMeta, IndicatorLite } from '../../lib/types';
import { classOf, isNum, quantileBreaks } from '../../lib/stats';
import { INK, INK_3, NODATA, SEQUENTIAL, SEQUENTIAL_INK } from '../../lib/viz';
import { ChartFrame, clip, dot, stagger, TipRow, TipTitle, Tooltip, cell, fmt, useWidth, type TableData } from '../charts/core';

export interface HeatmapProps {
  lang: Lang;
  title: string;
  subtitle?: string;
  measure?: string;
  ind: IndicatorLite;
  rows: { id: string; label: string; href?: string }[];
  cols: { id: string; label: string }[];
  /** values[row][col] */
  values: (number | null)[][];
  meta?: ChartMeta;
  notes?: string;
  rowHeader: string;
}

export default function Heatmap({ lang, title, subtitle, measure, ind, rows, cols, values, meta, notes, rowHeader }: HeatmapProps) {
  const { t } = getI18n(lang);
  const [ref, width] = useWidth<HTMLDivElement>();
  const [hover, setHover] = useState<[number, number] | null>(null);
  const hatchId = `hw-h-${useId().replace(/[^a-zA-Z0-9]/g, '')}`;
  const flat = values.flat().filter(isNum);
  const breaks = useMemo(() => quantileBreaks(flat, 5), [flat.join(',')]);
  const idx = (v: number) => Math.round((classOf(v, breaks) * 4) / Math.max(1, breaks.length));
  const labelW = Math.min(190, Math.max(100, width * 0.26));
  const cw = Math.max(18, (width - labelW) / cols.length);
  const ch = 26;
  const top = 34;
  const height = top + rows.length * ch + 4;
  const showText = cw >= 46;

  const grid = useMemo(
    () =>
      rows.map((r, i) =>
        cols.map((c, j) => {
          const v = values[i]![j];
          const k = isNum(v) ? idx(v) : -1;
          return (
            <g key={`${r.id}:${c.id}`} onPointerEnter={() => setHover([i, j])}>
              <rect className="hw-fill" style={stagger(i + j)} x={labelW + j * cw + 1} y={top + i * ch + 1} width={cw - 2} height={ch - 2} fill={k >= 0 ? SEQUENTIAL[k] : `url(#${hatchId})`} />
              {showText && isNum(v) && (
                <text x={labelW + j * cw + cw / 2} y={top + i * ch + ch / 2} dy="0.32em" textAnchor="middle" fontSize={11} fill={SEQUENTIAL_INK[k]} className="tabular-nums" pointerEvents="none">
                  {fmt(v, ind, lang)}
                </text>
              )}
            </g>
          );
        })
      ),
    [rows, cols, values, breaks, labelW, cw, showText, hatchId, ind, lang]
  );

  const table: TableData = {
    columns: [{ label: rowHeader }, ...cols.map(c => ({ label: c.label, num: true }))],
    rows: rows.map((r, i) => ({ key: r.id, cells: [cell(r.label), ...cols.map((_, j) => cell(values[i]![j] ?? null, fmt(values[i]![j], ind, lang)))] })),
  };

  return (
    <ChartFrame
      lang={lang}
      title={title}
      subtitle={subtitle}
      measure={measure}
      meta={meta}
      table={table}
      file={`${ind.id}-matrix`}
      notes={
        <>
          <p className="m-0">{t('chart.classesCells')}</p>
          {notes && <p className="m-0">{notes}</p>}
        </>
      }
      legend={
        <ul className="m-0 mb-3 flex list-none flex-wrap gap-x-3 gap-y-1 p-0 text-[12px] text-ink-2" aria-label={t('chart.legend')}>
          {flat.length > 0 &&
            Array.from({ length: breaks.length + 1 }, (_, i) => (
              <li key={i} className="inline-flex items-center gap-1.5">
                <span className="inline-block h-3 w-5" style={{ background: SEQUENTIAL[Math.round((i * 4) / Math.max(1, breaks.length))] }} aria-hidden="true" />
                <span className="tabular-nums">
                  {fmt(i === 0 ? Math.min(...flat) : breaks[i - 1]!, ind, lang)}–{fmt(i < breaks.length ? breaks[i]! : Math.max(...flat), ind, lang)}
                </span>
              </li>
            ))}
          <li className="inline-flex items-center gap-1.5">
            <span className="no-data-swatch inline-block h-3 w-5 border border-rule-strong" aria-hidden="true" />
            {t('chart.noValue')}
          </li>
        </ul>
      }
    >
      <div ref={ref} className="relative overflow-x-auto">
        <svg width={Math.max(width, labelW + cols.length * 18)} height={height} className="block" role="img" aria-label={title} onPointerLeave={() => setHover(null)}>
          <defs>
            <pattern id={hatchId} width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
              <rect width="6" height="6" fill={NODATA} />
              <line x1="0" y1="0" x2="0" y2="6" stroke="var(--hw-rule-strong)" strokeWidth="1.5" />
            </pattern>
          </defs>
          {cols.map((c, j) => (
            <text key={c.id} x={labelW + j * cw + cw / 2} y={top - 10} textAnchor={cw < 30 ? 'start' : 'middle'} fontSize={11} fill={INK_3} transform={cw < 30 ? `rotate(-45 ${labelW + j * cw + cw / 2} ${top - 10})` : undefined}>
              {c.label}
            </text>
          ))}
          {grid}
          {rows.map((r, i) => (
            <text key={r.id} x={labelW - 8} y={top + i * ch + ch / 2} dy="0.32em" textAnchor="end" fontSize={12} fill={hover?.[0] === i ? INK : 'var(--hw-ink-2)'} fontWeight={hover?.[0] === i ? 600 : 400}>
              {clip(r.label, labelW - 12, 12)}
            </text>
          ))}
          <rect className="hw-move" x={labelW + 0.5} y={top + 0.5} width={cw - 1} height={ch - 1} fill="none" stroke={INK} strokeWidth={2} opacity={hover ? 1 : 0} style={dot((hover?.[1] ?? 0) * cw, (hover?.[0] ?? 0) * ch)} pointerEvents="none" />
        </svg>
        {hover && (
          <Tooltip x={labelW + hover[1] * cw + cw / 2} y={top + hover[0] * ch - 6} width={width}>
            <TipTitle>{rows[hover[0]]!.label}</TipTitle>
            <TipRow label={cols[hover[1]]!.label} value={isNum(values[hover[0]]![hover[1]]) ? fmt(values[hover[0]]![hover[1]], ind, lang) : t('chart.noValue')} muted={!isNum(values[hover[0]]![hover[1]])} />
          </Tooltip>
        )}
      </div>
    </ChartFrame>
  );
}
