/**
 * Scatter of two indicators across regions, one dot per region, with the
 * national figure marked and the Pearson correlation stated with its n and
 * a plain warning that correlation is not causation. The most extreme
 * regions are labelled directly; every region is in the table. Regions are
 * square markers, the national figure a diamond (shape, not only colour).
 */
import { useState } from 'react';
import { getI18n, type Lang } from '../../i18n';
import type { ChartMeta, IndicatorLite } from '../../lib/types';
import { compactNumber, formatNumber } from '../../lib/format';
import { correlation, isNum, niceTicks } from '../../lib/stats';
import { AXIS, GRID, INK_2, INK_3, NATIONAL, SURFACE, seriesColor } from '../../lib/viz';
import { ChartFrame, clip, Legend, TipRow, TipTitle, Tooltip, cell, dot, fmt, linear, useWidth, type TableData } from '../charts/core';

export interface ScatterPoint {
  id: string;
  label: string;
  href?: string;
  x: number | null;
  y: number | null;
}

export default function Scatter({ lang, title, subtitle, xInd, yInd, points, national, meta, notes }: { lang: Lang; title: string; subtitle?: string; xInd: IndicatorLite & { period: string }; yInd: IndicatorLite & { period: string }; points: ScatterPoint[]; national?: { x: number | null; y: number | null }; meta?: ChartMeta; notes?: string }) {
  const { t } = getI18n(lang);
  const [ref, width] = useWidth<HTMLDivElement>();
  const [hover, setHover] = useState<string | null>(null);
  const ok = points.filter(p => isNum(p.x) && isNum(p.y));
  const r = correlation(points.map(p => [p.x, p.y]));
  const height = 380;
  const M = { l: 56, r: 20, t: 16, b: 44 };
  const iw = width - M.l - M.r;
  const ih = height - M.t - M.b;
  const xv = [...ok.map(p => p.x!), ...(isNum(national?.x) ? [national!.x!] : [])];
  const yv = [...ok.map(p => p.y!), ...(isNum(national?.y) ? [national!.y!] : [])];
  const pad = (a: number[]) => (Math.max(...a) - Math.min(...a)) * 0.06 || 1;
  const xt = niceTicks(Math.min(...xv) - pad(xv), Math.max(...xv) + pad(xv), iw < 260 ? 3 : 5);
  const yt = niceTicks(Math.min(...yv) - pad(yv), Math.max(...yv) + pad(yv), 5);
  const x = linear([xt[0]!, xt.at(-1)!], [0, iw]);
  const y = linear([yt[0]!, yt.at(-1)!], [ih, 0]);
  const extremes = new Set([...ok].sort((a, b) => a.y! - b.y!).filter((_, i, arr) => i < 2 || i >= arr.length - 2).map(p => p.id));
  const h = ok.find(p => p.id === hover);

  const table: TableData = {
    columns: [{ label: t('common.region') }, { label: `${xInd.short} (${xInd.period})`, num: true }, { label: `${yInd.short} (${yInd.period})`, num: true }],
    rows: points.map(p => ({ key: p.id, cells: [cell(p.label), cell(p.x, fmt(p.x, xInd, lang)), cell(p.y, fmt(p.y, yInd, lang))] })),
  };

  return (
    <ChartFrame
      lang={lang}
      title={title}
      subtitle={subtitle}
      meta={meta}
      table={table}
      file={`${xInd.id}-vs-${yInd.id}`}
      notes={
        <>
          {r && <p className="m-0 font-medium text-ink-2">{t('chart.correlation', { r: formatNumber(r.r, 2, lang), n: r.n })}</p>}
          {notes && <p className="m-0">{notes}</p>}
        </>
      }
      legend={
        <Legend
          lang={lang}
          items={[
            { id: 'r', label: t('common.regions'), color: seriesColor(0), shape: 'dot' },
            ...(isNum(national?.x) && isNum(national?.y) ? [{ id: 'n', label: t('chart.nationalRef'), color: NATIONAL, shape: 'diamond' as const }] : []),
          ]}
        />
      }
    >
      <div ref={ref} className="relative">
        <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} className="block hw-chart-svg" role="group" aria-label={title}>
          <g transform={`translate(${M.l},${M.t})`}>
            {yt.map(v => (
              <g key={v} transform={`translate(0,${y(v)})`}>
                <line x2={iw} stroke={GRID} />
                <text x={-8} dy="0.32em" textAnchor="end" fontSize={11} fill={INK_3}>
                  {compactNumber(v, lang)}
                  {yInd.measure === 'percent' ? '%' : ''}
                </text>
              </g>
            ))}
            {xt.map(v => (
              <g key={v} transform={`translate(${x(v)},0)`}>
                <line y1={0} y2={ih} stroke={GRID} />
                <text y={ih + 16} textAnchor="middle" fontSize={11} fill={INK_3}>
                  {compactNumber(v, lang)}
                  {xInd.measure === 'percent' ? '%' : ''}
                </text>
              </g>
            ))}
            <line x1={0} x2={iw} y1={ih} y2={ih} stroke={AXIS} />
            <text x={iw} y={ih + 36} textAnchor="end" fontSize={12} fill={INK_2} fontWeight={600}>
              {clip(`${xInd.short} (${xInd.unit})`, iw + M.l - 20, 13)} →
            </text>
            <text x={0} y={-4} fontSize={12} fill={INK_2} fontWeight={600}>
              ↑ {clip(`${yInd.short} (${yInd.unit})`, iw + M.r - 16, 13)}
            </text>
            {isNum(national?.x) && isNum(national?.y) && (
              <g className="hw-dot" style={dot(x(national!.x!), y(national!.y!))}>
                <rect x={-6} y={-6} width={12} height={12} transform="rotate(45)" fill={NATIONAL} stroke={SURFACE} strokeWidth={2} />
              </g>
            )}
            {ok.map((p, i) => (
              <a key={p.id} href={p.href} aria-label={`${p.label}: ${fmt(p.x, xInd, lang)}, ${fmt(p.y, yInd, lang)}`} onPointerEnter={() => setHover(p.id)} onPointerLeave={() => setHover(null)} onFocus={() => setHover(p.id)} onBlur={() => setHover(null)}>
                <rect className="hw-dot" x={-5.5} y={-5.5} width={11} height={11} fill={seriesColor(0)} fillOpacity={0.85} stroke={hover === p.id ? 'var(--hw-ink)' : SURFACE} strokeWidth={2} style={dot(x(p.x!), y(p.y!), hover === p.id ? 1.35 : 1, i)} />
                {extremes.has(p.id) && (
                  <text x={x(p.x!) + 9} y={y(p.y!)} dy="0.32em" fontSize={11} fill={INK_2}>
                    {p.label}
                  </text>
                )}
              </a>
            ))}
          </g>
        </svg>
        {h && (
          <Tooltip x={M.l + x(h.x!)} y={M.t + y(h.y!) - 20} width={width}>
            <TipTitle>{h.label}</TipTitle>
            <TipRow label={`${xInd.short}, ${xInd.period}`} value={fmt(h.x, xInd, lang)} />
            <TipRow label={`${yInd.short}, ${yInd.period}`} value={fmt(h.y, yInd, lang)} />
          </Tooltip>
        )}
      </div>
    </ChartFrame>
  );
}
