/**
 * Ridgeline: the shape of a distribution over ordered groups (age at death)
 * for many rows (regions), each as a share of its own total so profiles of
 * different size compare directly. Rows are ordered by their mean group
 * (youngest profile first). Each ridge is one hue at the same opacity;
 * identity is the row label, not colour.
 */
import { useMemo, useState } from 'react';
import { getI18n, type Lang } from '../../i18n';
import type { ChartMeta } from '../../lib/types';
import { formatNumber } from '../../lib/format';
import { isNum } from '../../lib/stats';
import { GRID, INK_3, NATIONAL, SURFACE, seriesColor } from '../../lib/viz';
import { ChartFrame, clip, Legend, TipRow, TipTitle, Tooltip, cell, linear, useWidth, type TableData, stagger } from '../charts/core';

export interface RidgelineProps {
  lang: Lang;
  title: string;
  subtitle?: string;
  measure?: string;
  groups: { id: string; label: string }[];
  rows: { id: string; label: string; values: (number | null)[]; reference?: boolean }[];
  meta?: ChartMeta;
  notes?: string;
  rowHeader: string;
}

export default function Ridgeline({ lang, title, subtitle, measure, groups, rows, meta, notes, rowHeader }: RidgelineProps) {
  const { t } = getI18n(lang);
  const [ref, width] = useWidth<HTMLDivElement>();
  const [hover, setHover] = useState<{ row: number; g: number } | null>(null);

  const shaped = useMemo(() => {
    return rows
      .map(r => {
        const tot = r.values.reduce<number>((s, v) => s + (isNum(v) ? v : 0), 0);
        const share = r.values.map(v => (isNum(v) && tot ? (v / tot) * 100 : null));
        const mean = tot ? r.values.reduce<number>((s, v, i) => s + (isNum(v) ? v * i : 0), 0) / tot : 0;
        return { ...r, share, mean, tot };
      })
      .sort((a, b) => Number(!!b.reference) - Number(!!a.reference) || a.mean - b.mean);
  }, [rows]);

  const labelW = Math.min(170, Math.max(96, width * 0.24));
  const iw = width - labelW - 12;
  const step = 26;
  const amp = 62;
  const top = amp - step + 10;
  const height = top + shaped.length * step + 34;
  const max = Math.max(1, ...shaped.flatMap(r => r.share.filter(isNum)));
  const x = linear([0, groups.length - 1], [0, iw]);
  const y = linear([0, max], [0, amp]);
  const tickEvery = Math.ceil(groups.length / Math.max(2, Math.floor(iw / 56)));

  const table: TableData = {
    columns: [{ label: rowHeader }, ...groups.map(g => ({ label: g.label, num: true }))],
    rows: shaped.map(r => ({ key: r.id, cells: [cell(r.label), ...r.share.map(v => cell(isNum(v) ? Math.round(v * 10) / 10 : null, isNum(v) ? `${formatNumber(v, 1, lang)}%` : '—'))] })),
  };

  return (
    <ChartFrame
      lang={lang}
      title={title}
      subtitle={subtitle}
      measure={measure}
      meta={meta}
      table={table}
      file="ridgeline"
      notes={notes}
      legend={
        shaped.some(r => r.reference) ? (
          <Legend
            lang={lang}
            items={[
              { id: 'r', label: shaped.find(r => r.reference)!.label, color: NATIONAL, shape: 'square' },
              { id: 'o', label: rowHeader, color: seriesColor(0), shape: 'square' },
            ]}
          />
        ) : undefined
      }
    >
      <div ref={ref} className="relative">
        <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} className="block hw-chart-svg" role="img" aria-label={title} onPointerLeave={() => setHover(null)}>
          <g transform={`translate(${labelW},0)`}>
            {groups.map((g, i) =>
              i % tickEvery === 0 ? (
                <g key={g.id}>
                  <line x1={x(i)} x2={x(i)} y1={top - amp + 10} y2={height - 26} stroke={GRID} />
                  <text x={x(i)} y={height - 10} textAnchor="middle" fontSize={11} fill={INK_3}>
                    {g.label}
                  </text>
                </g>
              ) : null
            )}
          </g>
          {shaped.map((r, ri) => {
            const base = top + ri * step + step;
            const pts = r.share.map((v, i) => [x(i), base - y(isNum(v) ? v : 0)] as const);
            const line = pts.map(([px, py], i) => `${i ? 'L' : 'M'}${px.toFixed(1)},${py.toFixed(1)}`).join('');
            const area = `${line}L${x(groups.length - 1)},${base}L0,${base}Z`;
            const c = r.reference ? NATIONAL : seriesColor(0);
            const active = hover?.row === ri;
            return (
              <g
                key={r.id}
                onPointerMove={e => {
                  const rect = (e.currentTarget.ownerSVGElement as SVGSVGElement).getBoundingClientRect();
                  const g = Math.round(x.invert(e.clientX - rect.left - labelW));
                  setHover({ row: ri, g: Math.max(0, Math.min(groups.length - 1, g)) });
                }}
              >
                <text x={labelW - 8} y={base - 4} textAnchor="end" fontSize={12} fill={active ? 'var(--hw-ink)' : 'var(--hw-ink-2)'} fontWeight={active || r.reference ? 600 : 400}>
                  {clip(r.label, labelW - 12, 12)}
                </text>
                <g transform={`translate(${labelW},0)`}>
                  <path className="hw-area" style={stagger(ri)} d={area} fill={c} fillOpacity={active ? 0.55 : 0.3} stroke={SURFACE} strokeWidth={2} />
                  <path className="hw-line hw-draw" pathLength={1} d={line} fill="none" stroke={c} strokeWidth={2} strokeLinejoin="round" />
                  {active && hover && <rect x={x(hover.g) - 4.5} y={base - y(r.share[hover.g] ?? 0) - 4.5} width={9} height={9} fill={c} stroke={SURFACE} strokeWidth={2} />}
                </g>
              </g>
            );
          })}
        </svg>
        {hover && (
          <Tooltip x={labelW + x(hover.g)} y={top + hover.row * step - 30} width={width}>
            <TipTitle>{shaped[hover.row]!.label}</TipTitle>
            <TipRow label={groups[hover.g]!.label} value={isNum(shaped[hover.row]!.share[hover.g]) ? `${formatNumber(shaped[hover.row]!.share[hover.g]!, 1, lang)}%` : t('chart.noValue')} />
            <TipRow label={t('chart.total')} value={formatNumber(shaped[hover.row]!.tot, 0, lang)} muted />
          </Tooltip>
        )}
      </div>
    </ChartFrame>
  );
}
