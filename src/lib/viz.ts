/**
 * Chart colours and encodings. Every value is a CSS variable defined in
 * src/styles/global.css for the light and the dark theme, so charts follow
 * the theme without re-rendering. The palettes were checked with the dataviz
 * palette validator: light against #ffffff, dark against #0f1729.
 *
 * - CATEGORICAL: 8 slots in fixed order, never cycled; a ninth series folds
 *   into "Other" or small multiples. Colour follows the entity, never its rank.
 * - SEQUENTIAL: 5 classes of one hue (navy), low → high.
 * - DIVERGING: blue = lower, orange = higher, neutral gray midpoint. They say
 *   "lower" and "higher", never "better" or "worse".
 */
export const CATEGORICAL = [1, 2, 3, 4, 5, 6, 7, 8].map(i => `var(--hw-series-${i})`);
export const SEQUENTIAL = [1, 2, 3, 4, 5].map(i => `var(--hw-seq-${i})`);
export const SEQUENTIAL_INK = [1, 2, 3, 4, 5].map(i => `var(--hw-seq-ink-${i})`);
/** Text on a mark filled with series slot 1–7 (slot 8 carries no text), and on MUTED. */
export const SERIES_INK = [1, 2, 3, 4, 5, 6, 7].map(i => `var(--hw-series-ink-${i})`);
export const MUTED_INK = 'var(--hw-muted-ink)';
export const DIVERGING = { lower: 'var(--hw-div-low)', higher: 'var(--hw-div-high)', mid: 'var(--hw-div-mid)' } as const;

/** Chart chrome. */
export const INK = 'var(--hw-ink)';
export const INK_2 = 'var(--hw-ink-2)';
export const INK_3 = 'var(--hw-ink-3)';
export const GRID = 'var(--hw-chart-grid)';
export const AXIS = 'var(--hw-chart-axis)';
export const SURFACE = 'var(--hw-surface)';
/** The national reference series, drawn under regional series. */
export const NATIONAL = 'var(--hw-chart-ref)';
/** De-emphasised marks. */
export const MUTED = 'var(--hw-chart-muted)';
export const NODATA = 'var(--hw-nodata)';

/** Colour for the n-th series (0-based), or null past slot 8 (fold into "Other"). */
export function seriesColor(n: number): string {
  return CATEGORICAL[Math.min(n, CATEGORICAL.length - 1)]!;
}
