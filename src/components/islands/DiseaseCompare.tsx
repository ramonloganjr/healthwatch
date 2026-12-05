/**
 * Compare causes of death side by side (2024 registered deaths):
 * - national age-standardised rates with 95% intervals;
 * - the same causes across regions (heatmap, one row per cause);
 * - for two causes, a regional scatter (association only, not causation).
 * Reads the static series file for age-standardised death rates.
 */
import { useEffect, useMemo, useState } from 'react';
import { getI18n, type Lang } from '../../i18n';
import type { ChartMeta, IndicatorLite, Observation } from '../../lib/types';
import BarList, { type BarRow } from './BarList';
import Heatmap from './Heatmap';
import Scatter from './Scatter';
import type { MapRegion } from './RegionMap';
import { ChartMessage, ChartSkeleton, SelectField, useJson } from '../charts/core';

export interface CauseOption {
  id: string;
  label: string;
  code?: string;
  group: string;
}

const MAX = 6;
const PERIOD = '2024';

export default function DiseaseCompare({ lang, causes, regions, ind, meta, initial }: { lang: Lang; causes: CauseOption[]; regions: MapRegion[]; ind: IndicatorLite; meta: ChartMeta; initial: string[] }) {
  const { t } = getI18n(lang);
  const [sel, setSel] = useState<string[]>(initial);
  const [add, setAdd] = useState('');
  const { data, error, retry } = useJson<{ observations: Observation[] }>('/data/v1/series/age_standardized_death_rate.json');

  useEffect(() => {
    const q = new URLSearchParams(window.location.search).get('c');
    if (!q) return;
    const ids = q.split(',').filter(c => causes.some(x => x.id === c)).slice(0, MAX);
    if (ids.length) setSel(ids);
  }, []);
  useEffect(() => {
    window.history.replaceState(null, '', `${window.location.pathname}?c=${sel.join(',')}`);
  }, [sel.join(',')]);

  const byKey = useMemo(() => new Map((data?.observations ?? []).filter(o => o.p === PERIOD).map(o => [`${o.g}|${o.b}`, o])), [data]);
  const label = (id: string) => causes.find(c => c.id === id)?.label ?? id;

  const national: BarRow[] = sel.map(c => {
    const o = byKey.get(`PH|${c}`);
    return { id: c, label: label(c), v: o?.v ?? null, s: o?.s ?? 'not_available', ...(o?.lo !== undefined ? { lo: o.lo, hi: o.hi } : {}), ...(o?.f ? { f: o.f } : {}) };
  });
  const cols = [{ id: 'PH', label: 'PH' }, ...regions.map(r => ({ id: r.psgc, label: r.short }))];
  const values = sel.map(c => cols.map(col => byKey.get(`${col.id}|${c}`)?.v ?? null));
  const [a, b] = sel;
  const points =
    a && b
      ? regions.map(r => ({ id: r.psgc, label: r.short, href: r.href, x: byKey.get(`${r.psgc}|${a}`)?.v ?? null, y: byKey.get(`${r.psgc}|${b}`)?.v ?? null }))
      : [];

  const remaining = causes.filter(c => !sel.includes(c.id));
  return (
    <div>
      <div className="hw-toolbar flex flex-wrap items-end gap-4 p-4">
        <div className="min-w-0 flex-1">
          <p className="hw-label m-0 mb-2 text-ink-3">
            {lang === 'fil' ? 'Mga sanhing inihahambing' : 'Causes compared'} ({sel.length}/{MAX})
          </p>
          <ul className="m-0 flex list-none flex-wrap gap-2 p-0">
            {sel.map(c => (
              <li key={c}>
                <button type="button" onClick={() => setSel(sel.filter(x => x !== c))} disabled={sel.length <= 1} className="hw-btn hw-btn-sm bg-surface text-ink" aria-label={`${lang === 'fil' ? 'Alisin' : 'Remove'} ${label(c)}`}>
                  {label(c)} <span aria-hidden="true">×</span>
                </button>
              </li>
            ))}
          </ul>
        </div>
        {sel.length < MAX && (
          <SelectField
            label={lang === 'fil' ? 'Magdagdag ng sanhi' : 'Add a cause'}
            value={add}
            onChange={v => {
              if (v) setSel([...sel, v]);
              setAdd('');
            }}
            options={[{ value: '', label: '—' }, ...remaining.map(c => ({ value: c.id, label: c.code ? `${c.label} (${c.code})` : c.label, group: c.group }))]}
            className="min-w-[16rem] max-w-full"
          />
        )}
      </div>
      <div className="mt-6 grid grid-cols-1 gap-6" aria-live="polite" aria-busy={!data && !error}>
        {error ? (
          <ChartMessage action={<button type="button" onClick={retry} className="hw-btn hw-btn-secondary">{t('common.retry')}</button>}>{t('chart.loadError')}</ChartMessage>
        ) : !data ? (
          <ChartSkeleton height={360} />
        ) : (
          <>
            <div className="grid grid-cols-2 gap-6 max-lg:grid-cols-1">
              <BarList lang={lang} title={`Age-standardised death rate, Philippines, ${PERIOD}`} measure={ind.unit} ind={ind} rows={national} meta={meta} sort="value" notes="Overlapping intervals mean the difference may be due to chance." file="healthwatch-compare-national" />
              {a && b ? (
                <Scatter lang={lang} title={`${label(a)} and ${label(b)}, by region, ${PERIOD}`} xInd={{ ...ind, label: label(a), short: label(a), period: PERIOD }} yInd={{ ...ind, label: label(b), short: label(b), period: PERIOD }} points={points} national={{ x: byKey.get(`PH|${a}`)?.v ?? null, y: byKey.get(`PH|${b}`)?.v ?? null }} meta={meta} notes="Each dot is a region. A pattern shows association between the two death rates, not that one causes the other. Add or remove causes to change the pair (the first two listed)." />
              ) : (
                <ChartMessage>{lang === 'fil' ? 'Pumili ng dalawang sanhi para sa scatter.' : 'Choose two causes to compare across regions.'}</ChartMessage>
              )}
            </div>
            <Heatmap lang={lang} title={`Age-standardised death rate by region, ${PERIOD}`} measure={ind.unit} ind={ind} rows={sel.map(c => ({ id: c, label: label(c) }))} cols={cols} values={values} meta={meta} rowHeader={t('chart.select.cause')} notes="Colours are quantile classes across every cell, so compare within a row (one cause across regions) as well as down a column." />
          </>
        )}
      </div>
    </div>
  );
}
