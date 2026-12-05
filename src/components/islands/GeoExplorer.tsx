/**
 * Geographic explorer: choose any regional indicator, breakdown and year;
 * the map and the ranked bars update together. Data come from the static
 * open-data series files (/data/v1/series/{id}.json), so the page stays
 * light and every view is reproducible from the published files. The
 * selection is kept in the URL (?i=&b=&p=) so a view can be shared.
 */
import { useEffect, useMemo, useState } from 'react';
import { getI18n, type Lang } from '../../i18n';
import type { ChartMeta, IndicatorLite, Observation } from '../../lib/types';
import { formatPeriod } from '../../lib/format';
import RegionMap, { type MapLayer, type MapRegion } from './RegionMap';
import BarList, { type BarRow } from './BarList';
import { ChartMessage, ChartSkeleton, SelectField, useJson } from '../charts/core';

export interface ExplorerOption {
  id: string;
  label: string;
  group: string;
  ind: IndicatorLite;
  breakdowns?: { id: string; label: string }[];
  defaultB?: string;
  meta: ChartMeta;
  caveat?: string;
}

interface SeriesFile {
  notice?: string;
  observations: Observation[];
}

function readQuery(): Record<string, string> {
  if (typeof window === 'undefined') return {};
  return Object.fromEntries(new URLSearchParams(window.location.search));
}

export default function GeoExplorer({ lang, regions, options, initial }: { lang: Lang; regions: MapRegion[]; options: ExplorerOption[]; initial: string }) {
  const { t } = getI18n(lang);
  const [id, setId] = useState(initial);
  const [b, setB] = useState<string | undefined>(options.find(o => o.id === initial)?.defaultB);
  const [p, setP] = useState<string | null>(null);

  // Restore a shared view from the URL once, on the client.
  useEffect(() => {
    const q = readQuery();
    const opt = options.find(o => o.id === q.i);
    if (opt) {
      setId(opt.id);
      setB(q.b && opt.breakdowns?.some(x => x.id === q.b) ? q.b : opt.defaultB);
      if (q.p) setP(q.p);
    }
  }, []);

  const opt = options.find(o => o.id === id) ?? options[0]!;
  const { data, error, retry } = useJson<SeriesFile>(`/data/v1/series/${opt.id}.json`);
  const regionCodes = useMemo(() => new Set(regions.map(r => r.psgc)), [regions]);

  const obs = useMemo(() => (data ? data.observations.filter(o => (b === undefined ? o.b === undefined || o.b === opt.defaultB : o.b === b)) : []), [data, b, opt.defaultB]);
  const periods = useMemo(() => {
    const counts = new Map<string, number>();
    for (const o of obs) if (o.v !== null && regionCodes.has(o.g)) counts.set(o.p, (counts.get(o.p) ?? 0) + 1);
    return [...counts].filter(([, n]) => n >= 5).map(([x]) => x).sort();
  }, [obs, regionCodes]);
  const period = p && periods.includes(p) ? p : periods.at(-1) ?? null;

  useEffect(() => {
    if (typeof window === 'undefined' || !data) return;
    const q = new URLSearchParams();
    q.set('i', opt.id);
    if (b) q.set('b', b);
    if (period) q.set('p', period);
    window.history.replaceState(null, '', `${window.location.pathname}?${q}`);
  }, [opt.id, b, period, data]);

  const choose = (next: string) => {
    const o = options.find(x => x.id === next)!;
    setId(next);
    setB(o.defaultB);
    setP(null);
  };

  const bLabel = b && opt.breakdowns ? opt.breakdowns.find(x => x.id === b)?.label : undefined;
  const label = bLabel && b !== opt.defaultB ? `${opt.label} — ${bLabel}` : opt.label;
  const values = period ? obs.filter(o => o.p === period) : [];
  const byGeo = new Map(values.map(o => [o.g, o]));
  const layer: MapLayer | null = period
    ? {
        id: `${opt.id}:${b ?? ''}:${period}`,
        label,
        ind: opt.ind,
        byPeriod: { [period]: Object.fromEntries(values.filter(o => regionCodes.has(o.g)).map(o => [o.g, { v: o.v, s: o.s, ...(o.f ? { f: o.f } : {}), ...(o.lo !== undefined ? { lo: o.lo, hi: o.hi } : {}) }])) },
        national: { [period]: byGeo.get('PH')?.v ?? null },
        meta: { ...opt.meta, period: formatPeriod(period, lang) },
        ...(data?.notice ? { note: data.notice } : {}),
      }
    : null;
  const rows: BarRow[] = regions.map(r => {
    const o = byGeo.get(r.psgc);
    return { id: r.psgc, label: r.short, href: r.href, v: o?.v ?? null, s: o?.s ?? 'not_available', ...(o?.lo !== undefined ? { lo: o.lo, hi: o.hi } : {}), ...(o?.f ? { f: o.f } : {}) };
  });

  return (
    <div>
      <div className="hw-toolbar flex flex-wrap items-end gap-4 p-4" role="group" aria-label={t('page.explorer.title')}>
        <SelectField
          label={t('chart.select.indicator')}
          value={opt.id}
          onChange={choose}
          options={options.map(o => ({ value: o.id, label: o.label, group: o.group }))}
          className="min-w-[16rem] flex-1"
        />
        {opt.breakdowns && opt.breakdowns.length > 1 && (
          <SelectField label={t('chart.select.breakdown')} value={b ?? opt.defaultB ?? opt.breakdowns[0]!.id} onChange={v => setB(v)} options={opt.breakdowns.map(x => ({ value: x.id, label: x.label }))} className="min-w-[12rem]" />
        )}
        {periods.length > 1 && period && <SelectField label={t('chart.select.year')} value={period} onChange={setP} options={[...periods].reverse().map(x => ({ value: x, label: formatPeriod(x, lang) }))} />}
      </div>
      {opt.caveat && <p className="mt-3 max-w-[80ch] text-[14px] text-ink-2">{opt.caveat}</p>}
      <div className="mt-6 grid grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)] gap-6 max-lg:grid-cols-1" aria-live="polite" aria-busy={!data && !error}>
        {error ? (
          <ChartMessage action={<button type="button" className="hw-btn hw-btn-secondary" onClick={retry}>{t('common.retry')}</button>}>{t('chart.loadError')}</ChartMessage>
        ) : !data ? (
          <>
            <ChartSkeleton height={480} />
            <ChartSkeleton height={480} />
          </>
        ) : !layer ? (
          <ChartMessage>{t('chart.noValue')}</ChartMessage>
        ) : (
          <>
            <RegionMap key={layer.id} lang={lang} title={`${label}, ${formatPeriod(period!, lang)}`} measure={opt.ind.unit} regions={regions} layers={[layer]} file={`healthwatch-${opt.id}-${period}-map`} />
            <BarList key={`bars-${layer.id}`} lang={lang} title={`${label}, ${formatPeriod(period!, lang)}`} measure={opt.ind.unit} ind={opt.ind} rows={rows} reference={{ label: t('chart.nationalRef'), v: byGeo.get('PH')?.v ?? null }} meta={layer.meta} notes={data.notice} file={`healthwatch-${opt.id}-${period}`} />
          </>
        )}
      </div>
    </div>
  );
}
