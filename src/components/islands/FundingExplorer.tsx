/**
 * Every HFEP facility component in the three versions of the FY2027 budget:
 * search, filter by region, component and what the Senate committee report
 * does, sort, and open the page of each official document that prints the
 * amount. Loads the open-data file when it scrolls into view. An empty cell
 * means the version has no such line; it is never zero.
 */
import { useMemo, useState } from 'react';
import { getI18n, type Lang } from '../../i18n';
import type { FundingData, FundingRow, FundingStatus } from '../../lib/types';
import { COMPONENT_LABEL, FUNDING_COMPONENTS, FUNDING_STATUSES, STATUS_LABEL } from '../../lib/funding';
import { ChartMessage, ChartSkeleton, SelectField, downloadText, useJson } from '../charts/core';

export interface FundingExplorerProps {
  lang: Lang;
  src: string;
  regions: { code: string; short: string }[];
  csvHref: string;
}

const PER = 25;
const peso = (v: number | null) => (v === null ? '' : `₱${v.toLocaleString('en-US')}`);
const change = (r: FundingRow) => (r.senate === null ? null : r.senate - (r.house ?? 0));
const signed = (v: number | null) => (v === null ? '' : v === 0 ? '₱0' : `${v > 0 ? '+' : '−'}₱${Math.abs(v).toLocaleString('en-US')}`);
const norm = (s: string) => s.toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();

type Sort = 'senate' | 'house' | 'nep' | 'change' | 'name';

export default function FundingExplorer({ lang, src, regions, csvHref }: FundingExplorerProps) {
  const { t } = getI18n(lang);
  const { data, error, retry } = useJson<FundingData>(src);
  const [q, setQ] = useState('');
  const [region, setRegion] = useState('all');
  const [component, setComponent] = useState('all');
  const [status, setStatus] = useState('all');
  const [sort, setSort] = useState<Sort>('change');
  const [page, setPage] = useState(1);
  const regionName = useMemo(() => new Map(regions.map(r => [r.code, r.short])), [regions]);

  const rows = useMemo(() => {
    if (!data) return [];
    const terms = norm(q).split(' ').filter(Boolean);
    const r = data.rows.filter(
      x =>
        (region === 'all' || x.region === region) &&
        (component === 'all' || x.component === component) &&
        (status === 'all' || x.status === status) &&
        (!terms.length || terms.every(w => norm(`${x.facility} ${x.province ?? ''} ${x.category} ${regionName.get(x.region) ?? ''}`).includes(w)))
    );
    const by: Record<Sort, (a: FundingRow, b: FundingRow) => number> = {
      senate: (a, b) => (b.senate ?? -1) - (a.senate ?? -1),
      house: (a, b) => (b.house ?? -1) - (a.house ?? -1),
      nep: (a, b) => (b.nep ?? -1) - (a.nep ?? -1),
      change: (a, b) => Math.abs(change(b) ?? 0) - Math.abs(change(a) ?? 0),
      name: (a, b) => a.facility.localeCompare(b.facility),
    };
    return r.sort((a, b) => by[sort](a, b) || a.facility.localeCompare(b.facility) || a.id.localeCompare(b.id));
  }, [data, q, region, component, status, sort, regionName]);

  if (error)
    return (
      <ChartMessage action={<button type="button" className="hw-btn hw-btn-secondary" onClick={retry}>{t('common.retry')}</button>}>
        {t('chart.loadError')}
      </ChartMessage>
    );
  if (!data) return <ChartSkeleton height={420} />;

  const pages = Math.max(1, Math.ceil(rows.length / PER));
  const p = Math.min(page, pages);
  const shown = rows.slice((p - 1) * PER, p * PER);
  const sum = (k: 'nep' | 'house' | 'senate') => rows.reduce((s, r) => s + (r[k] ?? 0), 0);
  const reset = (f: () => void) => {
    f();
    setPage(1);
  };
  const csv = () => {
    const head = ['facility', 'component', 'category', 'region', 'province', 'nep_php', 'house_php', 'senate_php', 'senate_vs_house_php', 'status', 'nep_page_url', 'house_page_url', 'senate_page_url'];
    const cellv = (v: unknown) => (v === null || v === undefined ? '' : /[",\n]/.test(String(v)) ? `"${String(v).replace(/"/g, '""')}"` : String(v));
    downloadText([head.join(','), ...rows.map(r => [r.facility, r.component, r.category, regionName.get(r.region), r.province, r.nep, r.house, r.senate, change(r), r.status, r.refs.nep?.url, r.refs.house?.url, r.refs.senate?.url].map(cellv).join(','))].join('\n') + '\n', 'hfep-2027-filtered.csv');
  };

  return (
    <div>
      <div className="hw-toolbar mb-4 grid grid-cols-[minmax(0,2fr)_repeat(4,minmax(0,1fr))] items-end gap-3 max-xl:grid-cols-3 max-md:grid-cols-1">
        <span className="inline-flex min-w-0 flex-col max-xl:col-span-3 max-md:col-span-1">
          <label htmlFor="hfep-q" className="hw-label mb-1.5 text-ink-3">
            {t('funding.search')}
          </label>
          <input id="hfep-q" type="search" value={q} onChange={e => reset(() => setQ(e.target.value))} placeholder={t('funding.searchPlaceholder')} className="h-10 w-full px-3 text-[14px] max-md:text-[17px]" />
        </span>
        <SelectField label={t('common.region')} value={region} onChange={v => reset(() => setRegion(v))} options={[{ value: 'all', label: t('funding.all') }, ...regions.map(r => ({ value: r.code, label: r.short }))]} />
        <SelectField label={t('funding.component')} value={component} onChange={v => reset(() => setComponent(v))} options={[{ value: 'all', label: t('funding.all') }, ...FUNDING_COMPONENTS.map(c => ({ value: c, label: COMPONENT_LABEL[c] }))]} />
        <SelectField label={t('funding.status')} value={status} onChange={v => reset(() => setStatus(v))} options={[{ value: 'all', label: t('funding.all') }, ...FUNDING_STATUSES.map(s => ({ value: s, label: STATUS_LABEL[s as FundingStatus] }))]} />
        <SelectField
          label={t('chart.sortBy')}
          value={sort}
          onChange={v => reset(() => setSort(v))}
          options={[
            { value: 'change', label: t('funding.sort.change') },
            { value: 'senate', label: t('funding.sort.senate') },
            { value: 'house', label: t('funding.sort.house') },
            { value: 'nep', label: t('funding.sort.nep') },
            { value: 'name', label: t('chart.sortName') },
          ]}
        />
      </div>

      <div className="mb-3 flex flex-wrap items-baseline justify-between gap-3 text-[14px] text-ink-2" aria-live="polite">
        <p className="m-0">
          {t('funding.matching', { n: rows.length.toLocaleString('en-US') })} {t('funding.matchingTotals', { nep: peso(sum('nep')), house: peso(sum('house')), senate: peso(sum('senate')) })}
        </p>
        <span className="flex flex-wrap gap-2">
          <button type="button" className="hw-btn" onClick={csv} disabled={!rows.length}>
            {t('funding.downloadFiltered')}
          </button>
          <a className="hw-btn no-underline" href={csvHref} download="">
            {t('funding.downloadAll')}
          </a>
        </span>
      </div>

      <div className="relative overflow-x-auto border border-rule" role="region" aria-label={t('funding.tableLabel')} tabIndex={0}>
        <table className="w-full min-w-[880px] border-collapse text-[14px]">
          <caption className="sr-only">{t('funding.tableLabel')}</caption>
          <thead>
            <tr className="border-b border-rule-strong bg-paper-2 text-left text-[13px] text-ink-2">
              <th scope="col" className="px-3 py-2 font-semibold">{t('funding.facility')}</th>
              <th scope="col" className="px-3 py-2 font-semibold">{t('funding.component')}</th>
              <th scope="col" className="px-3 py-2 text-right font-semibold">NEP</th>
              <th scope="col" className="px-3 py-2 text-right font-semibold">{t('funding.seg.house')}</th>
              <th scope="col" className="px-3 py-2 text-right font-semibold">{t('funding.seg.senate')}</th>
              <th scope="col" className="px-3 py-2 text-right font-semibold">{t('funding.changeVsHouse')}</th>
              <th scope="col" className="px-3 py-2 font-semibold">{t('funding.sources')}</th>
            </tr>
          </thead>
          <tbody>
            {shown.map(r => {
              const c = change(r);
              return (
                <tr key={r.id} className="border-b border-rule align-top last:border-b-0">
                  <th scope="row" className="px-3 py-2.5 text-left font-normal">
                    <span lang="en" className="block font-semibold text-ink">{r.facility}</span>
                    <span className="block text-[13px] text-ink-3">
                      <span lang="en">{r.category.replace(/^\d+\.\s*/, '')}</span> · {regionName.get(r.region)}
                      {r.province ? <span lang="en">, {r.province}</span> : null}
                    </span>
                    <span className="mt-1 block text-[13px] text-ink-2">{STATUS_LABEL[r.status]}{r.insertedByHouse ? ` · ${t('funding.insertedByHouse')}` : ''}</span>
                    {r.check && <span lang="en" className="mt-1 block text-[13px] text-ink-3">{t('funding.toCheck')}: {r.check}</span>}
                    {r.correction && <span lang="en" className="mt-1 block text-[13px] text-ink-3">{t('funding.corrected')}: {r.correction}</span>}
                  </th>
                  <td className="px-3 py-2.5 text-ink-2">{COMPONENT_LABEL[r.component]}</td>
                  <td className="px-3 py-2.5 text-right tabular-nums">{r.nep === null ? <span className="text-ink-3">{t('funding.noLine')}</span> : peso(r.nep)}</td>
                  <td className="px-3 py-2.5 text-right tabular-nums">{r.house === null ? <span className="text-ink-3">{t('funding.noLine')}</span> : peso(r.house)}</td>
                  <td className="px-3 py-2.5 text-right font-semibold tabular-nums">{r.senate === null ? <span className="font-normal text-ink-3">{t('funding.noLine')}</span> : peso(r.senate)}</td>
                  <td className="px-3 py-2.5 text-right tabular-nums">{c === null ? '' : signed(c)}</td>
                  <td className="px-3 py-2.5 text-[13px]">
                    <ul className="m-0 list-none p-0">
                      {(['nep', 'house', 'senate'] as const).map(s =>
                        r.refs[s] ? (
                          <li key={s}>
                            <a href={r.refs[s]!.url} target="_blank" rel="noopener noreferrer">
                              {s === 'nep' ? 'NEP' : s === 'house' ? t('funding.seg.house') : t('funding.annex')} p. {r.refs[s]!.page}
                              <span className="sr-only"> ({t('common.newTab')})</span>
                            </a>
                          </li>
                        ) : null
                      )}
                      <li>
                        <a href={r.bettergovUrl} target="_blank" rel="noopener noreferrer">
                          BetterGov<span className="sr-only"> ({t('common.newTab')})</span>
                        </a>
                      </li>
                    </ul>
                  </td>
                </tr>
              );
            })}
            {!shown.length && (
              <tr>
                <td colSpan={7} className="px-3 py-6 text-center text-ink-3">
                  {t('funding.none')}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      <nav className="mt-3 flex flex-wrap items-center justify-between gap-3 text-[14px]" aria-label={t('funding.pages')}>
        <span className="text-ink-3">{t('funding.pageOf', { page: String(p), pages: String(pages) })}</span>
        <span className="flex gap-2">
          <button type="button" className="hw-btn" onClick={() => setPage(Math.max(1, p - 1))} disabled={p <= 1}>
            {t('funding.prev')}
          </button>
          <button type="button" className="hw-btn" onClick={() => setPage(Math.min(pages, p + 1))} disabled={p >= pages}>
            {t('funding.next')}
          </button>
        </span>
      </nav>
    </div>
  );
}
