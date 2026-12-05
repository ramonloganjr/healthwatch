/**
 * Weekly case counts (dengue, from OpenDengue): two views of the same data.
 * - Calendar heatmap: years as rows, ISO weeks as columns, so the seasonal
 *   peak (the rainy months) and unusual years stand out.
 * - Epidemic curve: weekly bars for one year, with the median of the same
 *   week across the other years with data as a dashed reference. The median
 *   is computed in the browser for orientation only; it is not an epidemic
 *   threshold and not an official figure.
 * Weeks without a published count stay empty; they are never zero.
 * Changing the year eases each week's bar to its new height.
 */
import { useId, useMemo, useState } from 'react';
import { getI18n, type Key, type Lang } from '../../i18n';
import type { ChartMeta, IndicatorLite, Point } from '../../lib/types';
import { compactNumber, formatDate, formatNumber } from '../../lib/format';
import { classOf, isNum, isoWeek, niceTicks, quantileBreaks } from '../../lib/stats';
import { AXIS, GRID, INK_3, NATIONAL, NODATA, SEQUENTIAL, seriesColor } from '../../lib/viz';
import { ChartFrame, Legend, Segmented, SelectField, TipRow, TipTitle, Tooltip, barY, cell, lineStyle, linear, stagger, useWidth, type TableData } from '../charts/core';

export default function WeeklyCases({ lang, title, subtitle, measure, ind, points, meta, notes }: { lang: Lang; title: string; subtitle?: string; measure?: string; ind: IndicatorLite; points: Point[]; meta?: ChartMeta; notes?: string }) {
  const { t } = getI18n(lang);
  const [ref, width] = useWidth<HTMLDivElement>();
  const [view, setView] = useState<'calendar' | 'curve'>('calendar');
  const [hover, setHover] = useState<string | null>(null);
  const hatchId = `hw-w-${useId().replace(/[^a-zA-Z0-9]/g, '')}`;

  const cells = useMemo(
    () =>
      points
        .filter(p => /^\d{4}-\d{2}-\d{2}$/.test(p.p))
        .map(p => ({ ...p, ...isoWeek(p.p) }))
        .sort((a, b) => a.p.localeCompare(b.p)),
    [points]
  );
  const years = [...new Set(cells.map(c => c.year))].sort();
  const [year, setYear] = useState<number>(() => {
    const withData = years.filter(y => cells.filter(c => c.year === y && isNum(c.v)).length >= 26);
    return withData.at(-1) ?? years.at(-1)!;
  });
  const byKey = new Map(cells.map(c => [`${c.year}-${c.week}`, c]));
  const vals = cells.map(c => c.v).filter(isNum);
  const breaks = useMemo(() => quantileBreaks(vals, 5), [vals.length]);
  const color = (v: number) => SEQUENTIAL[Math.round((classOf(v, breaks) * 4) / Math.max(1, breaks.length))]!;

  const median = useMemo(() => {
    const out = new Map<number, number>();
    for (let w = 1; w <= 53; w++) {
      const xs = years.filter(y => y !== year).map(y => byKey.get(`${y}-${w}`)?.v).filter(isNum).sort((a, b) => a - b);
      if (xs.length >= 3) out.set(w, xs.length % 2 ? xs[(xs.length - 1) / 2]! : (xs[xs.length / 2 - 1]! + xs[xs.length / 2]!) / 2);
    }
    return out;
  }, [year, cells]);
  const nOther = years.filter(y => y !== year && cells.some(c => c.year === y && isNum(c.v))).length;

  const table: TableData = {
    columns: [{ label: t('chart.weekStarting') }, { label: t('chart.week'), num: true }, { label: t('chart.cases'), num: true }],
    rows: cells.map(c => ({ key: c.p, cells: [cell(c.p, formatDate(c.p, lang, { day: 'numeric', month: 'short', year: 'numeric' })), cell(c.week, String(c.week)), cell(c.v, isNum(c.v) ? formatNumber(c.v, 0, lang) : t(`status.${c.s}` as Key))] })),
  };

  const labelW = 44;
  const top = 22;
  const hovered = hover ? cells.find(c => c.p === hover) : null;

  let body: React.ReactNode;
  let height: number;
  let tipAt: [number, number] = [width / 2, 8];
  if (view === 'calendar') {
    const cw = Math.max(5, (width - labelW) / 53);
    const ch = Math.max(14, Math.min(22, cw * 1.6));
    height = top + years.length * ch + 6;
    if (hovered) tipAt = [labelW + (hovered.week - 0.5) * cw, top + (years.indexOf(hovered.year) + 1) * ch + 4];
    body = (
      <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} className="block hw-chart-svg" role="img" aria-label={title} onPointerLeave={() => setHover(null)}>
        <defs>
          <pattern id={hatchId} width="5" height="5" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
            <rect width="5" height="5" fill={NODATA} />
          </pattern>
        </defs>
        {[1, 10, 20, 30, 40, 52].map(w => (
          <text key={w} x={labelW + (w - 0.5) * cw} y={top - 8} textAnchor="middle" fontSize={11} fill={INK_3}>
            {t('chart.week')[0]}
            {w}
          </text>
        ))}
        {years.map((y, i) => (
          <g key={y}>
            <text x={labelW - 6} y={top + i * ch + ch / 2} dy="0.32em" textAnchor="end" fontSize={11} fill={INK_3} className="tabular-nums">
              {y}
            </text>
            {Array.from({ length: 53 }, (_, w) => {
              const c = byKey.get(`${y}-${w + 1}`);
              if (!c) return null;
              return (
                <rect
                  key={w}
                  className="hw-fill"
                  style={stagger(w)}
                  x={labelW + w * cw + 0.5}
                  y={top + i * ch + 1}
                  width={cw - 1}
                  height={ch - 2}
                  fill={isNum(c.v) ? color(c.v) : `url(#${hatchId})`}
                  stroke={hover === c.p ? 'var(--hw-ink)' : 'none'}
                  strokeWidth={1.5}
                  onPointerEnter={() => setHover(c.p)}
                />
              );
            })}
          </g>
        ))}
      </svg>
    );
  } else {
    height = 300;
    const M = { l: 52, r: 12, t: 12, b: 28 };
    const iw = width - M.l - M.r;
    const ih = height - M.t - M.b;
    const yearCells = cells.filter(c => c.year === year);
    const max = Math.max(1, ...yearCells.map(c => c.v).filter(isNum), ...median.values());
    const ticks = niceTicks(0, max, 4);
    const x = linear([0.5, 53.5], [0, iw]);
    const yy = linear([0, ticks.at(-1)!], [ih, 0]);
    const bw = Math.max(2, Math.min(24, iw / 53 - 2));
    const med = [...median.entries()].sort((a, b) => a[0] - b[0]);
    const medD = med.length > 1 ? med.map(([w, v], i) => `${i ? 'L' : 'M'}${x(w)},${yy(v)}`).join('') : '';
    if (hovered) tipAt = [M.l + x(hovered.week), M.t + 4];
    body = (
      <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} className="block hw-chart-svg" role="img" aria-label={`${title}, ${year}`} onPointerLeave={() => setHover(null)}>
        <g transform={`translate(${M.l},${M.t})`}>
          {ticks.map(v => (
            <g key={v} transform={`translate(0,${yy(v)})`}>
              <line x2={iw} stroke={v === 0 ? AXIS : GRID} />
              <text x={-8} dy="0.32em" textAnchor="end" fontSize={11} fill={INK_3} className="tabular-nums">
                {compactNumber(v, lang)}
              </text>
            </g>
          ))}
          {[1, 10, 20, 30, 40, 52].map(w => (
            <text key={w} x={x(w)} y={ih + 18} textAnchor="middle" fontSize={11} fill={INK_3}>
              {t('chart.week')} {w}
            </text>
          ))}
          {yearCells.map(c =>
            isNum(c.v) ? (
              <rect key={`w${c.week}`} className="hw-bar-y" x={x(c.week) - bw / 2} y={0} width={bw} height={1} fill={seriesColor(0)} opacity={hover && hover !== c.p ? 0.6 : 1} style={barY(yy(0), yy(c.v) - yy(0), c.week)} />
            ) : null
          )}
          {medD && <path className="hw-line" d={medD} style={lineStyle(medD)} fill="none" stroke={NATIONAL} strokeWidth={2} strokeDasharray="5 4" pointerEvents="none" />}
          {/* Hit targets: the whole week column, wider than the bar. */}
          {yearCells.map(c => (
            <rect key={`h${c.week}`} x={x(c.week - 0.5)} y={0} width={Math.max(1, x(c.week + 0.5) - x(c.week - 0.5))} height={ih} fill="transparent" onPointerEnter={() => setHover(c.p)} />
          ))}
        </g>
      </svg>
    );
  }

  return (
    <ChartFrame
      lang={lang}
      title={title}
      subtitle={subtitle}
      measure={measure}
      meta={meta}
      table={table}
      file={`${ind.id}-weekly`}
      notes={notes}
      controls={
        <>
          <Segmented
            label={t('chart.view')}
            value={view}
            onChange={setView}
            options={[
              { value: 'calendar', label: t('chart.calendar') },
              { value: 'curve', label: t('chart.epiCurve') },
            ]}
          />
          {view === 'curve' && <SelectField label={t('chart.select.year')} value={String(year)} onChange={v => setYear(Number(v))} options={[...years].reverse().map(y => ({ value: String(y), label: String(y) }))} />}
        </>
      }
      legend={
        view === 'curve' ? (
          <Legend
            lang={lang}
            items={[
              { id: 'y', label: `${t('chart.cases')}, ${year}`, color: seriesColor(0), shape: 'square' },
              { id: 'm', label: t('chart.medianOther', { n: nOther }), color: NATIONAL, shape: 'dash' },
            ]}
          />
        ) : (
          <ul className="m-0 mb-3 flex list-none flex-wrap gap-x-3 gap-y-1 p-0 text-[12px] text-ink-2" aria-label={t('chart.legend')}>
            {vals.length > 0 &&
              Array.from({ length: breaks.length + 1 }, (_, i) => (
                <li key={i} className="inline-flex items-center gap-1.5">
                  <span className="inline-block h-3 w-5" style={{ background: SEQUENTIAL[Math.round((i * 4) / Math.max(1, breaks.length))] }} aria-hidden="true" />
                  <span className="tabular-nums">
                    {compactNumber(i === 0 ? Math.min(...vals) : breaks[i - 1]!, lang)}–{compactNumber(i < breaks.length ? breaks[i]! : Math.max(...vals), lang)}
                  </span>
                </li>
              ))}
            <li className="inline-flex items-center gap-1.5">
              <span className="no-data-swatch inline-block h-3 w-5 border border-rule-strong" aria-hidden="true" />
              {t('chart.noValue')}
            </li>
          </ul>
        )
      }
    >
      <div ref={ref} className="relative" style={{ minHeight: 120 }}>
        {body}
        {hovered && (
          <Tooltip x={tipAt[0]} y={tipAt[1]} width={width}>
            <TipTitle>{t('chart.weekOf', { date: formatDate(hovered.p, lang, { day: 'numeric', month: 'short', year: 'numeric' }) })}</TipTitle>
            <TipRow color={seriesColor(0)} label={`${t('chart.cases')} (${t('chart.week').toLowerCase()} ${hovered.week})`} value={isNum(hovered.v) ? formatNumber(hovered.v, 0, lang) : t('chart.noValue')} />
            {view === 'curve' && median.has(hovered.week) && <TipRow color={NATIONAL} dashed label={t('chart.medianOther', { n: nOther })} value={formatNumber(Math.round(median.get(hovered.week)!), 0, lang)} muted />}
          </Tooltip>
        )}
      </div>
    </ChartFrame>
  );
}
