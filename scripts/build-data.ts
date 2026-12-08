/**
 * Build: turn the archived source files in data/raw/ into the published
 * open-data warehouse in public/data/v1/ and the bundle the site is built
 * from (src/generated/site.json).
 *
 *   npm run data:build
 *
 * Rules this script enforces, so they hold for every figure on the site:
 * - every value comes from an archived, hashed source file (or is derived from
 *   them by a formula published with the indicator, and flagged "derived");
 * - a missing value is never zero: source symbols become explicit statuses;
 * - every geography label, breakdown and source symbol must be recognised, or
 *   the build stops;
 * - when two tables publish the same figure, the indicator's first-listed
 *   table wins and any disagreement is reported in the quality report.
 */
import { existsSync, readFileSync, rmSync } from 'node:fs';
import { resolve } from 'node:path';
import { unzipSync } from 'fflate';
import { buildHfep, FUNDING_CSV_HEADER } from './lib/hfep.ts';
import { parquetWriteBuffer } from 'hyparquet-writer';
import { feature } from 'topojson-client';
import type { Topology, GeometryCollection } from 'topojson-specification';
import { cells, cleanNotes, decodePx, parsePx, symbolMeanings, type PxFile, type PxValue } from './lib/px.ts';
import { OUT_DIR, RAW_DIR, ROOT, readJson, registry, sha256, writeBytes, writeJson, writeText } from './lib/io.ts';
import { cleanLabel, depth, resolveGeoLabels, slugify, splitGeoAndGroups, type GeoMatch } from './lib/geo.ts';
import { writeXlsx, type Cell } from './lib/xlsx.ts';
import { WHO_STANDARD_POPULATION, directStandardise } from '../src/lib/stats.ts';
import { SITE_URL_DEFAULT } from '../src/lib/brand.ts';
import type {
  Condition,
  Coverage,
  Dataset,
  Flag,
  FundingData,
  Indicator,
  License,
  Observation,
  Organisation,
  QualityIssue,
  Region,
  Status,
} from '../src/lib/types.ts';

const DATA_VERSION = '1.1.1';
const generatedAt = new Date().toISOString();
const GEN_DIR = resolve(ROOT, 'src', 'generated');

// ------------------------------------------------------------------ registries
/**
 * Source "last updated" stamps arrive in each publisher's own form (PX-Web:
 * "20261123 09:00", Philippine time). Published as ISO 8601 with the
 * +08:00 offset so every consumer reads the same instant.
 */
export function normalizeUpdated(s: string | null | undefined): string | null {
  if (!s) return null;
  const px = /^(\d{4})(\d{2})(\d{2})(?:\s+(\d{2}):(\d{2}))?$/.exec(s.trim());
  if (px) return `${px[1]}-${px[2]}-${px[3]}T${px[4] ?? '00'}:${px[5] ?? '00'}:00+08:00`;
  const d = new Date(s);
  return Number.isNaN(d.getTime()) ? s : d.toISOString();
}

interface DatasetEntry extends Omit<Dataset, 'apiUrl' | 'retrievedAt' | 'sha256' | 'bytes' | 'sourceLine' | 'sourceLastUpdated' | 'units' | 'notes' | 'periods' | 'observations' | 'indicators'> {
  countries?: string;
  country?: string;
  member?: string;
}
interface RegionRegistry {
  $comment?: string;
  vintage: string;
  national: { code: string; name: string };
  regions: Region[];
}
interface Provenance {
  datasetId: string;
  file: string;
  url: string;
  method: string;
  requestBody?: unknown;
  retrievedAt: string;
  sha256: string;
  bytes: number;
  records: number | null;
  sourceLastUpdated: string | null;
}

const { datasets: datasetList } = registry<{ datasets: DatasetEntry[] }>('datasets');
const { indicators: indicatorRegistry } = registry<{ indicators: Indicator[] }>('indicators');
const regionsReg = registry<RegionRegistry>('regions');
const { conditions } = registry<{ conditions: Condition[] }>('conditions');
const { sources: organisations } = registry<{ sources: Organisation[] }>('sources');

/** Indicator definitions; breakdowns are deep-copied so the build can fill them. */
const indicatorList: Indicator[] = indicatorRegistry.map(i => ({ ...i, ...(i.breakdown ? { breakdown: { ...i.breakdown, values: [...i.breakdown.values] } } : {}) }));
const indicators = new Map(indicatorList.map(i => [i.id, i]));
const datasetsById = new Map(datasetList.map(d => [d.id, d]));
const REGION_CODES = regionsReg.regions.map(r => r.psgc);
const REGION_SET = new Set(REGION_CODES);

export const COMPARATORS: Record<string, string> = {
  BRN: 'Brunei Darussalam',
  KHM: 'Cambodia',
  IDN: 'Indonesia',
  LAO: 'Lao PDR',
  MYS: 'Malaysia',
  MMR: 'Myanmar',
  SGP: 'Singapore',
  THA: 'Thailand',
  TLS: 'Timor-Leste',
  VNM: 'Viet Nam',
};

const LICENSES: Record<License, { name: string; url: string | null; bulk: boolean; note: string }> = {
  'psa-terms': {
    name: 'Philippine Statistics Authority public data',
    url: null,
    bulk: true,
    note: 'Published by the PSA on OpenSTAT for public use. Cite the PSA and the table; check the PSA’s terms before commercial reuse.',
  },
  'cc-by-4.0': { name: 'Creative Commons Attribution 4.0', url: 'https://creativecommons.org/licenses/by/4.0/', bulk: true, note: 'Reuse with attribution to the World Bank and the originating source.' },
  'cc-by-nc-sa-3.0-igo': {
    name: 'Creative Commons Attribution-NonCommercial-ShareAlike 3.0 IGO',
    url: 'https://creativecommons.org/licenses/by-nc-sa/3.0/igo/',
    bulk: true,
    note: 'WHO data: non-commercial reuse with attribution, under the same licence.',
  },
  'cc-by-4.0-pbc': {
    name: 'Creative Commons Attribution 4.0',
    url: 'https://creativecommons.org/licenses/by/4.0/',
    bulk: true,
    note: 'BetterGov Budget data: reuse with attribution to the People’s Budget Coalition × BetterGov.PH, keeping its disclaimers. Use of BetterGov Budget is subject to its Terms of Service.',
  },
  'public-record': { name: 'Official government document (public record)', url: null, bulk: true, note: 'An official document of the Senate of the Philippines, archived as published.' },
  'cc-by-igo': { name: 'Creative Commons Attribution 3.0 IGO', url: 'https://creativecommons.org/licenses/by/3.0/igo/', bulk: true, note: 'Boundaries: reuse with attribution to NAMRIA, the PSA and UN OCHA.' },
  unverified: {
    name: 'Licence not stated by the publisher',
    url: null,
    bulk: false,
    note: 'Shown with citation. Excluded from HealthWatch bulk downloads until the publisher confirms a licence; obtain the data from the publisher.',
  },
};

const ORIGINATORS: Record<string, string> = {
  psa: 'Philippine Statistics Authority',
  'psa-crvs': 'Philippine Statistics Authority (civil registration and vital statistics)',
  'psa-ndhs': 'Philippine Statistics Authority (National Demographic and Health Survey)',
  'psa-pnha': 'Philippine Statistics Authority (Philippine National Health Accounts)',
  doh: 'Department of Health',
  'doh-eb': 'Department of Health, Epidemiology Bureau',
  'doh-hfsrb': 'Department of Health, Health Facilities and Services Regulatory Bureau',
  'dost-fnri': 'DOST Food and Nutrition Research Institute',
  who: 'World Health Organization',
  'world-bank': 'World Bank',
  namria: 'National Mapping and Resource Information Authority',
  opendengue: 'OpenDengue (London School of Hygiene & Tropical Medicine)',
  'ocha-cod-ab': 'UN OCHA Common Operational Datasets',
  'bettergov-budget': 'People’s Budget Coalition × BetterGov.PH (BetterGov Budget)',
  senate: 'Senate of the Philippines, Committee on Finance',
};

// ---------------------------------------------------------------------- state
const raw: Observation[] = [];
/** Figures published in a second table, kept only to check against the published one. */
const shadow: Observation[] = [];
const issues: QualityIssue[] = [];
const skipped: { dataset: string; label: string; reason: string }[] = [];
const pxCache = new Map<string, PxFile>();
const meta = new Map<string, { units?: string; notes?: string; sourceLine: string }>();

function issue(i: QualityIssue) {
  issues.push(i);
}
function skip(dataset: string, label: string, reason: string) {
  // Province and city rows of hierarchical tables are counted, not listed.
  if (/^Province or city row/.test(reason)) {
    const s = skipped.find(x => x.dataset === dataset && x.reason === reason);
    const n = s ? Number(/^\d+/.exec(s.label)![0]) + 1 : 1;
    if (s) s.label = `${n} province and city rows`;
    else skipped.push({ dataset, label: '1 province and city rows', reason });
    return;
  }
  if (!skipped.some(s => s.dataset === dataset && s.label === label)) skipped.push({ dataset, label, reason });
}

let funding: FundingData | null = null;

/** HFEP 2027 by facility (scripts/lib/hfep.ts): BetterGov's dataset, checked against the official documents' totals. */
function hfep() {
  const d = datasetsById.get('bettergov-hfep-2027')! as typeof datasetList[number] & { publishedSha256?: string };
  const prov = provenance(d.id);
  const bytes = readFileSync(resolve(RAW_DIR, prov.file));
  if (sha256(bytes) !== prov.sha256) throw new Error(`${d.id}: archived file does not match its provenance record`);
  if (d.publishedSha256 && prov.sha256 !== d.publishedSha256) throw new Error(`${d.id}: archived file is not the one BetterGov published (${d.publishedSha256})`);
  const dir = d.member!.split('/')[0]!;
  const files = unzipSync(bytes, { filter: f => f.name === d.member || f.name === `${dir}/manifest.json` });
  const csv = files[d.member!];
  const manifestBytes = files[`${dir}/manifest.json`];
  if (!csv || !manifestBytes) throw new Error(`${d.id}: projects file or manifest missing from the archive`);
  const manifest = JSON.parse(new TextDecoder().decode(manifestBytes)) as { built_at?: string; source_commit?: string; under_citizen_review?: boolean; files?: { file: string; sha256: string }[] };
  const listed = manifest.files?.find(f => f.file === d.member!.split('/').pop());
  if (!listed || listed.sha256 !== sha256(csv)) throw new Error(`${d.id}: the projects file does not match the SHA-256 in BetterGov's manifest`);
  const annex = provenance('senate-cr-2027-annex-a2');
  const annexEntry = datasetsById.get('senate-cr-2027-annex-a2')! as typeof datasetList[number] & { publishedSha256?: string };
  if (annexEntry.publishedSha256 && annex.sha256 !== annexEntry.publishedSha256) throw new Error('senate-cr-2027-annex-a2: archived PDF is not the published one');
  const { data, issues: found } = buildHfep({
    csv: new TextDecoder().decode(csv),
    regionCode: short => regionsReg.regions.find(r => r.short === short)?.psgc,
    datasets: [d.id, 'senate-cr-2027-annex-a2'],
    sourceBuiltAt: manifest.built_at ?? null,
    sourceCommit: manifest.source_commit ?? null,
    underCitizenReview: manifest.under_citizen_review !== false,
    annexSha256: annex.sha256,
  });
  for (const i of found) issue(i);
  funding = data;
  meta.set(d.id, {
    sourceLine: `People’s Budget Coalition × BetterGov.PH. BetterGov Budget: FY2027 Senate committee report on HB 10858, projects (Health Facilities Enhancement Program rows)${manifest.built_at ? `, built ${manifest.built_at.slice(0, 10)}` : ''}. CC BY 4.0.`,
  });
  meta.set('senate-cr-2027-annex-a2', {
    sourceLine: 'Senate of the Philippines, Committee on Finance. Committee Report on House Bill No. 10858 (FY 2027 General Appropriations Bill), Annex A-2: DOH Health Facilities Enhancement Program (HFEP).',
  });
}

function provenance(id: string): Provenance {
  const p = resolve(RAW_DIR, 'provenance', `${id}.json`);
  if (!existsSync(p)) throw new Error(`No archived snapshot for ${id}. Run \`npm run data:ingest\` first.`);
  return readJson<Provenance>(p);
}

function px(id: string): PxFile {
  let p = pxCache.get(id);
  if (!p) {
    p = parsePx(decodePx(readFileSync(resolve(RAW_DIR, 'psa-openstat', `${id}.px`))));
    pxCache.set(id, p);
    const src = p.source.replace(/^source:\s*/i, '').trim() || 'Philippine Statistics Authority';
    meta.set(id, { units: p.units, notes: cleanNotes(p.notes), sourceLine: `${src}. ${datasetsById.get(id)!.title}. PSA OpenSTAT.` });
  }
  return p;
}

/** The variable whose name matches, or an error naming the table. */
function variable(p: PxFile, id: string, re: RegExp): string {
  const v = p.variables.find(x => re.test(x));
  if (!v) throw new Error(`${id}: no variable matching ${re} (has ${p.variables.join(', ')})`);
  return v;
}

// --------------------------------------------------------------- normalisers
const ESTIMATE_FLAG: Partial<Record<Indicator['estimateType'], Flag>> = {
  survey: 'survey',
  modelled: 'modelled',
  projection: 'projection',
  derived: 'derived',
};

function flagsFor(indicator: string, extra: Flag[] = []): Flag[] | undefined {
  const ind = indicators.get(indicator);
  if (!ind) throw new Error(`Unknown indicator ${indicator}`);
  const f = new Set<Flag>(extra);
  const e = ESTIMATE_FLAG[ind.estimateType];
  if (e) f.add(e);
  return f.size ? [...f] : undefined;
}

/** "2023", "2024 p", "2010 (baseline)", "2018-2019", "2010-2015", "2015-16". */
function period(label: string, dataset: string): { p: string; flags: Flag[] } {
  const l = label.trim();
  let m: RegExpExecArray | null;
  if (/^\d{4}$/.test(l)) return { p: l, flags: [] };
  if ((m = /^(\d{4})\s*p$/i.exec(l))) return { p: m[1]!, flags: ['preliminary'] };
  if ((m = /^(\d{4})\s*r$/i.exec(l))) return { p: m[1]!, flags: ['revised'] };
  if ((m = /^(\d{4})\s*\(baseline\)$/i.exec(l))) return { p: m[1]!, flags: [] };
  if (/^\d{4}-\d{4}$/.test(l)) return { p: l, flags: [] };
  if ((m = /^(\d{2})(\d{2})-(\d{2})$/.exec(l))) return { p: `${m[1]}${m[2]}-${m[1]}${m[3]}`, flags: [] };
  throw new Error(`${dataset}: unrecognised period ${JSON.stringify(label)}`);
}

const SEX: Record<string, string> = { 'both sexes': 'both', total: 'both', male: 'male', female: 'female' };
function sexId(label: string, dataset: string): string {
  const s = SEX[cleanLabel(label).toLowerCase()];
  if (!s) throw new Error(`${dataset}: unrecognised sex ${JSON.stringify(label)}`);
  return s;
}
const SEX_LABEL: Record<string, string> = { both: 'Both sexes', male: 'Male', female: 'Female' };

/** Age-group labels across PSA tables → stable ids: "total", "under-1", "1-4", "0-4", …, "85-plus", "not-stated". */
function ageId(label: string, dataset: string): string {
  const l = cleanLabel(label).toLowerCase().replace(/years?/g, '').replace(/\s+/g, ' ').trim();
  if (l === 'all ages' || l === 'total') return 'total';
  if (l === 'under 1') return 'under-1';
  if (l === 'under 5') return '0-4';
  if (l === 'not stated') return 'not-stated';
  if (/^85 (and|&) over$/.test(l)) return '85-plus';
  const m = /^(\d+)\s*-\s*(\d+)$/.exec(l);
  if (m) return `${m[1]}-${m[2]}`;
  throw new Error(`${dataset}: unrecognised age group ${JSON.stringify(label)}`);
}
function ageLabel(id: string): string {
  if (id === 'total') return 'All ages';
  if (id === 'under-1') return 'Under 1';
  if (id === 'not-stated') return 'Age not stated';
  if (id === '85-plus') return '85 and over';
  return id.replace('-', '–');
}

/**
 * A source cell → value and status. The table's own notes say what each
 * symbol means; two symbols the notes never define are handled explicitly
 * and reported.
 */
function cell(value: PxValue, dataset: string, ctx: string): { v: number | null; s: Status; r?: string } {
  if (typeof value === 'number') return value === 0 ? { v: 0, s: 'zero' } : { v: value, s: 'ok' };
  const sym = value.symbol;
  const meaning = symbolMeanings(px(dataset).notes)[sym];
  const known = (m: string): Status | null =>
    /nil|zero/i.test(m) ? 'zero' : /not applicable/i.test(m) ? 'not_applicable' : /not yet available/i.test(m) ? 'not_yet_available' : /not available/i.test(m) ? 'not_available' : null;
  if (meaning) {
    const s = known(meaning);
    if (!s) throw new Error(`${dataset}: symbol ${sym} means "${meaning}", which has no status mapping`);
    return s === 'zero' ? { v: 0, s, r: sym } : { v: null, s, r: sym };
  }
  if (sym === '-') return { v: 0, s: 'zero', r: sym };
  if (sym === '.' || sym === '....' || sym === '..' || sym === '...') {
    const s: Status = sym === '.' ? 'not_applicable' : 'not_available';
    issue({
      rule: 'undefined-symbol',
      severity: 'info',
      dataset,
      message: `The table uses the symbol "${sym}" without defining it (${ctx}). Treated as ${s.replace('_', ' ')}.`,
    });
    return { v: null, s, r: sym };
  }
  throw new Error(`${dataset}: unknown symbol ${JSON.stringify(sym)} at ${ctx}`);
}

/** Breakdown value ids are checked against, or added to, the indicator's breakdown. */
function useBreakdown(indicator: string, id: string, label: string, extra: { icd10?: string; parent?: string } = {}) {
  const ind = indicators.get(indicator)!;
  if (!ind.breakdown) throw new Error(`${indicator} has no breakdown, but a value for "${id}" was produced`);
  const existing = ind.breakdown.values.find(v => v.id === id);
  if (existing) {
    if (extra.icd10 && !existing.icd10) existing.icd10 = extra.icd10;
    return;
  }
  if (indicatorRegistry.find(i => i.id === indicator)?.breakdown?.values.length) {
    throw new Error(`${indicator}: breakdown value "${id}" (${label}) is not in the registry`);
  }
  ind.breakdown.values.push({ id, label, ...(extra.icd10 ? { icd10: extra.icd10 } : {}), ...(extra.parent ? { parent: extra.parent } : {}) });
}

function push(o: Observation, into: Observation[] = raw) {
  if (o.v !== null && !Number.isFinite(o.v)) throw new Error(`Non-finite value for ${o.i} ${o.g} ${o.p}`);
  if (o.f && !o.f.length) delete o.f;
  into.push(o);
}

function geoCode(m: GeoMatch): string | null {
  return m.kind === 'national' ? 'PH' : m.kind === 'region' ? m.psgc : null;
}

// ======================================================================= PSA
/** Generic region × year (× one more variable) table. */
function regionTable(
  id: string,
  opts: {
    geoVar?: RegExp;
    hierarchical?: boolean;
    map: (labels: Record<string, string>) => { i: string; b?: string; bLabel?: string; shadow?: boolean } | null;
  }
) {
  const p = px(id);
  const gv = variable(p, id, opts.geoVar ?? /^(region|regions|geolocation|geographic location)$/i);
  const yv = p.variables.find(v => /^year$/i.test(v));
  const geo = resolveGeoLabels(p.values[gv]!, { hierarchical: opts.hierarchical });
  for (const [l, m] of geo) if (m.kind === 'skip') skip(id, cleanLabel(l), m.reason);
  for (const { labels, value } of cells(p)) {
    const g = geoCode(geo.get(labels[gv]!)!);
    if (!g) continue;
    const target = opts.map(labels);
    if (!target) continue;
    const per = yv ? period(labels[yv]!, id) : { p: '', flags: [] as Flag[] };
    const c = cell(value, id, `${Object.values(labels).join(' / ')}`);
    if (target.b) useBreakdown(target.i, target.b, target.bLabel ?? target.b);
    push({ i: target.i, g, p: per.p, ...(target.b ? { b: target.b } : {}), v: c.v, s: c.s, d: id, f: flagsFor(target.i, per.flags), ...(c.r ? { r: c.r } : {}) }, target.shadow ? shadow : raw);
  }
}

/**
 * Some tables mark a region that did not report with "-", which their notes
 * define as nil or zero. Where the national total for that year is exactly
 * the sum of the regions with figures, the "-" regions are missing, not zero
 * (the barangay health station table drops from 17,018 stations in 2008 to
 * 9,813 in 2009 because eight regions have "-"). Those regions become not
 * available, and the national total, which leaves them out, is not published
 * as a national figure; both are reported in the data quality report.
 */
function unreportedRegions(dataset: string) {
  const rows = raw.filter(o => o.d === dataset);
  for (const p of [...new Set(rows.map(o => o.p))].sort()) {
    const year = rows.filter(o => o.p === p);
    const dashed = year.filter(o => o.g !== 'PH' && o.r === '-');
    if (!dashed.length) continue;
    const national = year.find(o => o.g === 'PH');
    const reported = year.filter(o => o.g !== 'PH' && o.v !== null).reduce((t, o) => t + o.v!, 0);
    if (!national || national.v !== reported) {
      throw new Error(`${dataset} ${p}: "-" regions with a national total (${national?.v}) that is not the sum of the reporting regions (${reported}); check whether "-" means zero here`);
    }
    for (const o of dashed) {
      o.v = null;
      o.s = 'not_available';
    }
    const names = dashed.map(o => regionsReg.regions.find(r => r.psgc === o.g)?.short ?? o.g).join(', ');
    issue({
      rule: 'unreported-region',
      severity: 'warning',
      dataset,
      indicator: national.i,
      period: p,
      message: `${names} ${dashed.length === 1 ? 'has' : 'have'} "-" for ${p}, which the table defines as nil or zero, but the published national total (${national.v}) is the sum of the other regions only. These regions are shown as not available, and the national total for ${p} is not shown because it leaves them out.`,
    });
    national.v = null;
    national.s = 'not_available';
  }
}

function psaVital() {
  const M: Record<string, [string, string?]> = {
    'Live Births': ['births_registered'],
    'Total Deaths': ['deaths_registered', 'both'],
    'Deaths under 1 year': ['infant_deaths_registered'],
    'Maternal Deaths': ['maternal_deaths_registered'],
    'Fetal Deaths': ['fetal_deaths_registered'],
  };
  const id = 'psa-vital-events';
  const p = px(id);
  for (const { labels, value } of cells(p)) {
    const t = M[labels['Births and Deaths']!];
    if (!t) throw new Error(`${id}: unknown row ${labels['Births and Deaths']}`);
    const per = period(labels['Year']!, id);
    const c = cell(value, id, labels['Year']!);
    push({ i: t[0], g: 'PH', p: per.p, ...(t[1] ? { b: t[1] } : {}), v: c.v, s: c.s, d: id, f: flagsFor(t[0], per.flags) });
  }
}

function psaNumberRate(id: string, numberInd: string, rateInd: string, extraB?: string) {
  regionTable(id, {
    map: l => {
      const k = Object.entries(l).find(([v]) => /number/i.test(v))![1];
      if (/^number$/i.test(k)) return { i: numberInd, ...(extraB ? { b: extraB } : {}) };
      if (/^rate$/i.test(k)) return { i: rateInd };
      throw new Error(`${id}: unknown measure ${k}`);
    },
  });
}

/** Leading-cause tables: "1. Ischaemic heart diseases" → id "ischaemic-heart-diseases". */
function causeOf(label: string): { id: string; label: string } {
  const l = label.replace(/^\d+\.\s*/, '').trim();
  const pretty = l.charAt(0).toUpperCase() + l.slice(1);
  return { id: slugify(l), label: pretty.replace(/\bCOVID-19 Virus\b/, 'COVID-19, virus') };
}

/** ICD-10 Mortality Tabulation List 1 rows: "....1-030 Malignant neoplasm of colon rectum and anus C18-C21". */
interface CauseRow {
  id: string;
  code: string | null;
  label: string;
  icd10?: string;
  parent?: string;
}
function parseCauses(labels: string[]): Map<string, CauseRow> {
  const out = new Map<string, CauseRow>();
  // Open rows by depth: a row's parent is the nearest row above it that is
  // less indented. Chapters sit at the shallowest depth of the coded rows
  // (0 in 2024, 2 in 2023), causes one level in, and a few causes have
  // sub-causes one level further (1-096a–d under 1-096 Transport accidents).
  const open: { depth: number; id: string }[] = [];
  const chapterDepth = Math.min(...labels.filter(l => /^\.*1-\d{3}/.test(l)).map(depth));
  for (const raw of labels) {
    const d = depth(raw);
    const l = cleanLabel(raw);
    if (/^total$/i.test(l)) {
      out.set(raw, { id: 'total', code: null, label: 'All causes' });
      continue;
    }
    // The ICD-10 part may list several ranges, separated by spaces in the
    // 2023 table ("Meningitis G00 G03") or by commas.
    const m = /^(1-\d{3}[a-z]?)\s+(.*?)(?:\s+([A-Z]\d{2}(?:\.\d)?(?:-[A-Z]?\d{2}(?:\.\d)?)?(?:(?:,\s*|\s+)[A-Z]\d{2}(?:\.\d)?(?:-[A-Z]?\d{2}(?:\.\d)?)?)*))?$/.exec(l);
    let row: CauseRow;
    if (m) row = { id: m[1]!, code: m[1]!, label: m[2]!.trim(), ...(m[3] ? { icd10: m[3].split(/,\s*|\s+/).join(', ') } : {}) };
    else {
      const u = /^(.*?)\s+(U\d{2}(?:\.\d)?(?:-U\d{2}(?:\.\d)?)?)$/.exec(l);
      row = u ? { id: slugify(u[1]!), code: null, label: u[1]!, icd10: u[2] } : { id: slugify(l), code: null, label: l };
    }
    // Every row at chapter depth opens a group, coded or not: "COVID-19
    // U07.1-U07.2" is the parent of "COVID-19 Virus identified", not of the
    // SARS row above it.
    const level = Math.max(d, chapterDepth);
    while (open.length && open.at(-1)!.depth >= level) open.pop();
    if (open.length) row.parent = open.at(-1)!.id;
    open.push({ depth: level, id: row.id });
    out.set(raw, row);
  }
  return out;
}

/** Deaths by cause × age × region (both sexes), kept for the derived rates. */
const deathsByCauseAge = new Map<string, Map<string, Map<string, number>>>(); // geo → cause → age → deaths
const causeLabels = new Map<string, CauseRow>();

function psaCauses(id: string, year: string) {
  const p = px(id);
  const gv = variable(p, id, /^geolocation$/i);
  const cv = variable(p, id, /^cause of death$/i);
  const av = variable(p, id, /^age group$/i);
  const sv = variable(p, id, /^sex$/i);
  const geo = resolveGeoLabels(p.values[gv]!, { hierarchical: true });
  for (const [l, m] of geo) if (m.kind === 'skip') skip(id, cleanLabel(l), m.reason);
  const causes = parseCauses(p.values[cv]!);
  for (const c of causes.values()) {
    const prev = causeLabels.get(c.id);
    causeLabels.set(c.id, { ...c, icd10: c.icd10 ?? prev?.icd10, parent: c.parent ?? prev?.parent });
  }
  for (const { labels, value } of cells(p)) {
    const g = geoCode(geo.get(labels[gv]!)!);
    if (!g) continue;
    const cause = causes.get(labels[cv]!)!;
    const age = ageId(labels[av]!, id);
    const sex = sexId(labels[sv]!, id);
    const c = cell(value, id, Object.values(labels).join(' / '));
    if (age === 'total' && sex === 'both') {
      useBreakdown('deaths_by_cause', cause.id, cause.label, { ...(cause.icd10 ? { icd10: cause.icd10 } : {}), ...(cause.parent ? { parent: cause.parent } : {}) });
      push({ i: 'deaths_by_cause', g, p: year, b: cause.id, v: c.v, s: c.s, d: id });
    }
    if (cause.id === 'total' && year === '2024') {
      const b = `${sex}_${age}`;
      useBreakdown('deaths_by_age_sex', b, `${SEX_LABEL[sex]}, ${ageLabel(age)}`);
      push({ i: 'deaths_by_age_sex', g, p: year, b, v: c.v, s: c.s, d: id });
    }
    if (year === '2024' && sex === 'both' && age !== 'total' && c.v !== null) {
      const byCause = deathsByCauseAge.get(g) ?? new Map();
      deathsByCauseAge.set(g, byCause);
      const byAge = byCause.get(cause.id) ?? new Map();
      byCause.set(cause.id, byAge);
      byAge.set(age, c.v);
    }
  }
}

function psaDeathsAgeSex2023() {
  const id = 'psa-deaths-age-sex-2023';
  regionTable(id, {
    map: l => {
      const sex = sexId(l['Gender']!, id);
      const age = ageId(l['Age Group']!, id);
      return { i: 'deaths_by_age_sex', b: `${sex}_${age}`, bLabel: `${SEX_LABEL[sex]}, ${ageLabel(age)}` };
    },
  });
  for (const o of raw) if (o.d === id) o.p = '2023';
}

/** Census: published population, plus the four NIR components to rebuild pre-2024 Regions VI and VII. */
const population = new Map<string, Map<string, number>>(); // geo → year → persons
const nirParts = new Map<string, Map<string, number>>(); // component → year → persons

function psaCensus() {
  const id = 'psa-census-population';
  const p = px(id);
  const gv = variable(p, id, /^geographic location$/i);
  const geo = resolveGeoLabels(p.values[gv]!, { hierarchical: true });
  const parts: Record<string, string> = { 'Negros Occidental': 'negros-occidental', 'City of Bacolod': 'bacolod', 'Negros Oriental': 'negros-oriental', Siquijor: 'siquijor' };
  for (const { labels, value } of cells(p)) {
    const param = labels['Parameter']!;
    const m = /^Total Population \((\d{2}) (\w+) (\d{4})\)$/.exec(param);
    if (!m) {
      skip(id, param, 'Growth rates: HealthWatch computes change from the published counts instead.');
      continue;
    }
    const year = m[3]!;
    const raw = labels[gv]!;
    const part = parts[cleanLabel(raw)];
    if (part && depth(raw) === 4 && typeof value === 'number') {
      const pm = nirParts.get(part) ?? new Map();
      nirParts.set(part, pm);
      pm.set(year, value);
    }
    const g = geoCode(geo.get(raw)!);
    if (!g) continue;
    const c = cell(value, id, `${raw} / ${param}`);
    const boundary: Flag[] = ['0600000000', '0700000000', '1800000000'].includes(g) && year !== '2024' ? ['boundary_change'] : [];
    push({ i: 'population', g, p: year, v: c.v, s: c.s, d: id, f: flagsFor('population', boundary) });
    if (c.v !== null) {
      const pm = population.get(g) ?? new Map();
      population.set(g, pm);
      pm.set(year, c.v);
    }
  }
  for (const k of Object.values(parts)) if (!nirParts.has(k)) throw new Error(`${id}: NIR component ${k} not found`);
}

/** Pre-2024 boundaries: Region VI with Negros Occidental and Bacolod; Region VII with Negros Oriental and Siquijor. */
function populationOldBoundaries(g: string, year: string): number | null {
  const base = population.get(g)?.get(year);
  if (base === undefined) return null;
  const add = (...k: string[]) => k.reduce((s, x) => s + (nirParts.get(x)!.get(year) ?? NaN), 0);
  if (g === '0600000000') return base + add('negros-occidental', 'bacolod');
  if (g === '0700000000') return base + add('negros-oriental', 'siquijor');
  return base;
}

const householdPop = new Map<string, Map<string, number>>(); // geo → age → persons (both sexes)

function psaHouseholdPopulation() {
  const id = 'psa-household-population-age-sex-2024';
  const p = px(id);
  const gv = variable(p, id, /^geographic location$/i);
  const geo = resolveGeoLabels(p.values[gv]!, { hierarchical: true });
  for (const { labels, value } of cells(p)) {
    const g = geoCode(geo.get(labels[gv]!)!);
    if (!g) continue;
    const age = ageId(labels['Age Group']!, id);
    const sex = sexId(labels['Sex']!, id);
    const c = cell(value, id, Object.values(labels).join(' / '));
    const b = `${sex}_${age}`;
    useBreakdown('household_population_age_sex', b, `${SEX_LABEL[sex]}, ${ageLabel(age)}`);
    push({ i: 'household_population_age_sex', g, p: '2024', b, v: c.v, s: c.s, d: id, f: flagsFor('household_population_age_sex') });
    if (sex === 'both' && age !== 'total' && c.v !== null) {
      const m = householdPop.get(g) ?? new Map();
      householdPop.set(g, m);
      m.set(age, c.v);
    }
  }
}

function psaTables() {
  psaVital();
  psaNumberRate('psa-births-region', 'births_registered', 'crude_birth_rate');
  psaNumberRate('psa-deaths-region', 'deaths_registered', 'crude_death_rate', 'both');
  regionTable('psa-deaths-region-2024', { hierarchical: true, map: l => ({ i: 'deaths_registered', b: sexId(l['Sex']!, 'psa-deaths-region-2024') }) });
  regionTable('psa-deaths-maternal-infant-2024', {
    hierarchical: true,
    map: l => {
      if (l['Place'] !== 'Place of Usual Residence') return null;
      const t = l['Type of Death'];
      if (t === 'Maternal Deaths') return { i: 'maternal_deaths_registered' };
      if (t === 'Infant Deaths') return { i: 'infant_deaths_registered' };
      if (t === 'Total Deaths') return { i: 'deaths_registered', b: 'both', shadow: true };
      throw new Error(`psa-deaths-maternal-infant-2024: unknown type ${t}`);
    },
  });
  for (const o of [...raw, ...shadow]) if (o.d === 'psa-deaths-region-2024' || o.d === 'psa-deaths-maternal-infant-2024') o.p = '2024';
  regionTable('psa-infant-deaths-region', { map: () => ({ i: 'infant_deaths_registered' }) });
  regionTable('psa-life-expectancy-projected', { map: l => ({ i: 'life_expectancy_projected', b: sexId(l['Gender']!, 'psa-life-expectancy-projected') }) });
  psaCauses('psa-deaths-cause-region-2023', '2023');
  psaCauses('psa-deaths-cause-region-2024', '2024');
  psaDeathsAgeSex2023();

  // Leading causes (national tables).
  {
    const id = 'psa-leading-causes-death';
    for (const { labels, value } of cells(px(id))) {
      const cause = causeOf(labels['Diseases']!);
      const k = labels['Rate']!;
      const per = period(labels['Year']!, id);
      const c = cell(value, id, Object.values(labels).join(' / '));
      if (k === 'Rate') {
        useBreakdown('leading_causes_death_rate', cause.id, cause.label);
        push({ i: 'leading_causes_death_rate', g: 'PH', p: per.p, b: cause.id, v: c.v, s: c.s, d: id, ...(c.r ? { r: c.r } : {}) });
      } else {
        const sex = sexId(k, id);
        const b = `${cause.id}_${sex}`;
        useBreakdown('leading_causes_deaths', b, `${cause.label}, ${SEX_LABEL[sex]!.toLowerCase()}`);
        push({ i: 'leading_causes_deaths', g: 'PH', p: per.p, b, v: c.v, s: c.s, d: id, ...(c.r ? { r: c.r } : {}) });
      }
    }
  }
  {
    const id = 'psa-leading-causes-infant-death';
    for (const { labels, value } of cells(px(id))) {
      const cause = causeOf(labels['Causes of Infant Deaths']!);
      const k = labels['Number and Rate']!;
      const i = k === 'Rate' ? 'leading_causes_infant_death' : 'leading_causes_infant_deaths';
      const c = cell(value, id, Object.values(labels).join(' / '));
      useBreakdown(i, cause.id, cause.label);
      push({ i, g: 'PH', p: period(labels['Year']!, id).p, b: cause.id, v: c.v, s: c.s, d: id, ...(c.r ? { r: c.r } : {}) });
    }
  }
  {
    const id = 'psa-leading-causes-morbidity';
    for (const { labels, value } of cells(px(id))) {
      const cause = causeOf(labels['Cause of Morbidity']!);
      const k = labels['Cases & Rate']!;
      const i = k === 'Rate' ? 'morbidity_leading_causes_rate' : 'morbidity_leading_causes_cases';
      const c = cell(value, id, Object.values(labels).join(' / '));
      useBreakdown(i, cause.id, cause.label);
      push({ i, g: 'PH', p: period(labels['Year']!, id).p, b: cause.id, v: c.v, s: c.s, d: id, ...(c.r ? { r: c.r } : {}) });
    }
  }
  {
    const id = 'psa-notifiable-diseases';
    for (const { labels, value } of cells(px(id))) {
      const name = labels['Notifiable Diseases']!.trim();
      const b = slugify(name);
      const label = name.replace('Diptheria', 'Diphtheria').replace(/&/g, 'and');
      const c = cell(value, id, Object.values(labels).join(' / '));
      useBreakdown('notifiable_disease_cases', b, label);
      push({ i: 'notifiable_disease_cases', g: 'PH', p: period(labels['Year']!, id).p, b, v: c.v, s: c.s, d: id, ...(c.r ? { r: c.r } : {}) });
    }
  }

  // Capacity.
  const OWN: Record<string, string> = { Total: 'total', Government: 'government', Private: 'private' };
  regionTable('psa-bed-capacity', { map: l => ({ i: 'hospital_beds', b: OWN[l['Hospitals']!]! }) });
  regionTable('psa-hospitals', { map: l => ({ i: 'hospitals', b: OWN[l['Hospitals']!]! }) });
  regionTable('psa-barangay-health-stations', { map: () => ({ i: 'barangay_health_stations' }) });
  unreportedRegions('psa-barangay-health-stations');
  regionTable('psa-gov-health-workers', { map: l => ({ i: 'gov_health_workers', b: l['Professionals']!.toLowerCase() }) });

  // Financing.
  {
    const id = 'psa-health-expenditure';
    for (const { labels, value } of cells(px(id))) {
      const k = labels['Indicator']!;
      const t = /^Total Health Expenditure \(in billion/.test(k)
        ? { i: 'total_health_expenditure' }
        : /^Current Health Expenditure \(in billion/.test(k)
          ? { i: 'current_health_expenditure' }
          : /^Total Health Expenditure as % of GDP/.test(k)
            ? { i: 'health_expenditure_share_gdp', b: 'total' }
            : /^Current Health Expenditure as % of GDP/.test(k)
              ? { i: 'health_expenditure_share_gdp', b: 'current' }
              : null;
      if (!t) {
        skip(id, k, 'Gross domestic product: not a health figure (used by the PSA as the denominator of the shares).');
        continue;
      }
      const c = cell(value, id, Object.values(labels).join(' / '));
      push({ ...t, g: 'PH', p: period(labels['Year']!, id).p, v: c.v, s: c.s, d: id, f: flagsFor(t.i) });
    }
  }
  {
    const id = 'psa-health-expenditure-per-capita';
    for (const { labels, value } of cells(px(id))) {
      if (!/^Amount/.test(labels['Amount and Growth Rate']!)) {
        skip(id, 'Growth Rate', 'Growth rates: HealthWatch computes change from the published amounts instead.');
        continue;
      }
      const y = labels['Year']!;
      if (!/^\d{4}$/.test(y)) continue;
      const c = cell(value, id, Object.values(labels).join(' / '));
      push({ i: 'health_expenditure_per_capita', g: 'PH', p: y, v: c.v, s: c.s, d: id });
    }
  }
  {
    const id = 'psa-malnutrition-under5';
    for (const { labels, value } of cells(px(id))) {
      const b = labels['Form of Malnutrition Using WHO-CGS']!.toLowerCase();
      const c = cell(value, id, Object.values(labels).join(' / '));
      push({ i: 'malnutrition_under5', g: 'PH', p: period(labels['Year']!, id).p, b, v: c.v, s: c.s, d: id, f: flagsFor('malnutrition_under5') });
      useBreakdown('malnutrition_under5', b, b);
    }
  }

  psaCensus();
  psaHouseholdPopulation();
}

// ================================================================ SDG Goal 3
const SDG_TABLES: Record<string, { i: string; extra?: (labels: Record<string, string>) => { b: string; label: string } }> = {
  'sdg-3-1-1': { i: 'maternal_mortality_ratio' },
  'sdg-3-1-2': { i: 'skilled_birth_attendance' },
  'sdg-3-1-s1': { i: 'facility_births' },
  'sdg-3-2-1': { i: 'under5_mortality_rate' },
  'sdg-3-2-2': { i: 'neonatal_mortality_rate' },
  'sdg-3-2-s1': { i: 'infant_mortality_rate' },
  'sdg-3-3-1': { i: 'hiv_new_infections' },
  'sdg-3-3-2': { i: 'tb_incidence' },
  'sdg-3-3-3': { i: 'malaria_incidence' },
  'sdg-3-4-1': {
    i: 'ncd_mortality_30_70',
    extra: l => {
      const k = l['Indicator']!;
      const cause = /3\.4\.1\.1/.test(k)
        ? ['cardiovascular-disease', 'Cardiovascular disease']
        : /3\.4\.1\.2/.test(k)
          ? ['cancer', 'Cancer']
          : /3\.4\.1\.3/.test(k)
            ? ['diabetes', 'Diabetes']
            : /3\.4\.1\.4/.test(k)
              ? ['chronic-respiratory-disease', 'Chronic respiratory disease']
              : /^3\.4\.1 /.test(cleanLabel(k))
                ? ['all', 'All four causes']
                : null;
      if (!cause) throw new Error(`sdg-3-4-1: unknown sub-indicator ${k}`);
      const sex = sexId(l['Sex']!, 'sdg-3-4-1');
      return { b: `${cause[0]}-${sex}`, label: `${cause[1]}, ${SEX_LABEL[sex]!.toLowerCase()}` };
    },
  },
  'sdg-3-6-1': { i: 'road_traffic_death_rate', extra: l => ({ b: sexId(l['Sex']!, 'sdg-3-6-1'), label: '' }) },
  'sdg-3-7-1': { i: 'family_planning_demand_satisfied' },
  'sdg-3-7-2': { i: 'adolescent_birth_rate' },
  'sdg-3-8-2': { i: 'out_of_pocket_share' },
  'sdg-3-9-3': { i: 'poisoning_death_rate', extra: l => ({ b: sexId(l['Sex']!, 'sdg-3-9-3'), label: '' }) },
  'sdg-3-a-1': { i: 'tobacco_use_15plus', extra: l => ({ b: sexId(l['Sex']!, 'sdg-3-a-1'), label: '' }) },
  'sdg-3-a-s1': {
    i: 'tobacco_use_by_age',
    extra: l => {
      const k = l['Sub-Indicator']!;
      if (/10-19/.test(k)) return { b: 'adolescents', label: '' };
      if (/20 years old and over/.test(k)) return { b: 'adults', label: '' };
      throw new Error(`sdg-3-a-s1: unknown sub-indicator ${k}`);
    },
  },
  'sdg-3-b-1-1': { i: 'dtp3_coverage' },
  'sdg-3-b-1-2': { i: 'mcv2_coverage' },
  'sdg-3-b-1-3': { i: 'pcv3_coverage' },
  'sdg-3-b-s1': { i: 'fully_immunized_children' },
  'sdg-3-c-1': {
    i: 'gov_health_worker_density',
    extra: l => {
      const k = l['Sub-indicators']!;
      const b = /doctors/.test(k) ? 'doctors' : /nurs/.test(k) ? 'nurses' : /midwi/.test(k) ? 'midwives' : /dentist/.test(k) ? 'dentists' : null;
      if (!b) throw new Error(`sdg-3-c-1: unknown sub-indicator ${k}`);
      return { b, label: '' };
    },
  },
};

/** Population-group indicators generated from SDG survey tables: "<indicator>_by_group". */
function groupIndicator(parent: string): string {
  const id = `${parent}_by_group`;
  if (!indicators.has(id)) {
    const p = indicators.get(parent)!;
    const ind: Indicator = {
      ...p,
      id,
      label: `${p.label}, by population group`,
      short: `${p.short} by group`,
      mappable: false,
      parent,
      breakdown: { dimension: 'population group', values: [] },
    };
    delete ind.coverage;
    indicatorList.splice(indicatorList.findIndex(i => i.id === parent) + 1, 0, ind);
    indicators.set(id, ind);
  }
  return id;
}

function sdgTables() {
  for (const [id, cfg] of Object.entries(SDG_TABLES)) {
    const p = px(id);
    const gv = variable(p, id, /^geo(location|graphic)/i);
    const { geo, groups } = splitGeoAndGroups(p.values[gv]!);
    for (const [l, m] of geo) if (m.kind === 'skip') skip(id, cleanLabel(l), m.reason);
    for (const { labels, value } of cells(p)) {
      const gl = labels[gv]!;
      const per = period(labels['Year']!, id);
      const ctx = Object.values(labels).join(' / ');
      const extra = cfg.extra?.(labels);
      const grp = groups.get(gl);
      if (grp) {
        if (extra) throw new Error(`${id}: population groups and a second breakdown in one table are not supported`);
        const gi = groupIndicator(cfg.i);
        useBreakdown(gi, grp.id, grp.label);
        const c = cell(value, id, ctx);
        push({ i: gi, g: 'PH', p: per.p, b: grp.id, v: c.v, s: c.s, d: id, f: flagsFor(gi, per.flags), ...(c.r ? { r: c.r } : {}) });
        continue;
      }
      const m = geo.get(gl);
      if (!m) {
        // A group header row: carries no data of its own.
        if (typeof value === 'number') throw new Error(`${id}: header row ${gl} has a value`);
        continue;
      }
      const g = geoCode(m);
      if (!g) continue;
      const c = cell(value, id, ctx);
      if (extra) useBreakdown(cfg.i, extra.b, extra.label || extra.b);
      push({ i: cfg.i, g, p: per.p, ...(extra ? { b: extra.b } : {}), v: c.v, s: c.s, d: id, f: flagsFor(cfg.i, per.flags), ...(c.r ? { r: c.r } : {}) });
    }
  }
}

// ======================================================== World Bank and WHO
function round6(v: number): number {
  return Math.round(v * 1e6) / 1e6;
}

function indicatorForDataset(id: string): Indicator {
  const ind = indicatorList.find(i => i.datasets.includes(id) && !i.parent);
  if (!ind) throw new Error(`No indicator lists dataset ${id}`);
  return ind;
}

function worldBank() {
  for (const d of datasetList.filter(x => x.kind === 'worldbank')) {
    const prov = provenance(d.id);
    const json = readJson<[{ lastupdated?: string }, { countryiso3code: string; date: string; value: number | null }[]]>(resolve(RAW_DIR, prov.file));
    const ind = indicatorForDataset(d.id);
    meta.set(d.id, { sourceLine: `World Bank, World Development Indicators: ${d.title} (${d.indicator}). Original source: ${d.originSystem ?? 'see World Bank metadata'}.` });
    let nulls = 0;
    for (const r of json[1]) {
      if (r.value === null) {
        nulls++;
        continue;
      }
      const g = r.countryiso3code === 'PHL' ? 'PH' : r.countryiso3code;
      if (g !== 'PH' && !COMPARATORS[g]) throw new Error(`${d.id}: unexpected country ${g}`);
      push({ i: ind.id, g, p: r.date, v: r.value === 0 ? 0 : round6(r.value), s: r.value === 0 ? 'zero' : 'ok', d: d.id, f: flagsFor(ind.id) });
    }
    if (nulls) skip(d.id, `${nulls} empty country-years`, 'The World Bank API lists every country-year; years without a value are not published as rows.');
  }
}

function who() {
  const SEXES: Record<string, string> = { SEX_BTSX: 'both', SEX_FMLE: 'female', SEX_MLE: 'male' };
  for (const d of datasetList.filter(x => x.kind === 'who-gho')) {
    const prov = provenance(d.id);
    const json = readJson<{ value: { Dim1: string | null; Dim2: string | null; TimeDim: number; NumericValue: number | null; Low: number | null; High: number | null }[] }>(resolve(RAW_DIR, prov.file));
    const ind = indicatorForDataset(d.id);
    meta.set(d.id, { sourceLine: `World Health Organization, Global Health Observatory: ${d.title} (${d.indicator}).` });
    for (const r of json.value) {
      if (r.Dim2 && r.Dim2 !== 'AGEGROUP_YEARS18-PLUS') throw new Error(`${d.id}: unexpected second dimension ${r.Dim2}`);
      if (r.NumericValue === null) continue;
      let b: string | undefined;
      if (r.Dim1) {
        b = SEXES[r.Dim1];
        if (!b) throw new Error(`${d.id}: unexpected dimension ${r.Dim1}`);
        if (!ind.breakdown) throw new Error(`${d.id}: rows by sex, but ${ind.id} has no breakdown`);
      } else if (ind.breakdown) throw new Error(`${d.id}: ${ind.id} has a breakdown but the rows have none`);
      const v = r.NumericValue;
      push({
        i: ind.id,
        g: 'PH',
        p: String(r.TimeDim),
        ...(b ? { b } : {}),
        v,
        s: v === 0 ? 'zero' : 'ok',
        d: d.id,
        ...(r.Low !== null && r.High !== null ? { lo: r.Low, hi: r.High } : {}),
        f: flagsFor(ind.id),
      });
    }
  }
}

// ================================================================= OpenDengue
function parseCsvLine(line: string): string[] {
  const out: string[] = [];
  let cur = '';
  let q = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i]!;
    if (q) {
      if (ch === '"' && line[i + 1] === '"') {
        cur += '"';
        i++;
      } else if (ch === '"') q = false;
      else cur += ch;
    } else if (ch === '"') q = true;
    else if (ch === ',') {
      out.push(cur);
      cur = '';
    } else cur += ch;
  }
  out.push(cur);
  return out;
}

function openDengue() {
  const d = datasetsById.get('opendengue-national')!;
  const prov = provenance(d.id);
  const zip = unzipSync(readFileSync(resolve(RAW_DIR, prov.file)), { filter: f => f.name === d.member });
  const text = new TextDecoder().decode(zip[d.member!]!);
  const lines = text.split(/\r?\n/).filter(Boolean);
  const head = parseCsvLine(lines[0]!);
  const col = (n: string) => {
    const i = head.indexOf(n);
    if (i < 0) throw new Error(`opendengue: column ${n} missing`);
    return i;
  };
  const [iso, start, year, total, res, def, uuid] = ['ISO_A0', 'calendar_start_date', 'Year', 'dengue_total', 'T_res', 'case_definition_standardised', 'UUID'].map(col) as number[];
  meta.set(d.id, {
    sourceLine:
      'OpenDengue: a global database of publicly available dengue case data (London School of Hygiene & Tropical Medicine), version 1.3.1, national extract. Compiled from Department of Health reports, WHO WPRO, Project Tycho and the literature.',
  });
  const seen = new Set<string>();
  let months = 0;
  for (const l of lines.slice(1)) {
    const c = parseCsvLine(l);
    if (c[iso!] !== 'PHL') continue;
    const n = c[total!] === 'NA' ? null : Number(c[total!]);
    const kind = c[res!];
    if (c[def!] !== 'Total') throw new Error(`opendengue: unexpected case definition ${c[def!]}`);
    let i: string, p: string;
    if (kind === 'Year') {
      i = 'dengue_cases_annual';
      p = c[year!]!;
    } else if (kind === 'Week') {
      i = 'dengue_cases_weekly';
      p = c[start!]!;
    } else if (kind === 'Month') {
      months++;
      continue;
    } else throw new Error(`opendengue: unexpected resolution ${kind}`);
    const key = `${i}|${p}`;
    if (seen.has(key)) {
      issue({ rule: 'duplicate-row', severity: 'warning', dataset: d.id, indicator: i, period: p, message: `More than one row for ${p}; the first (${c[uuid!]}) is kept.` });
      continue;
    }
    seen.add(key);
    push({ i, g: 'PH', p, v: n, s: n === null ? 'not_available' : n === 0 ? 'zero' : 'ok', d: d.id });
  }
  if (months) skip(d.id, `${months} monthly rows`, 'A monthly series for a single year; the annual and weekly series are published instead.');
}

// ===================================================================== derive
const WHO_STD = WHO_STANDARD_POPULATION;

const r2 = (v: number) => Math.round(v * 100) / 100;

function derive() {
  // Cause-specific death rates, 2024, per 100,000 (census 2024 total population).
  const deaths2024 = raw.filter(o => o.i === 'deaths_by_cause' && o.p === '2024');
  for (const o of deaths2024) {
    const pop = population.get(o.g)?.get('2024');
    if (!pop || o.v === null) continue;
    const v = (o.v / pop) * 1e5;
    const flags: Flag[] = o.v > 0 && o.v < 20 ? ['small_numbers'] : [];
    useBreakdown('cause_death_rate', o.b!, causeLabels.get(o.b!)!.label);
    push({ i: 'cause_death_rate', g: o.g, p: '2024', b: o.b, v, s: o.v === 0 ? 'zero' : 'ok', d: 'psa-deaths-cause-region-2024', f: flagsFor('cause_death_rate', flags) });
  }

  // Age-standardized death rates, 2024 (WHO World Standard Population, normalised).
  const regionsWithAges = REGION_CODES.filter(g => householdPop.has(g) && deathsByCauseAge.has(g));
  // National numerator: the sum of the 18 regions, so it matches the
  // household-population denominator (decedents resident abroad excluded).
  const national = new Map<string, Map<string, number>>();
  for (const g of regionsWithAges)
    for (const [cause, ages] of deathsByCauseAge.get(g)!) {
      const m = national.get(cause) ?? new Map<string, number>();
      national.set(cause, m);
      for (const [a, n] of ages) m.set(a, (m.get(a) ?? 0) + n);
    }
  deathsByCauseAge.set('PH-sum', national);
  const notStated: { g: string; share: number; n: number }[] = [];
  for (const g of ['PH', ...regionsWithAges]) {
    const pop = householdPop.get(g);
    const byCause = deathsByCauseAge.get(g === 'PH' ? 'PH-sum' : g);
    if (!pop || !byCause) throw new Error(`ASDR: missing ${!pop ? 'population' : 'deaths'} for ${g}`);
    for (const [cause, ages] of byCause) {
      const d = (a: string) => (a === '0-4' ? (ages.get('under-1') ?? 0) + (ages.get('1-4') ?? 0) : (ages.get(a) ?? 0));
      const std = directStandardise(
        WHO_STD.map(([a, w]) => {
          const n = pop.get(a);
          if (!n) throw new Error(`ASDR: no household population for ${g} ${a}`);
          return { deaths: d(a), population: n, weight: w };
        })
      );
      const events = std.events;
      if (cause === 'total') {
        const ns = ages.get('not-stated') ?? 0;
        notStated.push({ g, share: ns / (events + ns), n: ns });
      }
      const flags: Flag[] = events > 0 && events < 20 ? ['small_numbers'] : [];
      useBreakdown('age_standardized_death_rate', cause, causeLabels.get(cause)!.label);
      push({
        i: 'age_standardized_death_rate',
        g,
        p: '2024',
        b: cause,
        v: std.rate,
        s: events === 0 ? 'zero' : 'ok',
        d: 'psa-deaths-cause-region-2024',
        ...(events > 0 ? { lo: std.lower, hi: std.upper } : {}),
        f: flagsFor('age_standardized_death_rate', flags),
      });
    }
  }
  for (const n of notStated)
    if (n.share > 0.005)
      issue({
        rule: 'age-not-stated',
        severity: n.share > 0.02 ? 'warning' : 'info',
        dataset: 'psa-deaths-cause-region-2024',
        indicator: 'age_standardized_death_rate',
        geo: n.g,
        period: '2024',
        message: `${(n.share * 100).toFixed(1)}% of registered deaths (${n.n.toLocaleString('en')}) have no age stated and are left out of the age-standardized rates.`,
      });

  // Hospital beds per 10,000 population in census years (2020, 2024). The
  // bed table keeps the 17-region structure in 2024, so Regions VI and VII are
  // divided by their pre-2024 populations (with the Negros Island provinces).
  for (const o of raw.filter(x => x.i === 'hospital_beds' && (x.p === '2020' || x.p === '2024'))) {
    if (o.v === null) continue;
    const pop = o.g === 'PH' ? population.get('PH')?.get(o.p) : populationOldBoundaries(o.g, o.p);
    if (!pop) throw new Error(`beds_per_10k: no population for ${o.g} ${o.p}`);
    const v = r2((o.v / pop) * 1e4);
    push({ i: 'beds_per_10k', g: o.g, p: o.p, b: o.b, v, s: v === 0 ? 'zero' : 'ok', d: 'psa-bed-capacity', f: flagsFor('beds_per_10k') });
  }
}

// =============================================================== reconcile
interface Reconciliation {
  indicator: string;
  geo: string;
  period: string;
  breakdown?: string;
  published: { dataset: string; value: number | null };
  other: { dataset: string; value: number | null };
  agree: boolean;
}
const reconciliations: Reconciliation[] = [];

function key(o: Observation) {
  return `${o.i}|${o.g}|${o.p}|${o.b ?? ''}`;
}

function dedupe(all: Observation[]): Observation[] {
  const best = new Map<string, Observation>();
  const order = (o: Observation) => {
    const k = indicators.get(o.i)!.datasets.indexOf(o.d);
    return k < 0 ? 99 : k;
  };
  const compare = (kept: Observation, other: Observation) => {
    if (kept.v === null || other.v === null) return;
    const agree = Math.abs(kept.v - other.v) <= Math.max(0.5, Math.abs(kept.v) * 1e-4);
    reconciliations.push({
      indicator: kept.i,
      geo: kept.g,
      period: kept.p,
      ...(kept.b ? { breakdown: kept.b } : {}),
      published: { dataset: kept.d, value: kept.v },
      other: { dataset: other.d, value: other.v },
      agree,
    });
  };
  for (const o of all) {
    const k = key(o);
    const prev = best.get(k);
    if (!prev) {
      best.set(k, o);
      continue;
    }
    if (prev.d === o.d) throw new Error(`Duplicate observation in one table: ${k} (${o.d})`);
    const [kept, other] = order(o) < order(prev) ? [o, prev] : [prev, o];
    best.set(k, kept);
    compare(kept, other);
  }
  for (const s of shadow) {
    const kept = best.get(key(s));
    if (kept) compare(kept, s);
  }
  for (const r of reconciliations.filter(x => !x.agree))
    issue({
      rule: 'cross-table-disagreement',
      severity: 'warning',
      indicator: r.indicator,
      geo: r.geo,
      period: r.period,
      dataset: r.published.dataset,
      message: `${r.published.dataset} reports ${r.published.value}; ${r.other.dataset} reports ${r.other.value}. The first is published (it is listed first for this indicator).`,
    });
  return [...best.values()];
}

/** Drop status-only rows in periods where a table has no values at all (e.g. future years in SDG tables). */
function pruneEmptyPeriods(all: Observation[]): Observation[] {
  const filled = new Set(all.filter(o => o.v !== null).map(o => `${o.d}|${o.i}|${o.p}`));
  const dropped = new Map<string, number>();
  const out = all.filter(o => {
    if (o.v !== null || filled.has(`${o.d}|${o.i}|${o.p}`)) return true;
    dropped.set(o.d, (dropped.get(o.d) ?? 0) + 1);
    return false;
  });
  for (const [d, n] of dropped) skip(d, `${n} empty cells`, 'Periods in which the table has no value for any area (for example future years in SDG tables) are not published.');
  return out;
}

// ================================================================== validate
function validate(all: Observation[]) {
  const errors: string[] = [];
  for (const o of all) {
    const ind = indicators.get(o.i);
    const where = `${o.i} ${o.g} ${o.p} ${o.b ?? ''} (${o.d})`;
    if (!ind) {
      errors.push(`unknown indicator: ${where}`);
      continue;
    }
    if (!ind.datasets.includes(o.d)) errors.push(`dataset not listed for indicator: ${where}`);
    if (o.g !== 'PH' && !REGION_SET.has(o.g) && !(ind.international && COMPARATORS[o.g])) errors.push(`unknown geography: ${where}`);
    if (ind.breakdown) {
      if (!o.b) errors.push(`missing breakdown: ${where}`);
      else if (!ind.breakdown.values.some(v => v.id === o.b)) errors.push(`unknown breakdown value: ${where}`);
    } else if (o.b) errors.push(`unexpected breakdown: ${where}`);
    if ((o.v === null) !== ['not_applicable', 'not_available', 'not_yet_available', 'suppressed'].includes(o.s)) errors.push(`status/value mismatch: ${where} ${o.s} ${o.v}`);
    if ((o.s === 'zero') !== (o.v === 0)) errors.push(`zero status mismatch: ${where}`);
    if (o.v !== null && o.v < 0) errors.push(`negative value: ${where}`);
    if (o.v !== null && ind.measure === 'percent' && o.v > 100) issue({ rule: 'range', severity: 'warning', indicator: o.i, geo: o.g, period: o.p, dataset: o.d, message: `Percentage above 100 (${o.v}).` });
    if (!/^\d{4}(-\d{4}|-\d{2}-\d{2})?$/.test(o.p)) errors.push(`bad period: ${where}`);
    if (o.lo !== undefined && o.hi !== undefined && o.v !== null && (o.lo > o.v || o.hi < o.v)) errors.push(`interval does not contain value: ${where}`);
  }
  if (errors.length) {
    const kinds = new Map<string, number>();
    for (const e of errors) kinds.set(e.replace(/:.*?\(/, ': (').slice(0, 90), (kinds.get(e.replace(/:.*?\(/, ': (').slice(0, 90)) ?? 0) + 1);
    console.error([...kinds].slice(0, 30).map(([k, n]) => `${n} × ${k}`).join('\n'));
    console.error(errors.slice(0, 10).join('\n'));
    throw new Error(`${errors.length} validation error(s)`);
  }
}

// ======================================================= known source issues
function knownIssues() {
  const add = (dataset: string, message: string, severity: QualityIssue['severity'] = 'warning', indicator?: string) =>
    issue({ rule: 'source-labelling', severity, dataset, ...(indicator ? { indicator } : {}), message });
  add('sdg-3-4-1', 'The table’s unit is “percentage”, but the values match deaths per 1,000 population aged 30–70. Published as is, with a caveat; not comparable with the WHO probability measure.', 'warning', 'ncd_mortality_30_70');
  add('sdg-3-6-1', 'The table’s unit is “percentage”; the definition and values are per 100,000 population. Published with the corrected unit.', 'info', 'road_traffic_death_rate');
  add('sdg-3-7-2', 'The definition describes a percentage of women who have begun childbearing; the unit and values are births per 1,000 women aged 15–19. Published as a rate per 1,000.', 'info', 'adolescent_birth_rate');
  issue({
    rule: 'excluded-table',
    severity: 'info',
    dataset: 'sdg-3-5-2',
    message: 'SDG 3.5.2 (alcohol consumption) is not published: the PSA table reports the prevalence of binge drinking (%) under an indicator defined in litres of pure alcohol per capita, so the figures cannot be labelled correctly.',
  });
  add('psa-bed-capacity', 'The 2024 figures keep the 17-region structure: Negros Island Region provinces are counted in Regions VI and VII.', 'info', 'hospital_beds');
  add('psa-hospitals', 'The 2024 figures keep the 17-region structure: Negros Island Region provinces are counted in Regions VI and VII.', 'info', 'hospitals');
  add('psa-census-population', 'The census table reports 2010–2020 counts for Regions VI and VII and the Negros Island Region on 2024 boundaries; health tables up to 2023 use the earlier boundaries. These counts are flagged “boundary change”.', 'info', 'population');
  add('opendengue-national', 'Licence not stated in the figshare record: shown with citation, excluded from bulk downloads.', 'warning');
}

// ===================================================================== outputs
function coverage(obs: Observation[], ind: Indicator): Coverage {
  const withValue = obs.filter(o => o.v !== null);
  const periods = [...new Set(withValue.map(o => o.p))].sort();
  const latest = periods.at(-1) ?? null;
  const total = ind.breakdown?.total;
  const regionsLatest = new Set(withValue.filter(o => o.p === latest && REGION_SET.has(o.g) && (!ind.breakdown || !total || o.b === total)).map(o => o.g)).size;
  return { observations: obs.length, periods, first: periods[0] ?? null, latest, geos: [...new Set(withValue.map(o => o.g))].sort(), regionsLatest };
}

function geoName(g: string): string {
  if (g === 'PH') return 'Philippines';
  return regionsReg.regions.find(r => r.psgc === g)?.name ?? COMPARATORS[g] ?? g;
}

function csvCell(v: unknown): string {
  if (v === null || v === undefined) return '';
  const s = String(v);
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

const CSV_HEADER = [
  'indicator',
  'indicator_label',
  'breakdown',
  'breakdown_label',
  'geo_code',
  'geo_name',
  'period',
  'value',
  'lower',
  'upper',
  'unit',
  'status',
  'flags',
  'source_symbol',
  'dataset',
  'publisher',
  'license',
  'source_url',
];

function main() {
  console.log('HealthWatch data build');
  psaTables();
  sdgTables();
  worldBank();
  who();
  openDengue();
  hfep();
  derive();
  knownIssues();

  const published = pruneEmptyPeriods(dedupe(raw));
  // Stable order: indicator registry order, then geography, period, breakdown.
  const indOrder = new Map(indicatorList.map((i, n) => [i.id, n]));
  const geoOrder = new Map(['PH', ...REGION_CODES, ...Object.keys(COMPARATORS)].map((g, n) => [g, n]));
  published.sort(
    (a, b) =>
      indOrder.get(a.i)! - indOrder.get(b.i)! ||
      (geoOrder.get(a.g) ?? 999) - (geoOrder.get(b.g) ?? 999) ||
      a.p.localeCompare(b.p) ||
      (a.b ?? '').localeCompare(b.b ?? '')
  );
  validate(published);

  // Breakdown display order: the registry order where given; ICD order for causes; otherwise first seen.
  for (const ind of indicatorList) {
    const bd = ind.breakdown;
    if (!bd) continue;
    if (bd.dimension === 'cause' && bd.values.some(v => /^1-\d{3}/.test(v.id))) {
      for (const v of bd.values) {
        const c = causeLabels.get(v.id);
        if (c?.icd10) v.icd10 = c.icd10;
        if (c?.parent) v.parent = c.parent;
      }
      const rank = (id: string) => (id === 'total' ? '0' : /^1-\d{3}/.test(id) ? `1${id}` : `2${id}`);
      bd.values.sort((a, b) => rank(a.id).localeCompare(rank(b.id)));
    }
    const used = new Set(published.filter(o => o.i === ind.id).map(o => o.b));
    const unused = bd.values.filter(v => !used.has(v.id)).map(v => v.id);
    if (unused.length && !indicatorRegistry.find(i => i.id === ind.id)?.breakdown?.values.length) bd.values = bd.values.filter(v => used.has(v.id));
  }

  // Dataset metadata, with provenance.
  const datasets: Dataset[] = datasetList.map(d => {
    const prov = provenance(d.id);
    const obs = published.filter(o => o.d === d.id);
    const m = meta.get(d.id);
    const { countries: _c, country: _k, member: _m, ...rest } = d;
    return {
      ...(rest as Dataset),
      apiUrl: prov.url,
      retrievedAt: prov.retrievedAt,
      sha256: prov.sha256,
      bytes: prov.bytes,
      sourceLine: m?.sourceLine ?? d.title,
      sourceLastUpdated: normalizeUpdated(prov.sourceLastUpdated),
      ...(m?.units ? { units: m.units } : {}),
      ...(m?.notes ? { notes: m.notes } : {}),
      periods: [...new Set(obs.filter(o => o.v !== null).map(o => o.p))].sort(),
      observations: obs.length,
      indicators: [...new Set(obs.map(o => o.i))],
    };
  });
  const dsById = new Map(datasets.map(d => [d.id, d]));
  for (const ind of indicatorList) ind.coverage = coverage(published.filter(o => o.i === ind.id), ind);
  const empty = indicatorList.filter(i => !i.coverage!.observations);
  if (empty.length) throw new Error(`Indicators with no observations: ${empty.map(i => i.id).join(', ')}`);

  const bulkOk = (o: Observation) => LICENSES[dsById.get(o.d)!.license].bulk;
  const bulk = published.filter(bulkOk);
  const bdLabel = new Map(indicatorList.flatMap(i => (i.breakdown?.values ?? []).map(v => [`${i.id}|${v.id}`, v.label] as const)));
  const row = (o: Observation): Cell[] => {
    const ind = indicators.get(o.i)!;
    const ds = dsById.get(o.d)!;
    return [
      o.i,
      ind.label,
      o.b ?? '',
      o.b ? bdLabel.get(`${o.i}|${o.b}`) ?? '' : '',
      o.g,
      geoName(o.g),
      o.p,
      o.v,
      o.lo ?? null,
      o.hi ?? null,
      ind.unit,
      o.s,
      (o.f ?? []).join(';'),
      o.r ?? '',
      o.d,
      ORIGINATORS[ds.publisher] ?? ds.publisher,
      LICENSES[ds.license].name,
      ds.webUrl,
    ];
  };
  const toCsv = (rows: Observation[]) => [CSV_HEADER.join(','), ...rows.map(o => row(o).map(csvCell).join(','))].join('\n') + '\n';

  // Clean output folders so removed datasets or indicators leave no stale files.
  for (const sub of ['datasets', 'series']) rmSync(resolve(OUT_DIR, sub), { recursive: true, force: true });

  writeJson(resolve(OUT_DIR, 'observations.json'), bulk, false);
  writeText(resolve(OUT_DIR, 'observations.csv'), toCsv(bulk));
  for (const d of datasets) {
    const rows = published.filter(o => o.d === d.id);
    if (!rows.length || !LICENSES[d.license].bulk) continue;
    writeText(resolve(OUT_DIR, 'datasets', `${d.id}.csv`), toCsv(rows));
  }
  // Per-indicator series (used by the explorer and the API). Rows from a
  // dataset without a confirmed licence are included here, with attribution,
  // but never in the bulk files above.
  for (const ind of indicatorList) {
    const rows = published.filter(o => o.i === ind.id);
    const restricted = rows.filter(o => !bulkOk(o));
    writeJson(
      resolve(OUT_DIR, 'series', `${ind.id}.json`),
      {
        indicator: ind,
        ...(restricted.length
          ? { notice: `Includes ${restricted.length} rows from ${[...new Set(restricted.map(o => dsById.get(o.d)!.sourceLine))].join('; ')}. ${LICENSES.unverified.note}` }
          : {}),
        observations: rows,
      },
      false
    );
  }

  // Spreadsheet: data plus the indicator and dataset dictionaries and a read-me.
  writeBytes(
    resolve(OUT_DIR, 'healthwatch-observations.xlsx'),
    writeXlsx([
      {
        name: 'README',
        rows: [
          ['HealthWatch by BetterGov.PH — open data'],
          [`Version ${DATA_VERSION}, generated ${generatedAt.slice(0, 10)}.`],
          ['Every figure is reproduced from the source named in the dataset, publisher and source_url columns; cite that source.'],
          ['A missing value is never zero: see the status column (ok, zero, not_available, not_applicable, not_yet_available, suppressed).'],
          ['Flags: preliminary, revised, projection, survey, modelled, derived (computed by HealthWatch; formula on the Indicators sheet), small_numbers, boundary_change.'],
          ['Rows from datasets without a confirmed licence (OpenDengue) are not included in bulk downloads.'],
          [`Methodology: ${process.env.SITE_URL || SITE_URL_DEFAULT}/methodology/`],
        ],
        widths: [120],
      },
      { name: 'Data', rows: [CSV_HEADER, ...bulk.map(row)], widths: [28, 40, 24, 30, 12, 30, 10, 12, 10, 10, 24, 14, 18, 8, 30, 30, 30, 50] },
      {
        name: 'Indicators',
        rows: [
          ['id', 'label', 'unit', 'measure', 'estimate_type', 'topic', 'description', 'caveat', 'formula', 'sdg', 'datasets'],
          ...indicatorList.map(i => [i.id, i.label, i.unit, i.measure, i.estimateType, i.topic, i.description, i.caveat ?? '', i.formula ?? '', i.sdg ?? '', i.datasets.join(';')]),
        ],
        widths: [30, 50, 26, 10, 14, 14, 80, 80, 60, 8, 40],
      },
      {
        name: 'Datasets',
        rows: [
          ['id', 'title', 'publisher', 'originator', 'license', 'source_url', 'retrieved_at', 'source_last_updated', 'sha256'],
          ...datasets.map(d => [d.id, d.title, ORIGINATORS[d.publisher] ?? d.publisher, ORIGINATORS[d.originator] ?? d.originator, LICENSES[d.license].name, d.webUrl, d.retrievedAt ?? '', d.sourceLastUpdated ?? '', d.sha256 ?? '']),
        ],
        widths: [34, 60, 30, 40, 36, 60, 24, 20, 66],
      },
    ])
  );

  // Parquet.
  const col = <T,>(f: (o: Observation) => T) => bulk.map(f);
  writeBytes(
    resolve(OUT_DIR, 'observations.parquet'),
    new Uint8Array(
      parquetWriteBuffer({
        columnData: [
          { name: 'indicator', data: col(o => o.i), type: 'STRING' },
          { name: 'breakdown', data: col(o => o.b ?? null), type: 'STRING', nullable: true },
          { name: 'geo_code', data: col(o => o.g), type: 'STRING' },
          { name: 'geo_name', data: col(o => geoName(o.g)), type: 'STRING' },
          { name: 'period', data: col(o => o.p), type: 'STRING' },
          { name: 'value', data: col(o => o.v), type: 'DOUBLE', nullable: true },
          { name: 'lower', data: col(o => o.lo ?? null), type: 'DOUBLE', nullable: true },
          { name: 'upper', data: col(o => o.hi ?? null), type: 'DOUBLE', nullable: true },
          { name: 'unit', data: col(o => indicators.get(o.i)!.unit), type: 'STRING' },
          { name: 'status', data: col(o => o.s), type: 'STRING' },
          { name: 'flags', data: col(o => (o.f ?? []).join(';')), type: 'STRING' },
          { name: 'dataset', data: col(o => o.d), type: 'STRING' },
        ],
      })
    )
  );

  // Geometry: slim TopoJSON for the map, and GeoJSON with each region's latest values.
  const topo = readJson<Topology<{ [k: string]: GeometryCollection<Record<string, unknown>> }>>(resolve(RAW_DIR, 'files', 'boundaries-regions-2023.json'));
  const obj = Object.values(topo.objects)[0]!;
  const slim = {
    type: 'Topology',
    transform: topo.transform,
    arcs: topo.arcs,
    objects: { regions: { type: obj.type, geometries: obj.geometries.map(g => ({ type: g.type, arcs: (g as unknown as { arcs: unknown }).arcs, id: String(g.id).padStart(10, '0') })) } },
  };
  const topoIds = slim.objects.regions.geometries.map(g => g.id);
  for (const id of topoIds) if (!REGION_SET.has(id)) throw new Error(`Boundary ${id} is not a known region`);
  for (const r of regionsReg.regions) if (r.mapped !== topoIds.includes(r.psgc)) throw new Error(`Region ${r.name}: mapped=${r.mapped} but boundary ${topoIds.includes(r.psgc) ? 'present' : 'absent'}`);
  writeJson(resolve(ROOT, 'public', 'geo', 'regions.topo.json'), slim, false);
  const fc = feature(slim as unknown as Topology, (slim.objects.regions as unknown) as GeometryCollection) as unknown as { features: { id: string; properties: Record<string, unknown>; geometry: unknown; type: string }[] };
  const mappable = indicatorList.filter(i => i.mappable && !i.international);
  writeJson(
    resolve(OUT_DIR, 'regions.geojson'),
    {
      type: 'FeatureCollection',
      name: 'healthwatch-regions',
      metadata: {
        boundaries: 'PSGC 4th quarter 2023 (17 regions; the Negros Island Region, re-established in 2024, is not drawn). NAMRIA/PSA via OCHA COD-AB, CC BY-IGO.',
        values: 'latest_<indicator> = latest published value (total breakdown) with its period; see /data/v1/indicators.json for units and caveats.',
        generatedAt,
      },
      features: fc.features.map(f => {
        const r = regionsReg.regions.find(x => x.psgc === f.id)!;
        const latest: Record<string, unknown> = {};
        for (const ind of mappable) {
          const total = ind.breakdown?.total;
          const rows = published.filter(o => o.i === ind.id && o.g === f.id && o.v !== null && (!ind.breakdown || o.b === (total ?? ind.breakdown.values[0]?.id)));
          const last = rows.sort((a, b) => a.p.localeCompare(b.p)).at(-1);
          if (last && bulkOk(last)) latest[ind.id] = { value: last.v, period: last.p };
        }
        return { type: 'Feature', id: f.id, properties: { psgc: r.psgc, name: r.name, short: r.short, slug: r.slug, island_group: r.islandGroup, latest }, geometry: f.geometry };
      }),
    },
    false
  );

  const quality = {
    generatedAt,
    counts: {
      observations: published.length,
      withValue: published.filter(o => o.v !== null).length,
      statusOnly: published.filter(o => o.v === null).length,
      warnings: issues.filter(i => i.severity === 'warning').length,
      notes: issues.filter(i => i.severity === 'info').length,
      reconciled: reconciliations.length,
      disagreements: reconciliations.filter(r => !r.agree).length,
      smallNumbers: published.filter(o => o.f?.includes('small_numbers')).length,
    },
    issues,
    reconciliations: reconciliations.filter(r => !r.agree).concat(reconciliations.filter(r => r.agree).slice(0, 50)),
    skipped,
  };

  const regionsOut = { ...regionsReg, comparators: Object.entries(COMPARATORS).map(([code, name]) => ({ code, name })) };
  const sources = { organisations, originators: ORIGINATORS, licenses: LICENSES };
  writeJson(resolve(OUT_DIR, 'quality.json'), quality);
  writeJson(resolve(OUT_DIR, 'indicators.json'), indicatorList);
  writeJson(resolve(OUT_DIR, 'regions.json'), regionsOut);
  writeJson(resolve(OUT_DIR, 'datasets.json'), datasets);
  writeJson(resolve(OUT_DIR, 'conditions.json'), conditions);
  writeJson(resolve(OUT_DIR, 'sources.json'), sources);

  const latest = {
    sourceLastUpdated: datasets.map(d => d.sourceLastUpdated).filter((x): x is string => !!x).sort().at(-1) ?? null,
    retrievedAt: datasets.map(d => d.retrievedAt).filter((x): x is string => !!x).sort().at(-1) ?? null,
  };
  const manifest = {
    name: 'HealthWatch open data',
    version: DATA_VERSION,
    generatedAt,
    license:
      'Figures are reproduced from public sources and remain subject to their terms: cite the publisher shown with each dataset. Figures computed by HealthWatch (flag "derived") and the compilation are released under CC BY 4.0.',
    counts: { indicators: indicatorList.length, observations: bulk.length, datasets: datasets.length, regions: regionsReg.regions.length },
    latest,
    excludedFromBulk: datasets.filter(d => !LICENSES[d.license].bulk).map(d => ({ id: d.id, reason: LICENSES[d.license].note })),
    files: {
      observations: { json: '/data/v1/observations.json', csv: '/data/v1/observations.csv', xlsx: '/data/v1/healthwatch-observations.xlsx', parquet: '/data/v1/observations.parquet' },
      series: '/data/v1/series/{indicator}.json',
      datasets: datasets.filter(d => d.observations && LICENSES[d.license].bulk).map(d => `/data/v1/datasets/${d.id}.csv`),
      geojson: '/data/v1/regions.geojson',
      topojson: '/geo/regions.topo.json',
      indicators: '/data/v1/indicators.json',
      regions: '/data/v1/regions.json',
      datasetMetadata: '/data/v1/datasets.json',
      quality: '/data/v1/quality.json',
      conditions: '/data/v1/conditions.json',
      sources: '/data/v1/sources.json',
    },
  };
  // HFEP funding: one row per facility component, every version of the budget side by side.
  if (!funding) throw new Error('HFEP funding was not built');
  const regionShort = new Map(regionsReg.regions.map(r => [r.psgc, r.short]));
  const fundingRows = funding.rows.map(r => [
    r.id, r.facility, r.component, r.category, r.region, regionShort.get(r.region) ?? r.region, r.province ?? '', r.nep, r.house, r.senate,
    r.senate !== null ? r.senate - (r.house ?? 0) : null, r.senate !== null ? r.senate - (r.nep ?? 0) : null,
    r.status, r.insertedByHouse, r.refs.nep?.url ?? '', r.refs.house?.url ?? '', r.refs.senate?.url ?? '', r.bettergovUrl, r.check ?? '', r.correction ?? '',
  ]);
  writeText(resolve(OUT_DIR, 'funding', 'hfep-2027.csv'), [FUNDING_CSV_HEADER.join(','), ...fundingRows.map(r => r.map(csvCell).join(','))].join('\n') + '\n');
  writeJson(resolve(OUT_DIR, 'funding', 'hfep-2027.json'), {
    notice: 'Budget allocations in three versions of the FY2027 budget (NEP, House bill, Senate committee report), not spending. The versions are compared, never added. Data: People’s Budget Coalition × BetterGov.PH (CC BY 4.0), under citizen review; checked by HealthWatch against the totals printed in the official documents.',
    ...funding,
  }, false);
  writeJson(resolve(OUT_DIR, 'manifest.json'), { ...manifest, files: { ...manifest.files, funding: { csv: '/data/v1/funding/hfep-2027.csv', json: '/data/v1/funding/hfep-2027.json' } } });

  // Bundle for static page generation (everything, including attributed rows).
  writeJson(
    resolve(GEN_DIR, 'site.json'),
    {
      version: DATA_VERSION,
      generatedAt,
      latest,
      indicators: indicatorList,
      regions: regionsOut,
      datasets,
      conditions,
      sources,
      licenses: LICENSES,
      originators: ORIGINATORS,
      observations: published,
      quality: { counts: quality.counts, issues, skipped, disagreements: reconciliations.filter(r => !r.agree) },
      funding,
    },
    false
  );

  // ---------------------------------------------------------------- report
  const c = quality.counts;
  console.log(`Published ${c.observations} observations (${c.withValue} with values) for ${indicatorList.length} indicators from ${datasets.length} datasets.`);
  console.log(`Bulk downloads: ${bulk.length} rows (${published.length - bulk.length} attributed-only rows excluded).`);
  console.log(`QA: ${c.warnings} warning(s), ${c.notes} note(s); ${c.reconciled} figures reconciled across tables (${c.disagreements} disagreement(s)); ${c.smallNumbers} small-number rates.`);
  for (const i of issues.filter(x => x.severity === 'warning')) console.log(`  ! [${i.rule}] ${i.dataset ?? ''} ${i.indicator ?? ''} ${i.geo ?? ''} ${i.period ?? ''} ${i.message}`);
}

main();
