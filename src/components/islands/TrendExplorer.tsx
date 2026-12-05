/**
 * Trend explorer: any indicator over time, for up to six areas (or, for one
 * area, up to six breakdown values), with the indexed view and a moving
 * average from TrendChart. Reads the static series files; keeps the view
 * in the URL (?i=&g=&b=&by=) so it can be shared.
 */
import { useEffect, useMemo, useState } from 'react';
import { getI18n, type Lang } from '../../i18n';
import type { ChartMeta, IndicatorLite, Observation, Point } from '../../lib/types';
import TrendChart, { type TrendSeries } from './TrendChart';
import { ChartMessage, ChartSkeleton, Segmented, SelectField, useJson } from '../charts/core';

export interface TrendOption {
  id: string;
  label: string;
  group: string;
  ind: IndicatorLite;
  geos: string[];
  breakdowns?: { id: string; label: string }[];
  defaultB?: string;
  meta: ChartMeta;
  caveat?: string;
}

const MAX = 6;

export default function TrendExplorer({ lang, options, geoNames, initial }: { lang: Lang; options: TrendOption[]; geoNames: Record<string, string>; initial: string }) {
  const { t } = getI18n(lang);
  const [id, setId] = useState(initial);
  const first = options.find(o => o.id === initial) ?? options[0]!;
  const [geos, setGeos] = useState<string[]>(['PH']);
  const [b, setB] = useState<string | undefined>(first.defaultB);
  const [by, setBy] = useState<'areas' | 'breakdowns'>('areas');
  const [parts, setParts] = useState<string[]>([]);

  useEffect(() => {
    const q = new URLSearchParams(window.location.search);
    const opt = options.find(o => o.id === q.get('i'));
    if (!opt) return;
    setId(opt.id);
    const g = (q.get('g') ?? 'PH').split(',').filter(x => opt.geos.includes(x)).slice(0, MAX);
    setGeos(g.length ? g : [opt.geos.includes('PH') ? 'PH' : opt.geos[0]!]);
    const bq = q.get('b');
    setB(bq && opt.breakdowns?.some(x => x.id === bq) ? bq : opt.defaultB);
    if (q.get('by') === 'breakdowns' && opt.breakdowns) {
      setBy('breakdowns');
      setParts((q.get('parts') ?? '').split(',').filter(x => opt.breakdowns!.some(v => v.id === x)).slice(0, MAX));
    }
  }, []);

  const opt = options.find(o => o.id === id) ?? options[0]!;
  const { data, error, retry } = useJson<{ notice?: string; observations: Observation[] }>(`/data/v1/series/${opt.id}.json`);

  const choose = (next: string) => {
    const o = options.find(x => x.id === next)!;
    setId(next);
    setB(o.defaultB);
    setGeos(g => {
      const keep = g.filter(x => o.geos.includes(x));
      return keep.length ? keep : [o.geos.includes('PH') ? 'PH' : o.geos[0]!];
    });
    if (!o.breakdowns) setBy('areas');
    setParts([]);
  };

  const effectiveParts = parts.length ? parts : (opt.breakdowns ?? []).filter(v => v.id !== opt.defaultB).slice(0, 4).map(v => v.id);
  useEffect(() => {
    const q = new URLSearchParams();
    q.set('i', opt.id);
    q.set('g', geos.join(','));
    if (b) q.set('b', b);
    if (by === 'breakdowns') {
      q.set('by', 'breakdowns');
      q.set('parts', effectiveParts.join(','));
    }
    window.history.replaceState(null, '', `${window.location.pathname}?${q}`);
  }, [opt.id, geos.join(','), b, by, effectiveParts.join(',')]);

  const series: TrendSeries[] = useMemo(() => {
    if (!data) return [];
    const pts = (g: string, bd: string | undefined): Point[] =>
      data.observations
        .filter(o => o.g === g && (bd === undefined ? o.b === undefined : o.b === bd))
        .sort((x, y) => x.p.localeCompare(y.p))
        .map(o => ({ p: o.p, v: o.v, s: o.s, ...(o.lo !== undefined ? { lo: o.lo, hi: o.hi } : {}), ...(o.f ? { f: o.f } : {}) }));
    if (by === 'breakdowns' && opt.breakdowns) {
      const g = geos[0] ?? 'PH';
      return effectiveParts.map(p => ({ id: p, label: opt.breakdowns!.find(v => v.id === p)?.label ?? p, points: pts(g, p) }));
    }
    return geos.map(g => ({ id: g, label: geoNames[g] ?? g, points: pts(g, b), ...(g === 'PH' && geos.length > 1 ? { reference: true } : {}) }));
  }, [data, geos.join(','), b, by, effectiveParts.join(','), opt.id]);

  const toggle = (list: string[], set: (x: string[]) => void, v: string) => {
    if (list.includes(v)) set(list.filter(x => x !== v));
    else if (list.length < MAX) set([...list, v]);
  };

  const geoGroups: { label: string; codes: string[] }[] = [
    { label: t('common.national'), codes: opt.geos.filter(g => g === 'PH') },
    { label: t('common.regions'), codes: opt.geos.filter(g => /^\d{10}$/.test(g)) },
    { label: lang === 'fil' ? 'Mga bansa' : 'Countries', codes: opt.geos.filter(g => /^[A-Z]{3}$/.test(g)) },
  ].filter(x => x.codes.length);

  const bLabel = b && opt.breakdowns && b !== opt.defaultB ? opt.breakdowns.find(v => v.id === b)?.label : undefined;
  const title = by === 'breakdowns' ? `${opt.label}, ${geoNames[geos[0] ?? 'PH']}` : bLabel ? `${opt.label} — ${bLabel}` : opt.label;
  const single = series.filter(s => s.points.some(p => p.v !== null)).length === 1;

  return (
    <div className="grid grid-cols-[minmax(16rem,20rem)_minmax(0,1fr)] gap-6 max-lg:grid-cols-1">
      <div className="hw-toolbar flex flex-col gap-5 self-start p-4">
        <SelectField label={t('chart.select.indicator')} value={opt.id} onChange={choose} options={options.map(o => ({ value: o.id, label: o.label, group: o.group }))} className="w-full" />
        {opt.breakdowns && opt.breakdowns.length > 1 && (
          <Segmented label={lang === 'fil' ? 'Ihambing' : 'Compare'} value={by} onChange={setBy} options={[{ value: 'areas', label: t('common.regions') }, { value: 'breakdowns', label: t('common.breakdown') }]} />
        )}
        {by === 'areas' && opt.breakdowns && opt.breakdowns.length > 1 && (
          <SelectField label={t('chart.select.breakdown')} value={b ?? opt.breakdowns[0]!.id} onChange={v => setB(v)} options={opt.breakdowns.map(v => ({ value: v.id, label: v.label }))} className="w-full" />
        )}
        {by === 'breakdowns' && opt.breakdowns ? (
          <>
            <SelectField label={t('chart.select.region')} value={geos[0] ?? 'PH'} onChange={g => setGeos([g])} options={opt.geos.map(g => ({ value: g, label: geoNames[g] ?? g }))} className="w-full" />
            <fieldset className="m-0 border-0 p-0">
              <legend className="hw-label mb-2 p-0 text-ink-3">{t('common.breakdown')} ({effectiveParts.length}/{MAX})</legend>
              <div className="flex max-h-72 flex-col gap-1 overflow-y-auto pr-1">
                {opt.breakdowns.map(v => (
                  <label key={v.id} className="flex min-h-8 cursor-pointer items-start gap-2 text-[14px]">
                    <input type="checkbox" className="mt-1" checked={effectiveParts.includes(v.id)} disabled={!effectiveParts.includes(v.id) && effectiveParts.length >= MAX} onChange={() => toggle(effectiveParts, setParts, v.id)} />
                    <span>{v.label}</span>
                  </label>
                ))}
              </div>
            </fieldset>
          </>
        ) : (
          geoGroups.map(gr => (
            <fieldset key={gr.label} className="m-0 border-0 p-0">
              <legend className="hw-label mb-2 p-0 text-ink-3">{gr.label}</legend>
              <div className="flex max-h-72 flex-col gap-1 overflow-y-auto pr-1">
                {gr.codes.map(g => (
                  <label key={g} className="flex min-h-8 cursor-pointer items-center gap-2 text-[14px]">
                    <input type="checkbox" checked={geos.includes(g)} disabled={!geos.includes(g) && geos.length >= MAX} onChange={() => toggle(geos, setGeos, g)} />
                    <span>{geoNames[g] ?? g}</span>
                  </label>
                ))}
              </div>
            </fieldset>
          ))
        )}
        <p className="m-0 text-[13px] text-ink-3">{lang === 'fil' ? `Hanggang ${MAX} linya.` : `Up to ${MAX} lines.`}</p>
      </div>
      <div className="min-w-0" aria-live="polite" aria-busy={!data && !error}>
        {opt.caveat && <p className="mb-4 mt-0 max-w-[80ch] text-[14px] text-ink-2">{opt.caveat}</p>}
        {error ? (
          <ChartMessage action={<button type="button" onClick={retry} className="hw-btn hw-btn-secondary">{t('common.retry')}</button>}>{t('chart.loadError')}</ChartMessage>
        ) : !data ? (
          <ChartSkeleton height={420} />
        ) : !series.length || !series.some(s => s.points.some(p => p.v !== null)) ? (
          <ChartMessage>{t('chart.noValue')}</ChartMessage>
        ) : (
          <TrendChart
            key={`${opt.id}-${by}`}
            lang={lang}
            title={title}
            measure={opt.ind.unit}
            ind={opt.ind}
            series={series}
            meta={opt.meta}
            height={400}
            allowIndex={series.length > 1}
            {...(single ? { movingAverage: 3 } : {})}
            {...(data.notice ? { notes: data.notice } : {})}
            file={`healthwatch-${opt.id}-trend`}
          />
        )}
      </div>
    </div>
  );
}
