/**
 * The parts every HealthWatch chart is built from: a figure with its title
 * and what it measures, view controls, legend, the plot, a table twin with
 * CSV download, full-screen view, and an "About this chart" block naming
 * the source, period, unit, coverage, dates, method and limitations.
 * Nothing is decorative: every chart says what it counts and where the
 * numbers come from, and every chart can be read as a table.
 *
 * Colours are CSS variables (src/lib/viz.ts), so charts follow the light and
 * dark themes without re-rendering.
 *
 * Motion (see "chart motion" in global.css): marks take their geometry from
 * CSS variables set by barX / barY / dot / rowY / lineStyle below, so a
 * change of data eases into place on the transform property, and ChartFrame
 * grows the marks in once when an off-screen chart scrolls into view. The
 * server render is the final state; reduced motion turns all of it off.
 */
import { useEffect, useId, useRef, useState, type CSSProperties, type ReactNode, type RefObject } from 'react';
import { getI18n, type Key, type Lang } from '../../i18n';
import type { ChartMeta, IndicatorLite, Point } from '../../lib/types';
import { formatPeriod, formatValue } from '../../lib/format';

/* ------------------------------------------------------------------ hooks */

/** Width of an element, tracked with ResizeObserver. `initial` is used for the server render. */
export function useWidth<T extends HTMLElement>(initial = 720): [RefObject<T | null>, number] {
  const ref = useRef<T>(null);
  const [w, setW] = useState(initial);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(entries => {
      const cw = Math.round(entries[0]!.contentRect.width);
      if (cw > 0) setW(cw);
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, w];
}

/** Fetch JSON once per URL (shared across islands on a page). */
const jsonCache = new Map<string, Promise<unknown>>();
export function fetchJson<T>(url: string): Promise<T> {
  let p = jsonCache.get(url);
  if (!p) {
    p = fetch(url).then(r => {
      if (!r.ok) throw new Error(`${r.status} ${url}`);
      return r.json();
    });
    p.catch(() => jsonCache.delete(url));
    jsonCache.set(url, p);
  }
  return p as Promise<T>;
}

export function useJson<T>(url: string | null): { data: T | null; error: boolean; retry: () => void } {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState(false);
  const [n, setN] = useState(0);
  useEffect(() => {
    if (!url) return;
    let live = true;
    setError(false);
    fetchJson<T>(url)
      .then(d => live && setData(d))
      .catch(() => live && setError(true));
    return () => {
      live = false;
    };
  }, [url, n]);
  return { data, error, retry: () => setN(x => x + 1) };
}

/* ----------------------------------------------------------------- scales */

export interface Linear {
  (v: number): number;
  invert: (px: number) => number;
  domain: [number, number];
  range: [number, number];
}
export function linear(domain: [number, number], range: [number, number]): Linear {
  const [d0, d1] = domain;
  const [r0, r1] = range;
  const k = d1 === d0 ? 0 : (r1 - r0) / (d1 - d0);
  const f = ((v: number) => r0 + (v - d0) * k) as Linear;
  f.invert = px => (k === 0 ? d0 : d0 + (px - r0) / k);
  f.domain = domain;
  f.range = range;
  return f;
}

/** Path for a line through points, breaking at nulls. */
export function linePath(pts: ({ x: number; y: number } | null)[]): string {
  let d = '';
  let pen = false;
  for (const p of pts) {
    if (!p) {
      pen = false;
      continue;
    }
    d += `${pen ? 'L' : 'M'}${p.x.toFixed(1)},${p.y.toFixed(1)}`;
    pen = true;
  }
  return d;
}

/* ----------------------------------------------------------------- marks */

const px = (v: number) => `${Math.round(v * 100) / 100}px`;
const num = (v: number) => Math.round(v * 100) / 100;
type Vars = CSSProperties & Record<`--${string}`, string | number>;

/**
 * A horizontal bar: draw <rect className="hw-bar-x" x={0} width={1} …> and
 * pass its start `b` and signed length `w` (px). `b0` is where the bar grows
 * from when the chart first appears (the baseline of a stack), `i` its
 * position in the stagger.
 */
export function barX(b: number, w: number, i = 0, b0?: number): Vars {
  return { '--b': px(b), '--w': num(w), '--i': i, ...(b0 === undefined ? {} : { '--b0': px(b0) }) };
}
/** A vertical bar: <rect className="hw-bar-y" y={0} height={1} …>, from baseline `b`, signed height `h` (negative is up). */
export function barY(b: number, h: number, i = 0, b0?: number): Vars {
  return { '--b': px(b), '--h': num(h), '--i': i, ...(b0 === undefined ? {} : { '--b0': px(b0) }) };
}
/** A point symbol centred on (0,0), moved to (x, y) and scaled by k. */
export function dot(x: number, y: number, k = 1, i = 0): Vars {
  return { '--x': px(x), '--y': px(y), '--k': num(k), '--i': i };
}
/** A row of marks (a bar and its labels) at vertical offset y: rows glide when re-sorted. */
export function rowY(y: number): Vars {
  return { '--y': px(y) };
}
/** Stagger index for marks that only fade in (cells, areas). */
export function stagger(i: number): Vars {
  return { '--i': i };
}
/**
 * A line or area path whose shape morphs when the data change (CSS `d`;
 * browsers without it switch instantly). Keep the `d` attribute as well.
 */
export function lineStyle(d: string): Vars {
  return d ? ({ d: `path("${d}")` } as unknown as Vars) : {};
}

/* ------------------------------------------------------------- formatting */

export function fmt(v: number | null | undefined, ind: Pick<IndicatorLite, 'unit' | 'measure' | 'decimals'>, lang: Lang, decimals?: number): string {
  return formatValue(v, ind, lang, decimals === undefined ? {} : { decimals });
}

/** Text for a point's value, or why there is none. */
export function pointText(p: Point | undefined, ind: IndicatorLite, lang: Lang): string {
  const { t } = getI18n(lang);
  if (!p) return t('chart.noValue');
  if (p.v === null) return t(`status.${p.s}` as Key);
  const pre = p.f?.includes('preliminary') ? t('chart.preliminaryMark') : '';
  return `${fmt(p.v, ind, lang)}${pre}`;
}

/** Shorten a label to fit `px` at about `size` px per character (SVG text does not wrap). */
export function clip(label: string, px: number, size = 13): string {
  const max = Math.max(4, Math.floor(px / (size * 0.56)));
  return label.length > max ? `${label.slice(0, max - 1)}…` : label;
}

/* ------------------------------------------------------------------ table */

export interface TableCell {
  raw: string | number | null;
  text: string;
}
export interface TableData {
  columns: { label: string; num?: boolean }[];
  rows: { key: string; cells: TableCell[] }[];
}
export const cell = (raw: string | number | null, text?: string): TableCell => ({ raw, text: text ?? (raw === null ? '—' : String(raw)) });

function csvOf(table: TableData): string {
  const esc = (v: string | number | null) => {
    if (v === null) return '';
    const s = String(v);
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  return [table.columns.map(c => esc(c.label)).join(','), ...table.rows.map(r => r.cells.map(c => esc(c.raw)).join(','))].join('\n');
}

export function downloadText(text: string, filename: string, type = 'text/csv;charset=utf-8') {
  const blob = new Blob([type.startsWith('text/csv') ? '﻿' + text : text], { type });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function DataTable({ table, caption }: { table: TableData; caption?: string }) {
  return (
    <table className="data-table w-full">
      {caption && <caption className="visually-hidden">{caption}</caption>}
      <thead>
        <tr>
          {table.columns.map((c, i) => (
            <th key={i} scope="col" className={c.num ? 'num' : undefined}>
              {c.label}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {table.rows.map(r => (
          <tr key={r.key}>
            {r.cells.map((c, i) =>
              i === 0 ? (
                <th key={i} scope="row">
                  {c.text}
                </th>
              ) : (
                <td key={i} className={table.columns[i]?.num ? 'num' : undefined}>
                  {c.text}
                </td>
              )
            )}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

/* ------------------------------------------------------------------ frame */

const slug = (s: string) =>
  s
    .toLowerCase()
    .normalize('NFD')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 60) || 'chart';

export type Reveal = 'static' | 'armed' | 'in' | 'live';

/**
 * Entrance and transition state of a chart (data-reveal on the figure):
 * off-screen charts are "armed" (marks collapsed) and grow "in" once when
 * they scroll into view; afterwards they are "live" (data changes ease into
 * place). Visible-at-load charts, reduced motion and no IntersectionObserver
 * skip the entrance. Also reports a resize in progress, so marks follow a
 * window resize at once instead of easing behind it.
 */
export function useReveal(ref: RefObject<HTMLElement | null>): { reveal: Reveal; resizing: boolean } {
  const [reveal, setReveal] = useState<Reveal>('static');
  const [resizing, setResizing] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const timers: number[] = [];
    const later = (f: () => void, ms: number) => timers.push(window.setTimeout(f, ms));
    let io: IntersectionObserver | undefined;
    const r = el.getBoundingClientRect();
    if (typeof IntersectionObserver === 'undefined' || (r.top < innerHeight && r.bottom > 0)) later(() => setReveal('live'), 500);
    else {
      setReveal('armed');
      io = new IntersectionObserver(
        entries => {
          if (!entries.some(e => e.isIntersecting)) return;
          io?.disconnect();
          requestAnimationFrame(() => setReveal('in'));
          later(() => setReveal('live'), 1700);
        },
        { threshold: 0.12 }
      );
      io.observe(el);
    }
    let last = Math.round(r.width);
    let settle = 0;
    const ro = new ResizeObserver(([e]) => {
      const w = Math.round(e!.contentRect.width);
      if (w === last) return;
      last = w;
      setResizing(true);
      clearTimeout(settle);
      settle = window.setTimeout(() => setResizing(false), 250);
    });
    ro.observe(el);
    return () => {
      io?.disconnect();
      ro.disconnect();
      timers.forEach(clearTimeout);
      clearTimeout(settle);
    };
  }, [ref]);
  return { reveal, resizing };
}

export function ChartFrame({
  lang,
  title,
  subtitle,
  measure,
  controls,
  legend,
  children,
  table,
  meta,
  notes,
  className = '',
  file,
}: {
  lang: Lang;
  title: string;
  subtitle?: string;
  /** What is counted: "Rate per 100,000 population", "Survey estimate"… */
  measure?: string;
  controls?: ReactNode;
  legend?: ReactNode;
  children: ReactNode;
  table?: TableData;
  meta?: ChartMeta;
  /** Short notes shown under the plot (hatching, intervals, indexing). */
  notes?: ReactNode;
  className?: string;
  /** File name for the CSV download (without extension). */
  file?: string;
}) {
  const { t } = getI18n(lang);
  const uid = useId();
  const titleId = `${uid}-t`;
  const fig = useRef<HTMLElement>(null);
  const { reveal, resizing } = useReveal(fig);
  const [full, setFull] = useState(false);
  const [canFull, setCanFull] = useState(false);
  useEffect(() => {
    setCanFull(typeof document.documentElement.requestFullscreen === 'function');
    const on = () => setFull(document.fullscreenElement === fig.current);
    document.addEventListener('fullscreenchange', on);
    return () => document.removeEventListener('fullscreenchange', on);
  }, []);
  const toggleFull = () => {
    if (document.fullscreenElement) void document.exitFullscreen();
    else void fig.current?.requestFullscreen?.();
  };
  const btn = 'hw-btn hw-btn-sm';
  return (
    <figure
      ref={fig}
      className={`card hw-fig m-0 font-sans ${full ? 'overflow-auto bg-paper' : ''} ${className}`}
      aria-labelledby={titleId}
      data-reveal={reveal === 'static' ? undefined : reveal === 'live' && resizing ? 'static' : reveal}
    >
      <figcaption className="flex items-start justify-between gap-4 border-b border-rule px-6 py-4 max-md:px-4">
        <span className="min-w-0">
          {measure && <span className="hw-label mb-1 block text-navy">{measure.charAt(0).toLocaleUpperCase() + measure.slice(1)}</span>}
          <span id={titleId} className="block font-display text-[18px] font-semibold leading-snug text-ink">
            {title}
          </span>
          {subtitle && <span className="mt-1 block max-w-(--container-measure) text-[14px] leading-relaxed text-ink-3">{subtitle}</span>}
        </span>
        <span className="flex shrink-0 gap-1.5 no-print">
          {canFull && (
            <button type="button" onClick={toggleFull} className={btn} aria-pressed={full}>
              <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="square" aria-hidden="true">
                {full ? <path d="M9 4v5H4M15 4v5h5M9 20v-5H4M15 20v-5h5" /> : <path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5" />}
              </svg>
              <span className="max-sm:sr-only">{full ? t('common.exitFullscreen') : t('common.fullscreen')}</span>
            </button>
          )}
        </span>
      </figcaption>
      <div className={full ? 'px-10 pb-10 pt-6' : 'px-6 pb-5 pt-5 max-md:px-4 max-md:pb-4'}>
        {controls && <div className="mb-5 flex flex-wrap items-end gap-x-5 gap-y-3">{controls}</div>}
        {legend}
        {children}
        {notes && <div className="mt-2 text-[12px] leading-relaxed text-ink-3">{notes}</div>}
        {table && (
          <details className="group mt-4 border-t border-rule pt-3 text-[13px]">
            <summary className="flex min-h-8 cursor-pointer list-none items-center gap-2 font-medium text-navy [&::-webkit-details-marker]:hidden">
              <Chevron />
              {t('chart.showTable')}
            </summary>
            <div className="mt-3 max-h-[28rem] overflow-auto border border-rule" role="region" aria-label={t('chart.tableRegion', { title })} tabIndex={0}>
              <DataTable table={table} caption={title} />
            </div>
            <button type="button" className={`${btn} mt-3`} onClick={() => downloadText(csvOf(table), `${file ?? slug(title)}.csv`)}>
              <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="square" aria-hidden="true">
                <path d="M12 3v12m0 0-4-4m4 4 4-4M4 17v3h16v-3" />
              </svg>
              {t('chart.downloadCsv')}
            </button>
          </details>
        )}
        {meta && <MetaBlock meta={meta} lang={lang} />}
      </div>
    </figure>
  );
}

/** The disclosure arrow of a <details> summary: turns when it opens. */
function Chevron() {
  return (
    <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="square" aria-hidden="true" className="shrink-0 transition-transform duration-150 group-open:rotate-90">
      <path d="M9 5l7 7-7 7" />
    </svg>
  );
}

/** Source, period, unit, coverage, dates, method and limits, in one compact block. */
export function MetaBlock({ meta, lang }: { meta: ChartMeta; lang: Lang }) {
  const { t } = getI18n(lang);
  const row = (label: string, value: ReactNode) => (
    <div className="flex gap-3 max-md:flex-col max-md:gap-0">
      <dt className="hw-label w-32 shrink-0 text-ink-3 max-md:w-auto">{label}</dt>
      <dd className="m-0 text-ink-2">{value}</dd>
    </div>
  );
  return (
    <details className="group mt-3 border-t border-rule pt-3 text-[13px] leading-relaxed">
      <summary className="flex min-h-8 cursor-pointer list-none items-center gap-2 font-medium text-ink-2 hover:text-navy [&::-webkit-details-marker]:hidden">
        <Chevron />
        {t('chart.about')}
      </summary>
      <dl className="m-0 mt-3 space-y-2">
        {row(
          meta.sources.length > 1 ? t('common.sources') : t('common.source'),
          meta.sources.map((s, i) => (
            <span key={s.href + i} className="block">
              <span lang="en">{s.label}</span>.{' '}
              <a href={s.href} target="_blank" rel="noopener noreferrer external" className="text-navy underline">
                {t('common.originalTable')}
                <span className="visually-hidden"> {t('common.newTab')}</span>
              </a>
            </span>
          ))
        )}
        {row(t('chart.meta.period'), meta.period)}
        {row(t('chart.meta.unit'), meta.unit)}
        {meta.coverage && row(t('chart.meta.coverage'), meta.coverage)}
        {(meta.updated || meta.retrieved) &&
          row(
            t('chart.meta.updated'),
            [meta.updated && t('chart.meta.updatedBySource', { date: meta.updated }), meta.retrieved && t('chart.meta.retrieved', { date: meta.retrieved })].filter(Boolean).join(' · ')
          )}
        {meta.method?.length ? row(t('chart.meta.method'), meta.method.map((m, i) => <span key={i} className="block" lang="en">{m}</span>)) : null}
        {meta.notes?.length ? row(t('chart.meta.limits'), meta.notes.map((m, i) => <span key={i} className="block" lang="en">{m}</span>)) : null}
      </dl>
    </details>
  );
}

/* --------------------------------------------------------------- controls */

/** A segmented control. Native radios, so it works by keyboard and without styles. */
export function Segmented<T extends string>({ label, value, options, onChange }: { label: string; value: T; options: { value: T; label: string }[]; onChange: (v: T) => void }) {
  const name = useId();
  return (
    <fieldset className="m-0 min-w-0 border-0 p-0">
      <legend className="hw-label mb-1.5 p-0 text-ink-3">{label}</legend>
      <span className="hw-seg">
        {options.map(o => (
          <label key={o.value}>
            <input type="radio" name={name} value={o.value} checked={value === o.value} onChange={() => onChange(o.value)} className="sr-only" />
            {o.label}
          </label>
        ))}
      </span>
    </fieldset>
  );
}

/** A labelled native select. */
export function SelectField<T extends string>({
  label,
  value,
  options,
  onChange,
  className = '',
}: {
  label: string;
  value: T;
  options: { value: T; label: string; group?: string }[];
  onChange: (v: T) => void;
  className?: string;
}) {
  const id = useId();
  const groups = [...new Set(options.map(o => o.group ?? ''))];
  const opt = (o: { value: T; label: string }) => (
    <option key={o.value} value={o.value}>
      {o.label}
    </option>
  );
  return (
    <span className={`inline-flex min-w-0 flex-col ${className}`}>
      <label htmlFor={id} className="hw-label mb-1.5 text-ink-3">
        {label}
      </label>
      <select
        id={id}
        value={value}
        onChange={e => onChange(e.target.value as T)}
        className="h-10 min-w-0 max-w-full pl-3 pr-9 text-[14px] max-md:text-[17px]"
      >
        {groups.length > 1
          ? groups.map(g => (
              <optgroup key={g} label={g}>
                {options.filter(o => (o.group ?? '') === g).map(opt)}
              </optgroup>
            ))
          : options.map(opt)}
      </select>
    </span>
  );
}

/* ----------------------------------------------------------------- legend */

export interface LegendItem {
  id: string;
  label: string;
  color: string;
  shape?: 'line' | 'dash' | 'square' | 'dot' | 'diamond' | 'hatch' | 'band';
}
export function Legend({ items, lang }: { items: LegendItem[]; lang: Lang }) {
  const { t } = getI18n(lang);
  return (
    <ul className="m-0 mb-3 flex list-none flex-wrap gap-x-5 gap-y-1.5 p-0 text-[13px] text-ink-2" aria-label={t('chart.legend')}>
      {items.map(i => (
        <li key={i.id} className="inline-flex items-center gap-2">
          {i.shape === 'hatch' ? (
            <span className="no-data-swatch inline-block h-3 w-4 border border-rule-strong" aria-hidden="true" />
          ) : (
            <svg width="18" height="12" aria-hidden="true" className="shrink-0">
              {i.shape === 'line' ? (
                <line x1="1" y1="6" x2="17" y2="6" stroke={i.color} strokeWidth="2.5" />
              ) : i.shape === 'dash' ? (
                <line x1="1" y1="6" x2="17" y2="6" stroke={i.color} strokeWidth="2" strokeDasharray="4 3" />
              ) : i.shape === 'dot' ? (
                <rect x="5" y="2" width="8" height="8" fill={i.color} />
              ) : i.shape === 'diamond' ? (
                <rect x="5" y="2" width="8" height="8" fill={i.color} transform="rotate(45 9 6)" />
              ) : i.shape === 'band' ? (
                <rect x="1" y="2" width="16" height="8" fill={i.color} opacity="0.22" />
              ) : (
                <rect x="3" y="1" width="12" height="10" fill={i.color} />
              )}
            </svg>
          )}
          {i.label}
        </li>
      ))}
    </ul>
  );
}

/* ---------------------------------------------------------------- tooltip */

/**
 * Floating readout for the hovered or focused mark. It repeats what the
 * table shows. Placed beside the mark (flipped at the right edge) with a
 * transform, so following the pointer costs no layout.
 */
export function Tooltip({ x, y, width, children }: { x: number; y: number; width: number; children: ReactNode }) {
  const W = 248;
  const right = x + W + 20 > width;
  const left = Math.round(right ? Math.max(0, x - W - 14) : x + 14);
  return (
    <div className="hw-tip" style={{ transform: `translate3d(${left}px, ${Math.round(Math.max(0, y))}px, 0)` }} role="presentation">
      {children}
    </div>
  );
}

export function TipTitle({ children }: { children: ReactNode }) {
  return <div className="mb-1.5 border-b border-rule pb-1.5 font-semibold text-ink">{children}</div>;
}

export function TipRow({ color, value, label, muted, dashed }: { color?: string; value: string; label: string; muted?: boolean; dashed?: boolean }) {
  return (
    <div className="flex items-baseline justify-between gap-3 py-px">
      <span className="inline-flex min-w-0 items-center gap-1.5 text-ink-2">
        {color && (
          <span
            className="inline-block h-[3px] w-3 shrink-0"
            style={dashed ? { backgroundImage: `linear-gradient(90deg, ${color} 60%, transparent 0)`, backgroundSize: '5px 3px' } : { background: color }}
            aria-hidden="true"
          />
        )}
        <span className="truncate">{label}</span>
      </span>
      <span className={`shrink-0 tabular-nums ${muted ? 'text-ink-3' : 'font-semibold'}`}>{value}</span>
    </div>
  );
}

/* ------------------------------------------------------------ empty/error */

export function ChartMessage({ children, height = 240, action }: { children: ReactNode; height?: number; action?: ReactNode }) {
  return (
    <div className="grid place-items-center border border-dashed border-rule-strong bg-paper-2 px-6 text-center text-[14px] text-ink-3" style={{ height }}>
      <div>
        <p className="m-0">{children}</p>
        {action && <div className="mt-3">{action}</div>}
      </div>
    </div>
  );
}

export function ChartSkeleton({ height = 280 }: { height?: number }) {
  return <div className="skeleton" style={{ height }} aria-hidden="true" />;
}

/** Ticks for a time axis: about `n` evenly spaced, whole-year labels. */
export function yearTicks(min: number, max: number, n = 6): number[] {
  const span = max - min;
  if (span <= 0) return [Math.round(min)];
  const steps = [1, 2, 5, 10, 20, 25, 50];
  const step = steps.find(s => span / s <= n) ?? 50;
  const out: number[] = [];
  for (let y = Math.ceil(min / step) * step; y <= max + 1e-9; y += step) out.push(y);
  return out;
}

export { formatPeriod };
