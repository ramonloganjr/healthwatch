/**
 * Three versions of one budget side by side: for each row (a region or a
 * kind of facility), one thin bar per version (NEP, House bill, Senate
 * committee report) on a shared scale from zero, in fixed categorical order.
 * The versions are compared, never stacked or added. Sorting moves rows; the
 * value column follows the version being sorted.
 */
import { useMemo, useState } from 'react';
import { getI18n, type Lang } from '../../i18n';
import type { ChartMeta } from '../../lib/types';
import { compactNumber } from '../../lib/format';
import { niceTicks } from '../../lib/stats';
import { AXIS, GRID, INK, INK_3, seriesColor } from '../../lib/viz';
import { ChartFrame, Legend, Segmented, TipRow, TipTitle, Tooltip, barX, cell, clip, linear, rowY, useWidth, type TableData } from '../charts/core';

export interface FundingVersionsProps {
  lang: Lang;
  title: string;
  subtitle?: string;
  rowHeader: string;
  versions: [string, string, string];
  rows: { id: string; label: string; href?: string; values: [number, number, number]; rows: number }[];
  meta?: ChartMeta;
  notes?: string;
  file?: string;
}

const BAR = 7;
const GAP = 2;
const ROW = 3 * BAR + 2 * GAP + 14;
const TOP = 22;
const COLORS = [0, 1, 2].map(seriesColor);

const peso = (v: number) => `₱${v.toLocaleString('en-US')}`;
const short = (v: number, lang: Lang, signed = false) => `${v < 0 ? '−' : signed && v > 0 ? '+' : ''}₱${compactNumber(Math.abs(v), lang)}`;
type Order = 'v0' | 'v1' | 'v2' | 'change' | 'name';

export default function FundingVersions({ lang, title, subtitle, rowHeader, versions, rows, meta, notes, file }: FundingVersionsProps) {
  const { t } = getI18n(lang);
  const [ref, width] = useWidth<HTMLDivElement>();
  const [order, setOrder] = useState<Order>('v2');
  const [hover, setHover] = useState<string | null>(null);

  const sorted = useMemo(() => {
    const r = [...rows];
    if (order === 'name') r.sort((a, b) => a.label.localeCompare(b.label, 'en', { numeric: true }));
    else if (order === 'change') r.sort((a, b) => b.values[2] - b.values[1] - (a.values[2] - a.values[1]));
    else {
      const k = Number(order.slice(1));
      r.sort((a, b) => b.values[k]! - a.values[k]!);
    }
    return r;
  }, [rows, order]);
  const rank = useMemo(() => new Map(sorted.map((r, i) => [r.id, i])), [sorted]);
  const shown = order === 'v0' ? 0 : order === 'v1' ? 1 : 2;

  const labelW = Math.min(220, Math.max(110, width * 0.32));
  const valueW = 76;
  const innerW = Math.max(60, width - labelW - valueW - 8);
  const max = Math.max(1, ...rows.flatMap(r => r.values));
  const ticks = niceTicks(0, max, Math.min(4, Math.max(1, Math.floor(innerW / 72))));
  const x = linear([0, ticks.at(-1)!], [0, innerW]);
  const height = TOP + rows.length * ROW + 4;
  const hovered = sorted.find(r => r.id === hover);

  const table: TableData = {
    columns: [{ label: rowHeader }, ...versions.map(v => ({ label: v, num: true })), { label: t('funding.changeVsHouse'), num: true }, { label: t('funding.rowsCount'), num: true }],
    rows: sorted.map(r => ({
      key: r.id,
      cells: [cell(r.label), ...r.values.map(v => cell(v, peso(v))), cell(r.values[2] - r.values[1], `${r.values[2] - r.values[1] > 0 ? '+' : r.values[2] - r.values[1] < 0 ? '−' : ''}${peso(Math.abs(r.values[2] - r.values[1]))}`), cell(r.rows, String(r.rows))],
    })),
  };

  return (
    <ChartFrame
      lang={lang}
      title={title}
      subtitle={subtitle}
      measure={t('funding.measure')}
      meta={meta}
      table={table}
      file={file}
      legend={<Legend lang={lang} items={versions.map((v, i) => ({ id: String(i), label: v, color: COLORS[i]! }))} />}
      controls={
        <Segmented
          label={t('chart.sortBy')}
          value={order}
          onChange={setOrder}
          options={[
            { value: 'v2', label: t('funding.seg.senate') },
            { value: 'v1', label: t('funding.seg.house') },
            { value: 'v0', label: t('funding.seg.nep') },
            { value: 'change', label: t('funding.seg.change') },
            { value: 'name', label: t('chart.sortName') },
          ]}
        />
      }
      notes={notes ? <p className="m-0">{notes}</p> : undefined}
    >
      <div ref={ref} className="relative">
        <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} className="hw-chart-svg block overflow-visible" role="group" aria-label={title} onPointerLeave={() => setHover(null)}>
          <rect className="hw-row" x={0} y={0} width={width} height={ROW} fill="var(--hw-navy-tint)" opacity={hovered ? 0.7 : 0} style={rowY(TOP + Math.max(0, hovered ? rank.get(hovered.id)! : 0) * ROW)} pointerEvents="none" />
          <g transform={`translate(${labelW},0)`}>
            {ticks.map(v => (
              <g key={v} transform={`translate(${x(v)},0)`}>
                <line y1={TOP - 6} y2={height} stroke={v === 0 ? AXIS : GRID} />
                <text y={TOP - 10} textAnchor="middle" fontSize={11} fill={INK_3} className="tabular-nums">
                  ₱{compactNumber(v, lang)}
                </text>
              </g>
            ))}
          </g>
          {rows.map(r => {
            const i = rank.get(r.id) ?? 0;
            const top = (ROW - (3 * BAR + 2 * GAP)) / 2;
            const label = (
              <text x={labelW - 10} y={ROW / 2} dy="0.32em" textAnchor="end" fontSize={13} fill="var(--hw-ink-2)">
                {clip(r.label, labelW - 14)}
              </text>
            );
            return (
              <g key={r.id} className="hw-row" style={rowY(TOP + i * ROW)} onPointerEnter={() => setHover(r.id)}>
                <rect x={0} y={0} width={width} height={ROW} fill="transparent" />
                {r.href ? (
                  <a href={r.href} aria-label={`${r.label}: ${versions.map((v, k) => `${v} ${peso(r.values[k]!)}`).join(', ')}`} onFocus={() => setHover(r.id)} onBlur={() => setHover(null)}>
                    {label}
                  </a>
                ) : (
                  label
                )}
                <g transform={`translate(${labelW},0)`}>
                  {r.values.map((v, k) => (
                    <rect key={k} className="hw-bar-x" x={0} y={top + k * (BAR + GAP)} width={1} height={BAR} fill={COLORS[k]} style={barX(0, Math.max(v > 0 ? 1 : 0, x(v)), i)} />
                  ))}
                  <text x={innerW + 8} y={ROW / 2} dy="0.32em" fontSize={13} fill={INK} fontWeight={600} className="tabular-nums">
                    {order === 'change' ? short(r.values[2] - r.values[1], lang, true) : short(r.values[shown]!, lang)}
                  </text>
                </g>
              </g>
            );
          })}
        </svg>
        {hovered && (
          <Tooltip x={labelW + x(Math.max(...hovered.values))} y={TOP + rank.get(hovered.id)! * ROW - 8} width={width}>
            <TipTitle>{hovered.label}</TipTitle>
            {versions.map((v, k) => (
              <TipRow key={v} color={COLORS[k]} label={v} value={peso(hovered.values[k]!)} />
            ))}
            <TipRow label={t('funding.changeVsHouse')} value={`${hovered.values[2] - hovered.values[1] > 0 ? '+' : hovered.values[2] - hovered.values[1] < 0 ? '−' : ''}${peso(Math.abs(hovered.values[2] - hovered.values[1]))}`} muted />
          </Tooltip>
        )}
      </div>
    </ChartFrame>
  );
}
