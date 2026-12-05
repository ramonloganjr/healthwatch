/**
 * Open data explorer: pick an indicator, filter by area, breakdown and
 * period, preview the rows and download exactly that selection as CSV or
 * JSON. Every row keeps its status, flags and dataset, so a download is
 * never stripped of provenance.
 */
import { useMemo, useState } from 'react';
import { getI18n, type Key, type Lang } from '../../i18n';
import type { Observation } from '../../lib/types';
import { ChartMessage, ChartSkeleton, SelectField, downloadText, fmt, useJson } from '../charts/core';
import type { TrendOption } from './TrendExplorer';

const PREVIEW = 100;

function csvCell(v: unknown): string {
  if (v === null || v === undefined) return '';
  const s = String(v);
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export default function OpenDataExplorer({ lang, options, geoNames, datasetNames, initial }: { lang: Lang; options: TrendOption[]; geoNames: Record<string, string>; datasetNames: Record<string, string>; initial: string }) {
  const { t } = getI18n(lang);
  const [id, setId] = useState(initial);
  const [geo, setGeo] = useState('all');
  const [b, setB] = useState('all');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const opt = options.find(o => o.id === id) ?? options[0]!;
  const { data, error, retry } = useJson<{ notice?: string; observations: Observation[] }>(`/data/v1/series/${opt.id}.json`);

  const periods = useMemo(() => [...new Set((data?.observations ?? []).map(o => o.p))].sort(), [data]);
  const rows = useMemo(() => {
    if (!data) return [];
    return data.observations.filter(
      o =>
        (geo === 'all' || (geo === 'regions' ? /^\d{10}$/.test(o.g) : geo === 'countries' ? /^[A-Z]{3}$/.test(o.g) : o.g === geo)) &&
        (b === 'all' || o.b === b) &&
        (!from || o.p >= from) &&
        (!to || o.p <= to)
    );
  }, [data, geo, b, from, to]);

  const choose = (next: string) => {
    setId(next);
    setGeo('all');
    setB('all');
    setFrom('');
    setTo('');
  };

  const bLabel = (x?: string) => (x ? opt.breakdowns?.find(v => v.id === x)?.label ?? x : '');
  const header = ['indicator', 'breakdown', 'breakdown_label', 'geo_code', 'geo_name', 'period', 'value', 'lower', 'upper', 'unit', 'status', 'flags', 'source_symbol', 'dataset'];
  const toRow = (o: Observation) => [opt.id, o.b ?? '', bLabel(o.b), o.g, geoNames[o.g] ?? o.g, o.p, o.v, o.lo ?? '', o.hi ?? '', opt.ind.unit, o.s, (o.f ?? []).join(';'), o.r ?? '', o.d];
  const file = `healthwatch-${opt.id}${geo !== 'all' ? `-${geo}` : ''}${b !== 'all' ? `-${b}` : ''}`;
  const downloadCsv = () => downloadText([header.join(','), ...rows.map(r => toRow(r).map(csvCell).join(','))].join('\n') + '\n', `${file}.csv`);
  const downloadJson = () =>
    downloadText(
      JSON.stringify({ indicator: { id: opt.id, label: opt.label, unit: opt.ind.unit, estimateType: opt.ind.estimateType }, sources: opt.meta.sources, ...(data?.notice ? { notice: data.notice } : {}), observations: rows }, null, 2),
      `${file}.json`,
      'application/json'
    );

  const geoOptions = [
    { value: 'all', label: t('common.all') },
    ...(opt.geos.includes('PH') ? [{ value: 'PH', label: geoNames.PH ?? 'PH' }] : []),
    ...(opt.geos.some(g => /^\d{10}$/.test(g)) ? [{ value: 'regions', label: lang === 'fil' ? 'Lahat ng rehiyon' : 'All regions' }] : []),
    ...(opt.geos.some(g => /^[A-Z]{3}$/.test(g)) ? [{ value: 'countries', label: lang === 'fil' ? 'Lahat ng bansa' : 'All countries' }] : []),
    ...opt.geos.filter(g => g !== 'PH').map(g => ({ value: g, label: geoNames[g] ?? g, group: /^\d{10}$/.test(g) ? t('common.regions') : lang === 'fil' ? 'Mga bansa' : 'Countries' })),
  ];

  return (
    <div>
      <div className="hw-toolbar flex flex-wrap items-end gap-4 p-4">
        <SelectField label={t('chart.select.indicator')} value={opt.id} onChange={choose} options={options.map(o => ({ value: o.id, label: o.label, group: o.group }))} className="min-w-[16rem] flex-[2]" />
        <SelectField label={t('common.region')} value={geo} onChange={setGeo} options={geoOptions} className="min-w-[12rem] flex-1" />
        {opt.breakdowns && opt.breakdowns.length > 0 && (
          <SelectField label={t('chart.select.breakdown')} value={b} onChange={setB} options={[{ value: 'all', label: t('common.all') }, ...opt.breakdowns.map(v => ({ value: v.id, label: v.label }))]} className="min-w-[12rem] flex-1" />
        )}
        {periods.length > 1 && (
          <>
            <SelectField label={lang === 'fil' ? 'Mula' : 'From'} value={from} onChange={setFrom} options={[{ value: '', label: periods[0]! }, ...periods.slice(1).map(p => ({ value: p, label: p }))]} />
            <SelectField label={lang === 'fil' ? 'Hanggang' : 'To'} value={to} onChange={setTo} options={[{ value: '', label: periods.at(-1)! }, ...periods.slice(0, -1).reverse().map(p => ({ value: p, label: p }))]} />
          </>
        )}
      </div>

      <div className="mt-6" aria-live="polite" aria-busy={!data && !error}>
        {error ? (
          <ChartMessage action={<button type="button" onClick={retry} className="hw-btn hw-btn-secondary">{t('common.retry')}</button>}>{t('chart.loadError')}</ChartMessage>
        ) : !data ? (
          <ChartSkeleton height={320} />
        ) : (
          <div className="card p-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <p className="m-0 text-[15px]">
                <strong className="tabular-nums">{rows.length.toLocaleString(lang === 'fil' ? 'fil-PH' : 'en-PH')}</strong> {lang === 'fil' ? 'hilera' : rows.length === 1 ? 'row' : 'rows'}
                {rows.length > PREVIEW && <span className="text-ink-3"> · {lang === 'fil' ? `ipinapakita ang unang ${PREVIEW}` : `showing the first ${PREVIEW}`}</span>}
              </p>
              <span className="flex flex-wrap gap-2">
                <button type="button" onClick={downloadCsv} disabled={!rows.length} className="hw-btn hw-btn-primary">
                  {t('common.download')} CSV
                </button>
                <button type="button" onClick={downloadJson} disabled={!rows.length} className="hw-btn hw-btn-secondary">
                  {t('common.download')} JSON
                </button>
              </span>
            </div>
            {data.notice && <p className="mb-0 mt-3 bg-warn-bg p-3 text-[13px] text-ink">{data.notice}</p>}
            <div className="mt-4 max-h-[32rem] overflow-auto border border-rule" tabIndex={0} role="region" aria-label={`${opt.label}: ${lang === 'fil' ? 'talahanayan' : 'table'}`}>
              <table className="w-full border-collapse text-[13px]">
                <caption className="sr-only">{opt.label}</caption>
                <thead className="sticky top-0 bg-paper-2">
                  <tr>
                    {[t('common.region'), t('common.breakdown'), t('common.period'), `${t('common.value')} (${opt.ind.unit})`, t('common.status'), t('common.dataset')].map((h, n) => (
                      <th key={h} scope="col" className={`whitespace-nowrap border-b border-rule px-3 py-2 font-semibold ${n === 3 ? 'text-right' : 'text-left'}`}>
                        {h}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {rows.slice(0, PREVIEW).map(o => (
                    <tr key={`${o.g}|${o.b ?? ''}|${o.p}|${o.d}`} className="border-b border-rule last:border-0">
                      <td className="px-3 py-1.5">{geoNames[o.g] ?? o.g}</td>
                      <td className="px-3 py-1.5 text-ink-2">{bLabel(o.b)}</td>
                      <td className="whitespace-nowrap px-3 py-1.5 tabular-nums">{o.p}</td>
                      <td className="whitespace-nowrap px-3 py-1.5 text-right tabular-nums">
                        {o.v === null ? '—' : fmt(o.v, opt.ind, lang)}
                        {o.lo !== undefined && <span className="block text-[12px] text-ink-3">{fmt(o.lo, opt.ind, lang)}–{fmt(o.hi, opt.ind, lang)}</span>}
                      </td>
                      <td className="px-3 py-1.5 text-ink-2">
                        {t(`status.${o.s}` as Key)}
                        {o.f?.length ? <span className="block text-[12px] text-ink-3">{o.f.map(f => t(`flag.${f}` as Key)).join('; ')}</span> : null}
                      </td>
                      <td className="px-3 py-1.5 text-[12px] text-ink-3">{datasetNames[o.d] ?? o.d}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {!rows.length && <p className="m-0 p-6 text-center text-ink-3">{t('chart.noValue')}</p>}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
