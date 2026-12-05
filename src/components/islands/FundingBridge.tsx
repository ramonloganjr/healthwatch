/**
 * A bridge (waterfall) from one version of the budget to the next: the
 * starting total, each group of changes as a floating bar from the running
 * total, and the ending total. Increases and decreases use the diverging
 * pair; totals are ink. Bars are horizontal, one per row, so every label is
 * readable on a phone. The build checks that the steps close exactly.
 */
import { useState } from 'react';
import { getI18n, type Lang } from '../../i18n';
import type { ChartMeta } from '../../lib/types';
import { compactNumber } from '../../lib/format';
import { niceTicks } from '../../lib/stats';
import { AXIS, DIVERGING, GRID, INK, INK_3 } from '../../lib/viz';
import { ChartFrame, Legend, TipRow, TipTitle, Tooltip, barX, cell, clip, linear, rowY, useWidth, type TableData } from '../charts/core';

export interface FundingBridgeProps {
  lang: Lang;
  title: string;
  subtitle?: string;
  start: { label: string; value: number };
  end: { label: string; value: number };
  steps: { id: string; label: string; value: number; rows: number }[];
  meta?: ChartMeta;
  notes?: string;
  file?: string;
}

const ROW = 34;
const BAR = 18;
const TOP = 22;
const TOTAL = 'var(--hw-ink-2)';

const peso = (v: number) => `₱${v.toLocaleString('en-US')}`;
const short = (v: number, lang: Lang, signed = false) => `${v < 0 ? '−' : signed && v > 0 ? '+' : ''}₱${compactNumber(Math.abs(v), lang)}`;

export default function FundingBridge({ lang, title, subtitle, start, end, steps, meta, notes, file }: FundingBridgeProps) {
  const { t } = getI18n(lang);
  const [ref, width] = useWidth<HTMLDivElement>();
  const [hover, setHover] = useState<number | null>(null);

  // Running totals: each step floats from where the previous one ended.
  let run = start.value;
  const bars = [
    { id: 'start', label: start.label, from: 0, to: start.value, value: start.value, rows: null as number | null, kind: 'total' as const },
    ...steps.map(s => {
      const from = run;
      run += s.value;
      return { id: s.id, label: s.label, from, to: run, value: s.value, rows: s.rows, kind: s.value >= 0 ? ('up' as const) : ('down' as const) };
    }),
    { id: 'end', label: end.label, from: 0, to: end.value, value: end.value, rows: null, kind: 'total' as const },
  ];
  const labelW = Math.min(260, Math.max(150, width * 0.3));
  const valueW = 84;
  const innerW = Math.max(60, width - labelW - valueW - 8);
  const max = Math.max(...bars.map(b => Math.max(b.from, b.to)));
  const ticks = niceTicks(0, max, Math.min(4, Math.max(1, Math.floor(innerW / 72))));
  const x = linear([0, ticks.at(-1)!], [0, innerW]);
  const height = TOP + bars.length * ROW + 4;
  const color = (k: (typeof bars)[number]['kind']) => (k === 'total' ? TOTAL : k === 'up' ? DIVERGING.higher : DIVERGING.lower);

  const table: TableData = {
    columns: [{ label: t('funding.bridge.step') }, { label: t('funding.bridge.change'), num: true }, { label: t('funding.bridge.running'), num: true }, { label: t('funding.bridge.rows'), num: true }],
    rows: bars.map(b => ({
      key: b.id,
      cells: [cell(b.label), cell(b.kind === 'total' ? null : b.value, b.kind === 'total' ? '—' : `${b.value > 0 ? '+' : b.value < 0 ? '−' : ''}${peso(Math.abs(b.value))}`), cell(b.to, peso(b.to)), cell(b.rows, b.rows === null ? '—' : String(b.rows))],
    })),
  };
  const hovered = hover === null ? null : bars[hover]!;

  return (
    <ChartFrame
      lang={lang}
      title={title}
      subtitle={subtitle}
      measure={t('funding.measure')}
      meta={meta}
      table={table}
      file={file}
      legend={
        <Legend
          lang={lang}
          items={[
            { id: 't', label: t('funding.bridge.total'), color: TOTAL },
            { id: 'u', label: t('funding.bridge.increase'), color: DIVERGING.higher },
            { id: 'd', label: t('funding.bridge.decrease'), color: DIVERGING.lower },
          ]}
        />
      }
      notes={notes ? <p className="m-0">{notes}</p> : undefined}
    >
      <div ref={ref} className="relative">
        <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} className="hw-chart-svg block overflow-visible" role="group" aria-label={title} onPointerLeave={() => setHover(null)}>
          <rect className="hw-row" x={0} y={0} width={width} height={ROW} fill="var(--hw-navy-tint)" opacity={hovered ? 0.7 : 0} style={rowY(TOP + Math.max(0, hover ?? 0) * ROW)} pointerEvents="none" />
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
          {bars.map((b, i) => {
            const lo = Math.min(b.from, b.to);
            const hi = Math.max(b.from, b.to);
            const by = (ROW - BAR) / 2;
            const next = bars[i + 1];
            return (
              <g key={b.id} className="hw-row" style={rowY(TOP + i * ROW)} onPointerEnter={() => setHover(i)}>
                <rect x={0} y={0} width={width} height={ROW} fill="transparent" />
                <text x={labelW - 10} y={ROW / 2} dy="0.32em" textAnchor="end" fontSize={13} fill={b.kind === 'total' ? INK : 'var(--hw-ink-2)'} fontWeight={b.kind === 'total' ? 600 : 400}>
                  {clip(b.label, labelW - 14)}
                </text>
                <g transform={`translate(${labelW},0)`}>
                  <rect className="hw-bar-x" x={0} y={by} width={1} height={BAR} fill={color(b.kind)} style={barX(x(lo), Math.max(1, x(hi) - x(lo)), i)} />
                  {next && next.kind !== 'total' && <line x1={x(b.to)} x2={x(b.to)} y1={by + BAR} y2={ROW + by} stroke={INK_3} strokeDasharray="2 2" />}
                  <text x={innerW + 8} y={ROW / 2} dy="0.32em" fontSize={13} fill={INK} fontWeight={600} className="tabular-nums">
                    {b.kind === 'total' ? short(b.value, lang) : short(b.value, lang, true)}
                  </text>
                </g>
              </g>
            );
          })}
        </svg>
        {hovered && (
          <Tooltip x={labelW + x(Math.max(hovered.from, hovered.to))} y={TOP + (hover ?? 0) * ROW - 8} width={width}>
            <TipTitle>{hovered.label}</TipTitle>
            {hovered.kind === 'total' ? (
              <TipRow color={TOTAL} label={t('funding.bridge.total')} value={peso(hovered.value)} />
            ) : (
              <>
                <TipRow color={color(hovered.kind)} label={t('funding.bridge.change')} value={`${hovered.value > 0 ? '+' : '−'}${peso(Math.abs(hovered.value))}`} />
                <TipRow label={t('funding.bridge.rows')} value={String(hovered.rows)} muted />
                <TipRow label={t('funding.bridge.running')} value={peso(hovered.to)} muted />
              </>
            )}
          </Tooltip>
        )}
      </div>
    </ChartFrame>
  );
}
