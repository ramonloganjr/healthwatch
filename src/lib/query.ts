/**
 * The query layer behind the REST API and the MCP server. Pure functions
 * over the data bundle (no Astro, no Node APIs), so the API function, the
 * MCP server (HTTP and stdio) and the tests all answer from the same code.
 *
 * Every answer carries the datasets it used, so callers can attach source,
 * licence and retrieval date to every figure; missing values keep their
 * status and are never turned into zeros.
 */
import type { Condition, Dataset, Indicator, Observation, SiteData, Status } from './types.js';
import { API_BASE, API_VERSION, ENDPOINTS, MCP_PATH, MCP_TOOLS, RESPONSE_NOTES } from './api-spec.js';
import { METHODOLOGY, findMethod } from './methodology.js';
import { datasetDownload } from './dataset-download.js';
import { COMPONENT_LABEL, FUNDING_COMPONENTS, FUNDING_NOTES, FUNDING_STAGES, FUNDING_STATUSES, STAGE_DESCRIPTION, STAGE_LABEL, STATUS_LABEL } from './funding.js';
import { cagr, elapsedYears } from './stats.js';
import { PAGE } from './limits.js';

export class ApiError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
    public hint?: string
  ) {
    super(message);
  }
}

export interface SourceRef {
  dataset: string;
  title: string;
  citation: string;
  publisher: string;
  url: string;
  license: string;
  license_url: string | null;
  retrieved_at: string | null;
  source_last_updated: string | null;
}

export interface Result<T = unknown> {
  data: T;
  /** Dataset ids used; expanded to SourceRef[] by `sourcesOf`. */
  datasets?: string[];
  notes?: string[];
  pagination?: { page: number; per_page: number; total: number; pages: number };
  meta?: Record<string, unknown>;
}

export const STATUS_MEANING: Record<Status, string> = {
  ok: 'A published figure.',
  zero: 'The source reports nil or zero.',
  not_applicable: 'The figure does not apply to this area or period.',
  not_available: 'The source has no figure for this area or period.',
  not_yet_available: 'The source has not yet published this figure.',
  suppressed: 'Withheld to protect privacy or because it is unreliable.',
};
export const FLAG_MEANING: Record<string, string> = {
  preliminary: 'Marked preliminary by the source; may be revised.',
  revised: 'Revised by the source.',
  projection: 'A population projection, not an observed value.',
  survey: 'A sample-survey estimate, with sampling error.',
  modelled: 'A model-based estimate (WHO, UN, World Bank or national model).',
  derived: 'Computed by HealthWatch from published figures; see the indicator formula.',
  small_numbers: 'Based on fewer than 20 events; unstable.',
  boundary_change: 'Area boundaries differ from earlier years (e.g. the Negros Island Region from 2024).',
};

const norm = (s: string) => s.toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();

function paginate<T>(rows: T[], page?: number | string | null, perPage?: number | string | null) {
  const p = Math.max(1, Math.floor(Number(page) || 1));
  const n = Math.min(PAGE.max, Math.max(1, Math.floor(Number(perPage) || PAGE.default)));
  const total = rows.length;
  const pages = Math.max(1, Math.ceil(total / n));
  return { items: rows.slice((p - 1) * n, p * n), pagination: { page: p, per_page: n, total, pages } };
}

function bool(v: unknown): boolean | undefined {
  if (v === undefined || v === null || v === '') return undefined;
  if (typeof v === 'boolean') return v;
  return ['1', 'true', 'yes'].includes(String(v).toLowerCase()) ? true : ['0', 'false', 'no'].includes(String(v).toLowerCase()) ? false : undefined;
}

export type Store = ReturnType<typeof createStore>;

export function createStore(site: SiteData) {
  const indicators = new Map(site.indicators.map(i => [i.id, i]));
  const datasets = new Map(site.datasets.map(d => [d.id, d]));
  const regions = site.regions.regions;
  const regionByCode = new Map(regions.map(r => [r.psgc, r]));
  const comparators = new Map(site.regions.comparators.map(c => [c.code, c.name]));
  const conditions = new Map(site.conditions.map(c => [c.slug, c]));
  const byIndicator = new Map<string, Observation[]>();
  for (const o of site.observations) {
    const a = byIndicator.get(o.i);
    if (a) a.push(o);
    else byIndicator.set(o.i, [o]);
  }
  const originator = (id: string) => site.originators[id] ?? id;

  // ------------------------------------------------------------- helpers
  function geoName(g: string): string {
    if (g === 'PH') return 'Philippines';
    return regionByCode.get(g)?.name ?? comparators.get(g) ?? g;
  }

  /** "PH", "philippines", a PSGC code, a region slug, short name or name, or an ISO3 code. */
  function resolveGeo(input: string | null | undefined): string {
    const raw = String(input ?? 'PH').trim();
    if (!raw || /^(ph|phl|philippines|national)$/i.test(raw)) return 'PH';
    if (regionByCode.has(raw)) return raw;
    if (/^\d{9}$/.test(raw) && regionByCode.has(`0${raw}`)) return `0${raw}`;
    const up = raw.toUpperCase();
    if (comparators.has(up)) return up;
    const n = norm(raw);
    const r = regions.find(x => x.slug === raw.toLowerCase() || norm(x.short) === n || norm(x.name) === n || norm(x.name).includes(n) && n.length > 3);
    if (r) return r.psgc;
    const c = [...comparators].find(([, name]) => norm(name) === n);
    if (c) return c[0];
    throw new ApiError(404, 'unknown_geo', `Unknown area “${raw}”.`, 'Use "PH", a region slug or PSGC code from /regions, or an ISO3 country code for international series.');
  }

  function resolveGeos(input: string | null | undefined): string[] {
    const parts = String(input ?? 'PH').split(',').map(s => s.trim()).filter(Boolean);
    return [...new Set((parts.length ? parts : ['PH']).map(resolveGeo))];
  }

  function getIndicator(id: string | null | undefined): Indicator {
    if (!id) throw new ApiError(400, 'missing_parameter', 'The indicator parameter is required.', 'List indicators at /health-indicators.');
    const i = indicators.get(id.trim());
    if (!i) {
      const n = norm(id);
      const guess = site.indicators.find(x => norm(x.label) === n || norm(x.short) === n);
      if (guess) return guess;
      throw new ApiError(404, 'unknown_indicator', `Unknown indicator “${id}”.`, 'List indicators at /health-indicators, or search with ?q=.');
    }
    return i;
  }

  const defaultBreakdown = (i: Indicator) => (i.breakdown ? (i.breakdown.total ?? i.breakdown.values[0]?.id) : undefined);

  function resolveBreakdown(i: Indicator, b: string | null | undefined): string | undefined {
    if (!i.breakdown) {
      if (b) throw new ApiError(400, 'no_breakdown', `Indicator ${i.id} has no breakdown.`);
      return undefined;
    }
    if (!b) return defaultBreakdown(i);
    const v = i.breakdown.values.find(x => x.id === b) ?? i.breakdown.values.find(x => norm(x.label) === norm(b));
    if (!v) throw new ApiError(400, 'unknown_breakdown', `Unknown breakdown “${b}” for ${i.id}.`, `Values: ${i.breakdown.values.slice(0, 30).map(x => x.id).join(', ')}${i.breakdown.values.length > 30 ? '…' : ''}`);
    return v.id;
  }

  function recordSources(used: Set<string>, o: Observation) {
    used.add(o.d);
    const indicator = indicators.get(o.i)!;
    if (indicator.estimateType === 'derived') {
      for (const id of indicator.datasets) used.add(id);
    }
  }

  function obsOut(o: Observation) {
    const i = indicators.get(o.i)!;
    return {
      indicator: o.i,
      geo: o.g,
      geo_name: geoName(o.g),
      period: o.p,
      breakdown: o.b ?? null,
      breakdown_label: o.b ? (i.breakdown?.values.find(v => v.id === o.b)?.label ?? null) : null,
      value: o.v,
      lower: o.lo ?? null,
      upper: o.hi ?? null,
      unit: i.unit,
      status: o.s,
      flags: o.f ?? [],
      dataset: o.d,
      source_symbol: o.r ?? null,
    };
  }

  function indicatorOut(i: Indicator, full = false) {
    return {
      id: i.id,
      label: i.label,
      short: i.short,
      unit: i.unit,
      measure: i.measure,
      topic: i.topic,
      estimate_type: i.estimateType,
      description: i.description,
      caveat: i.caveat ?? null,
      formula: i.formula ?? null,
      sdg: i.sdg ?? null,
      international: !!i.international,
      mappable: i.mappable,
      parent: i.parent ?? null,
      coverage: i.coverage ? { first: i.coverage.first, latest: i.coverage.latest, periods: full ? i.coverage.periods : i.coverage.periods.length, areas: full ? i.coverage.geos : i.coverage.geos.length, regions_latest: i.coverage.regionsLatest, observations: i.coverage.observations } : null,
      datasets: i.datasets,
      ...(full && i.breakdown ? { breakdown: { dimension: i.breakdown.dimension, total: i.breakdown.total ?? null, values: i.breakdown.values.map(v => ({ id: v.id, label: v.label, ...(v.icd10 ? { icd10: v.icd10 } : {}), ...(v.parent ? { parent: v.parent } : {}) })) } } : {}),
      ...(!full && i.breakdown ? { breakdown: { dimension: i.breakdown.dimension, values: i.breakdown.values.length } } : {}),
      series_url: `/data/v1/series/${i.id}.json`,
      page_url: `/indicators/${i.id}/`,
    };
  }

  function datasetOut(d: Dataset, full = false) {
    const lic = site.licenses[d.license];
    return {
      id: d.id,
      title: d.title,
      publisher: originator(d.publisher),
      originator: originator(d.originator),
      citation: d.sourceLine ?? d.title,
      theme: d.theme,
      estimate_type: d.estimateType,
      geography: d.geography,
      frequency: d.frequency,
      license: lic?.name ?? d.license,
      license_url: lic?.url ?? null,
      license_note: lic?.note ?? null,
      in_bulk_downloads: !!lic?.bulk,
      source_url: d.webUrl,
      source_file_url: d.apiUrl ?? null,
      retrieved_at: d.retrievedAt ?? null,
      source_last_updated: d.sourceLastUpdated ?? null,
      sha256: d.sha256 ?? null,
      bytes: d.bytes ?? null,
      periods: full ? d.periods ?? [] : d.periods?.length ? `${d.periods[0]}–${d.periods.at(-1)}` : null,
      observations: d.observations ?? 0,
      indicators: d.indicators ?? [],
      ...(full ? { units: d.units ?? null, notes: d.notes ?? null } : {}),
      download_url: datasetDownload(d, lic?.bulk)?.href ?? null,
      page_url: `/datasets/${d.id}/`,
    };
  }

  function sourcesOf(ids: Iterable<string>): SourceRef[] {
    return [...new Set(ids)]
      .map(id => datasets.get(id))
      .filter((d): d is Dataset => !!d)
      .map(d => ({
        dataset: d.id,
        title: d.title,
        citation: d.sourceLine ?? d.title,
        publisher: originator(d.originator),
        url: d.webUrl,
        license: site.licenses[d.license]?.name ?? d.license,
        license_url: site.licenses[d.license]?.url ?? null,
        retrieved_at: d.retrievedAt ?? null,
        source_last_updated: d.sourceLastUpdated ?? null,
      }));
  }

  function obs(i: string, f: { g?: string; b?: string; p?: string } = {}): Observation[] {
    return (byIndicator.get(i) ?? []).filter(o => (f.g === undefined || o.g === f.g) && (f.b === undefined || o.b === f.b) && (f.p === undefined || o.p === f.p));
  }

  function inPeriodRange(p: string, from?: string | null, to?: string | null) {
    return (!from || p >= from) && (!to || p.slice(0, to.length) <= to);
  }

  function latestObs(i: Indicator, g: string, b?: string, from?: string | null, to?: string | null): Observation | undefined {
    const bd = b ?? defaultBreakdown(i);
    return obs(i.id, { g, ...(bd !== undefined ? { b: bd } : {}) })
      .filter(o => o.v !== null && inPeriodRange(o.p, from, to))
      .sort((a, c) => a.p.localeCompare(c.p))
      .at(-1);
  }

  const indicatorNotes = (i: Indicator) => [i.caveat, i.formula ? `Computed by HealthWatch: ${i.formula}` : undefined, `Kind of estimate: ${i.estimateType}.`].filter((x): x is string => !!x);

  // ----------------------------------------------------------- endpoints
  function index(): Result {
    return {
      data: {
        name: 'HealthWatch API',
        description: 'Read-only Philippine health statistics with provenance. Not medical advice; not an official government source.',
        openapi: '/openapi.json',
        documentation: '/developers/',
        mcp: MCP_PATH,
        endpoints: ENDPOINTS.map(e => ({ path: `${API_BASE}${e.path === '/' ? '/' : e.path}`, summary: e.summary, example: e.example })),
      },
    };
  }

  function metadata(): Result {
    return {
      data: {
        data_version: site.version,
        generated_at: site.generatedAt,
        sources_last_updated: site.latest.sourceLastUpdated,
        last_retrieved: site.latest.retrievedAt,
        counts: { indicators: site.indicators.length, datasets: site.datasets.length, observations: site.observations.length, regions: regions.length, conditions: site.conditions.length },
        licenses: Object.entries(site.licenses).map(([id, l]) => ({ id, name: l.name, url: l.url, in_bulk_downloads: l.bulk, note: l.note })),
        compilation_license: 'Figures computed by HealthWatch (flag "derived") and the compilation: CC BY 4.0. Source figures: each publisher’s terms. Code: MIT.',
        statuses: STATUS_MEANING,
        flags: FLAG_MEANING,
        quality: site.quality.counts,
      },
    };
  }

  function listIndicators(q: { topic?: string | null; q?: string | null; estimate_type?: string | null; international?: unknown; page?: unknown; per_page?: unknown }): Result {
    const intl = bool(q.international);
    const terms = norm(q.q ?? '').split(' ').filter(Boolean);
    const rows = site.indicators.filter(i => {
      if (q.topic && i.topic !== q.topic) return false;
      if (q.estimate_type && i.estimateType !== q.estimate_type) return false;
      if (intl !== undefined && !!i.international !== intl) return false;
      if (terms.length) {
        const hay = norm(`${i.id} ${i.label} ${i.short} ${i.description} ${i.topic}`);
        if (!terms.every(t => hay.includes(t))) return false;
      }
      return true;
    });
    const { items, pagination } = paginate(rows, q.page as string, q.per_page as string);
    return { data: items.map(i => indicatorOut(i)), pagination };
  }

  function indicator(id: string): Result {
    const i = getIndicator(id);
    const issues = site.quality.issues.filter(x => x.indicator === i.id);
    return { data: { ...indicatorOut(i, true), quality_notes: issues.map(x => x.message) }, datasets: i.datasets, notes: indicatorNotes(i) };
  }

  function statistics(q: { indicator?: string | null; geo?: string | null; breakdown?: string | null; period?: string | null; from?: string | null; to?: string | null; status?: string | null; all_breakdowns?: unknown; page?: unknown; per_page?: unknown }): Result & { rows: ReturnType<typeof obsOut>[] } {
    const i = getIndicator(q.indicator);
    const geos = q.geo ? resolveGeos(q.geo) : null;
    const all = bool(q.all_breakdowns) === true;
    const b = all ? undefined : resolveBreakdown(i, q.breakdown);
    const periods = q.period ? new Set(q.period.split(',').map(s => s.trim())) : null;
    if (q.status && !(q.status in STATUS_MEANING)) throw new ApiError(400, 'bad_status', `Unknown status “${q.status}”.`, `One of: ${Object.keys(STATUS_MEANING).join(', ')}`);
    const rows = (byIndicator.get(i.id) ?? [])
      .filter(
        o =>
          (!geos || geos.includes(o.g)) &&
          (all || b === undefined || o.b === b) &&
          (!periods || periods.has(o.p)) &&
          inPeriodRange(o.p, q.from, q.to) &&
          (!q.status || o.s === q.status)
      )
      .sort((a, c) => (a.g === c.g ? a.p.localeCompare(c.p) || (a.b ?? '').localeCompare(c.b ?? '') : a.g === 'PH' ? -1 : c.g === 'PH' ? 1 : a.g.localeCompare(c.g)));
    const { items, pagination } = paginate(rows, q.page as string, q.per_page as string);
    const out = items.map(obsOut);
    const used = new Set<string>();
    items.forEach(o => recordSources(used, o));
    return {
      data: out,
      rows: rows.map(obsOut),
      datasets: [...used],
      pagination,
      notes: indicatorNotes(i),
      meta: { indicator: { id: i.id, label: i.label, unit: i.unit, estimate_type: i.estimateType, breakdown: all ? 'all' : (b ?? null) } },
    };
  }

  function trends(q: { indicator?: string | null; geo?: string | null; breakdown?: string | null; window?: unknown }): Result {
    const i = getIndicator(q.indicator);
    const geos = resolveGeos(q.geo);
    const b = resolveBreakdown(i, q.breakdown);
    const w = Math.min(10, Math.max(2, Math.floor(Number(q.window) || 3)));
    const pct = i.measure === 'percent';
    const used = new Set<string>();
    const series = geos.map(g => {
      const pts = obs(i.id, { g, ...(b !== undefined ? { b } : {}) }).sort((a, c) => a.p.localeCompare(c.p));
      pts.forEach(p => recordSources(used, p));
      const vals = pts.map(p => p.v);
      const points = pts.map((p, k) => {
        const prev = k > 0 ? pts[k - 1]! : undefined;
        const ch = p.v !== null && prev && prev.v !== null ? p.v - prev.v : null;
        const window = k + 1 >= w ? vals.slice(k + 1 - w, k + 1) : [];
        const ma = window.length === w && window.every(v => v !== null) ? (window as number[]).reduce((s, v) => s + v, 0) / w : null;
        return {
          period: p.p,
          value: p.v,
          lower: p.lo ?? null,
          upper: p.hi ?? null,
          status: p.s,
          flags: p.f ?? [],
          change_from_previous: ch === null ? null : round(ch, 4),
          ...(pct ? { change_unit: 'percentage points' } : { change_percent: ch !== null && prev?.v ? round((ch / prev.v) * 100, 2) : null }),
          moving_average: ma === null ? null : round(ma, 4),
        };
      });
      const withV = pts.filter(p => p.v !== null);
      const first = withV[0];
      const last = withV.at(-1);
      const years = first && last ? elapsedYears(first.p, last.p) : 0;
      const growth = cagr(first?.v, last?.v, years);
      return {
        geo: g,
        geo_name: geoName(g),
        points,
        summary: first && last ? { first: { period: first.p, value: first.v }, last: { period: last.p, value: last.v }, change: round(last.v! - first.v!, 4), change_percent: first.v ? round(((last.v! - first.v) / first.v) * 100, 2) : null, cagr_percent: growth === null ? null : round(growth, 3), years } : null,
      };
    });
    return {
      data: { indicator: indicatorOut(i), breakdown: b ?? null, moving_average_window: w, series },
      datasets: [...used],
      notes: [...indicatorNotes(i), 'Change and growth are computed only between periods with published values; missing periods are not interpolated.', ...(i.estimateType === 'survey' ? ['Survey rounds are years apart: compare rounds, not single years.'] : [])],
    };
  }

  function regionsList(): Result {
    return { data: regions.map(r => ({ code: r.psgc, slug: r.slug, name: r.name, short: r.short, island_group: r.islandGroup, on_map: r.mapped, note: r.note ?? null, page_url: `/regions/${r.slug}/` })), notes: [`Boundaries: ${site.regions.vintage}.`] };
  }

  const PROFILE = [
    'population',
    'births_registered',
    'crude_birth_rate',
    'deaths_registered',
    'crude_death_rate',
    'age_standardized_death_rate',
    'infant_deaths_registered',
    'maternal_deaths_registered',
    'under5_mortality_rate',
    'infant_mortality_rate',
    'neonatal_mortality_rate',
    'skilled_birth_attendance',
    'facility_births',
    'fully_immunized_children',
    'adolescent_birth_rate',
    'family_planning_demand_satisfied',
    'malaria_incidence',
    'tobacco_use_by_age',
    'ncd_mortality_30_70',
    'hospitals',
    'hospital_beds',
    'beds_per_10k',
    'barangay_health_stations',
    'gov_health_workers',
  ];

  function region(code: string): Result {
    const g = resolveGeo(code);
    const r = regionByCode.get(g);
    if (!r) throw new ApiError(404, 'unknown_region', `“${code}” is not a region.`, 'Use a region slug or PSGC code from /regions.');
    const used = new Set<string>();
    const rows = PROFILE.map(id => indicators.get(id))
      .filter((i): i is Indicator => !!i)
      .map(i => {
        const o = latestObs(i, g);
        if (!o) return null;
        const n = obs(i.id, { g: 'PH', p: o.p, ...(o.b !== undefined ? { b: o.b } : {}) })[0];
        recordSources(used, o);
        if (n) recordSources(used, n);
        return {
          indicator: i.id,
          label: i.label,
          unit: i.unit,
          estimate_type: i.estimateType,
          breakdown: o.b ?? null,
          period: o.p,
          value: o.v,
          lower: o.lo ?? null,
          upper: o.hi ?? null,
          status: o.s,
          flags: o.f ?? [],
          national: n ? { value: n.v, status: n.s } : null,
          dataset: o.d,
        };
      })
      .filter(x => !!x);
    // Leading causes by age-standardised rate (causes, not chapters).
    // Sub-causes (land, water and air transport under transport accidents) are left
    // out: they are part of a cause already in the list.
    const asdr = indicators.get('age_standardized_death_rate');
    const asdrVals = new Map((asdr?.breakdown?.values ?? []).map(v => [v.id, v]));
    const chapters = new Set([...asdrVals.values()].filter(v => !v.parent || asdrVals.get(v.parent)?.parent).map(v => v.id));
    const leading = obs('age_standardized_death_rate', { g, p: '2024' })
      .filter(o => o.b && !chapters.has(o.b) && o.v !== null)
      .sort((a, c) => c.v! - a.v!)
      .slice(0, 10)
      .map((o, k) => ({ rank: k + 1, cause: o.b, label: asdr?.breakdown?.values.find(v => v.id === o.b)?.label ?? o.b, value: o.v, lower: o.lo ?? null, upper: o.hi ?? null, flags: o.f ?? [] }));
    if (leading.length && asdr) for (const id of asdr.datasets) used.add(id);
    return {
      data: { region: { code: r.psgc, slug: r.slug, name: r.name, short: r.short, island_group: r.islandGroup, note: r.note ?? null }, indicators: rows, leading_causes_asdr_2024: leading, page_url: `/regions/${r.slug}/` },
      datasets: [...used],
      notes: ['Each value is the latest published for the region; periods differ between indicators.', 'Survey estimates for regions have wider margins of error than national ones.', ...(r.note ? [r.note] : [])],
    };
  }

  const MEASURE: Record<string, string> = { deaths: 'deaths_by_cause', crude_rate: 'cause_death_rate', asdr: 'age_standardized_death_rate' };

  function mortality(q: { geo?: string | null; year?: string | null; measure?: string | null; cause?: string | null; level?: string | null; limit?: unknown }): Result {
    const measure = q.measure || 'deaths';
    const id = MEASURE[measure];
    if (!id) throw new ApiError(400, 'bad_measure', `Unknown measure “${measure}”.`, 'One of: deaths, crude_rate, asdr.');
    const i = indicators.get(id)!;
    const g = resolveGeo(q.geo);
    const years = [...new Set(obs(id, { g }).filter(o => o.v !== null).map(o => o.p))].sort();
    const year = q.year || years.at(-1);
    if (!year || !years.includes(year)) throw new ApiError(404, 'no_data', `No ${measure} for ${geoName(g)} in ${q.year ?? 'any year'}.`, `Years with data: ${years.join(', ') || 'none'}.`);
    const level = q.level || 'all';
    const vals = i.breakdown!.values;
    const byId = new Map(vals.map(x => [x.id, x]));
    const special = (x: { icd10?: string } | undefined) => /^U/.test(x?.icd10 ?? '');
    /** The ICD-10 chapter (or special-purpose code) a cause belongs to. */
    const top = (x: (typeof vals)[number]) => {
      let c = x;
      while (c.parent && byId.has(c.parent)) c = byId.get(c.parent)!;
      return c;
    };
    const wanted = q.cause ? new Set(q.cause.split(',').map(s => s.trim()).filter(Boolean)) : null;
    for (const c of wanted ?? []) {
      if (!byId.has(c)) throw new ApiError(404, 'unknown_cause', `Unknown cause “${c}”.`, 'Use cause ids such as 1-067 (ischaemic heart diseases); list them with /mortality?level=all.');
    }
    const rows = obs(id, { g, p: year })
      .filter(o => o.b)
      .map(o => {
        const v = byId.get(o.b!)!;
        const parent = v.parent ? byId.get(v.parent) : undefined;
        // A sub-cause is part of a cause (1-096a–d of 1-096) or of a special code (COVID-19 by U07.1 / U07.2).
        const kind = o.b === 'total' ? 'total' : !parent ? (special(v) ? 'special' : 'chapter') : parent.parent || special(parent) ? 'subcause' : 'cause';
        return { o, v, kind };
      })
      .filter(x => (!wanted || wanted.has(x.o.b!)) && (level === 'all' || x.kind === 'total' || (level === 'chapter' ? x.kind === 'chapter' || x.kind === 'special' : x.kind === 'cause' || x.kind === 'special')))
      .sort((a, c) => (a.kind === 'total' ? -1 : c.kind === 'total' ? 1 : (c.o.v ?? -1) - (a.o.v ?? -1)));
    const limit = Math.min(200, Math.max(1, Math.floor(Number(q.limit) || 200)));
    let rank = 0;
    const data = rows.slice(0, limit + 1).map(({ o, v, kind }) => ({
      rank: kind === 'total' ? null : ++rank,
      cause: o.b,
      label: v.label,
      icd10: v.icd10 ?? null,
      chapter: v.parent ? top(v).id : null,
      parent: v.parent ?? null,
      level: kind,
      value: o.v,
      lower: o.lo ?? null,
      upper: o.hi ?? null,
      unit: i.unit,
      status: o.s,
      flags: o.f ?? [],
    }));
    return {
      data: { geo: g, geo_name: geoName(g), year, measure, indicator: i.id, unit: i.unit, rows: data },
      datasets: i.datasets,
      notes: [...indicatorNotes(i), 'Causes follow ICD-10 (WHO Mortality Tabulation List 1) as tabulated by the PSA; chapters contain causes and causes may contain sub-causes (level "subcause", returned only with level=all), so do not add rows of different levels together.', 'Registered deaths understate mortality where registration is incomplete, notably BARMM.'],
    };
  }

  function hospitals(q: { geo?: string | null; year?: string | null }): Result {
    const g = resolveGeo(q.geo);
    const used = new Set<string>();
    const pick = (id: string) => {
      const i = indicators.get(id);
      if (!i) return null;
      const all = obs(id, { g }).filter(o => o.v !== null);
      const years = [...new Set(all.map(o => o.p))].sort();
      const year = q.year && years.includes(q.year) ? q.year : years.at(-1);
      if (!year) return { indicator: id, label: i.label, unit: i.unit, period: null, values: {}, note: 'No published figure for this area.' };
      const rows = all.filter(o => o.p === year);
      rows.forEach(o => recordSources(used, o));
      return {
        indicator: id,
        label: i.label,
        unit: i.unit,
        period: year,
        values: Object.fromEntries(rows.map(o => [o.b ?? 'total', o.v])),
        flags: [...new Set(rows.flatMap(o => o.f ?? []))],
        ...(q.year && q.year !== year ? { note: `No figure for ${q.year}; showing ${year}.` } : {}),
      };
    };
    return {
      data: {
        geo: g,
        geo_name: geoName(g),
        hospitals: pick('hospitals'),
        hospital_beds: pick('hospital_beds'),
        beds_per_10k: pick('beds_per_10k'),
        barangay_health_stations: pick('barangay_health_stations'),
        government_health_workers: pick('gov_health_workers'),
      },
      datasets: [...used],
      notes: [indicators.get('hospitals')?.caveat, indicators.get('hospital_beds')?.caveat, indicators.get('beds_per_10k')?.caveat].filter((x): x is string => !!x),
    };
  }

  function conditionOut(c: Condition) {
    return { slug: c.slug, name: c.name, category: c.category, icd10: c.icd10 ?? null, icd11: c.icd11 ?? null, summary: c.summary, notifiable: !!c.notifiable, data_gaps: c.gaps, who_fact_sheet: c.whoFactSheet ?? null, page_url: `/conditions/${c.slug}/` };
  }

  function diseases(q: { category?: string | null }): Result {
    return { data: site.conditions.filter(c => !q.category || c.category === q.category).map(conditionOut) };
  }

  function conditionIndicators(c: Condition): { i: Indicator; b?: string; note?: string }[] {
    const out = new Map<string, { i: Indicator; b?: string; note?: string }>();
    for (const r of c.related ?? []) {
      const i = indicators.get(r.indicator);
      if (i) out.set(`${i.id}|${r.breakdown ?? ''}`, { i, ...(r.breakdown ? { b: r.breakdown } : {}), ...(r.note ? { note: r.note } : {}) });
    }
    for (const i of site.indicators) if (i.conditions?.includes(c.slug) && ![...out.values()].some(x => x.i.id === i.id)) out.set(i.id, { i });
    return [...out.values()];
  }

  function findCondition(slug: string): Condition {
    const c = conditions.get(slug) ?? site.conditions.find(x => norm(x.name) === norm(slug) || norm(x.slug) === norm(slug));
    if (!c) throw new ApiError(404, 'unknown_disease', `Unknown disease or condition “${slug}”.`, 'List them at /diseases.');
    return c;
  }

  function conditionDeaths(c: Condition, g: string, used: Set<string>, from?: string | null, to?: string | null) {
    return (c.causeCodes ?? []).map(code => {
      const d = indicators.get('deaths_by_cause')!;
      const label = d.breakdown?.values.find(v => v.id === code)?.label ?? code;
      const latest = latestObs(d, g, code, from, to);
      const asdr = inPeriodRange('2024', from, to) ? obs('age_standardized_death_rate', { g, b: code, p: '2024' })[0] : undefined;
      if (latest) recordSources(used, latest);
      if (asdr) recordSources(used, asdr);
      return { cause: code, label, registered_deaths: latest ? { period: latest.p, value: latest.v, status: latest.s } : null, age_standardized_rate_2024: asdr ? { value: asdr.v, lower: asdr.lo ?? null, upper: asdr.hi ?? null, unit: 'per 100,000 population (WHO standard)', flags: asdr.f ?? [] } : null };
    });
  }

  function disease(slug: string): Result {
    const c = findCondition(slug);
    const used = new Set<string>();
    const related = conditionIndicators(c).map(({ i, b, note }) => {
      const o = latestObs(i, 'PH', b);
      if (o) recordSources(used, o);
      return { indicator: i.id, label: i.label, unit: i.unit, estimate_type: i.estimateType, breakdown: b ?? null, latest: o ? { period: o.p, value: o.v, lower: o.lo ?? null, upper: o.hi ?? null, status: o.s, flags: o.f ?? [] } : null, note: note ?? i.caveat ?? null };
    });
    const deaths = conditionDeaths(c, 'PH', used);
    return { data: { ...conditionOut(c), deaths, indicators: related }, datasets: [...used], notes: [c.gaps] };
  }

  function findCause(input: string): string {
    const asdr = indicators.get('age_standardized_death_rate')!;
    const vals = asdr.breakdown!.values;
    const s = input.trim();
    const exact = vals.find(v => v.id === s);
    if (exact) return exact.id;
    const n = norm(s);
    const hit = vals.find(v => norm(v.label) === n) ?? vals.find(v => norm(v.label).startsWith(n)) ?? vals.find(v => norm(v.label).includes(n)) ?? vals.find(v => v.icd10 && norm(v.icd10) === n);
    if (hit) return hit.id;
    const cond = site.conditions.find(c => norm(c.name) === n || c.slug === s.toLowerCase());
    if (cond?.causeCodes?.[0]) return cond.causeCodes[0];
    throw new ApiError(404, 'unknown_cause', `Unknown cause “${input}”.`, 'Use cause ids such as 1-067 (ischaemic heart diseases); list them with /mortality?measure=asdr.');
  }

  function compare(q: { causes?: string | null; geo?: string | null; year?: string | null }): Result {
    if (!q.causes) throw new ApiError(400, 'missing_parameter', 'The causes parameter is required.', 'For example causes=1-067,1-069.');
    const causes = [...new Set(q.causes.split(',').map(s => s.trim()).filter(Boolean).map(findCause))].slice(0, 10);
    const geos = resolveGeos(q.geo).slice(0, 18);
    const year = q.year || '2024';
    const asdr = indicators.get('age_standardized_death_rate')!;
    const rows = causes.flatMap(c =>
      geos.map(g => {
        const o = obs(asdr.id, { g, b: c, p: year })[0];
        return { cause: c, label: asdr.breakdown!.values.find(v => v.id === c)?.label ?? c, geo: g, geo_name: geoName(g), value: o?.v ?? null, lower: o?.lo ?? null, upper: o?.hi ?? null, status: o?.s ?? 'not_available', flags: o?.f ?? [] };
      })
    );
    if (!rows.some(r => r.value !== null)) throw new ApiError(404, 'no_data', `No age-standardised rates for these causes and areas in ${year}.`, 'Age-standardised rates are available for 2024.');
    const comparisons = [];
    for (let a = 0; a < rows.length; a++)
      for (let b = a + 1; b < rows.length; b++) {
        const x = rows[a]!;
        const y = rows[b]!;
        if (x.cause !== y.cause && x.geo !== y.geo) continue;
        if (x.value === null || y.value === null) continue;
        const overlap = x.lower !== null && x.upper !== null && y.lower !== null && y.upper !== null ? x.lower <= y.upper && y.lower <= x.upper : null;
        comparisons.push({
          a: `${x.label} — ${x.geo_name}`,
          b: `${y.label} — ${y.geo_name}`,
          ratio: y.value ? round(x.value / y.value, 3) : null,
          difference: round(x.value - y.value, 2),
          intervals_overlap: overlap,
          reading: overlap === null ? 'No interval to compare.' : overlap ? 'The 95% intervals overlap: the difference may be due to chance.' : 'The 95% intervals do not overlap: the difference is unlikely to be chance alone.',
        });
      }
    return {
      data: { year, unit: asdr.unit, rows, comparisons: comparisons.slice(0, 100) },
      datasets: asdr.datasets,
      notes: [...indicatorNotes(asdr), ...(geos.length > 1 ? ['Differences between areas reflect differences in death registration as well as in mortality: where registration is incomplete, rates are too low.'] : [])],
    };
  }

  function datasetsList(q: { publisher?: string | null; q?: string | null; page?: unknown; per_page?: unknown }): Result {
    const terms = norm(q.q ?? '').split(' ').filter(Boolean);
    const rows = site.datasets.filter(d => (!q.publisher || d.publisher === q.publisher || d.originator === q.publisher) && (!terms.length || terms.every(t => norm(`${d.id} ${d.title} ${d.theme}`).includes(t))));
    const { items, pagination } = paginate(rows, q.page as string, q.per_page as string);
    return { data: items.map(d => datasetOut(d)), pagination };
  }

  function dataset(id: string): Result {
    let d = datasets.get(id);
    if (!d) {
      // Accept an indicator id: return its datasets' provenance.
      const i = indicators.get(id);
      if (i) return { data: { indicator: indicatorOut(i), datasets: i.datasets.map(x => datasets.get(x)).filter((x): x is Dataset => !!x).map(x => datasetOut(x, true)) }, datasets: i.datasets, notes: indicatorNotes(i) };
      d = site.datasets.find(x => norm(x.title).includes(norm(id)));
      if (!d) throw new ApiError(404, 'unknown_dataset', `Unknown dataset “${id}”.`, 'List datasets at /datasets.');
    }
    const issues = site.quality.issues.filter(x => x.dataset === d!.id);
    const skipped = site.quality.skipped.filter(x => x.dataset === d!.id);
    return { data: { ...datasetOut(d, true), quality_notes: issues.map(x => ({ severity: x.severity, message: x.message })), rows_left_out: skipped.map(x => ({ label: x.label, reason: x.reason })) }, datasets: [d.id] };
  }

  function sources(): Result {
    return {
      data: {
        organisations: site.sources.organisations.map(o => ({ id: o.id, name: o.name, acronym: o.acronym ?? null, type: o.type, url: o.url, offers: o.offers, access: o.access, status: o.status, datasets: site.datasets.filter(d => d.publisher === o.id || d.originator === o.id).length })),
        licenses: Object.entries(site.licenses).map(([id, l]) => ({ id, ...l })),
      },
    };
  }

  function quality(q: { dataset?: string | null; indicator?: string | null }): Result {
    const issues = site.quality.issues.filter(x => (!q.dataset || x.dataset === q.dataset) && (!q.indicator || x.indicator === q.indicator || (!x.indicator && !!x.dataset && indicators.get(q.indicator)?.datasets.includes(x.dataset))));
    const skipped = site.quality.skipped.filter(x => !q.dataset || x.dataset === q.dataset);
    return {
      data: {
        counts: site.quality.counts,
        checks: METHODOLOGY.find(m => m.id === 'validation')!.body,
        issues,
        rows_left_out: q.indicator ? [] : skipped,
      },
    };
  }

  function methodology(q: { topic?: string | null }): Result {
    const topics = q.topic ? findMethod(q.topic) : METHODOLOGY;
    if (!topics.length) throw new ApiError(404, 'unknown_topic', `No methodology topic matches “${q.topic}”.`, `Topics: ${METHODOLOGY.map(m => m.id).join(', ')}`);
    return { data: topics.map(m => ({ id: m.id, title: m.title, summary: m.summary, body: m.body, formula: m.formula ?? null, page_url: `/methodology/#${m.id}` })) };
  }

  function search(q: { query?: string | null; topic?: string | null; limit?: unknown }): Result {
    const terms = norm(q.query ?? '').split(' ').filter(Boolean);
    if (!terms.length) throw new ApiError(400, 'missing_parameter', 'A search query is required.');
    const limit = Math.min(50, Math.max(1, Math.floor(Number(q.limit) || 10)));
    const score = (hay: string, title: string) => terms.reduce((s, t) => s + (norm(title).includes(t) ? 3 : hay.includes(t) ? 1 : 0), 0);
    const inds = site.indicators
      .filter(i => !q.topic || i.topic === q.topic)
      .map(i => ({ i, s: score(norm(`${i.id} ${i.label} ${i.short} ${i.description} ${i.topic} ${(i.conditions ?? []).join(' ')}`), `${i.label} ${i.short}`) }))
      .filter(x => x.s > 0)
      .sort((a, b) => b.s - a.s)
      .slice(0, limit)
      .map(x => indicatorOut(x.i));
    const conds = site.conditions
      .map(c => ({ c, s: score(norm(`${c.slug} ${c.name} ${c.summary} ${c.icd10 ?? ''}`), c.name) }))
      .filter(x => x.s > 0)
      .sort((a, b) => b.s - a.s)
      .slice(0, limit)
      .map(x => conditionOut(x.c));
    const ds = site.datasets
      .map(d => ({ d, s: score(norm(`${d.id} ${d.title} ${d.theme} ${originator(d.publisher)}`), d.title) }))
      .filter(x => x.s > 0)
      .sort((a, b) => b.s - a.s)
      .slice(0, limit)
      .map(x => datasetOut(x.d));
    return { data: { indicators: inds, conditions: conds, datasets: ds } };
  }

  /** Values for an indicator, or for every indicator linked to a disease (MCP get_disease_statistics). */
  function diseaseStatistics(q: { indicator?: string | null; disease?: string | null; geo?: string | null; breakdown?: string | null; from?: string | null; to?: string | null }): Result {
    if (q.indicator) {
      const r = statistics({ ...q, per_page: PAGE.max });
      const total = r.pagination?.total ?? 0;
      return { ...r, data: r.data, notes: [...(r.notes ?? []), ...(total > PAGE.max ? [`Showing ${PAGE.max} of ${total} rows; narrow with geo, from or to.`] : [])] };
    }
    if (!q.disease) throw new ApiError(400, 'missing_parameter', 'Give an indicator or a disease.');
    const c = findCondition(q.disease);
    const g = resolveGeo(q.geo);
    const used = new Set<string>();
    const series = conditionIndicators(c).map(({ i, b, note }) => {
      const rows = obs(i.id, { g, ...(b ?? defaultBreakdown(i) ? { b: b ?? defaultBreakdown(i)! } : {}) })
        .filter(o => inPeriodRange(o.p, q.from, q.to))
        .sort((a, x) => a.p.localeCompare(x.p));
      rows.forEach(o => recordSources(used, o));
      return { indicator: i.id, label: i.label, unit: i.unit, estimate_type: i.estimateType, breakdown: b ?? null, note: note ?? i.caveat ?? null, values: rows.slice(-60).map(o => ({ period: o.p, value: o.v, lower: o.lo ?? null, upper: o.hi ?? null, status: o.s, flags: o.f ?? [] })) };
    });
    const deaths = conditionDeaths(c, g, used, q.from, q.to);
    return { data: { condition: conditionOut(c), geo: g, geo_name: geoName(g), deaths, series }, datasets: [...used], notes: [c.gaps] };
  }

  // ------------------------------------------------------------- funding
  const funding = site.funding;

  /** Rows for one area (PH: all), checked filters. */
  function fundingRows(q: { geo?: string | null; component?: string | null; status?: string | null; q?: string | null }) {
    const g = resolveGeo(q.geo);
    if (g !== 'PH' && !regionByCode.has(g)) throw new ApiError(400, 'bad_geo', 'Health facility funding is by Philippine region.', 'Use "PH" or a region code or slug.');
    if (q.component && !FUNDING_COMPONENTS.includes(q.component as never)) throw new ApiError(400, 'bad_parameter', `Unknown component “${q.component}”.`, `One of: ${FUNDING_COMPONENTS.join(', ')}.`);
    if (q.status && !FUNDING_STATUSES.includes(q.status as never)) throw new ApiError(400, 'bad_parameter', `Unknown status “${q.status}”.`, `One of: ${FUNDING_STATUSES.join(', ')}.`);
    const terms = norm(q.q ?? '').split(' ').filter(Boolean);
    const rows = funding.rows.filter(
      r => (g === 'PH' || r.region === g) && (!q.component || r.component === q.component) && (!q.status || r.status === q.status) && (!terms.length || terms.every(t => norm(`${r.facility} ${r.province ?? ''} ${r.category}`).includes(t)))
    );
    return { g, rows };
  }

  const fundingRowOut = (r: SiteData['funding']['rows'][number]) => ({
    id: r.id,
    facility: r.facility,
    component: r.component,
    component_label: COMPONENT_LABEL[r.component],
    category: r.category,
    region_code: r.region,
    region: geoName(r.region),
    province: r.province,
    nep_php: r.nep,
    house_php: r.house,
    senate_php: r.senate,
    senate_vs_house_php: r.senate !== null ? r.senate - (r.house ?? 0) : null,
    senate_vs_nep_php: r.senate !== null ? r.senate - (r.nep ?? 0) : null,
    status: r.status,
    status_label: STATUS_LABEL[r.status],
    inserted_by_house: r.insertedByHouse,
    to_check: r.check,
    label_correction: r.correction ?? null,
    pages: Object.fromEntries(Object.entries(r.refs).map(([s, ref]) => [s, { document: ref.doc, page: ref.page, url: ref.url }])),
    bettergov_url: r.bettergovUrl,
  });

  const sumBy = (rows: SiteData['funding']['rows']) => Object.fromEntries(FUNDING_STAGES.map(s => [s, rows.reduce((t, r) => t + (r[s] ?? 0), 0)])) as Record<'nep' | 'house' | 'senate', number>;

  function fundingSummary(q: { geo?: string | null }): Result {
    const { g, rows } = fundingRows({ geo: q.geo });
    const versions = FUNDING_STAGES.map(s => ({
      id: s,
      label: STAGE_LABEL[s],
      description: STAGE_DESCRIPTION[s],
      total_php: rows.reduce((t, r) => t + (r[s] ?? 0), 0),
      by_component_php: Object.fromEntries(FUNDING_COMPONENTS.map(c => [c, rows.filter(r => r.component === c).reduce((t, r) => t + (r[s] ?? 0), 0)])),
      facility_components: rows.filter(r => (r[s] ?? 0) > 0).length,
    }));
    const statuses = FUNDING_STATUSES.map(st => {
      const rs = rows.filter(r => r.status === st);
      return { status: st, label: STATUS_LABEL[st], rows: rs.length, ...Object.fromEntries(Object.entries(sumBy(rs)).map(([k, v]) => [`${k}_php`, v])) };
    }).filter(s => s.rows);
    const regionsOut = g === 'PH'
      ? regions
          .map(r => {
            const t = sumBy(rows.filter(x => x.region === r.psgc));
            return { code: r.psgc, name: r.name, short: r.short, nep_php: t.nep, house_php: t.house, senate_php: t.senate, changed_by_senate: rows.filter(x => x.region === r.psgc && x.status !== 'unchanged' && x.status !== 'nep_only').length };
          })
          .filter(r => r.nep_php || r.house_php || r.senate_php)
      : undefined;
    return {
      data: {
        program: 'Health Facilities Enhancement Program (HFEP), Department of Health',
        fiscal_year: funding.fiscalYear,
        currency: 'PHP',
        geo: g,
        geo_name: geoName(g),
        not_additive_across_versions: true,
        versions,
        statuses,
        ...(regionsOut ? { regions: regionsOut } : {}),
        printed_total_checks: g === 'PH' ? funding.checks : undefined,
        documents: funding.documents,
        under_citizen_review: funding.underCitizenReview,
        source_built_at: funding.sourceBuiltAt,
        not_covered: ['The enacted FY2027 General Appropriations Act', 'Releases, obligations and spending'],
        page_url: '/healthcare-capacity/facility-funding/',
      },
      datasets: funding.datasets,
      notes: FUNDING_NOTES,
    };
  }

  const SORTS: Record<string, (a: SiteData['funding']['rows'][number], b: SiteData['funding']['rows'][number]) => number> = {
    senate: (a, b) => (b.senate ?? -1) - (a.senate ?? -1),
    house: (a, b) => (b.house ?? -1) - (a.house ?? -1),
    nep: (a, b) => (b.nep ?? -1) - (a.nep ?? -1),
    change: (a, b) => Math.abs((b.senate ?? 0) - (b.house ?? 0)) - Math.abs((a.senate ?? 0) - (a.house ?? 0)),
    name: (a, b) => a.facility.localeCompare(b.facility),
  };

  function fundingFacilities(q: { geo?: string | null; component?: string | null; status?: string | null; q?: string | null; sort?: string | null; page?: unknown; per_page?: unknown }): Result & { rows: Record<string, unknown>[] } {
    const { g, rows } = fundingRows(q);
    const sort = q.sort || 'senate';
    if (!SORTS[sort]) throw new ApiError(400, 'bad_parameter', `Unknown sort “${sort}”.`, `One of: ${Object.keys(SORTS).join(', ')}.`);
    const sorted = [...rows].sort((a, b) => SORTS[sort]!(a, b) || a.facility.localeCompare(b.facility) || a.id.localeCompare(b.id));
    const { items, pagination } = paginate(sorted, q.page as string, q.per_page as string);
    const out = sorted.map(fundingRowOut);
    return {
      data: items.map(fundingRowOut),
      rows: out.map(({ pages, ...r }) => ({ ...r, nep_page_url: pages.nep?.url ?? null, house_page_url: pages.house?.url ?? null, senate_page_url: pages.senate?.url ?? null })),
      pagination,
      datasets: funding.datasets,
      notes: FUNDING_NOTES,
      meta: { geo: g, geo_name: geoName(g), totals_php: sumBy(rows), not_additive_across_versions: true },
    };
  }

  return {
    site,
    geoName,
    resolveGeo,
    sourcesOf,
    index,
    metadata,
    listIndicators,
    indicator,
    statistics,
    trends,
    regionsList,
    region,
    mortality,
    hospitals,
    diseases,
    disease,
    compare,
    datasetsList,
    dataset,
    sources,
    quality,
    methodology,
    search,
    diseaseStatistics,
    fundingSummary,
    fundingFacilities,
    tools: MCP_TOOLS,
  };
}

/**
 * The response envelope shared by the REST API and the MCP tools: data, then
 * meta with versions, the sources of the figures and notes, then links.
 * `self` is the request URL; `next`/`prev` are built from it when paginated.
 */
export function envelope(store: Store, r: Result, self?: URL) {
  const pageLink = (page: number) => {
    if (!self) return null;
    const u = new URL(self);
    u.searchParams.set('page', String(page));
    return `${u.pathname}${u.search}`;
  };
  const pg = r.pagination;
  return {
    data: r.data,
    meta: {
      api_version: API_VERSION,
      data_version: store.site.version,
      generated_at: store.site.generatedAt,
      ...(r.meta ?? {}),
      sources: store.sourcesOf(r.datasets ?? []),
      notes: [...(r.notes ?? []), ...RESPONSE_NOTES],
      ...(pg ? { pagination: pg } : {}),
    },
    ...(self
      ? {
          links: {
            self: `${self.pathname}${self.search}`,
            next: pg && pg.page < pg.pages ? pageLink(pg.page + 1) : null,
            prev: pg && pg.page > 1 ? pageLink(pg.page - 1) : null,
          },
        }
      : {}),
  };
}

function round(v: number, d: number): number {
  const f = 10 ** d;
  return Math.round(v * f) / f;
}

/** CSV for observation rows (statistics endpoint). */
export function toCsv(rows: Record<string, unknown>[]): string {
  if (!rows.length) return '';
  const cols = Object.keys(rows[0]!);
  const cell = (v: unknown) => {
    if (v === null || v === undefined) return '';
    const s = Array.isArray(v) ? v.join(';') : String(v);
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  return [cols.join(','), ...rows.map(r => cols.map(c => cell(r[c])).join(','))].join('\n') + '\n';
}
