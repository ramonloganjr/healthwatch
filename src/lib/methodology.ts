/**
 * Statistical methodology, as structured content. The methodology page,
 * the REST API (/api/v1/methodology) and the MCP tool
 * get_statistical_methodology all read this, so the explanation a person
 * reads and the one an AI agent receives are the same text. Every
 * statement here describes what scripts/build-data.ts actually does.
 */

export interface MethodTopic {
  id: string;
  title: string;
  summary: string;
  body: string[];
  formula?: string;
  keywords: string[];
}

export const METHODOLOGY: MethodTopic[] = [
  {
    id: 'collection',
    title: 'How the data are collected',
    summary: 'Figures are downloaded from the publishers’ own systems, archived with a checksum, and parsed without editing.',
    body: [
      'HealthWatch reads published tables directly from their publishers: the Philippine Statistics Authority (PSA) OpenSTAT PX-Web API, the World Bank World Development Indicators API, the WHO Global Health Observatory API, the OpenDengue research database, and boundary files from NAMRIA, the PSA and UN OCHA.',
      'Each downloaded file is archived as received, with a provenance record: the URL, the time of retrieval, its SHA-256 checksum, its size and the date the source says it last updated the table. The dataset library shows these for every table.',
      'Figures are never typed in or edited. Where a table labels a unit wrongly, the figure is published as the source gives it with a caveat, or with the corrected unit when the source’s own definition makes the unit clear; each case is listed in the data quality report.',
    ],
    keywords: ['sources', 'ingest', 'provenance', 'checksum', 'retrieval'],
  },
  {
    id: 'validation',
    title: 'Checks on every build',
    summary: 'Every value is checked for its indicator, area, breakdown, status, range and period before anything is published.',
    body: [
      'The build stops if any value has an unknown indicator, area or breakdown; comes from a dataset not registered for its indicator; has a status that does not match its value; is negative; has a malformed period; or has an uncertainty interval that does not contain it. The same value appearing twice in one table also stops the build.',
      'Percentages above 100 are reported as warnings. When two tables publish the same figure (for example a national total in two PSA tables), the first table registered for the indicator is published and the other is compared with it; disagreements are listed as warnings.',
      'Rows that are not areas (for example deaths of people usually resident abroad, or residence not stated), symbols a table uses without defining, and periods in which a table has no value at all are left out and logged with the reason.',
    ],
    keywords: ['validation', 'quality', 'checks', 'reconciliation', 'duplicates'],
  },
  {
    id: 'missing',
    title: 'Missing values are not zeros',
    summary: 'A value that is not there carries a status saying why: not available, not applicable, not yet available or suppressed.',
    body: [
      'Each value has a status: ok (a published figure), zero (the source reports nil or zero), not_available, not_applicable, not_yet_available or suppressed. Status codes come from the source’s own symbols as the table defines them; a symbol the table does not define is treated conservatively and logged.',
      'In charts, missing values break lines and are hatched on maps and bars; in tables they show as a dash with the reason. They are never drawn or counted as zero.',
    ],
    keywords: ['missing', 'null', 'zero', 'status', 'symbols', 'not available'],
  },
  {
    id: 'geography',
    title: 'Areas and boundaries',
    summary: 'Regions use 10-digit PSGC codes. The Negros Island Region (2024) changes regional boundaries; maps use 2023 boundaries.',
    body: [
      'Areas are the Philippines (PH), its 18 regions identified by 10-digit Philippine Standard Geographic Code (PSGC) codes, and, for international series, comparison countries by ISO 3166-1 alpha-3 code.',
      'Republic Act No. 12000 (2024) re-established the Negros Island Region (NIR) from Negros Occidental (formerly Region VI) and Negros Oriental and Siquijor (formerly Region VII). Health tables up to 2023 report these provinces in Regions VI and VII; the 2024 death tables report NIR separately; the 2024 hospital and bed tables keep the 17-region structure. Values on different boundaries are flagged boundary_change, and figures for Regions VI and VII are not compared across the change without that flag.',
      'The map uses 2023 boundaries (17 regions), so NIR is listed in the table under each map rather than drawn. In National Demographic and Health Survey (NDHS) tables from 2022, Sulu is counted in Region IX rather than BARMM.',
    ],
    keywords: ['psgc', 'regions', 'boundaries', 'nir', 'negros', 'map', 'barmm', 'sulu'],
  },
  {
    id: 'classification',
    title: 'Disease classification',
    summary: 'Causes of death follow ICD-10 as tabulated by the PSA (WHO Mortality Tabulation List 1). ICD-11 codes are given for reference.',
    body: [
      'PSA cause-of-death tables use the International Classification of Diseases, 10th revision (ICD-10), grouped by the WHO Mortality Tabulation List 1. HealthWatch keeps that structure: ICD-10 chapters, the causes within them, and a residual “Other” within each chapter so that parts add up to the chapter total. COVID-19 is reported under ICD-10 codes for special purposes (U07).',
      'Condition pages also give ICD-11 codes so that readers can relate the data to the current classification; the data themselves are coded in ICD-10.',
    ],
    keywords: ['icd', 'icd-10', 'icd-11', 'causes', 'classification', 'tabulation list'],
  },
  {
    id: 'rates',
    title: 'Rates and denominators',
    summary: 'Rates published by the source are reproduced. Rates HealthWatch computes use census populations only, with no assumed intercensal estimates.',
    body: [
      'Rates published by the PSA, DOH, WHO or World Bank are reproduced as published, with their units.',
      'HealthWatch computes three kinds of rate, marked “Computed by HealthWatch” (flag derived): cause-specific death rates for 2024 per 100,000 population, from registered deaths and the 2024 census population; age-standardised death rates for 2024 (below); and hospital beds per 10,000 population for the census years 2020 and 2024 only. Because the 2024 bed table keeps the 17-region structure, the 2024 bed rates for Regions VI and VII use their pre-2024 populations (with the Negros Island provinces).',
    ],
    formula: 'rate = events ÷ population × 100,000 (or × 10,000 for beds)',
    keywords: ['rate', 'denominator', 'population', 'census', 'per 100,000', 'crude'],
  },
  {
    id: 'asdr',
    title: 'Age-standardised death rates',
    summary: 'Direct standardisation to the WHO World Standard Population, from 2024 registered deaths by age and the 2024 census household population.',
    body: [
      'Crude death rates depend on age structure: a region with more older people has more deaths even if its people are no less healthy. Age-standardised rates remove that effect by applying each area’s age-specific death rates to one standard population, the WHO World Standard Population (2000–2025), in 18 age groups from 0–4 to 85 and over.',
      'Deaths are PSA registered deaths in 2024 by cause, age group and region of usual residence (under 1 and 1–4 combined into 0–4). Populations are the 2024 census household population by age group. The national numerator is the sum of the 18 regions, so that it matches the household-population denominator; deaths of people resident abroad are excluded.',
      'Deaths with age not stated cannot be standardised and are left out; where they exceed 0.5% of an area’s deaths, the share is reported in the data quality report. The household population excludes people living in institutions, so rates are slightly higher than they would be on the total population. Registration is incomplete in some areas, especially BARMM, which understates rates there.',
    ],
    formula: 'ASDR = 100,000 × Σₐ wₐ × (dₐ ÷ nₐ), where wₐ is the WHO standard weight of age group a (weights sum to 1), dₐ deaths and nₐ population in age group a',
    keywords: ['asdr', 'age-standardised', 'age standardized', 'standardisation', 'who standard population', 'direct'],
  },
  {
    id: 'intervals',
    title: 'Confidence and uncertainty intervals',
    summary: 'Age-standardised rates carry 95% intervals from a Poisson normal approximation; other intervals are reproduced as published.',
    body: [
      'For age-standardised death rates, deaths in each age group are treated as Poisson counts. The variance of the rate is Σ wₐ² dₐ ÷ nₐ², and the 95% interval is the rate ± 1.96 standard errors, with the lower bound set to zero if it would be negative. This approximation is poor for small counts, which are flagged.',
      'Uncertainty intervals for WHO and other model-based estimates are reproduced as the source publishes them. When two intervals overlap, the difference between the two figures may be due to chance; when they do not, the difference is unlikely to be chance alone at the 95% level. Charts draw intervals as whiskers or bands.',
    ],
    formula: 'SE = 100,000 × √(Σₐ wₐ² dₐ ÷ nₐ²); 95% CI = ASDR ± 1.96 × SE',
    keywords: ['confidence interval', 'ci', 'uncertainty', 'standard error', 'poisson', 'overlap'],
  },
  {
    id: 'small-numbers',
    title: 'Small numbers',
    summary: 'Rates based on fewer than 20 events are flagged as unstable.',
    body: [
      'A rate computed from fewer than 20 deaths or cases is flagged small_numbers and marked with an asterisk in charts. With so few events its relative standard error exceeds about 22%, so year-to-year or region-to-region differences are often chance.',
      'HealthWatch publishes only aggregate figures that the sources have already published. If finer-grained data (province, city or facility) are added, counts from 1 to 4 will be suppressed and marked suppressed, in line with the Data Privacy Act of 2012 (Republic Act No. 10173).',
    ],
    keywords: ['small numbers', 'unstable', 'suppression', 'privacy', 'fewer than 20'],
  },
  {
    id: 'surveys',
    title: 'Survey estimates',
    summary: 'NDHS figures are sample-survey estimates with sampling error; compare survey rounds, and treat regional estimates with care.',
    body: [
      'Maternal and child health figures such as childhood mortality, skilled birth attendance, facility births and immunization coverage come from the National Demographic and Health Survey (NDHS), a household sample survey run by the PSA. Each figure is an estimate with sampling error, flagged survey.',
      'Survey rounds are years apart (2003, 2008, 2013, 2017, 2022 and 2025 here), so lines between rounds show the direction of change, not what happened in between. For childhood mortality, regional rates refer to a longer reference period before the survey than national ones, to reduce sampling error; they are still less precise than national rates.',
    ],
    keywords: ['survey', 'ndhs', 'sampling error', 'sample', 'demographic and health survey'],
  },
  {
    id: 'modelled',
    title: 'Model-based estimates',
    summary: 'WHO, World Bank and UN estimates are built for international comparison, include cases never reported, and are revised.',
    body: [
      'Some series are model-based estimates, flagged modelled: for example tuberculosis incidence (including cases never diagnosed), new HIV infections estimated with the AIDS Epidemic Model and Spectrum, WHO estimates of life expectancy and obesity, and World Bank series compiled from UN inter-agency groups. They combine surveys, registration data and statistical models to estimate the true burden, including cases that are never diagnosed or reported.',
      'They are therefore usually higher than notified or registered counts and are not directly comparable with them. Each new edition revises the whole series, so compare figures from the same edition, as published together here.',
    ],
    keywords: ['modelled', 'modeled', 'model-based', 'who', 'world bank', 'estimates', 'revised'],
  },
  {
    id: 'registration',
    title: 'Registered births and deaths',
    summary: 'Civil registration counts depend on registration completeness and timeliness; recent years may be preliminary.',
    body: [
      'Births and deaths are those registered with local civil registrars and compiled by the PSA, by place of usual residence. Registration is not complete everywhere: some deaths, particularly in BARMM and remote areas and of infants, are never registered, so counts and rates understate mortality there.',
      'Late registrations are added over time, so the latest years can rise in later releases. Figures the PSA marks preliminary or revised carry those flags.',
    ],
    keywords: ['registration', 'civil registration', 'crvs', 'registered deaths', 'completeness', 'preliminary'],
  },
  {
    id: 'trends',
    title: 'Trends and change',
    summary: 'Change is computed only between published values; gaps are not filled. Indexing and moving averages are labelled.',
    body: [
      'Change from the previous period is given as a percentage, or in percentage points for figures that are themselves percentages. Compound annual growth over a span is ((last ÷ first)^(1 ÷ years) − 1). For weekly observations, elapsed years are the number of days between the two dates divided by 365.2425. A trailing moving average of n periods is shown only where n consecutive values exist.',
      'The indexed view sets each line to 100 in the first period all lines share, so series with different levels can be compared by their change. Missing periods are never interpolated: a line breaks where data are missing.',
    ],
    formula: 'change % = (vₜ − vₜ₋₁) ÷ vₜ₋₁ × 100; CAGR = (v_last ÷ v_first)^(1 ÷ years) − 1; index = 100 × vₜ ÷ v₀',
    keywords: ['trend', 'change', 'yoy', 'year-on-year', 'cagr', 'moving average', 'index'],
  },
  {
    id: 'funding',
    title: 'Health facility funding',
    summary: 'Allocations for health facilities in three versions of the FY2027 budget, checked against the official documents; compared, never added.',
    body: [
      'The Department of Health’s Health Facilities Enhancement Program (HFEP) is shown facility by facility and component by component (infrastructure, medical equipment, motor vehicles) in the National Expenditure Program (the President’s proposal), the House bill (HB 10858, third reading) and the Senate Committee on Finance’s report, whose Annex A-2 lists its amendments. The amounts are allocations, not releases or spending. The enacted FY2027 General Appropriations Act is not in these sources.',
      'The figures are the HFEP rows of BetterGov Budget’s Senate committee report dataset (People’s Budget Coalition × BetterGov.PH, CC BY 4.0), which pairs the rows of the three documents by facility and component and marks its figures as under citizen review. HealthWatch archives the file, checks its SHA-256 against the one BetterGov publishes, and stops the build if any row’s arithmetic or status disagrees with its amounts, if a row is duplicated, or if the rows do not add up to the totals printed in the documents. The one exception is a ₱140,000 error in the NEP’s own Metro Manila subtotal, which is reported rather than copied.',
      'Every amount was also found, independently, on the page of the official document it cites, with its facility name and in its column. Where a facility name was unreadable in the source dataset (from a scanned NEP), the name is corrected from the document and the correction is shown; amounts are never changed.',
      'The Senate committee report’s amount for a facility is the House bill amount plus the committee’s amendment. Its “cut”, “reduced”, “raised”, “added” and “restored” labels are BetterGov’s comparison of the documents; as BetterGov notes, a classification alone does not establish irregularity or wrongdoing by anyone.',
    ],
    formula: 'Senate committee report = House bill + Annex A-2 amendment; bridge: earlier total + Σ changes = later total',
    keywords: ['budget', 'hfep', 'funding', 'allocation', 'nep', 'gab', 'house bill', 'senate', 'appropriations', 'health facilities'],
  },
  {
    id: 'maps',
    title: 'Maps and comparisons',
    summary: 'Maps show rates and shares, never raw counts, in five quantile classes of one colour. Association is not causation.',
    body: [
      'Choropleth maps shade regions by rates or shares only, because counts mostly reflect population size. Values are grouped into five quantile classes (about the same number of regions in each), from light to dark; areas with no figure are hatched. Counts are shown as circles sized by area.',
      'Scatter charts show whether two measures tend to move together across regions. A pattern is an association, not evidence that one causes the other: regions differ in many ways at once. Figures of different kinds (registered counts, survey estimates and model-based estimates) are not mixed in one comparison without saying so.',
    ],
    keywords: ['map', 'choropleth', 'quantile', 'scatter', 'correlation', 'causation', 'comparison'],
  },
  {
    id: 'versions',
    title: 'Versions and corrections',
    summary: 'Every build has a data version; sources are re-read on each refresh, and corrections are logged publicly.',
    body: [
      'The open data carry a version and a build date, and each dataset records when it was retrieved and when its source last updated it. Pages show how recent their figures are; when the site is used offline, saved data are marked as possibly out of date.',
      'Errors reported through the Report a data issue page are checked against the source; corrections are recorded in the public changelog and issue tracker.',
    ],
    keywords: ['version', 'updates', 'freshness', 'corrections', 'changelog'],
  },
];

export function findMethod(q: string): MethodTopic[] {
  const s = q.trim().toLowerCase();
  if (!s) return METHODOLOGY;
  const exact = METHODOLOGY.find(m => m.id === s);
  if (exact) return [exact];
  return METHODOLOGY.filter(m => m.keywords.some(k => k.includes(s) || s.includes(k)) || m.title.toLowerCase().includes(s));
}
