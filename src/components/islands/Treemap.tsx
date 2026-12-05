/**
 * Treemap of parts of a whole (registered deaths by cause within ICD-10
 * chapters). Area is proportional to the count; colour marks the chapter
 * (fixed order, seven named slots, the rest folded into a neutral grey).
 * Labels use the ink that reads on each colour (4.5:1 or more). Cells too
 * small to label are still hoverable and listed in the table. The hovered
 * cell is outlined by one overlay, so hovering does not redraw the tiles.
 */
import { useMemo, useState } from 'react';
import { hierarchy, treemap, treemapSquarify, type HierarchyRectangularNode } from 'd3-hierarchy';
import { getI18n, type Lang } from '../../i18n';
import type { ChartMeta, IndicatorLite } from '../../lib/types';
import { formatNumber } from '../../lib/format';
import { MUTED, MUTED_INK, SERIES_INK, seriesColor } from '../../lib/viz';
import { ChartFrame, Legend, TipRow, TipTitle, Tooltip, cell, dot, fmt, stagger, useWidth, type TableData } from '../charts/core';

export interface TreeGroup {
  id: string;
  label: string;
  children: { id: string; label: string; v: number; code?: string }[];
}

interface Node {
  id: string;
  label: string;
  v?: number;
  code?: string;
  group?: string;
  children?: Node[];
}

export default function Treemap({ lang, title, subtitle, measure, ind, groups, meta, height = 460, maxGroups = 8 }: { lang: Lang; title: string; subtitle?: string; measure?: string; ind: IndicatorLite; groups: TreeGroup[]; meta?: ChartMeta; height?: number; maxGroups?: number }) {
  const { t } = getI18n(lang);
  const [ref, width] = useWidth<HTMLDivElement>();
  const [hover, setHover] = useState<string | null>(null);

  const total = groups.reduce((s, g) => s + g.children.reduce((a, c) => a + c.v, 0), 0);
  const ranked = useMemo(() => [...groups].sort((a, b) => b.children.reduce((s, c) => s + c.v, 0) - a.children.reduce((s, c) => s + c.v, 0)), [groups]);
  // Seven named colours at most; the rest share the muted "Other" colour (slot 8 never carries text).
  const named = (i: number) => i < Math.min(7, maxGroups - 1);
  const colorOf = new Map(ranked.map((g, i) => [g.id, named(i) ? seriesColor(i) : MUTED]));
  const inkOf = new Map(ranked.map((g, i) => [g.id, named(i) ? SERIES_INK[i]! : MUTED_INK]));

  const leaves = useMemo(() => {
    const root = hierarchy<Node>({ id: 'root', label: '', children: ranked.map(g => ({ id: g.id, label: g.label, children: g.children.map(c => ({ ...c, group: g.id })) })) })
      .sum(d => d.v ?? 0)
      .sort((a, b) => (b.value ?? 0) - (a.value ?? 0));
    treemap<Node>().tile(treemapSquarify.ratio(1.2)).size([width, height]).paddingInner(2).paddingOuter(0).round(true)(root);
    return (root as HierarchyRectangularNode<Node>).leaves();
  }, [ranked, width, height]);

  const hovered = leaves.find(l => l.data.id === hover);
  const groupLabel = new Map(groups.map(g => [g.id, g.label]));

  const table: TableData = {
    columns: [{ label: t('chart.select.cause') }, { label: 'ICD-10' }, { label: t('chart.group') }, { label: ind.short, num: true }, { label: t('chart.share'), num: true }],
    rows: ranked.flatMap(g =>
      g.children.map(c => ({
        key: c.id,
        cells: [cell(c.label), cell(c.code ?? ''), cell(g.label), cell(c.v, fmt(c.v, ind, lang)), cell(total ? Math.round((c.v / total) * 1000) / 10 : null, total ? `${formatNumber((c.v / total) * 100, 1, lang)}%` : '—')],
      }))
    ),
  };

  return (
    <ChartFrame
      lang={lang}
      title={title}
      subtitle={subtitle}
      measure={measure}
      meta={meta}
      table={table}
      file={`${ind.id}-treemap`}
      legend={<Legend lang={lang} items={ranked.slice(0, maxGroups).map((g, i) => ({ id: g.id, label: i === maxGroups - 1 && ranked.length > maxGroups ? t('chart.other') : g.label, color: colorOf.get(g.id)!, shape: 'square' }))} />}
    >
      <div ref={ref} className="relative" style={{ height }}>
        <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} className="block hw-chart-svg" role="img" aria-label={title}>
          {leaves.map((l, i) => {
            const w = l.x1 - l.x0;
            const h = l.y1 - l.y0;
            const share = total ? ((l.value ?? 0) / total) * 100 : 0;
            const big = w > 90 && h > 40;
            return (
              <g key={l.data.id} className="hw-move" style={{ ...dot(l.x0, l.y0), ...stagger(i) }} onPointerEnter={() => setHover(l.data.id)} onPointerLeave={() => setHover(null)}>
                <rect className="hw-fill" width={w} height={h} fill={colorOf.get(l.data.group!)} opacity={hover && hover !== l.data.id ? 0.5 : 1} />
                {big && (
                  <foreignObject x={6} y={5} width={w - 12} height={h - 10} pointerEvents="none">
                    <div className="h-full overflow-hidden text-[12px] leading-tight" style={{ color: inkOf.get(l.data.group!) }}>
                      <div className="line-clamp-2 font-semibold">{l.data.label}</div>
                      <div className="mt-0.5 tabular-nums opacity-95">
                        {formatNumber(l.value ?? 0, 0, lang)} · {formatNumber(share, 1, lang)}%
                      </div>
                    </div>
                  </foreignObject>
                )}
              </g>
            );
          })}
        </svg>
        {hovered && <div className="pointer-events-none absolute border-2 border-ink" style={{ left: hovered.x0, top: hovered.y0, width: hovered.x1 - hovered.x0, height: hovered.y1 - hovered.y0 }} aria-hidden="true" />}
        {hovered && (
          <Tooltip x={(hovered.x0 + hovered.x1) / 2} y={hovered.y0 + 8} width={width}>
            <TipTitle>{hovered.data.label}</TipTitle>
            <TipRow color={colorOf.get(hovered.data.group!)} label={groupLabel.get(hovered.data.group!) ?? ''} value="" />
            <TipRow label={ind.short} value={fmt(hovered.value ?? 0, ind, lang)} />
            <TipRow label={t('chart.share')} value={`${formatNumber(total ? ((hovered.value ?? 0) / total) * 100 : 0, 1, lang)}%`} muted />
            {hovered.data.code && <TipRow label="ICD-10" value={hovered.data.code} muted />}
          </Tooltip>
        )}
      </div>
    </ChartFrame>
  );
}
