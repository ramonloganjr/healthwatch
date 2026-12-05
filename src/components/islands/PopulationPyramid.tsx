/**
 * Population (or deaths) pyramid: males left, females right, youngest at the
 * bottom. "Share" shows each bar as a percentage of the total, so areas of
 * different size can be compared; an optional outline overlays a reference
 * (e.g. the national profile behind a region). Switching views eases each
 * bar to its new length; a highlight band follows the hovered age group.
 */
import { useState } from 'react';
import { getI18n, type Lang } from '../../i18n';
import type { ChartMeta } from '../../lib/types';
import { compactNumber, formatNumber } from '../../lib/format';
import { isNum, niceTicks } from '../../lib/stats';
import { AXIS, GRID, INK, INK_3, NATIONAL, seriesColor } from '../../lib/viz';
import { ChartFrame, Legend, Segmented, TipRow, TipTitle, Tooltip, barX, cell, lineStyle, linear, rowY, useWidth, type TableData } from '../charts/core';

export interface PyramidProps {
  lang: Lang;
  title: string;
  subtitle?: string;
  measure?: string;
  ages: { id: string; label: string }[];
  male: (number | null)[];
  female: (number | null)[];
  overlay?: { label: string; male: (number | null)[]; female: (number | null)[] };
  meta?: ChartMeta;
  /** Word for what is counted: "people", "deaths". */
  noun: string;
  notes?: string;
}

const MALE = seriesColor(0);
const FEMALE = seriesColor(1);

export default function PopulationPyramid({ lang, title, subtitle, measure, ages, male, female, overlay, meta, noun, notes }: PyramidProps) {
  const { t } = getI18n(lang);
  const [ref, width] = useWidth<HTMLDivElement>();
  const [mode, setMode] = useState<'count' | 'share'>(overlay ? 'share' : 'count');
  const [hover, setHover] = useState<number | null>(null);
  const sum = (a: (number | null)[]) => a.reduce<number>((s, v) => s + (isNum(v) ? v : 0), 0);
  const total = sum(male) + sum(female);
  const oTotal = overlay ? sum(overlay.male) + sum(overlay.female) : 0;
  const val = (v: number | null, tot: number) => (isNum(v) ? (mode === 'share' ? (tot ? (v / tot) * 100 : 0) : v) : null);
  const m = male.map(v => val(v, total));
  const f = female.map(v => val(v, total));
  const om = overlay && mode === 'share' ? overlay.male.map(v => val(v, oTotal)) : null;
  const of = overlay && mode === 'share' ? overlay.female.map(v => val(v, oTotal)) : null;
  const max = Math.max(...[...m, ...f, ...(om ?? []), ...(of ?? [])].filter(isNum), 1);
  const ticks = niceTicks(0, max, 3);
  const mid = 64;
  const side = Math.max(60, (width - mid) / 2 - 6);
  const row = Math.max(12, Math.min(20, 380 / ages.length));
  const height = 26 + ages.length * row + 24;
  const xs = linear([0, ticks.at(-1)!], [0, side]);
  const label = (v: number) => (mode === 'share' ? `${formatNumber(v, v < 10 ? 1 : 0, lang)}%` : compactNumber(v, lang));
  const order = ages.map((_, i) => i).reverse();
  const y = (i: number) => 26 + order.indexOf(i) * row;

  const step = (vals: (number | null)[], dir: -1 | 1) => {
    let d = '';
    vals.forEach((v, i) => {
      if (!isNum(v)) return;
      const yy = y(i);
      const xx = width / 2 + dir * (mid / 2 + xs(v));
      d += `M${xx},${yy + 1}V${yy + row - 1}`;
    });
    return d;
  };

  const table: TableData = {
    columns: [{ label: t('chart.ageGroup') }, { label: t('common.male'), num: true }, { label: t('common.female'), num: true }],
    rows: ages.map((a, i) => ({ key: a.id, cells: [cell(a.label), cell(male[i] ?? null, isNum(male[i]) ? formatNumber(male[i]!, 0, lang) : '—'), cell(female[i] ?? null, isNum(female[i]) ? formatNumber(female[i]!, 0, lang) : '—')] })),
  };

  return (
    <ChartFrame
      lang={lang}
      title={title}
      subtitle={subtitle}
      measure={measure}
      meta={meta}
      table={table}
      file="pyramid"
      notes={notes}
      controls={
        <Segmented
          label={t('chart.view')}
          value={mode}
          onChange={setMode}
          options={[
            { value: 'count', label: noun },
            { value: 'share', label: t('chart.share') },
          ]}
        />
      }
      legend={
        <Legend
          lang={lang}
          items={[
            { id: 'm', label: t('common.male'), color: MALE, shape: 'square' },
            { id: 'f', label: t('common.female'), color: FEMALE, shape: 'square' },
            ...(om ? [{ id: 'o', label: overlay!.label, color: NATIONAL, shape: 'line' as const }] : []),
          ]}
        />
      }
    >
      <div ref={ref} className="relative" style={{ height }}>
        <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} className="block hw-chart-svg" role="img" aria-label={title} onPointerLeave={() => setHover(null)}>
          <text x={width / 2 - mid / 2 - 4} y={14} textAnchor="end" fontSize={12} fontWeight={600} fill={INK}>
            {t('common.male')}
          </text>
          <text x={width / 2 + mid / 2 + 4} y={14} fontSize={12} fontWeight={600} fill={INK}>
            {t('common.female')}
          </text>
          {ticks.map(v => (
            <g key={v}>
              {[-1, 1].map(dir => (
                <g key={dir}>
                  <line x1={width / 2 + dir * (mid / 2 + xs(v))} x2={width / 2 + dir * (mid / 2 + xs(v))} y1={22} y2={height - 22} stroke={v === 0 ? AXIS : GRID} />
                  <text x={width / 2 + dir * (mid / 2 + xs(v))} y={height - 6} textAnchor="middle" fontSize={11} fill={INK_3} className="tabular-nums">
                    {label(v)}
                  </text>
                </g>
              ))}
            </g>
          ))}
          <rect className="hw-row" x={0} y={0} width={width} height={row} fill="var(--hw-navy-tint)" opacity={hover === null ? 0 : 0.7} style={rowY(y(hover ?? 0))} pointerEvents="none" />
          {ages.map((a, i) => {
            const yy = y(i);
            const bh = row - 3;
            const mv = m[i];
            const fv = f[i];
            const k = order.indexOf(i);
            return (
              <g key={a.id} onPointerEnter={() => setHover(i)}>
                <rect x={0} y={yy} width={width} height={row} fill="transparent" />
                {isNum(mv) && <rect className="hw-bar-x" x={0} y={yy + 1.5} width={1} height={bh} fill={MALE} style={barX(width / 2 - mid / 2, -xs(mv), k)} />}
                {isNum(fv) && <rect className="hw-bar-x" x={0} y={yy + 1.5} width={1} height={bh} fill={FEMALE} style={barX(width / 2 + mid / 2, xs(fv), k)} />}
                <text x={width / 2} y={yy + row / 2} dy="0.32em" textAnchor="middle" fontSize={Math.min(11, row - 3)} fill={INK_3}>
                  {a.label}
                </text>
              </g>
            );
          })}
          {om && <path className="hw-line" d={step(om, -1)} style={lineStyle(step(om, -1))} stroke={NATIONAL} strokeWidth={2.5} fill="none" pointerEvents="none" />}
          {of && <path className="hw-line" d={step(of, 1)} style={lineStyle(step(of, 1))} stroke={NATIONAL} strokeWidth={2.5} fill="none" pointerEvents="none" />}
        </svg>
        {hover !== null && (
          <Tooltip x={width / 2} y={y(hover) - 10} width={width}>
            <TipTitle>{ages[hover]!.label}</TipTitle>
            <TipRow color={MALE} label={t('common.male')} value={isNum(male[hover]) ? `${formatNumber(male[hover]!, 0, lang)} (${formatNumber((male[hover]! / total) * 100, 1, lang)}%)` : '—'} />
            <TipRow color={FEMALE} label={t('common.female')} value={isNum(female[hover]) ? `${formatNumber(female[hover]!, 0, lang)} (${formatNumber((female[hover]! / total) * 100, 1, lang)}%)` : '—'} />
            {om && <TipRow color={NATIONAL} label={overlay!.label} value={`${label(om[hover] ?? 0)} · ${label(of![hover] ?? 0)}`} muted />}
          </Tooltip>
        )}
      </div>
    </ChartFrame>
  );
}
