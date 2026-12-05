/**
 * The DOH Health Facilities Enhancement Program (HFEP) for FY2027, facility by
 * facility, in three versions of the budget: the National Expenditure Program
 * (NEP), the House bill (HB 10858, third reading) and the Senate Committee on
 * Finance report (House bill plus its Annex A-2 amendments).
 *
 * Source: the HFEP rows of BetterGov Budget's Senate committee report dataset
 * (CC BY 4.0, People's Budget Coalition × BetterGov.PH), archived byte for
 * byte with its published SHA-256. Every amount is kept as published; the
 * build stops if a row's arithmetic or status is inconsistent, if a region is
 * unknown, if two rows duplicate each other, or if a total differs from the
 * total printed in the official document (except the one documented NEP
 * subtotal error below). See docs/audits/hfep-verification.md for the
 * independent page-by-page check of every amount against the official PDFs.
 */
import type { FundingCheck, FundingComponent, FundingData, FundingRow, FundingStage, FundingStatus, FundingTotals, QualityIssue } from '../../src/lib/types.ts';

/** RFC 4180 CSV: quoted fields may hold commas, quotes and line breaks. */
export function parseCsv(text: string): string[][] {
  const out: string[][] = [];
  let row: string[] = [];
  let f = '';
  let q = false;
  const s = text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;
  for (let i = 0; i < s.length; i++) {
    const c = s[i]!;
    if (q) {
      if (c === '"') {
        if (s[i + 1] === '"') (f += '"'), i++;
        else q = false;
      } else f += c;
    } else if (c === '"') q = true;
    else if (c === ',') row.push(f), (f = '');
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && s[i + 1] === '\n') i++;
      row.push(f), (f = ''), out.push(row), (row = []);
    } else f += c;
  }
  if (f !== '' || row.length) row.push(f), out.push(row);
  return out.filter(r => r.length > 1 || r[0] !== '');
}

const COMPONENT: Record<string, FundingComponent> = { Infrastructure: 'infrastructure', 'Medical equipment': 'medical_equipment', 'Motor vehicle': 'motor_vehicle' };
const STATUSES: FundingStatus[] = ['unchanged', 'cut', 'reduced', 'raised', 'added', 'restored', 'nep_only'];
const COLUMNS = ['program', 'id', 'status', 'title', 'house_title', 'renamed', 'region', 'office', 'program_line', 'pap', 'nep_php', 'house_php', 'senate_php', 'vs_house_php', 'vs_nep_php', 'inserted_by_house', 'senate_doc', 'senate_page', 'senate_pdf_url', 'house_doc', 'house_page', 'house_pdf_url', 'nep_doc', 'nep_page', 'nep_pdf_url', 'page_url', 'matched_by', 'check_note'];

/**
 * Totals printed in the official documents, in pesos, read from the PDFs:
 * the House bill's HFEP grand total (HB 10858 Vol. I-B, p. 893); the Senate
 * Annex A-2 grand total of amendments (p. 5), so the committee report is the
 * House bill plus those; and the NEP HFEP grand total (p. 13).
 */
export const PRINTED: Record<FundingStage, Record<FundingComponent | 'total', number>> = {
  house: { infrastructure: 5_990_046_000, medical_equipment: 3_900_913_000, motor_vehicle: 130_700_000, total: 10_021_659_000 },
  senate: { infrastructure: 5_990_046_000 + 2_855_000_000, medical_equipment: 3_900_913_000 + 2_631_400_000, motor_vehicle: 130_700_000 + 5_000_000, total: 10_021_659_000 + 5_491_400_000 },
  nep: { infrastructure: 7_386_456_000, medical_equipment: 6_834_203_000, motor_vehicle: 252_000_000, total: 14_472_659_000 },
};

/**
 * The one total that does not equal its rows, and why. Any other difference
 * stops the build. The NEP's printed Metro Manila subtotal for primary care
 * equipment (₱31,680,000, NEP p. 2) is ₱140,000 more than its 24 printed
 * facility rows (₱31,540,000); ₱140,000 is the City of Navotas, Tangos Health
 * Center, which the NCR total (p. 3) adds again under "Navotas City". The rows
 * are published; the difference is reported.
 */
export const KNOWN_PRINTED_DIFFERENCES: { stage: FundingStage; component: FundingComponent | 'total'; difference: number; note: string }[] = [
  { stage: 'nep', component: 'medical_equipment', difference: 140_000, note: 'The NEP prints ₱6,834,203,000; its facility rows add up to ₱140,000 less. The printed Metro Manila subtotal for primary care equipment (NEP p. 2) is ₱140,000 more than its rows, the amount of the City of Navotas, Tangos Health Center, which the NCR total also adds separately.' },
  { stage: 'nep', component: 'total', difference: 140_000, note: 'The same ₱140,000 as in medical equipment.' },
];

/**
 * Labels corrected by HealthWatch, with the evidence; amounts are never
 * changed. BetterGov's NEP rows come from a scanned NEP, and one facility
 * name was read as "cYanmGtalo Tab]".
 */
export const LABEL_CORRECTIONS: Record<string, { facility: string; evidence: string }> = {
  'nep_hfep:p10:r16|infrastructure': { facility: 'Governor Benjamin T. Romualdez General Hospital and Schistosomiasis Center', evidence: 'NEP p. 10 prints this name, under Leyte, Region VIII, with ₱10,000,000 infrastructure and ₱30,000,000 equipment; the source dataset has the unreadable name “cYanmGtalo Tab]”.' },
  'nep_hfep:p10:r16|medical_equipment': { facility: 'Governor Benjamin T. Romualdez General Hospital and Schistosomiasis Center', evidence: 'NEP p. 10 prints this name, under Leyte, Region VIII, with ₱10,000,000 infrastructure and ₱30,000,000 equipment; the source dataset has the unreadable name “cYanmGtalo Tab]”.' },
};

const DOC_TITLE: Record<string, { stage: FundingStage; title: string }> = {
  'nep2027-hfep': { stage: 'nep', title: 'National Expenditure Program FY2027: DOH Health Facilities Enhancement Program' },
  'hb10858-3r-vol-ib': { stage: 'house', title: 'House Bill No. 10858 (FY2027 General Appropriations Bill), third reading, Volume I-B' },
  'senate-cr-annex-a2': { stage: 'senate', title: 'Senate Committee on Finance report on HB 10858, Annex A-2: DOH Health Facilities Enhancement Program' },
};

const key = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, '');
const amount = (v: string, ctx: string): number | null => {
  if (v === '') return null;
  if (!/^\d+$/.test(v)) throw new Error(`hfep ${ctx}: amount "${v}" is not a whole number of pesos`);
  return Number(v);
};
const signed = (v: string, ctx: string): number | null => {
  if (v === '') return null;
  if (!/^-?\d+$/.test(v)) throw new Error(`hfep ${ctx}: change "${v}" is not a whole number of pesos`);
  return Number(v);
};

export interface HfepInput {
  csv: string;
  /** Region short names ("Region III", "NIR", "BARMM") → PSGC codes. */
  regionCode: (short: string) => string | undefined;
  datasets: string[];
  sourceBuiltAt: string | null;
  sourceCommit: string | null;
  underCitizenReview: boolean;
  annexSha256?: string;
}

export function buildHfep(input: HfepInput): { data: FundingData; issues: QualityIssue[] } {
  const table = parseCsv(input.csv);
  const head = table[0]!;
  const col = Object.fromEntries(COLUMNS.map(c => {
    const i = head.indexOf(c);
    if (i < 0) throw new Error(`hfep: column ${c} missing from the BetterGov projects file`);
    return [c, i];
  })) as Record<(typeof COLUMNS)[number], number>;
  const issues: QualityIssue[] = [];
  const ids = new Set<string>();
  const rows: FundingRow[] = [];

  for (const r of table.slice(1)) {
    const v = (c: (typeof COLUMNS)[number]) => (r[col[c]!] ?? '').trim();
    if (v('program') !== 'hfep') continue;
    const id = v('id');
    if (ids.has(id)) throw new Error(`hfep: duplicate id ${id}`);
    ids.add(id);
    const component = COMPONENT[v('pap')];
    if (!component) throw new Error(`hfep ${id}: unknown component "${v('pap')}"`);
    const status = v('status') as FundingStatus;
    if (!STATUSES.includes(status)) throw new Error(`hfep ${id}: unknown status "${status}"`);
    const region = input.regionCode(v('region'));
    if (!region) throw new Error(`hfep ${id}: unknown region "${v('region')}"`);
    const [nep, house, senate] = [amount(v('nep_php'), id), amount(v('house_php'), id), amount(v('senate_php'), id)];
    const [vsHouse, vsNep] = [signed(v('vs_house_php'), id), signed(v('vs_nep_php'), id)];

    // Row arithmetic, as BetterGov defines it: Senate minus each earlier version.
    if (senate !== null && vsHouse !== null && vsHouse !== senate - (house ?? 0)) throw new Error(`hfep ${id}: vs_house_php ${vsHouse} ≠ senate − house`);
    if (senate !== null && vsNep !== null && vsNep !== senate - (nep ?? 0)) throw new Error(`hfep ${id}: vs_nep_php ${vsNep} ≠ senate − NEP`);
    // The status must describe the amounts.
    const consistent: Record<FundingStatus, boolean> = {
      unchanged: house !== null && senate === house,
      cut: !!house && senate === 0,
      reduced: !!house && senate !== null && senate > 0 && senate < house,
      raised: !!house && senate !== null && senate > house,
      added: !house && !nep && !!senate,
      restored: !house && !!nep && !!senate,
      nep_only: !!nep && !house && !senate,
    };
    if (!consistent[status]) throw new Error(`hfep ${id}: status ${status} does not match NEP ${nep}, House ${house}, Senate ${senate}`);

    const refs: FundingRow['refs'] = {};
    for (const [stage, doc, page, url, amt] of [
      ['nep', v('nep_doc'), v('nep_page'), v('nep_pdf_url'), nep],
      ['house', v('house_doc'), v('house_page'), v('house_pdf_url'), house],
      ['senate', v('senate_doc'), v('senate_page'), v('senate_pdf_url'), senate !== null && house !== senate ? senate : null],
    ] as const) {
      if (doc && page && url) {
        if (!/^https:\/\/budget-assets\.bettergov\.ph\/[\w/.-]+\.pdf#page=\d+$/.test(url)) throw new Error(`hfep ${id}: unexpected ${stage} page link ${url}`);
        refs[stage] = { doc, page: Number(page), url };
      } else if (amt !== null && amt !== 0) throw new Error(`hfep ${id}: ${stage} amount without the page that prints it`);
    }

    const correction = LABEL_CORRECTIONS[id];
    const facility = correction?.facility ?? (v('title') || v('house_title'));
    rows.push({
      id,
      facility,
      facilityKey: `${region}|${key(facility)}`,
      component,
      category: v('program_line'),
      region,
      province: v('office') || null,
      nep,
      house,
      senate,
      status,
      insertedByHouse: v('inserted_by_house') === 'True',
      renamed: v('renamed') === 'True',
      match: v('matched_by') || null,
      check: v('check_note') || null,
      refs,
      bettergovUrl: v('page_url'),
      ...(correction ? { correction: correction.evidence } : {}),
    });
  }
  if (!rows.length) throw new Error('hfep: no HFEP rows in the BetterGov projects file');
  for (const id of Object.keys(LABEL_CORRECTIONS)) if (!ids.has(id)) throw new Error(`hfep: correction for ${id}, which is no longer in the source; review LABEL_CORRECTIONS`);

  // The same facility component twice with the same amounts would be counted twice.
  const seen = new Map<string, string>();
  for (const r of rows) {
    const k = `${r.facilityKey}|${r.component}|${r.nep}|${r.house}|${r.senate}|${r.category}`;
    if (seen.has(k)) throw new Error(`hfep: rows ${seen.get(k)} and ${r.id} are the same facility component with the same amounts`);
    seen.set(k, r.id);
  }

  // Totals by version: each is its own budget, never added to another.
  const empty = (): FundingTotals => ({ total: 0, byComponent: { infrastructure: 0, medical_equipment: 0, motor_vehicle: 0 } });
  const totals: Record<FundingStage, FundingTotals> = { nep: empty(), house: empty(), senate: empty() };
  for (const r of rows) {
    for (const s of ['nep', 'house', 'senate'] as const) {
      const a = r[s] ?? 0;
      totals[s].total += a;
      totals[s].byComponent[r.component] += a;
    }
  }
  const checks: FundingCheck[] = [];
  for (const s of ['nep', 'house', 'senate'] as const) {
    for (const c of ['infrastructure', 'medical_equipment', 'motor_vehicle', 'total'] as const) {
      const got = c === 'total' ? totals[s].total : totals[s].byComponent[c];
      const printed = PRINTED[s][c];
      const known = KNOWN_PRINTED_DIFFERENCES.find(k => k.stage === s && k.component === c);
      if (got !== printed && (!known || printed - got !== known.difference)) {
        throw new Error(`hfep: ${s} ${c} rows add up to ${got}, but the document prints ${printed}`);
      }
      if (known && got === printed) throw new Error(`hfep: the known ${s} ${c} difference is gone; remove it from KNOWN_PRINTED_DIFFERENCES`);
      checks.push({ check: `${s === 'nep' ? 'NEP' : s === 'house' ? 'House bill' : 'Senate committee report'} ${c.replace('_', ' ')}`, stage: s, component: c, printed, rows: got, ok: got === printed, ...(known ? { note: known.note } : {}) });
    }
  }
  for (const k of KNOWN_PRINTED_DIFFERENCES.filter(k => k.component === 'total')) {
    issues.push({ rule: 'printed-total', severity: 'warning', dataset: input.datasets[0], period: '2027', message: `HFEP ${k.stage.toUpperCase()}: ${KNOWN_PRINTED_DIFFERENCES.find(x => x.stage === k.stage && x.component !== 'total')!.note} HealthWatch publishes the rows.` });
  }
  for (const [id, c] of Object.entries(LABEL_CORRECTIONS)) {
    if (id.endsWith('|infrastructure')) issues.push({ rule: 'label-correction', severity: 'info', dataset: input.datasets[0], period: '2027', message: `Facility name corrected (amounts unchanged): ${c.evidence}` });
  }
  const flagged = rows.filter(r => r.check);
  if (flagged.length) {
    issues.push({ rule: 'to-check', severity: 'info', dataset: input.datasets[0], period: '2027', message: `${flagged.length} HFEP rows carry BetterGov's note of what to check (for example a Senate addition for a facility the House bill already funds under another component); the note is shown with each row.` });
  }

  const documents: FundingData['documents'] = [];
  for (const r of rows) {
    for (const ref of Object.values(r.refs)) {
      if (documents.some(d => d.doc === ref.doc)) continue;
      const t = DOC_TITLE[ref.doc];
      if (!t) throw new Error(`hfep: unknown document ${ref.doc}`);
      documents.push({ stage: t.stage, doc: ref.doc, title: t.title, url: ref.url.replace(/#page=\d+$/, ''), ...(ref.doc === 'senate-cr-annex-a2' && input.annexSha256 ? { sha256: input.annexSha256 } : {}) });
    }
  }
  documents.sort((a, b) => ['nep', 'house', 'senate'].indexOf(a.stage) - ['nep', 'house', 'senate'].indexOf(b.stage));

  return {
    data: {
      program: 'hfep',
      fiscalYear: '2027',
      datasets: input.datasets,
      sourceBuiltAt: input.sourceBuiltAt,
      sourceCommit: input.sourceCommit,
      underCitizenReview: input.underCitizenReview,
      totals,
      checks,
      rows,
      documents,
    },
    issues,
  };
}

/** Open-data columns, one row per facility component. */
export const FUNDING_CSV_HEADER = ['id', 'facility', 'component', 'category', 'region_code', 'region', 'province', 'nep_php', 'house_php', 'senate_php', 'senate_vs_house_php', 'senate_vs_nep_php', 'status', 'inserted_by_house', 'nep_page_url', 'house_page_url', 'senate_page_url', 'bettergov_url', 'to_check', 'label_correction'];
