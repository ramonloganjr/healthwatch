/**
 * Number, unit, date and status formatting, shared by pages and islands.
 * One place decides how a figure is written, so the same value reads the
 * same in a tile, a chart readout, a table and the API docs.
 */
import { NUMBER_LOCALE, getI18n, type Key, type Lang } from '../i18n';
import type { Flag, Indicator, Status } from './types';

type UnitInfo = Pick<Indicator, 'unit' | 'measure' | 'decimals'>;

const nfCache = new Map<string, Intl.NumberFormat>();
function nf(lang: Lang, min: number, max: number, compact = false): Intl.NumberFormat {
  const k = `${lang}|${min}|${max}|${compact}`;
  let f = nfCache.get(k);
  if (!f) {
    f = new Intl.NumberFormat(NUMBER_LOCALE[lang], compact ? { notation: 'compact', maximumFractionDigits: 1 } : { minimumFractionDigits: min, maximumFractionDigits: max });
    nfCache.set(k, f);
  }
  return f;
}

export function formatNumber(v: number, decimals = 0, lang: Lang = 'en'): string {
  return nf(lang, decimals, decimals).format(v);
}

/** Compact axis label: 1.2M, 450K, 12. */
export function compactNumber(v: number, lang: Lang = 'en'): string {
  if (Math.abs(v) < 10_000) return nf(lang, 0, Math.abs(v) < 10 && v % 1 ? 1 : 0).format(v);
  return nf(lang, 0, 1, true).format(v);
}

function currencyPrefix(unit: string): string {
  if (/US\$|USD/i.test(unit)) return 'US$';
  if (/peso|PHP|₱/i.test(unit)) return '₱';
  return '';
}

/**
 * A value with its unit sign: "84.3%", "₱5,402", "622.6". Units that are
 * words ("per 100,000 population") are not repeated here: charts and tiles
 * name the unit once, beside the figure.
 */
export function formatValue(v: number | null | undefined, ind: UnitInfo, lang: Lang = 'en', opts: { decimals?: number; compact?: boolean } = {}): string {
  if (v === null || v === undefined || !Number.isFinite(v)) return '—';
  const d = opts.decimals ?? ind.decimals;
  // Preserve the distinction between a rare event and a true zero at display precision.
  if (ind.measure === 'rate' && v > 0 && v < 0.5 * 10 ** -d) return `<${formatNumber(10 ** -d, d, lang)}`;
  const body = opts.compact ? compactNumber(v, lang) : formatNumber(v, d, lang);
  if (ind.measure === 'percent') return `${body}%`;
  if (ind.measure === 'currency') return `${currencyPrefix(ind.unit)}${body}`;
  return body;
}

/** The unit as a short suffix for tiles: "per 1,000 live births", "years". Empty for percentages and currencies. */
export function unitSuffix(ind: UnitInfo): string {
  if (ind.measure === 'percent') return ind.unit.replace(/^%\s*(of\s*)?/, '').trim() ? ind.unit.replace(/^%\s*/, '') : '';
  return ind.unit;
}

export function formatDate(iso: string | null | undefined, lang: Lang = 'en', opts: Intl.DateTimeFormatOptions = { day: 'numeric', month: 'long', year: 'numeric' }): string {
  if (!iso) return '—';
  const d = new Date(/^\d{4}-\d{2}-\d{2}$/.test(iso) ? `${iso}T00:00:00+08:00` : iso);
  if (Number.isNaN(d.getTime())) return iso;
  return new Intl.DateTimeFormat(lang === 'fil' ? 'fil-PH' : 'en-PH', { timeZone: 'Asia/Manila', ...opts }).format(d);
}

/** "2023" → "2023"; "2010-2015" → "2010–2015"; "2023-10-22" → "week of 22 Oct 2023". */
export function formatPeriod(p: string, lang: Lang = 'en'): string {
  if (/^\d{4}-\d{2}-\d{2}$/.test(p)) return (lang === 'fil' ? 'linggo ng ' : 'week of ') + formatDate(p, lang, { day: 'numeric', month: 'short', year: 'numeric' });
  return p.replace(/^(\d{4})-(\d{4})$/, '$1–$2');
}

export function statusLabel(s: Status, lang: Lang = 'en'): string {
  return getI18n(lang).t(`status.${s}` as Key);
}

/** Short form for table cells. */
export function statusShort(s: Status, lang: Lang = 'en'): string {
  if (s === 'ok' || s === 'zero') return '';
  const k = `status.short.${s}` as Key;
  return getI18n(lang).t(k);
}

export function flagLabel(f: Flag, lang: Lang = 'en'): string {
  return getI18n(lang).t(`flag.${f}` as Key);
}

/** Signed percent change: "+4.2%", "−1.0%", "±0.0%". */
export function formatChange(pct: number, lang: Lang = 'en', decimals = 1): string {
  const sign = pct > 0 ? '+' : pct < 0 ? '−' : '±';
  return `${sign}${formatNumber(Math.abs(pct), decimals, lang)}%`;
}

/** Signed change in percentage points: "+2.1 pts". */
export function formatPoints(d: number, lang: Lang = 'en', decimals = 1): string {
  const sign = d > 0 ? '+' : d < 0 ? '−' : '±';
  return `${sign}${formatNumber(Math.abs(d), decimals, lang)} ${lang === 'fil' ? 'puntos' : 'pts'}`;
}

export function formatBytes(n: number | undefined): string {
  if (!n) return '';
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(0)} KB`;
  return `${(n / 1024 / 1024).toFixed(1)} MB`;
}
