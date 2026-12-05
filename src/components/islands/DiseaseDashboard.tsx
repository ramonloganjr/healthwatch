/**
 * Home page dashboard: the five communicable and the five non-communicable
 * causes with the most registered deaths (src/lib/diseases.ts builds the
 * data and documents the method, which the page also states).
 *
 * - Two switches: the disease group, and the order (registered deaths, as
 *   the PSA ranks leading causes, or the age-standardised death rate).
 * - Four counters for the group; a ranked list whose bars share one scale
 *   across both groups, so switching group shows the difference in size.
 * - Choosing a cause updates its detail panel (rates with intervals, share,
 *   change, related figures from other sources), the regional map and the
 *   trend. The method, exclusions, sources and ranks 1–10 are one click away.
 *
 * Motion: when the dashboard first scrolls into view the bars grow and the
 * counters count up; switching group replays that entrance; switching the
 * order moves rows to their new place; counters ease between values. With
 * reduced motion nothing moves, and the server render is the final state.
 * Counters write their digits straight to the DOM (no re-render per frame)
 * and keep the final value for screen readers.
 */
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { getI18n, localizePath, type Key, type Lang } from '../../i18n';
import type { ChartMeta, EstimateType, IndicatorLite, Measure, Point } from '../../lib/types';
import { formatChange, formatNumber, formatPeriod, formatValue, unitSuffix } from '../../lib/format';
import { isNum } from '../../lib/stats';
import { DataTable, MetaBlock, Segmented, cell, stagger, useReveal, type Reveal, type TableData } from '../charts/core';
import RegionMap, { type MapLayer, type MapRegion, type MapValue } from './RegionMap';
import TrendChart from './TrendChart';

export type DiseaseGroupId = 'communicable' | 'ncd';
export type RankBasis = 'deaths' | 'asdr';
export type RelatedKey = 'fhsisPneumonia' | 'tbIncidence' | 'fhsisTb' | 'diabetesPrevalence' | 'hypertensionPrevalence' | 'fhsisHypertension';

/** A figure from another source about the same condition, with its own scope, year and source. */
export interface RelatedFigure {
  key: RelatedKey;
  v: number;
  lo?: number;
  hi?: number;
  unit: string;
  measure: Measure;
  decimals: number;
  period: string;
  estimate: EstimateType;
  source: { label: string; href: string };
  rate?: { v: number; unit: string; measure: Measure; decimals: number };
}

export interface DiseaseCause {
  id: string;
  /** Mortality Tabulation List 1 name, as the PSA publishes it. */
  label: string;
  icd10: string;
  /** Rank within the group (1 = most); null when the cause has no rate. */
  rank: { deaths: number; asdr: number | null };
  deaths: number;
  deathsPrev: number | null;
  crude: number | null;
  asdr: number | null;
  lo: number | null;
  hi: number | null;
  /** % of all registered deaths in the year. */
  share: number;
  /** % change in registered deaths since the previous year. */
  change: number | null;
  /** Only for causes in either top five. */
  trend?: Point[];
  regions?: Record<string, MapValue>;
  related?: RelatedFigure[];
}

export interface DiseaseData {
  year: string;
  prev: string | null;
  /** First year of the full cause-of-death tables; earlier trend years come from the PSA's ten leading causes. */
  causeFirst: string;
  trendFirst: string;
  total: number;
  totalPrev: number | null;
  illDefinedShare: number | null;
  sepsis: number | null;
  groups: Record<DiseaseGroupId, DiseaseCause[]>;
  ind: { deaths: IndicatorLite; crude: IndicatorLite; asdr: IndicatorLite };
  meta: { rank: ChartMeta; map: ChartMeta; trend: ChartMeta };
}

export interface DiseaseDashboardProps {
  lang: Lang;
  data: DiseaseData;
  regions: MapRegion[];
}

const TOP = 5;
const GROUPS: DiseaseGroupId[] = ['communicable', 'ncd'];
/** Colour follows the group (categorical slots 1 and 2), in the list, its legend and the trend line. */
const GROUP_COLOR: Record<DiseaseGroupId, string> = { communicable: 'var(--hw-series-1)', ncd: 'var(--hw-series-2)' };
const EASE = 'cubic-bezier(0.22, 0.8, 0.24, 1)';
/** Causes whose scope needs a word of explanation beside the name. */
const NOTES = new Set(['1-017', '1-026', 'covid-19']);
const BADGE_TONE: Partial<Record<EstimateType, string>> = {
  modelled: 'border-[var(--hw-series-7)] text-ink-2',
  survey: 'border-[var(--hw-series-3)] text-ink-2',
  derived: 'border-navy text-navy',
};

const reducedMotion = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
const top = (data: DiseaseData, g: DiseaseGroupId, b: RankBasis) =>
  data.groups[g].filter(c => (c.rank[b] ?? Infinity) <= TOP).sort((x, y) => x.rank[b]! - y.rank[b]!);
const valueOf = (c: DiseaseCause, b: RankBasis) => (b === 'deaths' ? c.deaths : c.asdr);

/**
 * A number that counts to its value: from 0 the first time its block
 * scrolls into view, then from the value shown to each new value. The
 * digits are hidden from screen readers, which read the final value.
 */
function Counter({ value, format, phase }: { value: number; format: (v: number) => string; phase: Reveal }) {
  const el = useRef<HTMLSpanElement>(null);
  const shown = useRef(value);
  const entered = useRef(false);
  useLayoutEffect(() => {
    const node = el.current;
    if (!node || phase === 'armed') return;
    let from = shown.current;
    if (phase === 'in' && !entered.current) {
      entered.current = true;
      from = 0;
    }
    if (phase === 'static' || from === value || reducedMotion()) {
      shown.current = value;
      node.textContent = format(value);
      return;
    }
    // Paint the start value now, so the new value never flashes before the count.
    node.textContent = format(from);
    const start = performance.now();
    const dur = from === 0 ? 1100 : 700;
    let raf = requestAnimationFrame(function tick(now) {
      const k = Math.min(1, (now - start) / dur);
      const v = from + (value - from) * (1 - (1 - k) ** 3);
      shown.current = v;
      node.textContent = format(k === 1 ? value : v);
      if (k < 1) raf = requestAnimationFrame(tick);
    });
    return () => cancelAnimationFrame(raf);
    // `format` is a fresh closure each render: the value and the phase decide when to count.
  }, [value, phase]);
  const text = format(value);
  return (
    <>
      <span ref={el} aria-hidden="true">
        {text}
      </span>
      <span className="sr-only">{text}</span>
    </>
  );
}

export default function DiseaseDashboard({ lang, data, regions }: DiseaseDashboardProps) {
  const { t } = getI18n(lang);
  const en = lang === 'en' ? undefined : 'en';
  const stage = useRef<HTMLDivElement>(null);
  const list = useRef<HTMLOListElement>(null);
  const flip = useRef<Map<string, number> | null>(null);
  const timers = useRef<{ raf: number[]; to: number[] }>({ raf: [], to: [] });
  const { reveal, resizing } = useReveal(stage);
  const [replay, setReplay] = useState<Reveal | null>(null);
  const [group, setGroup] = useState<DiseaseGroupId>('communicable');
  const [basis, setBasis] = useState<RankBasis>('deaths');
  const [picked, setPicked] = useState<Partial<Record<DiseaseGroupId, string>>>({});
  const [said, setSaid] = useState('');

  const rows = top(data, group, basis);
  const selected = rows.find(c => c.id === picked[group]) ?? rows[0]!;
  // One scale for both groups, so the bars show how the groups compare.
  const max = Math.max(1, ...GROUPS.flatMap(g => top(data, g, basis).map(c => valueOf(c, basis) ?? 0)));
  const prev = data.prev;
  const listName = t(`dd.top.${group}`);

  const n0 = (v: number) => formatNumber(v, 0, lang);
  const r1 = (v: number) => formatNumber(v, data.ind.asdr.decimals, lang);
  const pct = (v: number) => `${formatNumber(v, 1, lang)}%`;
  const chg = (v: number) => formatChange(v, lang);

  // Group totals: the five causes shown, against all registered deaths.
  const sum = rows.reduce((s, c) => s + c.deaths, 0);
  const prevs = rows.map(c => c.deathsPrev);
  const sumPrev = prevs.every(isNum) ? prevs.reduce((s, v) => s + v, 0) : null;
  const change = sumPrev ? ((sum - sumPrev) / sumPrev) * 100 : null;
  const mover = rows.filter(c => isNum(c.change)).sort((a, b) => Math.abs(b.change!) - Math.abs(a.change!))[0];

  const clearTimers = () => {
    timers.current.raf.forEach(cancelAnimationFrame);
    timers.current.to.forEach(clearTimeout);
    timers.current = { raf: [], to: [] };
  };
  useEffect(() => clearTimers, []);

  const announce = (g: DiseaseGroupId, b: RankBasis, cause: string) => setSaid(t('dd.said', { list: t(`dd.top.${g}`), basis: t(`dd.basis.${b}`).toLocaleLowerCase(), cause }));

  const chooseGroup = (g: DiseaseGroupId) => {
    if (g === group) return;
    const next = top(data, g, basis);
    setGroup(g);
    announce(g, basis, (next.find(c => c.id === picked[g]) ?? next[0]!).label);
    if (reducedMotion() || reveal !== 'live') return;
    // Replay the entrance for the new list: collapse, then grow.
    clearTimers();
    setReplay('armed');
    timers.current.raf.push(requestAnimationFrame(() => timers.current.raf.push(requestAnimationFrame(() => setReplay('in')))));
    timers.current.to.push(window.setTimeout(() => setReplay(null), 1300));
  };

  const chooseBasis = (b: RankBasis) => {
    if (b === basis) return;
    // Where each row is now, so it can glide to its new place (FLIP).
    if (list.current) flip.current = new Map([...list.current.children].map(li => [(li as HTMLElement).dataset.id!, (li as HTMLElement).offsetTop]));
    setBasis(b);
    const next = top(data, group, b);
    announce(group, b, (next.find(c => c.id === picked[group]) ?? next[0]!).label);
  };

  const order = `${group}|${rows.map(r => r.id).join()}`;
  useLayoutEffect(() => {
    const before = flip.current;
    flip.current = null;
    if (!before || !list.current || reducedMotion()) return;
    for (const li of [...list.current.children] as HTMLElement[]) {
      const y = before.get(li.dataset.id!);
      const dy = y === undefined ? 0 : y - li.offsetTop;
      if (dy) li.animate([{ transform: `translateY(${dy}px)` }, { transform: 'translateY(0)' }], { duration: 460, easing: EASE });
    }
  }, [order]);

  const choose = (c: DiseaseCause) => {
    setPicked(p => ({ ...p, [group]: c.id }));
    setSaid(t('dd.saidCause', { cause: c.label }));
  };

  const layer: MapLayer = useMemo(
    () => ({
      id: `asdr:${selected.id}`,
      label: selected.label,
      ind: data.ind.asdr,
      byPeriod: { [data.year]: selected.regions ?? {} },
      national: { [data.year]: selected.asdr },
      meta: data.meta.map,
    }),
    [selected, data]
  );
  const derivedYears = (selected.trend ?? []).filter(p => p.f?.includes('derived')).map(p => p.p);
  const trendNotes = [data.trendFirst < data.causeFirst ? t('dd.trend.note', { from: data.causeFirst }) : '', derivedYears.length ? t('dd.trend.covid', { year: derivedYears.join(', ') }) : ''].filter(Boolean).join(' ');

  const tiles = [
    { key: 'deaths', label: t('dd.sum.deaths', { year: data.year }), value: sum, format: n0 },
    { key: 'share', label: t('dd.sum.share', { total: n0(data.total) }), value: (sum / data.total) * 100, format: pct },
    ...(prev && isNum(change) ? [{ key: 'change', label: t('dd.sum.change', { prev }), value: change, format: chg }] : []),
    ...(prev && mover ? [{ key: 'mover', label: t('dd.sum.mover', { prev }), value: mover.change!, format: chg, cause: mover.label }] : []),
  ];

  const table: TableData = {
    columns: [
      { label: t('dd.table.cause') },
      { label: t('dd.table.rank'), num: true },
      { label: t('dd.table.icd') },
      { label: t('dd.table.deaths', { year: data.year }), num: true },
      ...(prev ? [{ label: t('dd.table.deaths', { year: prev }), num: true }, { label: t('dd.table.change', { prev }), num: true }] : []),
      { label: t('dd.table.crude'), num: true },
      { label: t('dd.table.asdr'), num: true },
      { label: t('dd.table.interval'), num: true },
      { label: t('dd.table.rankAsdr'), num: true },
    ],
    rows: data.groups[group].map(c => ({
      key: c.id,
      cells: [
        cell(c.label),
        cell(c.rank.deaths),
        cell(c.icd10),
        cell(c.deaths, n0(c.deaths)),
        ...(prev ? [cell(c.deathsPrev, isNum(c.deathsPrev) ? n0(c.deathsPrev) : '—'), cell(c.change, isNum(c.change) ? chg(c.change) : '—')] : []),
        cell(c.crude, isNum(c.crude) ? r1(c.crude) : '—'),
        cell(c.asdr, isNum(c.asdr) ? r1(c.asdr) : '—'),
        cell(isNum(c.lo) ? `${c.lo}–${c.hi}` : null, isNum(c.lo) && isNum(c.hi) ? `${r1(c.lo)}–${r1(c.hi)}` : '—'),
        cell(c.rank.asdr, c.rank.asdr === null ? '—' : String(c.rank.asdr)),
      ],
    })),
  };

  const facts = [
    { key: 'deaths', label: t('dd.detail.deaths', { year: data.year }), value: selected.deaths, format: n0, sub: prev && isNum(selected.change) && isNum(selected.deathsPrev) ? t('dd.detail.from', { change: chg(selected.change), n: n0(selected.deathsPrev), prev }) : null },
    { key: 'share', label: t('dd.detail.share'), value: selected.share, format: pct, sub: t('dd.detail.ofAll', { n: n0(data.total), year: data.year }) },
    ...(isNum(selected.crude) ? [{ key: 'crude', label: t('dd.detail.crude'), value: selected.crude, format: r1, sub: t('dd.detail.per100k') }] : []),
    ...(isNum(selected.asdr)
      ? [{ key: 'asdr', label: t('dd.detail.asdr'), value: selected.asdr, format: r1, sub: isNum(selected.lo) && isNum(selected.hi) ? `${t('dd.detail.per100k')}; ${t('dd.detail.interval', { lo: r1(selected.lo), hi: r1(selected.hi) })}` : t('dd.detail.per100k') }]
      : []),
  ];
  const note = NOTES.has(selected.id) ? t(`dd.note.${selected.id}` as Key) : null;

  return (
    <div className="font-sans">
      <div className="hw-toolbar flex flex-wrap items-end gap-x-8 gap-y-3 px-5 py-3.5 max-md:px-4">
        <Segmented label={t('dd.group')} value={group} onChange={chooseGroup} options={GROUPS.map(g => ({ value: g, label: t(`dd.group.${g}`) }))} />
        <Segmented
          label={t('dd.rankBy')}
          value={basis}
          onChange={chooseBasis}
          options={[
            { value: 'deaths', label: t('dd.seg.deaths') },
            { value: 'asdr', label: t('dd.seg.asdr') },
          ]}
        />
      </div>

      <div ref={stage} data-reveal={replay ?? (reveal === 'static' || (reveal === 'live' && resizing) ? undefined : reveal)}>
        <dl className="m-0 mt-5 grid grid-cols-4 gap-px border border-rule bg-rule max-lg:grid-cols-2">
          {tiles.map(tile => (
            <div key={tile.key} className="flex min-w-0 flex-col bg-surface px-5 py-4 max-md:px-3.5">
              <dt className="order-3 mt-1.5 text-[13px] leading-snug text-ink-3">{tile.label}</dt>
              <dd className="order-1 m-0 font-display text-[clamp(24px,2.6vw,30px)] font-bold leading-none tabular-nums text-ink">
                <Counter value={tile.value} format={tile.format} phase={reveal} />
              </dd>
              {'cause' in tile && (
                <dd className="order-2 m-0 mt-1.5 text-[13px] font-semibold leading-snug text-ink-2" lang={en}>
                  {tile.cause}
                </dd>
              )}
            </div>
          ))}
        </dl>

        <div className="mt-6 grid grid-cols-[minmax(0,7fr)_minmax(0,5fr)] items-start gap-6 max-lg:grid-cols-1">
          <section className="card min-w-0" aria-labelledby="dd-list-h">
            <header className="flex flex-wrap items-start justify-between gap-x-6 gap-y-2 border-b border-rule px-6 py-4 max-md:px-4">
              <span className="min-w-0">
                <h3 id="dd-list-h" className="m-0 flex items-center gap-2.5 font-display text-[18px] font-semibold leading-snug text-ink">
                  <span className="inline-block h-3 w-3 shrink-0" style={{ background: GROUP_COLOR[group] }} aria-hidden="true" />
                  {listName}
                </h3>
                <p className="m-0 mt-1 text-[14px] text-ink-3">{t(`dd.rankedBy.${basis}`, { year: data.year })}</p>
              </span>
              <p className="m-0 max-w-[16rem] text-[12px] leading-relaxed text-ink-3">{t('dd.scale')}</p>
            </header>
            <ol ref={list} className="m-0 list-none p-0" aria-labelledby="dd-list-h">
              {rows.map((c, i) => {
                const v = valueOf(c, basis);
                const on = c.id === selected.id;
                const frac = isNum(v) ? Math.max(0, Math.min(1, v / max)) : 0;
                return (
                  <li key={`${group}:${c.id}`} data-id={c.id} className="hw-fade border-b border-rule last:border-b-0" style={stagger(i * 4)}>
                    <button
                      type="button"
                      aria-pressed={on}
                      onClick={() => choose(c)}
                      className={`grid w-full cursor-pointer grid-cols-[2rem_minmax(0,1fr)_auto] items-start gap-x-3 border-0 border-l-[3px] px-5 py-3.5 text-left font-sans transition-colors duration-150 max-md:px-4 ${on ? 'border-l-navy bg-navy-tint' : 'border-l-transparent bg-transparent hover:bg-paper-2'}`}
                    >
                      <span className={`font-display text-[24px] font-bold leading-none tabular-nums ${on ? 'text-navy' : 'text-ink-3'}`}>{c.rank[basis]}</span>
                      <span className="min-w-0">
                        <span className="block text-[15px] font-semibold leading-snug text-ink" lang={en}>
                          {c.label}
                        </span>
                        <span className="mt-0.5 flex flex-wrap gap-x-3 text-[12px] text-ink-3">
                          <span>ICD-10 {c.icd10}</span>
                          {basis === 'deaths' && prev && isNum(c.change) && (
                            <span className="tabular-nums text-ink-2">
                              <span aria-hidden="true">{c.change > 0 ? '▲' : c.change < 0 ? '▼' : '■'} </span>
                              {chg(c.change)} {t('dd.since', { prev })}
                            </span>
                          )}
                        </span>
                      </span>
                      <span className="text-right">
                        <span className="block font-display text-[20px] font-semibold leading-none tabular-nums text-ink">{isNum(v) ? (basis === 'deaths' ? n0(v) : r1(v)) : '—'}</span>
                        <span className="mt-1 block text-[12px] text-ink-3">{t(basis === 'deaths' ? 'dd.unit.deaths' : 'dd.unit.rate')}</span>
                      </span>
                      {/* Every track has the same width, so bar lengths compare across rows and groups. */}
                      <span className="relative col-start-2 col-end-4 mt-2.5 block h-2 overflow-hidden bg-paper-3" aria-hidden="true">
                        <span className="hw-bar-x absolute inset-y-0 left-0 block w-full origin-left" style={{ '--b': '0px', '--w': frac.toFixed(4), '--i': i * 4, background: GROUP_COLOR[group] } as CSSProperties} />
                      </span>
                    </button>
                  </li>
                );
              })}
            </ol>
            <div className="border-t border-rule px-6 pb-5 max-md:px-4">
              <MetaBlock meta={data.meta.rank} lang={lang} />
            </div>
          </section>

          <section className="card min-w-0 p-6 max-md:p-4" aria-labelledby="dd-detail-h">
            <p className="hw-label m-0 text-ink-3">{t('dd.detail.rank', { group: t(`dd.group.${group}`), rank: selected.rank[basis] ?? '—' })}</p>
            <h3 id="dd-detail-h" className="m-0 mt-1.5 font-display text-[24px] font-semibold leading-tight text-ink" lang={en}>
              {selected.label}
            </h3>
            <p className="m-0 mt-1 text-[13px] text-ink-3">ICD-10 {selected.icd10}</p>
            {note && <p className="m-0 mt-3 border-l-2 border-rule-strong pl-3 text-[14px] leading-relaxed text-ink-2">{note}</p>}
            <dl className="m-0 mt-5 grid grid-cols-2 gap-px border border-rule bg-rule">
              {facts.map(f => (
                <div key={f.key} className="flex min-w-0 flex-col bg-surface px-4 py-3.5 max-md:px-3">
                  <dt className="text-[13px] font-medium leading-snug text-ink-2">{f.label}</dt>
                  <dd className="m-0 mt-1.5 font-display text-[24px] font-bold leading-none tabular-nums text-ink">
                    <Counter value={f.value} format={f.format} phase={reveal} />
                  </dd>
                  {f.sub && <dd className="m-0 mt-1.5 text-[12px] leading-snug text-ink-3">{f.sub}</dd>}
                </div>
              ))}
            </dl>

            <h4 className="m-0 mt-6 font-display text-[15px] font-semibold text-ink">{t('dd.detail.related')}</h4>
            {selected.related?.length ? (
              <>
                <ul className="m-0 mt-2 list-none p-0">
                  {selected.related.map(r => (
                    <li key={r.key} className="border-t border-rule py-3">
                      <p className="m-0 text-[14px] leading-snug text-ink-2">
                        {t(`dd.rel.${r.key}`)}, {formatPeriod(r.period, lang)}
                      </p>
                      <p className="m-0 mt-1 flex flex-wrap items-baseline gap-x-2">
                        <strong className="font-display text-[20px] font-semibold tabular-nums text-ink">{formatValue(r.v, r, lang)}</strong>
                        <span className="text-[13px] text-ink-3">{unitSuffix(r)}</span>
                      </p>
                      {r.rate && (
                        <p className="m-0 text-[13px] text-ink-3">
                          {formatValue(r.rate.v, r.rate, lang)} {unitSuffix(r.rate)}
                        </p>
                      )}
                      {isNum(r.lo) && isNum(r.hi) && <p className="m-0 text-[13px] text-ink-3">{t('dd.detail.interval', { lo: formatValue(r.lo, r, lang), hi: formatValue(r.hi, r, lang) })}</p>}
                      <p className="m-0 mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-[12px] leading-snug text-ink-3">
                        <span className={`hw-badge ${BADGE_TONE[r.estimate] ?? 'text-ink-2'}`}>{t(`estimate.${r.estimate}` as Key)}</span>
                        <span lang="en">{r.source.label}</span>
                        <a href={r.source.href} target="_blank" rel="noopener noreferrer external" className="text-navy underline">
                          {t('common.originalTable')}
                          <span className="visually-hidden"> {t('common.newTab')}</span>
                        </a>
                      </p>
                    </li>
                  ))}
                </ul>
                <p className="m-0 border-t border-rule pt-3 text-[12px] leading-relaxed text-ink-3">{t('dd.detail.relatedNote')}</p>
              </>
            ) : (
              <p className="m-0 mt-2 text-[14px] leading-relaxed text-ink-3">{t('dd.detail.noRelated')}</p>
            )}
            <p className="m-0 mt-5">
              <a href={localizePath('/compare/', lang)} className="text-[14px] font-medium text-navy underline">
                {t('dd.detail.more')}
              </a>
            </p>
          </section>
        </div>
      </div>

      <div className="mt-6 grid grid-cols-2 items-start gap-6 max-lg:grid-cols-1">
        <TrendChart
          lang={lang}
          title={t('dd.trend.title', { cause: selected.label, first: data.trendFirst, last: data.year })}
          measure={data.ind.deaths.unit}
          ind={data.ind.deaths}
          series={[{ id: selected.id, label: selected.label, points: selected.trend ?? [], color: GROUP_COLOR[group] }]}
          meta={data.meta.trend}
          notes={trendNotes}
          height={300}
          file={`registered-deaths-${selected.id}`}
        />
        <RegionMap lang={lang} title={t('dd.map.title', { cause: selected.label, year: data.year })} subtitle={t('dd.map.subtitle')} regions={regions} layers={[layer]} height={460} file={`asdr-${selected.id}-${data.year}`} />
      </div>

      <details className="group mt-6 border border-rule bg-surface">
        <summary className="flex min-h-12 cursor-pointer list-none items-center gap-2.5 px-6 py-3 font-display text-[17px] font-semibold text-ink hover:text-navy max-md:px-4 [&::-webkit-details-marker]:hidden">
          <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="square" aria-hidden="true" className="shrink-0 transition-transform duration-150 group-open:rotate-90">
            <path d="M9 5l7 7-7 7" />
          </svg>
          {t('dd.method.summary')}
        </summary>
        <div className="grid grid-cols-[minmax(0,1fr)_minmax(0,1.35fr)] gap-8 border-t border-rule px-6 py-5 max-xl:grid-cols-1 max-md:px-4">
          <div className="max-w-(--container-measure) space-y-3 text-[15px] leading-relaxed text-ink-2">
            <p>{t('dd.method.source', { year: data.year })}</p>
            <p>{t('dd.method.rank')}</p>
            <p>{t('dd.method.communicable')}</p>
            <p>{t('dd.method.ncd')}</p>
            <p>{t('dd.method.excluded', { sepsis: isNum(data.sepsis) ? n0(data.sepsis) : '—', share: isNum(data.illDefinedShare) ? formatNumber(data.illDefinedShare, 1, lang) : '—', year: data.year })}</p>
            {prev && <p>{t('dd.method.change', { year: data.year, prev })}</p>}
            <p>{t('dd.method.limits')}</p>
            <p>
              <a href={localizePath('/methodology/#asdr', lang)} className="font-medium text-navy underline">
                {t('dd.method.more')}
              </a>
            </p>
          </div>
          <div className="min-w-0">
            <div className="max-h-[32rem] overflow-auto border border-rule" role="region" aria-label={t('dd.table.caption', { list: listName, year: data.year })} tabIndex={0}>
              <DataTable table={table} caption={t('dd.table.caption', { list: listName, year: data.year })} />
            </div>
          </div>
        </div>
      </details>

      <p className="sr-only" aria-live="polite">
        {said}
      </p>
    </div>
  );
}
