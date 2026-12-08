# Changelog

All notable changes to HealthWatch: the site, the API and MCP server, and the data. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/); the API follows semantic versioning within `/api/v1/`, and the data bundle carries its own version (`data_version` in every API response).

Data revisions (a published figure that changed because the source revised it, or because we corrected a mistake) are listed under **Data**, with the indicator, area and period.

## [Unreleased]

### Data

- Data version 1.1.1 adds caveats to four indicators where the source series breaks, and changes no values. Government health workers and their density (`gov_health_workers`, `gov_health_worker_density`): government nurses rise from 5,975 in 2018 to 15,111 in 2019, which the PSA table does not explain. World Bank physicians (`intl_physicians`) and nurses and midwives (`intl_nurses_midwives`) per 1,000 fall from 1.24 to 0.54 and from 5.53 to 2.65 between 2009 and 2010, which the World Bank does not explain. See `docs/audits/data-qa.md`.
- Data version 1.1.0 adds health facility funding (HFEP 2027) from two new sources: BetterGov Budget's Senate committee report dataset (`bettergov-hfep-2027`) and the Senate Annex A-2 (`senate-cr-2027-annex-a2`). No health statistics change.
- Data version 1.0.2: barangay health stations (`barangay_health_stations`). The PSA table marks regions that did not report with "-", which it defines as nil or zero, and its national totals for those years add up only the regions that reported. Regions II, MIMAROPA, VII, VIII, IX, XI, XII and XIII in 2009, Region XI in 2010 and Region XIII in 2013 are now not available instead of 0, and the national totals for 2009 (9,813 published, against 17,018 in 2008), 2010 (17,297) and 2013 (18,581) are not shown because they leave those regions out. The published totals are listed in the data quality report.
- Data version 1.0.1 preserves positive 2024 crude and age-standardised cause-specific death rates and their interval precision for the Philippines and its regions. Earlier exports rounded these rates to one decimal place and labelled some small positive rates as zero. Source death counts are unchanged.
- Causes of death (`deaths_by_cause`, `cause_death_rate`, `age_standardized_death_rate`): each cause is now filed under its immediate parent in the ICD-10 Mortality Tabulation List 1. Land, water, air and other transport accidents (1-096a–d) are under transport accidents (1-096), and COVID-19 virus identified and not identified are under COVID-19 (U07.1–U07.2) rather than the row above it. Meningitis (1-059) has its ICD-10 codes (G00, G03) in its own field instead of its name. This changes grouping and labels only; the last of these fixes changed no published value.

### Added

- `tests/source-trace.test.ts`: 55 tests, independent of the build, that trace every published PSA, World Bank, WHO and OpenDengue figure to its archived source and recompute every derived rate. `docs/audits/data-qa.md` reports the audit of 8 December 2026.
- Health facility funding (`/healthcare-capacity/facility-funding/`, English and Filipino): the DOH Health Facilities Enhancement Program for FY2027, facility by facility and component by component, in the NEP (₱14,472,519,000), the House bill HB 10858 (₱10,021,659,000) and the Senate committee report (₱15,513,059,000). Totals by version and component, bridges from each version to the next, regions (chart and map), kinds of facility, the largest Senate changes, a searchable table of every facility with a link to the page of each official document that prints its amount, and the printed totals the rows were checked against. Allocations, not spending; the versions are compared, never added; the enacted GAA and releases are marked as not covered. Data: People's Budget Coalition × BetterGov.PH (BetterGov Budget), CC BY 4.0, under citizen review, with its disclaimer kept.
- API `/api/v1/funding/hfep` and `/api/v1/funding/hfep/facilities` (JSON and CSV), MCP tool `get_health_facility_funding`, open data `/data/v1/funding/hfep-2027.{csv,json}`, and a summary in `llms.txt`.
- HFEP pipeline (`scripts/lib/hfep.ts`): the BetterGov file must match its published SHA-256 and manifest, every row's arithmetic and status must agree with its amounts, every amount must cite its page, and the rows must add up to the totals printed in the official documents, or the build stops. `scripts/verify-hfep-pages.ts` checks every amount on the page it cites; `docs/audits/hfep-verification.md` records the results, including a ₱140,000 error in the NEP's own Metro Manila subtotal and the HFEP explorer's reversed signs for two Senate cuts (used only to cross-check). `tests/funding.test.ts`.
- `ingest`: PDF documents can be archived, and a file whose SHA-256 differs from the one its publisher states is refused.
- `docs/audits/data-accuracy.md`: an audit that traces every published figure to its archived source, recomputes every derived rate and checks the site, API and MCP server against each other.
- Home page: the top five communicable and top five non-communicable causes of death in the latest year of registered deaths (2024), ranked by deaths or by age-standardised death rate. Each disease shows its deaths, share of all deaths, change since the previous year, crude and age-standardised rates with 95% intervals, its trend, a regional map, and related figures from other sources (cases, incidence, prevalence) with their own period and source. The ranking method, the causes in each group and those left out (sepsis, residual groups, ill-defined causes) are stated beside it; ranks 1–10 are in a table. The two lists are also in `llms.txt`, `llms-full.txt` and the page's structured data.
- `tests/diseases.test.ts`: every dashboard figure equals its source observation, and the ranking reproduces the PSA's own order of leading causes for the year both tables cover. `tests/query.test.ts`: the cause hierarchy (sub-causes under their cause; no level smaller than the rows under it).
- API and MCP: `/mortality` rows carry `parent`, and `level` can be `subcause` (land, water, air and other transport accidents under transport accidents; COVID-19 virus identified or not under COVID-19). Sub-causes are returned only with `level=all`. `chapter` is always the ICD-10 chapter or special code at the top.
- `tests/design-system.test.ts`: rejects rounded corners, off-scale type sizes and chart motion outside the reduced-motion guard.

### Changed

- Square-edged design language across the site: no rounded corners on cards, buttons, inputs, selects, checkboxes, menus, dialogs, badges, tooltips or chart marks. Shared component classes (`hw-btn`, `hw-seg`, `hw-badge`, `hw-toolbar`, `hw-label`, `hw-tip`, `hw-popover`) give every control the same dimensions and states.
- One type scale (12–30 px plus fluid display sizes) and sentence-case labels; JetBrains Mono only for code and identifiers.
- Contrast: darker fourth-level ink in both themes; a new control-border colour that meets 3:1 on every surface; text on treemap tiles uses per-series inks with 4.5:1 or more.
- Charts: bars grow from the baseline, points scale in and lines draw once when a chart first scrolls into view; after that, changing a filter, sort or view moves marks to their new place instead of redrawing. Bars, points and rows move by transform and opacity; nothing moves under reduced-motion, and the server render is the final state. In the larger charts (ranked bars, maps, heatmaps, trends, treemaps, ridgelines, weekly cases) hovering moves one highlight instead of re-rendering every mark.
- Charts on narrow screens: fewer axis ticks on bar charts, scatter axis titles fit the plot, small-multiple axis text no smaller than 11 px.
- Menus, the search dialog and the disclaimer are solid surfaces; only the sticky navigation bar is translucent.
- Footer: "A project of" is now followed by the official BetterGov.PH logo (from `branding/`, unaltered) instead of the name in text, linking to bettergov.ph in a new tab.

### Fixed

- `ingest` reported a dataset as changed when the source returned the same JSON with its fields in a different order, so the weekly refresh proposed reviews with nothing to review. JSON is now compared by content.
- The header scrolled sideways on 320–400 px screens; the menu button is now icon-only there (its label stays available to screen readers).
- Select boxes drew their chevron over the selected value.
- Form fields on small screens use 17 px text, so iOS no longer zooms the page when a field takes focus.
- The search field now shows a focus indicator.
- Repeated interval note under the disease-comparison chart.
- Transport deaths were counted twice in the Mortality page's treemap, and transport sub-causes (and the two COVID-19 sub-codes) were listed beside the cause they belong to in `/api/v1/mortality?level=cause`, the MCP `get_mortality_statistics` tool, regional leading-cause lists and region profiles.
- The disclaimer dialog drew its logo at the default height instead of the smaller one it asks for.
- On Filipino pages, the English names and descriptions at the top of condition, indicator and dataset pages are marked as English, so screen readers pronounce them correctly.
- Number tiles no longer show a percentage change between survey rounds (for example NCR under-five mortality "+90.0% vs 2022"): regional NDHS rates cover overlapping 10-year windows and are published without intervals, so the change may be sampling noise. Indicator pages still show each round.
- MCP tools reject arguments they do not take instead of ignoring them: `compare_disease_rates` with `geo` (it takes `geos`) returned the national rate, and `get_historical_health_trends` with `from` returned the whole series. Tool input schemas now set `additionalProperties: false`.
- `/api/v1/mortality` answers an unknown `cause` with 404 `unknown_cause`, as `/compare` does, instead of an empty list.
- Indicator caveats: the institutional population is about 0.4% of the 2024 census population (0.36%), not 0.3%; the World Bank probability of dying from NCDs between 30 and 70 was 25–32% in 2018–2021, not "about 25%".

### Removed

- 29 interface strings that no page used, from both languages.

## [1.0.0] - 2026-12-05

First public release.

### Added

- Static site in English and Filipino: national overview, disease surveillance, infectious diseases, non-communicable diseases, mortality, healthcare capacity, 18 regional profiles, map explorer, historical trends, disease comparison, indicator, condition and dataset pages, open data, developer portal, methodology, sources, research, about, FAQ, privacy, terms, accessibility and disclaimer.
- First-visit medical and data disclaimer, also available from every footer and at /disclaimer/.
- Charts with data tables, source lines, kind-of-figure badges, downloads and keyboard access; light and dark themes; offline use of previously visited pages (PWA).
- Data pipeline: archived sources with SHA-256 provenance, validation, cross-table reconciliation and a published quality report.
- Computed figures: age-standardised death rates (WHO World Standard Population) with 95% intervals, cause-specific death rates, and hospital beds per 10,000.
- Open data in CSV, JSON, Excel, Parquet and GeoJSON.
- REST API `/api/v1/` (OpenAPI 3.1) and a read-only MCP server at `/mcp` with 11 tools, 3 resources and a citation prompt.
- `llms.txt` and `llms-full.txt`; structured data (schema.org) on every page.
- Tests: statistics, data integrity, API contract, MCP interoperability, disclaimer wording, i18n, end-to-end, accessibility (axe, both themes) and responsive layout; post-build site audit.

### Data

- Data version 1.0.0: 98 indicators, 36,544 observations, 80 source datasets (see docs/source-registry.md).
- SDG 3.5.2 (alcohol consumption) is not published: the source table's figures do not match its indicator definition (see docs/audits/data-quality.md).
- OpenDengue national dengue counts are shown with citation but excluded from bulk downloads because the licence is not stated.
