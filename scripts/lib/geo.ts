/**
 * Match the region labels used across PSA tables to PSGC region codes.
 *
 * PSA tables spell the same region many ways ("Region IV-A", "Region IV-A
 * CALABARZON", "IV-A", "..REGION IV-A (CALABARZON)", "MIMA- ROPA"…). Every
 * label must either resolve to a region, be the national total, or be a known
 * non-region row (decedents resident abroad, residence not stated); anything
 * else stops the build, so a new or renamed row is never silently dropped.
 */
export type GeoMatch = { kind: 'national' } | { kind: 'region'; psgc: string } | { kind: 'skip'; reason: string };

/**
 * Some PSA tables indent with the Windows-1252 ellipsis (byte 0x85, decoded
 * as "…") instead of dots, e.g. "……1-096a Land transport accidents" in the
 * 2024 cause-of-death table. Each ellipsis stands for three dots.
 */
function dots(label: string): string {
  return label.replace(/^[.\u2026\u0085]+/, lead => lead.replace(/[\u2026\u0085]/g, '...'));
}

/** Leading hierarchy dots, footnote markers ("1/", "6/", "*") and extra spaces removed. */
export function cleanLabel(label: string): string {
  return dots(label)
    .replace(/^\.+/, '')
    .replace(/\s+\d+\/\*?/g, '')
    .replace(/\*+$/, '')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Number of leading hierarchy dots in a PX label ("..Region I" → 2). */
export function depth(label: string): number {
  return /^\.*/.exec(dots(label))![0].length;
}

const NATIONAL = /^(philippines|total|total number of hospitals)$/i;

const SKIP: [RegExp, string][] = [
  [/^foreign( countries| country)?$/i, 'Decedents or mothers usually resident abroad: not a region.'],
  [/^not stated$/i, 'Usual residence not stated: not a region.'],
];

/** Longest numerals first, so "VIII" is not read as "V". */
const NUMERALS: [string, string][] = [
  ['XIII', '1600000000'],
  ['XII', '1200000000'],
  ['XI', '1100000000'],
  ['VIII', '0800000000'],
  ['VII', '0700000000'],
  ['VI', '0600000000'],
  ['IV-A', '0400000000'],
  ['IV-B', '1700000000'],
  ['IX', '0900000000'],
  ['III', '0300000000'],
  ['II', '0200000000'],
  ['X', '1000000000'],
  ['V', '0500000000'],
  ['I', '0100000000'],
];

const NAMED: [RegExp, string][] = [
  [/\bNCR\b|national capital region/i, '1300000000'],
  [/\bCAR\b|cordillera/i, '1400000000'],
  [/\bBARMM\b|bangsamoro|\bARMM\b|autonomous region in muslim mindanao/i, '1900000000'],
  [/\bNIR\b|negros island region/i, '1800000000'],
  [/mima\s*-?\s*ropa/i, '1700000000'],
  [/caraga/i, '1600000000'],
  [/calabarzon/i, '0400000000'],
  [/ilocos region/i, '0100000000'],
  [/cagayan valley/i, '0200000000'],
  [/central luzon/i, '0300000000'],
  [/bicol region/i, '0500000000'],
  [/western visayas/i, '0600000000'],
  [/central visayas/i, '0700000000'],
  [/eastern visayas/i, '0800000000'],
  [/zamboanga peninsula/i, '0900000000'],
  [/northern mindanao/i, '1000000000'],
  [/davao region/i, '1100000000'],
  [/soccsksargen/i, '1200000000'],
];

export function matchGeo(raw: string): GeoMatch | null {
  const label = cleanLabel(raw);
  if (NATIONAL.test(label)) return { kind: 'national' };
  for (const [re, reason] of SKIP) if (re.test(label)) return { kind: 'skip', reason };
  // A Roman numeral, alone or after "Region", followed by the end, a space,
  // a bracket or a dash: "VI", "Region VI", "REGION VI (WESTERN VISAYAS)",
  // "Region VI - Western Visayas", "Region IV-A  CALABARZON".
  for (const [num, psgc] of NUMERALS) {
    const re = new RegExp(`^(?:region\\s+)?${num.replace('-', '\\-')}(?=$|[\\s(\\-])`, 'i');
    if (re.test(label)) return { kind: 'region', psgc };
  }
  for (const [re, psgc] of NAMED) if (re.test(label)) return { kind: 'region', psgc };
  return null;
}

/**
 * Resolve every label of a geography variable. In hierarchical tables
 * (region → province → city), only rows at region depth are matched; deeper
 * rows are provinces and cities, which HealthWatch does not publish yet.
 */
export function resolveGeoLabels(labels: string[], opts: { hierarchical?: boolean } = {}): Map<string, GeoMatch> {
  const out = new Map<string, GeoMatch>();
  const unknown: string[] = [];
  for (const l of labels) {
    if (opts.hierarchical && depth(l) > 2) {
      out.set(l, { kind: 'skip', reason: 'Province or city row: sub-regional figures are not published yet.' });
      continue;
    }
    const m = matchGeo(l);
    if (m) out.set(l, m);
    else unknown.push(l);
  }
  if (unknown.length) throw new Error(`Unrecognised geography label(s): ${unknown.map(u => JSON.stringify(u)).join(', ')}`);
  const seen = new Map<string, string>();
  for (const [l, m] of out) {
    if (m.kind === 'skip') continue;
    const key = m.kind === 'national' ? 'PH' : m.psgc;
    if (seen.has(key)) throw new Error(`Two labels resolve to ${key}: ${JSON.stringify(seen.get(key))} and ${JSON.stringify(l)}`);
    seen.set(key, l);
  }
  return out;
}

/** Population-group headers that follow the regions in PSA SDG survey tables. */
const GROUP_HEADERS: [RegExp, string, string][] = [
  [/^sex$/i, 'sex', 'Sex'],
  [/^mother'?s age/i, 'mothers-age', "Mother's age at birth"],
  [/^mother'?s education$/i, 'education', "Mother's education"],
  [/^wealth quintile$/i, 'wealth', 'Wealth quintile'],
  [/^residence$/i, 'residence', 'Residence'],
];

export interface SubgroupRow {
  group: string;
  groupLabel: string;
  id: string;
  label: string;
}

/**
 * SDG survey tables put regions and population groups (sex, mother's age,
 * education, wealth quintile, urban/rural) in one variable. Split them: rows
 * before the first group header are geographies; rows after a header belong
 * to that group.
 */
export function splitGeoAndGroups(labels: string[]): { geo: Map<string, GeoMatch>; groups: Map<string, SubgroupRow>; headers: Set<string> } {
  const geoLabels: string[] = [];
  const groups = new Map<string, SubgroupRow>();
  const headers = new Set<string>();
  let current: { id: string; label: string } | null = null;
  for (const l of labels) {
    const c = cleanLabel(l);
    const h = GROUP_HEADERS.find(([re]) => re.test(c));
    if (h) {
      current = { id: h[1], label: h[2] };
      headers.add(l);
      continue;
    }
    if (!current) geoLabels.push(l);
    else {
      const id = `${current.id}-${slugify(c.replace(/^aged\s+/i, ''))}`;
      groups.set(l, { group: current.id, groupLabel: current.label, id, label: `${current.label}: ${c}` });
    }
  }
  return { geo: resolveGeoLabels(geoLabels), groups, headers };
}

export function slugify(s: string): string {
  return s
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/</g, ' under ')
    .replace(/['’]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}
