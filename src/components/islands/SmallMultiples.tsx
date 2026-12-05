/**
 * Small multiples: one small line chart per region on a shared y-axis, each
 * with the national series as a dashed grey reference, so shapes and levels
 * compare at a glance without a tangle of eighteen colours. Each panel links
 * to the region's profile.
 */
import { useState } from 'react';
import { getI18n, type Lang } from '../../i18n';
import type { ChartMeta, IndicatorLite, Point } from '../../lib/types';
import { compactNumber, formatPeriod } from '../../lib/format';
import { isNum, niceTicks, periodStart } from '../../lib/stats';
import { AXIS, GRID, INK_3, NATIONAL, SURFACE, seriesColor } from '../../lib/viz';
import { ChartFrame, Legend, cell, fmt, linePath, linear, pointText, type TableData } from '../charts/core';

export interface PanelSeries {
  id: string;
  label: string;
  href?: string;
  points: Point[];
}

export default function SmallMultiples({ lang, title, subtitle, measure, ind, panels, national, meta, notes }: { lang: Lang; title: string; subtitle?: string; measure?: string; ind: IndicatorLite; panels: PanelSeries[]; national?: Point[]; meta?: ChartMeta; notes?: string }) {
  const { t } = getI18n(lang);
  const [hoverP, setHoverP] = useState<string | null>(null);
  const periods = [...new Set([...panels.flatMap(p => p.points.map(q => q.p)), ...(national ?? []).map(q => q.p)])].sort((a, b) => periodStart(a) - periodStart(b));
  const vals = [...panels.flatMap(p => p.points.map(q => q.v)), ...(national ?? []).map(q => q.v)].filter(isNum);
  const ticks = niceTicks(Math.min(0, ...vals), Math.max(1, ...vals), 2);
  const W = 200;
  const H = 100;
  const pad = { l: 32, r: 6, t: 7, b: 18 };
  const xs = periods.map(periodStart);
  const x = linear([Math.min(...xs), Math.max(...xs) === Math.min(...xs) ? Math.min(...xs) + 1 : Math.max(...xs)], [pad.l, W - pad.r]);
  const y = linear([ticks[0]!, ticks.at(-1)!], [H - pad.b, pad.t]);
  const nat = new Map((national ?? []).map(p => [p.p, p]));

  const table: TableData = {
    columns: [{ label: t('common.region') }, ...periods.map(p => ({ label: formatPeriod(p, lang), num: true }))],
    rows: [
      ...(national ? [{ key: 'PH', cells: [cell(t('chart.nationalRef')), ...periods.map(p => cell(nat.get(p)?.v ?? null, pointText(nat.get(p), ind, lang)))] }] : []),
      ...panels.map(s => {
        const m = new Map(s.points.map(q => [q.p, q]));
        return { key: s.id, cells: [cell(s.label), ...periods.map(p => cell(m.get(p)?.v ?? null, pointText(m.get(p), ind, lang)))] };
      }),
    ],
  };

  return (
    <ChartFrame
      lang={lang}
      title={title}
      subtitle={subtitle}
      measure={measure}
      meta={meta}
      table={table}
      notes={notes}
      file={`${ind.id}-by-region`}
      legend={
        <Legend
          lang={lang}
          items={[
            { id: 'r', label: t('common.region'), color: seriesColor(0), shape: 'line' },
            ...(national ? [{ id: 'n', label: t('chart.nationalRef'), color: NATIONAL, shape: 'dash' as const }] : []),
          ]}
        />
      }
    >
      <ul className="m-0 grid list-none grid-cols-[repeat(auto-fill,minmax(200px,1fr))] gap-3 p-0">
        {panels.map(s => {
          const m = new Map(s.points.map(q => [q.p, q]));
          const last = s.points.filter(q => isNum(q.v)).at(-1);
          const hv = hoverP ? m.get(hoverP) : undefined;
          return (
            <li key={s.id} className="border border-rule bg-surface p-2.5">
              <div className="flex items-baseline justify-between gap-2 px-1">
                {s.href ? (
                  <a href={s.href} className="truncate text-[13px] font-semibold text-ink no-underline hover:text-navy hover:underline">
                    {s.label}
                  </a>
                ) : (
                  <span className="truncate text-[13px] font-semibold text-ink">{s.label}</span>
                )}
                <span className="shrink-0 text-[12px] tabular-nums text-ink-2">{hv ? pointText(hv, ind, lang) : last ? fmt(last.v, ind, lang) : '—'}</span>
              </div>
              <svg
                viewBox={`0 0 ${W} ${H}`}
                className="block h-auto w-full"
                role="img"
                aria-label={`${s.label}: ${last ? t('chart.latest', { label: ind.short, value: fmt(last.v, ind, lang), year: formatPeriod(last.p, lang) }) : t('chart.noValue')}`}
                onPointerMove={e => {
                  const rect = e.currentTarget.getBoundingClientRect();
                  const tx = x.invert(((e.clientX - rect.left) / rect.width) * W);
                  let best = 0;
                  xs.forEach((v, i) => Math.abs(v - tx) < Math.abs(xs[best]! - tx) && (best = i));
                  setHoverP(periods[best]!);
                }}
                onPointerLeave={() => setHoverP(null)}
              >
                {ticks.map(v => (
                  <g key={v}>
                    <line x1={pad.l} x2={W - pad.r} y1={y(v)} y2={y(v)} stroke={GRID} />
                    <text x={pad.l - 4} y={y(v)} dy="0.32em" textAnchor="end" fontSize={11} fill={INK_3}>
                      {compactNumber(v, lang)}
                    </text>
                  </g>
                ))}
                <text x={pad.l} y={H - 3} fontSize={11} fill={INK_3}>
                  {periods[0]?.slice(0, 4)}
                </text>
                <text x={W - pad.r} y={H - 3} textAnchor="end" fontSize={11} fill={INK_3}>
                  {periods.at(-1)?.slice(0, 4)}
                </text>
                {/* One crosshair, at the same period in every panel. */}
                {hoverP && <line x1={x(periodStart(hoverP))} x2={x(periodStart(hoverP))} y1={pad.t} y2={H - pad.b} stroke={AXIS} strokeDasharray="2 2" />}
                {national && <path className="hw-line" d={linePath(periods.map(p => (isNum(nat.get(p)?.v) ? { x: x(periodStart(p)), y: y(nat.get(p)!.v!) } : null)))} fill="none" stroke={NATIONAL} strokeWidth={1.5} strokeDasharray="4 3" />}
                <path className="hw-line hw-draw" pathLength={1} d={linePath(periods.map(p => (isNum(m.get(p)?.v) ? { x: x(periodStart(p)), y: y(m.get(p)!.v!) } : null)))} fill="none" stroke={seriesColor(0)} strokeWidth={2} strokeLinejoin="round" />
                {s.points.filter(q => isNum(q.v)).length <= 8 &&
                  s.points.filter(q => isNum(q.v)).map(q => <rect key={q.p} className="hw-fade" x={x(periodStart(q.p)) - 2.5} y={y(q.v!) - 2.5} width={5} height={5} fill={seriesColor(0)} stroke={SURFACE} strokeWidth={1} />)}
                {hoverP && isNum(hv?.v) && <rect x={x(periodStart(hoverP)) - 4} y={y(hv!.v!) - 4} width={8} height={8} fill={seriesColor(0)} stroke={SURFACE} strokeWidth={1.5} />}
              </svg>
            </li>
          );
        })}
      </ul>
      {hoverP && <p className="m-0 mt-2 text-[12px] text-ink-3">{formatPeriod(hoverP, lang)}</p>}
    </ChartFrame>
  );
}
