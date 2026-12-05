/**
 * The public contract of the HealthWatch REST API (v1) and MCP server, in
 * one place. The developer portal renders it, /openapi.json is generated
 * from it, and api/v1.ts and api/mcp.ts implement it (tests check that
 * every endpoint and tool listed here answers). No Node or Astro imports.
 */

export const API_VERSION = '1.0.0';
export const API_BASE = '/api/v1';
export const MCP_PATH = '/mcp';

export interface ParamSpec {
  name: string;
  in: 'query' | 'path';
  type: 'string' | 'integer' | 'boolean' | 'number';
  description: string;
  required?: boolean;
  example?: string | number | boolean;
  default?: string | number | boolean;
  enum?: string[];
  minimum?: number;
  maximum?: number;
}

export interface EndpointSpec {
  id: string;
  path: string;
  tag: 'Catalogue' | 'Statistics' | 'Places' | 'Health topics' | 'Provenance';
  summary: string;
  description: string;
  params: ParamSpec[];
  /** A request that returns data, for docs and smoke tests. */
  example: string;
  paginated?: boolean;
  csv?: boolean;
  /** The MCP tool that answers the same question. */
  mcp?: string;
}

const page: ParamSpec[] = [
  { name: 'page', in: 'query', type: 'integer', description: 'Page number, from 1.', default: 1, minimum: 1 },
  { name: 'per_page', in: 'query', type: 'integer', description: 'Items per page.', default: 100, minimum: 1, maximum: 1000 },
];
const geo: ParamSpec = { name: 'geo', in: 'query', type: 'string', description: 'Area: "PH" (Philippines), a 10-digit PSGC region code or a region slug, or an ISO 3166-1 alpha-3 country code for international series. Comma-separate several.', example: 'PH' };
const indicator: ParamSpec = { name: 'indicator', in: 'query', type: 'string', description: 'Indicator id (see /health-indicators).', example: 'infant_mortality_rate' };
const breakdown: ParamSpec = { name: 'breakdown', in: 'query', type: 'string', description: 'Breakdown value id (sex, cause, age group, ownership…). Defaults to the indicator’s total.', example: 'total' };
const format: ParamSpec = { name: 'format', in: 'query', type: 'string', description: 'Response format.', enum: ['json', 'csv'], default: 'json' };

export const ENDPOINTS: EndpointSpec[] = [
  {
    id: 'index',
    path: '/',
    tag: 'Catalogue',
    summary: 'API index',
    description: 'Lists the endpoints, the data version and links to the OpenAPI document and the MCP server.',
    params: [],
    example: '/api/v1/',
  },
  {
    id: 'metadata',
    path: '/metadata',
    tag: 'Provenance',
    summary: 'Data version, freshness, licences and status codes',
    description: 'The open-data version, when sources were last updated and retrieved, counts, the licences that apply, and the meaning of every status and flag.',
    params: [],
    example: '/api/v1/metadata',
  },
  {
    id: 'health-indicators',
    path: '/health-indicators',
    tag: 'Catalogue',
    summary: 'List indicators',
    description: 'Every indicator with its definition, unit, kind of estimate, topic and coverage.',
    params: [
      { name: 'topic', in: 'query', type: 'string', description: 'Filter by topic.', enum: ['mortality', 'maternal-child', 'infectious', 'ncd', 'injury', 'capacity', 'immunization', 'nutrition', 'financing', 'environment', 'population'] },
      { name: 'q', in: 'query', type: 'string', description: 'Search label, description and id.', example: 'dengue' },
      { name: 'estimate_type', in: 'query', type: 'string', description: 'Filter by kind of estimate.', enum: ['administrative', 'survey', 'census', 'modelled', 'projection', 'accounts', 'derived', 'mixed'] },
      { name: 'international', in: 'query', type: 'boolean', description: 'Only (true) or no (false) international comparison series.' },
      ...page,
    ],
    example: '/api/v1/health-indicators?topic=maternal-child',
    paginated: true,
    mcp: 'get_health_indicators',
  },
  {
    id: 'health-indicator',
    path: '/health-indicators/{id}',
    tag: 'Catalogue',
    summary: 'One indicator',
    description: 'Definition, unit, formula (for figures computed by HealthWatch), caveats, breakdown values, coverage and source datasets.',
    params: [{ name: 'id', in: 'path', type: 'string', required: true, description: 'Indicator id.', example: 'under5_mortality_rate' }],
    example: '/api/v1/health-indicators/under5_mortality_rate',
    mcp: 'get_health_indicators',
  },
  {
    id: 'statistics',
    path: '/statistics',
    tag: 'Statistics',
    summary: 'Observations',
    description: 'Values with status, flags, uncertainty intervals and dataset, filtered by indicator, area, breakdown and period. Missing values are returned with a status, never as zero.',
    params: [
      { ...indicator, required: true },
      geo,
      breakdown,
      { name: 'period', in: 'query', type: 'string', description: 'Exact period ("2024", "2020-2025", "2023-10-22"). Comma-separate several.' },
      { name: 'from', in: 'query', type: 'string', description: 'First period (inclusive).', example: '2010' },
      { name: 'to', in: 'query', type: 'string', description: 'Last period (inclusive).', example: '2024' },
      { name: 'status', in: 'query', type: 'string', description: 'Filter by status.', enum: ['ok', 'zero', 'not_applicable', 'not_available', 'not_yet_available', 'suppressed'] },
      { name: 'all_breakdowns', in: 'query', type: 'boolean', description: 'Return every breakdown value instead of the total.', default: false },
      format,
      ...page,
    ],
    example: '/api/v1/statistics?indicator=crude_death_rate&geo=PH&from=2015',
    paginated: true,
    csv: true,
    mcp: 'get_disease_statistics',
  },
  {
    id: 'trends',
    path: '/trends',
    tag: 'Statistics',
    summary: 'Time series with change statistics',
    description: 'A series for one or more areas with change from the previous period (absolute and percent), compound annual growth over the span, and a trailing moving average. Statistics are computed only between periods with values.',
    params: [{ ...indicator, required: true }, geo, breakdown, { name: 'window', in: 'query', type: 'integer', description: 'Moving-average window (periods).', default: 3, minimum: 2, maximum: 10 }],
    example: '/api/v1/trends?indicator=crude_birth_rate&geo=PH',
    mcp: 'get_historical_health_trends',
  },
  {
    id: 'regions',
    path: '/regions',
    tag: 'Places',
    summary: 'List regions',
    description: 'The 18 regions with PSGC codes, slugs, island groups and boundary notes (the Negros Island Region, re-established in 2024).',
    params: [],
    example: '/api/v1/regions',
  },
  {
    id: 'region',
    path: '/regions/{code}',
    tag: 'Places',
    summary: 'Regional health profile',
    description: 'Latest published value of each key indicator for a region, beside the national value, with period, source and status.',
    params: [{ name: 'code', in: 'path', type: 'string', required: true, description: 'PSGC code (e.g. 1300000000) or slug (e.g. ncr).', example: 'ncr' }],
    example: '/api/v1/regions/ncr',
    mcp: 'get_regional_health_profile',
  },
  {
    id: 'mortality',
    path: '/mortality',
    tag: 'Health topics',
    summary: 'Deaths and death rates by cause',
    description: 'Registered deaths, crude cause-specific death rates or age-standardised death rates (computed by HealthWatch, with 95% intervals) by ICD-10 cause, for the Philippines or a region.',
    params: [
      { ...geo, description: 'Area: "PH" or a region code or slug.' },
      { name: 'year', in: 'query', type: 'string', description: 'Year. Defaults to the latest.', example: '2024' },
      { name: 'measure', in: 'query', type: 'string', description: 'What to return.', enum: ['deaths', 'crude_rate', 'asdr'], default: 'deaths' },
      { name: 'cause', in: 'query', type: 'string', description: 'Cause id(s) from the ICD-10 Mortality Tabulation List 1 (e.g. 1-067 ischaemic heart diseases). Omit for all causes.' },
      { name: 'level', in: 'query', type: 'string', description: 'ICD-10 chapters (with special codes), causes, or every level including sub-causes such as land transport accidents.', enum: ['chapter', 'cause', 'all'], default: 'all' },
    ],
    example: '/api/v1/mortality?geo=PH&measure=asdr&level=cause',
    mcp: 'get_mortality_statistics',
  },
  {
    id: 'hospitals',
    path: '/hospitals',
    tag: 'Health topics',
    summary: 'Hospitals, beds and primary care facilities',
    description: 'Licensed hospitals and beds by ownership, beds per 10,000 population, barangay health stations and government health workers, for the Philippines or a region.',
    params: [{ ...geo, description: 'Area: "PH" or a region code or slug.' }, { name: 'year', in: 'query', type: 'string', description: 'Year. Defaults to the latest for each measure.' }],
    example: '/api/v1/hospitals?geo=PH',
    mcp: 'get_hospital_capacity',
  },
  {
    id: 'funding-hfep',
    path: '/funding/hfep',
    tag: 'Health topics',
    summary: 'Health facility funding (HFEP 2027) by budget version',
    description:
      'The DOH Health Facilities Enhancement Program for FY2027 in three versions of the budget (the NEP, the House bill HB 10858 and the Senate committee report): totals by component, what the Senate committee report changes, and totals by region, with the totals printed in the official documents. Allocations, not spending; the versions are compared, never added. Data: People’s Budget Coalition × BetterGov.PH (CC BY 4.0), under citizen review.',
    params: [{ ...geo, description: 'Area: "PH" or a region code or slug.' }],
    example: '/api/v1/funding/hfep',
    mcp: 'get_health_facility_funding',
  },
  {
    id: 'funding-hfep-facilities',
    path: '/funding/hfep/facilities',
    tag: 'Health topics',
    summary: 'Health facility funding (HFEP 2027) by facility',
    description:
      'One row per facility and component (infrastructure, medical equipment, motor vehicles) with its amount in the NEP, the House bill and the Senate committee report, what the Senate does to it, and links to the page of each official document that prints it. A null amount means the version has no such line, never zero.',
    params: [
      { ...geo, description: 'Area: "PH" or a region code or slug.' },
      { name: 'component', in: 'query', type: 'string', description: 'Component.', enum: ['infrastructure', 'medical_equipment', 'motor_vehicle'] },
      { name: 'status', in: 'query', type: 'string', description: 'What the Senate committee report does to the House bill row.', enum: ['raised', 'added', 'restored', 'reduced', 'cut', 'unchanged', 'nep_only'] },
      { name: 'q', in: 'query', type: 'string', description: 'Search facility, province and category.', example: 'provincial hospital' },
      { name: 'sort', in: 'query', type: 'string', description: 'Order: by amount in a version, by the size of the Senate change, or by name.', enum: ['senate', 'house', 'nep', 'change', 'name'], default: 'senate' },
      format,
      ...page,
    ],
    example: '/api/v1/funding/hfep/facilities?geo=barmm&sort=change',
    paginated: true,
    csv: true,
    mcp: 'get_health_facility_funding',
  },
  {
    id: 'diseases',
    path: '/diseases',
    tag: 'Health topics',
    summary: 'Diseases and conditions',
    description: 'Each disease or condition with ICD-10 and ICD-11 codes, the indicators and cause-of-death rows that report it, and what the published data cannot show.',
    params: [{ name: 'category', in: 'query', type: 'string', description: 'Filter by category.', enum: ['infectious', 'ncd', 'maternal-child', 'injury', 'nutrition'] }],
    example: '/api/v1/diseases?category=infectious',
  },
  {
    id: 'disease',
    path: '/diseases/{slug}',
    tag: 'Health topics',
    summary: 'One disease or condition',
    description: 'Codes, data gaps, related indicators with their latest national values, and registered deaths where a cause-of-death row exists.',
    params: [{ name: 'slug', in: 'path', type: 'string', required: true, description: 'Condition slug.', example: 'tuberculosis' }],
    example: '/api/v1/diseases/tuberculosis',
    mcp: 'get_disease_statistics',
  },
  {
    id: 'compare',
    path: '/compare',
    tag: 'Health topics',
    summary: 'Compare death rates across causes or areas',
    description: 'Age-standardised death rates with 95% intervals for several causes and areas in one year, and whether the intervals overlap.',
    params: [
      { name: 'causes', in: 'query', type: 'string', required: true, description: 'Comma-separated cause ids.', example: '1-067,1-069' },
      { ...geo, description: 'Comma-separated areas ("PH", region codes or slugs).', example: 'PH,ncr' },
      { name: 'year', in: 'query', type: 'string', description: 'Year.', default: '2024' },
    ],
    example: '/api/v1/compare?causes=1-067,1-069&geo=PH,ncr,barmm',
    mcp: 'compare_disease_rates',
  },
  {
    id: 'datasets',
    path: '/datasets',
    tag: 'Provenance',
    summary: 'Source datasets',
    description: 'Every source table with publisher, licence, source URL, retrieval time, SHA-256 checksum and coverage.',
    params: [{ name: 'publisher', in: 'query', type: 'string', description: 'Filter by publisher id (psa, who, world-bank…).' }, { name: 'q', in: 'query', type: 'string', description: 'Search titles.' }, ...page],
    example: '/api/v1/datasets?publisher=psa',
    paginated: true,
    mcp: 'search_health_datasets',
  },
  {
    id: 'dataset',
    path: '/datasets/{id}',
    tag: 'Provenance',
    summary: 'One source dataset',
    description: 'Provenance, licence, coverage, indicators and data-quality notes for one source table.',
    params: [{ name: 'id', in: 'path', type: 'string', required: true, description: 'Dataset id.', example: 'psa-vital-events' }],
    example: '/api/v1/datasets/psa-vital-events',
    mcp: 'get_dataset_provenance',
  },
  {
    id: 'sources',
    path: '/sources',
    tag: 'Provenance',
    summary: 'Organisations and licences',
    description: 'The agencies and organisations HealthWatch uses or has evaluated, with what they offer, how it is accessed and its status, and the licences that apply.',
    params: [],
    example: '/api/v1/sources',
  },
  {
    id: 'quality',
    path: '/quality',
    tag: 'Provenance',
    summary: 'Data quality report',
    description: 'Checks run on every build, warnings and notes by dataset and indicator, and the rows left out with the reason.',
    params: [{ name: 'dataset', in: 'query', type: 'string', description: 'Only issues for this dataset.' }, { name: 'indicator', in: 'query', type: 'string', description: 'Only issues for this indicator.' }],
    example: '/api/v1/quality',
    mcp: 'get_data_quality_report',
  },
  {
    id: 'methodology',
    path: '/methodology',
    tag: 'Provenance',
    summary: 'Statistical methodology',
    description: 'How each kind of figure is produced and should be read: rates, age standardisation, confidence intervals, survey estimates, small numbers, missing data and boundaries.',
    params: [{ name: 'topic', in: 'query', type: 'string', description: 'One methodology topic id (omit for all).', example: 'asdr' }],
    example: '/api/v1/methodology?topic=asdr',
    mcp: 'get_statistical_methodology',
  },
];

export interface ToolSpec {
  name: string;
  title: string;
  description: string;
  params: Omit<ParamSpec, 'in'>[];
  example: Record<string, unknown>;
}

export const MCP_TOOLS: ToolSpec[] = [
  {
    name: 'search_health_datasets',
    title: 'Search health datasets and indicators',
    description: 'Find indicators and source datasets by keyword, topic or publisher. Returns ids to use with the other tools.',
    params: [
      { name: 'query', type: 'string', description: 'Keywords, e.g. "dengue", "hospital beds", "maternal mortality".', required: true },
      { name: 'topic', type: 'string', description: 'Optional topic filter.' },
      { name: 'limit', type: 'integer', description: 'Maximum results (default 10, max 50).' },
    ],
    example: { query: 'immunization' },
  },
  {
    name: 'get_disease_statistics',
    title: 'Get statistics for a disease or indicator',
    description: 'Values for one indicator (or every indicator linked to a disease) by area and period, with status, flags, intervals and source. Missing values are reported with their reason, never as zero.',
    params: [
      { name: 'indicator', type: 'string', description: 'Indicator id. Give this or disease.' },
      { name: 'disease', type: 'string', description: 'Disease or condition slug, e.g. "tuberculosis".' },
      { name: 'geo', type: 'string', description: '"PH", a region code or slug, or an ISO3 country code. Default PH.' },
      { name: 'breakdown', type: 'string', description: 'Breakdown value id.' },
      { name: 'from', type: 'string', description: 'First period.' },
      { name: 'to', type: 'string', description: 'Last period.' },
    ],
    example: { disease: 'tuberculosis' },
  },
  {
    name: 'get_regional_health_profile',
    title: 'Get a regional health profile',
    description: 'Latest value of key indicators for a region beside the national value, each with period, source and kind of estimate.',
    params: [{ name: 'region', type: 'string', description: 'Region slug (e.g. "barmm"), PSGC code or name.', required: true }],
    example: { region: 'barmm' },
  },
  {
    name: 'compare_disease_rates',
    title: 'Compare death rates',
    description: 'Age-standardised death rates (WHO World Standard Population, computed by HealthWatch from PSA registered deaths) with 95% intervals for several causes and areas, and whether the intervals overlap.',
    params: [
      { name: 'causes', type: 'string', description: 'Comma-separated cause ids or names, e.g. "1-067,1-069" or "stroke, diabetes".', required: true },
      { name: 'geos', type: 'string', description: 'Comma-separated areas. Default PH.' },
      { name: 'year', type: 'string', description: 'Year. Default 2024.' },
    ],
    example: { causes: 'ischaemic heart diseases, cerebrovascular diseases', geos: 'PH,ncr,barmm' },
  },
  {
    name: 'get_mortality_statistics',
    title: 'Get mortality statistics',
    description: 'Registered deaths, crude or age-standardised death rates by ICD-10 cause for the Philippines or a region, ranked.',
    params: [
      { name: 'geo', type: 'string', description: 'Area. Default PH.' },
      { name: 'year', type: 'string', description: 'Year. Default latest.' },
      { name: 'measure', type: 'string', description: '"deaths", "crude_rate" or "asdr". Default deaths.' },
      { name: 'limit', type: 'integer', description: 'Top N causes (default 15).' },
    ],
    example: { geo: 'PH', measure: 'asdr', limit: 10 },
  },
  {
    name: 'get_hospital_capacity',
    title: 'Get hospital and health-facility capacity',
    description: 'Licensed hospitals and beds by ownership, beds per 10,000 population, barangay health stations and government health workers.',
    params: [{ name: 'geo', type: 'string', description: 'Area. Default PH.' }, { name: 'year', type: 'string', description: 'Year. Default latest.' }],
    example: { geo: 'ncr' },
  },
  {
    name: 'get_health_facility_funding',
    title: 'Get health facility funding (HFEP 2027)',
    description:
      'Budget allocations for health facilities under the DOH Health Facilities Enhancement Program, FY2027, in the NEP, the House bill and the Senate committee report: totals by version and component, what the Senate changes, and the largest facility rows matching the filters, each with the page of the official document that prints it. Allocations, not spending; never add the versions together.',
    params: [
      { name: 'geo', type: 'string', description: 'Region code or slug; default PH (all regions).' },
      { name: 'component', type: 'string', description: 'infrastructure, medical_equipment or motor_vehicle.' },
      { name: 'status', type: 'string', description: 'raised, added, restored, reduced, cut, unchanged or nep_only.' },
      { name: 'query', type: 'string', description: 'Facility, province or category words, e.g. "provincial hospital".' },
      { name: 'sort', type: 'string', description: 'senate (default), house, nep, change or name.' },
      { name: 'limit', type: 'integer', description: 'Facility rows to return (default 20, max 100).' },
    ],
    example: { geo: 'barmm', sort: 'change' },
  },
  {
    name: 'get_historical_health_trends',
    title: 'Get a historical trend',
    description: 'A time series with change from the previous period, compound annual growth and a moving average, for one indicator and one or more areas.',
    params: [
      { name: 'indicator', type: 'string', description: 'Indicator id.', required: true },
      { name: 'geo', type: 'string', description: 'Comma-separated areas. Default PH.' },
      { name: 'breakdown', type: 'string', description: 'Breakdown value id.' },
    ],
    example: { indicator: 'under5_mortality_rate', geo: 'PH' },
  },
  {
    name: 'get_health_indicators',
    title: 'List or describe indicators',
    description: 'The indicator catalogue, or one indicator’s definition, unit, kind of estimate, formula, caveats, coverage and sources.',
    params: [{ name: 'id', type: 'string', description: 'Indicator id; omit to list.' }, { name: 'topic', type: 'string', description: 'Topic filter when listing.' }],
    example: { topic: 'capacity' },
  },
  {
    name: 'get_dataset_provenance',
    title: 'Get dataset provenance',
    description: 'Where a dataset or indicator comes from: publisher, originator, source URL, licence, retrieval time, checksum, last source update and notes.',
    params: [{ name: 'id', type: 'string', description: 'Dataset id or indicator id.', required: true }],
    example: { id: 'maternal_mortality_ratio' },
  },
  {
    name: 'get_statistical_methodology',
    title: 'Get statistical methodology',
    description: 'How a kind of figure is produced and how to read it: rates, age standardisation, intervals, surveys, modelled estimates, small numbers, missing data, boundaries.',
    params: [{ name: 'topic', type: 'string', description: 'Topic id or keyword, e.g. "asdr", "small numbers". Omit to list topics.' }],
    example: { topic: 'asdr' },
  },
  {
    name: 'get_data_quality_report',
    title: 'Get the data quality report',
    description: 'Checks run on the data, warnings and notes, and rows left out, optionally for one dataset or indicator.',
    params: [{ name: 'dataset', type: 'string', description: 'Dataset id.' }, { name: 'indicator', type: 'string', description: 'Indicator id.' }],
    example: { indicator: 'ncd_mortality_30_70' },
  },
];

/** Every response carries these so that no figure travels without its context. */
export const RESPONSE_NOTES = [
  'Every value carries its source dataset, period, unit and status; cite the original publisher.',
  'A null value is never zero: the status says why it is missing.',
  'Flags mark preliminary, revised, projected, survey, modelled, derived and small-number figures, and boundary changes.',
  'HealthWatch is not medical advice and not an official government source.',
];

const schemaOf = (p: Omit<ParamSpec, 'in'>) => ({
  type: p.type,
  ...(p.enum ? { enum: p.enum } : {}),
  ...(p.default !== undefined ? { default: p.default } : {}),
  ...(p.minimum !== undefined ? { minimum: p.minimum } : {}),
  ...(p.maximum !== undefined ? { maximum: p.maximum } : {}),
});

/** OpenAPI 3.1 description of the REST API. */
export function openApi(siteUrl: string, dataVersion: string) {
  const err = { $ref: '#/components/responses/Error' };
  const paths: Record<string, unknown> = {};
  for (const e of ENDPOINTS) {
    paths[e.path === '/' ? '/' : e.path] = {
      get: {
        operationId: e.id.replace(/-(\w)/g, (_, c: string) => c.toUpperCase()),
        tags: [e.tag],
        summary: e.summary,
        description: e.description + (e.mcp ? ` MCP equivalent: \`${e.mcp}\`.` : ''),
        parameters: e.params.map(p => ({ name: p.name, in: p.in, required: p.in === 'path' ? true : !!p.required, description: p.description, schema: schemaOf(p), ...(p.example !== undefined ? { example: p.example } : {}) })),
        responses: {
          200: {
            description: 'OK',
            headers: { ETag: { schema: { type: 'string' } }, 'X-RateLimit-Limit': { schema: { type: 'integer' } }, 'X-RateLimit-Remaining': { schema: { type: 'integer' } } },
            content: {
              'application/json': { schema: { $ref: '#/components/schemas/Envelope' } },
              ...(e.csv ? { 'text/csv': { schema: { type: 'string' } } } : {}),
            },
          },
          304: { description: 'Not modified (ETag matched).' },
          400: err,
          404: err,
          429: err,
        },
        'x-example': `${siteUrl}${e.example}`,
      },
    };
  }
  return {
    openapi: '3.1.0',
    info: {
      title: 'HealthWatch API',
      version: API_VERSION,
      summary: 'Read-only Philippine health statistics with provenance.',
      description: `Free, read-only access to the figures published on HealthWatch by BetterGov.PH: verified Philippine and international health statistics, each with its source, period, unit, status and flags. Data version ${dataVersion}. Not medical advice; not an official government source.\n\n${RESPONSE_NOTES.map(n => `- ${n}`).join('\n')}`,
      license: { name: 'MIT (code); data under each publisher’s terms, compilation CC BY 4.0', identifier: 'MIT' },
      contact: { name: 'HealthWatch', url: `${siteUrl}/report-issue/` },
    },
    externalDocs: { description: 'Developer portal', url: `${siteUrl}/developers/` },
    servers: [{ url: `${siteUrl}${API_BASE}` }],
    tags: [
      { name: 'Catalogue', description: 'Indicators and the API itself.' },
      { name: 'Statistics', description: 'Values and time series.' },
      { name: 'Places', description: 'Regions and regional profiles.' },
      { name: 'Health topics', description: 'Mortality, capacity, diseases and comparisons.' },
      { name: 'Provenance', description: 'Sources, datasets, quality and methodology.' },
    ],
    paths,
    components: {
      schemas: {
        Observation: {
          type: 'object',
          required: ['indicator', 'geo', 'period', 'value', 'status', 'dataset'],
          properties: {
            indicator: { type: 'string' },
            geo: { type: 'string', description: 'PH, PSGC region code or ISO3.' },
            geo_name: { type: 'string' },
            period: { type: 'string' },
            breakdown: { type: ['string', 'null'] },
            breakdown_label: { type: ['string', 'null'] },
            value: { type: ['number', 'null'] },
            lower: { type: ['number', 'null'] },
            upper: { type: ['number', 'null'] },
            unit: { type: 'string' },
            status: { type: 'string', enum: ['ok', 'zero', 'not_applicable', 'not_available', 'not_yet_available', 'suppressed'] },
            flags: { type: 'array', items: { type: 'string', enum: ['preliminary', 'revised', 'projection', 'survey', 'modelled', 'derived', 'small_numbers', 'boundary_change'] } },
            dataset: { type: 'string' },
            source_symbol: { type: ['string', 'null'] },
          },
        },
        Envelope: {
          type: 'object',
          required: ['data', 'meta'],
          properties: {
            data: {},
            meta: {
              type: 'object',
              properties: {
                api_version: { type: 'string' },
                data_version: { type: 'string' },
                generated_at: { type: 'string', format: 'date-time' },
                sources: { type: 'array', items: { type: 'object', properties: { dataset: { type: 'string' }, citation: { type: 'string' }, url: { type: 'string' }, license: { type: 'string' }, retrieved_at: { type: 'string' } } } },
                notes: { type: 'array', items: { type: 'string' } },
                pagination: { type: 'object', properties: { page: { type: 'integer' }, per_page: { type: 'integer' }, total: { type: 'integer' }, pages: { type: 'integer' } } },
              },
            },
            links: { type: 'object', properties: { self: { type: 'string' }, next: { type: ['string', 'null'] }, prev: { type: ['string', 'null'] } } },
          },
        },
        Error: {
          type: 'object',
          properties: { error: { type: 'object', properties: { status: { type: 'integer' }, code: { type: 'string' }, message: { type: 'string' }, hint: { type: 'string' } } } },
        },
      },
      responses: { Error: { description: 'Error', content: { 'application/json': { schema: { $ref: '#/components/schemas/Error' } } } } },
    },
  };
}
