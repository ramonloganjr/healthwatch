/**
 * The home page's leading-diseases dashboard: the five communicable and the
 * five non-communicable causes of death with the most registered deaths,
 * built at build time from the PSA's registered deaths by underlying cause
 * (WHO ICD-10 Mortality Tabulation List 1).
 *
 * Nothing here is estimated. Every number is a published count, a rate the
 * data build computed from published counts (crude and age-standardised
 * death rates, with their intervals), or a related figure from another
 * source shown with its own year, unit, source and kind of estimate. The
 * method shown on the page (DiseaseDashboard) states the same rules:
 *
 * - Ranked by registered deaths in the latest year, as the PSA ranks its
 *   leading causes; the alternative order is by age-standardised rate.
 * - Communicable: infectious and parasitic diseases (A00–B99), influenza,
 *   pneumonia and other acute lower respiratory infections (J09–J22),
 *   meningitis (G00, G03) and COVID-19 (U07.1–U07.2).
 * - Non-communicable: neoplasms (as one group, as the PSA ranks them),
 *   diabetes, Alzheimer disease, rheumatic, hypertensive, ischaemic and
 *   cerebrovascular diseases, atherosclerosis, chronic lower respiratory
 *   diseases, ulcer, liver and kidney diseases, congenital anomalies.
 * - Not ranked: sepsis (an intermediate cause), residual groups ("Other…",
 *   "Remainder of…"), injuries, maternal and perinatal conditions, and
 *   ill-defined causes (R00–R99).
 *
 * The build fails if a listed cause is missing from the data, or if the two
 * PSA tables spliced into the trend disagree in a year they share.
 */
import { getI18n, type Lang } from '../i18n';
import type { DiseaseCause, DiseaseData, DiseaseGroupId, RelatedFigure, RelatedKey } from '../components/islands/DiseaseDashboard';
import type { MapValue } from '../components/islands/RegionMap';
import type { ChartMeta, Observation, Point } from './types';
import { chartMeta, datasets, ind, lite, observations, regionByPsgc } from './site';
import { isNum } from './stats';

const DEATHS = 'deaths_by_cause';
const CRUDE = 'cause_death_rate';
const ASDR = 'age_standardized_death_rate';
/** The PSA's ten leading causes (Table 9.7): the only national source by cause before 2023. */
const LEADING = 'leading_causes_deaths';

/** Causes eligible for each ranking (Mortality Tabulation List 1 ids). */
export const DISEASE_GROUPS: Record<DiseaseGroupId, readonly string[]> = {
  communicable: [
    '1-002', '1-003', '1-004', '1-005', '1-006', '1-007', '1-008', '1-009', '1-010', '1-011', '1-013', '1-014', '1-015', '1-016', '1-017',
    '1-018', '1-019', '1-020', '1-021', '1-022', '1-023', '1-024', '1-059', '1-073', '1-074', '1-075', 'covid-19',
  ],
  ncd: ['1-026', '1-052', '1-060', '1-065', '1-066', '1-067', '1-069', '1-070', '1-076', '1-079', '1-080', '1-085', '1-093'],
};

/** Ranks shown in the method table (the dashboard itself shows five). */
const TABLE_RANKS = 10;
const TOP = 5;

/** Causes the PSA's ten-leading-causes table names (as `<slug>_both`); COVID-19 is split there by U07.1 / U07.2. */
const LEADING_SLUGS: Record<string, string[]> = {
  '1-067': ['ischaemic-heart-diseases'],
  '1-026': ['neoplasms'],
  '1-069': ['cerebrovascular-diseases'],
  '1-052': ['diabetes-mellitus'],
  '1-066': ['hypertensive-diseases'],
  '1-074': ['pneumonia'],
  '1-005': ['respiratory-tuberculosis'],
  '1-076': ['chronic-lower-respiratory-diseases'],
  'covid-19': ['covid-19-virus-identified', 'covid-19-virus-not-identified'],
};

/** Figures from other sources that describe the same condition, each with its own scope. */
const RELATED: Record<string, { key: RelatedKey; i: string; b?: string; rate?: string }[]> = {
  '1-074': [{ key: 'fhsisPneumonia', i: 'morbidity_leading_causes_cases', b: 'pneumonia', rate: 'morbidity_leading_causes_rate' }],
  '1-005': [
    { key: 'tbIncidence', i: 'tb_incidence' },
    { key: 'fhsisTb', i: 'morbidity_leading_causes_cases', b: 'tb-all-forms', rate: 'morbidity_leading_causes_rate' },
  ],
  '1-052': [{ key: 'diabetesPrevalence', i: 'intl_diabetes_prevalence' }],
  '1-066': [
    { key: 'hypertensionPrevalence', i: 'who_hypertension_adults', b: 'both' },
    { key: 'fhsisHypertension', i: 'morbidity_leading_causes_cases', b: 'hypertension', rate: 'morbidity_leading_causes_rate' },
  ],
};

const one = (i: string, g: string, p: string, b?: string): Observation | undefined => observations(i, { g, p, ...(b !== undefined ? { b } : {}) })[0];
const valueOf = (i: string, g: string, p: string, b?: string): number | null => {
  const v = one(i, g, p, b)?.v;
  return isNum(v) ? v : null;
};
const round = (v: number, d: number) => Math.round(v * 10 ** d) / 10 ** d;

/** Registered deaths for one cause, oldest first: the PSA's ten-leading-causes table before the full cause tables begin. */
function trend(id: string, causeYears: string[]): Point[] {
  const slugs = LEADING_SLUGS[id];
  const leadingYears = [...new Set(observations(LEADING, { g: 'PH' }).map(o => o.p))].sort();
  const fromLeading = (p: string): Point => {
    const vals = (slugs ?? []).map(s => valueOf(LEADING, 'PH', p, `${s}_both`));
    if (!slugs || !vals.every(isNum)) return { p, v: null, s: 'not_available' };
    const sum = vals.reduce((a, b) => a + b, 0);
    return { p, v: sum, s: 'ok', ...(slugs.length > 1 ? { f: ['derived' as const] } : {}) };
  };
  // Where both tables cover a year, they must agree, or the splice would mislead.
  for (const p of causeYears.filter(p => leadingYears.includes(p))) {
    const a = fromLeading(p).v;
    const b = valueOf(DEATHS, 'PH', p, id);
    if (a !== null && a !== b) throw new Error(`diseases: ${id} ${p}: PSA ten-leading-causes table (${a}) and cause table (${b}) disagree`);
  }
  return [
    ...leadingYears.filter(p => p < causeYears[0]!).map(fromLeading),
    ...causeYears.map(p => {
      const o = one(DEATHS, 'PH', p, id)!;
      return { p, v: o.v, s: o.s, ...(o.f ? { f: o.f } : {}) };
    }),
  ];
}

function related(id: string): RelatedFigure[] {
  return (RELATED[id] ?? []).flatMap(spec => {
    const i = ind(spec.i);
    const latest = observations(spec.i, { g: 'PH', ...(spec.b ? { b: spec.b } : {}) })
      .filter(o => isNum(o.v))
      .sort((a, b) => a.p.localeCompare(b.p))
      .at(-1);
    if (!latest) return [];
    const ds = datasets.get(latest.d);
    if (!ds) throw new Error(`diseases: no dataset ${latest.d} for ${spec.i}`);
    const rateV = spec.rate ? valueOf(spec.rate, 'PH', latest.p, spec.b) : null;
    const rateInd = spec.rate ? ind(spec.rate) : null;
    const fig: RelatedFigure = {
      key: spec.key,
      v: latest.v!,
      ...(isNum(latest.lo) && isNum(latest.hi) ? { lo: latest.lo, hi: latest.hi } : {}),
      unit: i.unit,
      measure: i.measure,
      decimals: i.decimals,
      period: latest.p,
      estimate: latest.f?.includes('modelled') ? 'modelled' : i.estimateType,
      source: { label: ds.sourceLine ?? ds.title, href: ds.webUrl },
      ...(rateInd && isNum(rateV) ? { rate: { v: rateV, unit: rateInd.unit, measure: rateInd.measure, decimals: rateInd.decimals } } : {}),
    };
    return [fig];
  });
}

/** Sources, period, method and limits shared by the ranking, its counters and its table. */
function rankMeta(lang: Lang, year: string, prev: string | null): ChartMeta {
  const ids = [...new Set([DEATHS, CRUDE, ASDR].flatMap(i => ind(i).datasets))];
  const base = chartMeta(ind(DEATHS), lang, { period: prev ? getI18n(lang).t('dd.meta.period', { year, prev }) : year, datasets: ids });
  return {
    ...base,
    unit: `${ind(DEATHS).unit}; ${ind(CRUDE).unit}; ${ind(ASDR).unit}`,
    method: [ind(CRUDE).formula, ind(ASDR).formula].filter((x): x is string => !!x),
    notes: [ind(DEATHS).caveat, ind(ASDR).caveat].filter((x): x is string => !!x),
  };
}

export function diseaseDashboard(lang: Lang): DiseaseData {
  const deathsInd = ind(DEATHS);
  const values = deathsInd.breakdown!.values;
  const total = deathsInd.breakdown!.total!;
  const causeYears = [...new Set(observations(DEATHS, { g: 'PH', b: total }).filter(o => isNum(o.v)).map(o => o.p))].sort();
  const year = causeYears.at(-1)!;
  const prev = causeYears.at(-2) ?? null;
  const all = valueOf(DEATHS, 'PH', year, total);
  if (!isNum(all)) throw new Error('diseases: no national total of registered deaths');
  const allPrev = prev ? valueOf(DEATHS, 'PH', prev, total) : null;
  const illDefinedId = values.find(v => v.icd10 === 'R00-R99')?.id;
  const illDefined = illDefinedId ? valueOf(DEATHS, 'PH', year, illDefinedId) : null;
  const sepsisId = values.find(v => v.icd10 === 'A40-A41')?.id;
  const sepsis = sepsisId ? valueOf(DEATHS, 'PH', year, sepsisId) : null;

  const build = (group: DiseaseGroupId): DiseaseCause[] => {
    const rows = DISEASE_GROUPS[group].map(id => {
      const def = values.find(v => v.id === id);
      const deaths = valueOf(DEATHS, 'PH', year, id);
      if (!def || deaths === null) throw new Error(`diseases: ${id} (${group}) has no registered deaths for ${year}`);
      const deathsPrev = prev ? valueOf(DEATHS, 'PH', prev, id) : null;
      const a = one(ASDR, 'PH', year, id);
      return {
        id,
        label: def.label,
        icd10: (def.icd10 ?? '').replace(/-/g, '–'),
        rank: { deaths: 0, asdr: null as number | null },
        deaths,
        deathsPrev,
        crude: valueOf(CRUDE, 'PH', year, id),
        asdr: isNum(a?.v) ? a.v : null,
        lo: isNum(a?.lo) ? a.lo : null,
        hi: isNum(a?.hi) ? a.hi : null,
        share: round((deaths / all) * 100, 2),
        change: isNum(deathsPrev) && deathsPrev > 0 ? round(((deaths - deathsPrev) / deathsPrev) * 100, 2) : null,
      } satisfies DiseaseCause;
    });
    // Ties keep the source's list order (a stable sort), so a rank never depends on chance.
    [...rows].sort((a, b) => b.deaths - a.deaths).forEach((r, i) => (r.rank.deaths = i + 1));
    [...rows].filter(r => isNum(r.asdr)).sort((a, b) => b.asdr! - a.asdr!).forEach((r, i) => (r.rank.asdr = i + 1));
    const shown = rows.filter(r => r.rank.deaths <= TABLE_RANKS || (r.rank.asdr !== null && r.rank.asdr <= TABLE_RANKS));
    return shown
      .sort((a, b) => a.rank.deaths - b.rank.deaths)
      .map(r => {
        if (r.rank.deaths > TOP && (r.rank.asdr === null || r.rank.asdr > TOP)) return r;
        const regions: Record<string, MapValue> = {};
        for (const o of observations(ASDR, { p: year, b: r.id })) {
          if (regionByPsgc.has(o.g)) regions[o.g] = { v: o.v, s: o.s, ...(o.f ? { f: o.f } : {}), ...(isNum(o.lo) ? { lo: o.lo, hi: o.hi } : {}) };
        }
        return { ...r, trend: trend(r.id, causeYears), regions, related: related(r.id) };
      });
  };

  const trendFirst = [...new Set(observations(LEADING, { g: 'PH' }).map(o => o.p))].sort()[0] ?? causeYears[0]!;
  return {
    year,
    prev,
    causeFirst: causeYears[0]!,
    trendFirst,
    total: all,
    totalPrev: allPrev,
    illDefinedShare: isNum(illDefined) ? round((illDefined / all) * 100, 1) : null,
    sepsis,
    groups: { communicable: build('communicable'), ncd: build('ncd') },
    ind: { deaths: lite(DEATHS), crude: lite(CRUDE), asdr: lite(ASDR) },
    meta: {
      rank: rankMeta(lang, year, prev),
      map: chartMeta(ind(ASDR), lang, { period: year }),
      trend: chartMeta(deathsInd, lang, { period: `${trendFirst}–${year}`, datasets: [...ind(LEADING).datasets, ...deathsInd.datasets] }),
    },
  };
}
