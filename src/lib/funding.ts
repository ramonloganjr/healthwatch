/**
 * Shared wording for HFEP funding: labels, the notes every answer carries,
 * and BetterGov Budget's disclaimer, which its terms require to be kept with
 * its data. Used by the API, the MCP server and the pages, so they agree.
 */
import type { FundingComponent, FundingStage, FundingStatus } from './types.js';

export const FUNDING_STAGES: FundingStage[] = ['nep', 'house', 'senate'];
export const FUNDING_COMPONENTS: FundingComponent[] = ['infrastructure', 'medical_equipment', 'motor_vehicle'];
export const FUNDING_STATUSES: FundingStatus[] = ['raised', 'added', 'restored', 'reduced', 'cut', 'unchanged', 'nep_only'];

export const STAGE_LABEL: Record<FundingStage, string> = {
  nep: 'NEP',
  house: 'House bill',
  senate: 'Senate committee report',
};

export const STAGE_DESCRIPTION: Record<FundingStage, string> = {
  nep: 'National Expenditure Program: the President’s budget proposal to Congress.',
  house: 'House Bill No. 10858, the General Appropriations Bill as printed for third reading.',
  senate: 'The Senate Committee on Finance’s report on HB 10858: the House bill with the committee’s amendments (Annex A-2).',
};

export const COMPONENT_LABEL: Record<FundingComponent, string> = {
  infrastructure: 'Infrastructure',
  medical_equipment: 'Medical equipment',
  motor_vehicle: 'Motor vehicles',
};

/** What the Senate committee report does to each House bill row (BetterGov's classification). */
export const STATUS_LABEL: Record<FundingStatus, string> = {
  raised: 'Raised',
  added: 'Added by the Senate committee',
  restored: 'Restored from the NEP',
  reduced: 'Reduced',
  cut: 'Removed',
  unchanged: 'Unchanged',
  nep_only: 'In the NEP only',
};

/** BetterGov Budget's disclaimer, verbatim (its terms: keep it with the data). */
export const BETTERGOV_NO_ALLEGATIONS =
  'No allegations. An insertion, deletion, or amount-change candidate describes a provisional comparison between identified sources. That classification alone does not establish irregularity or wrongdoing by any office or official and should not be represented as such. Absence from an API snapshot likewise does not establish absence from the published NEP or concealment.';

export const BETTERGOV_CREDIT = 'People’s Budget Coalition × BetterGov.PH';
export const BETTERGOV_URL = 'https://budget.bettergov.ph/senate/2027/hfep';

export const FUNDING_NOTES = [
  'Amounts are allocations in budget documents, in pesos: what each version of the budget sets aside for a facility, not what was released or spent.',
  'The NEP, the House bill and the Senate committee report are versions of one budget: compare them, never add them together.',
  'The Senate committee report holds the Senate Committee on Finance’s proposed amendments. The final amounts are set by the General Appropriations Act, which these sources do not include.',
  `Data: ${BETTERGOV_CREDIT} (BetterGov Budget), CC BY 4.0, under citizen review. HealthWatch checked each amount against the page of the official document it cites and each total against the total printed in the document.`,
  BETTERGOV_NO_ALLEGATIONS,
];

export const php = (v: number) => `₱${Math.round(v).toLocaleString('en-US')}`;
