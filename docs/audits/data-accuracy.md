# Data accuracy audit

Audit of 5 December 2026, data version 1.0.2 (sources retrieved 4 December 2026). Data accuracy is the acceptance criterion: every published figure must equal its authoritative source, or be a documented calculation from it, with the right denominator, unit, period, area and precision, and a missing value must never read as zero.

## How it was checked

The checks were independent of the build: they read the archived source files in `data/raw/` with a separate PC-Axis reader, a separate mapping of region and cause labels, and a separately typed WHO World Standard Population, then compared the result with `src/generated/site.json`, the built pages, the REST API and the MCP server.

| Check | Coverage | Result |
| --- | --- | --- |
| Archive integrity: SHA-256 and size of each archived file against its provenance record and dataset metadata | 80 of 80 datasets | All match |
| PSA values present in their source table | 21,657 published PSA values (45 tables), derived figures excluded | All present |
| PSA values in the right cell, looked up by row and column label | 6,691 cells: deaths by cause (2023, 2024), deaths and births by region, vital events, bed capacity; 76 census and 1,083 household-population cells | All match |
| Sex breakdowns under the right sex | 4,954 values | All match |
| Regional values under the right region | 20,929 values | All match (after the fix in DA-1) |
| World Bank values by country and year | 8,797 values, 11 countries | All match (stored to 6 decimal places) |
| WHO GHO values and uncertainty intervals | 465 values | All match |
| OpenDengue weekly and annual counts | 212 values | All match |
| Crude cause-specific death rates, 2024 (deaths ÷ 2024 census × 100,000) | 2,204 rates | All match exactly; zero only where deaths are zero |
| Age-standardised death rates, 95% intervals and small-number flags | 2,204 rates | All match exactly |
| Hospital beds per 10,000 (2020 and 2024, Regions VI and VII on pre-2024 boundaries, including Bacolod City) | 108 rates | All match to the stored 2 decimal places |
| Home-page dashboard: ranks, counts, shares, changes, group totals | 10 causes, 2 groups, both orders | All match a ranking recomputed from the raw tables |
| Units, labels and denominators against each source's definition | 98 indicators | Correct; three source quirks already carry caveats (DA-7) |
| Figures typed into page text and caveats | All views, i18n strings and registries | Two corrected (DA-5, DA-6); "about 4–6", "about 22%" relative standard error verified |
| Number tiles on the home, topic and region pages | 64 tiles on 9 pages | Values, units and periods correct; misleading change labels fixed (DA-2) |
| Maps never shade raw counts | 140 maps | None do |
| Bar and trend scales | Code review | Bars start at zero; trend lines place periods by date and break at gaps; missing values show their status, never a zero bar |
| API: valid, invalid and empty requests | 28 requests across all endpoints, plus POST | Clear 4xx errors with hints; one inconsistency fixed (DA-4) |
| MCP: invalid and empty calls | 10 calls across all tools | Errors returned as tool errors with hints; silent argument loss fixed (DA-3) |
| Same question through the site, API and MCP | National deaths 2024, leading causes, NCR pneumonia ASDR with interval, NCR region profile, crude pneumonia rate | Identical values, units, periods and sources |

## Findings

Severity: **high** could mislead a reader about a figure; **medium** could return a different figure from the one asked for; **low** an inconsistency or wording error with little effect.

### DA-1 (high): unreported regions shown as zero barangay health stations, and incomplete national totals

- **Source:** PSA OpenSTAT Table 9.19, `data/raw/psa-openstat/psa-barangay-health-stations.px`. Its note defines "-" as "Nil or zero".
- **Expected:** a region that did not report is missing, not zero; a national total that leaves regions out is not a national figure.
- **Observed:** eight regions had "-" in 2009 (II, MIMAROPA, VII, VIII, IX, XI, XII, XIII), Region XI in 2010 and Region XIII in 2013, and the site showed them as 0 stations. The 2009 national total (9,813, against 17,018 in 2008 and 17,297 in 2010) is exactly the sum of the regions with figures, as are the 2010 (17,297) and 2013 (18,581) totals. No other PSA table has a "-" between two figures of 20 or more in adjacent years.
- **Impact:** charts and tables showed MIMAROPA, for example, falling from 689 stations to 0 and back to 763, and the national line almost halving in 2009.
- **Reproduce (before the fix):** open `/indicators/barangay_health_stations/`, or `GET /api/v1/statistics?indicator=barangay_health_stations&geo=PH,mimaropa&from=2008&to=2010`.
- **Fix:** `unreportedRegions()` in `scripts/build-data.ts` treats "-" as not reported in this table wherever the national total equals the sum of the other regions (the build stops if a table's totals do not support that reading). Those regions and national totals are now not available; the published totals are listed in the data quality report, and the indicator caveat explains why.
- **Retest:** the chart now breaks at 2009, 2010 and 2013; `tests/data-integrity.test.ts` checks the statuses and that every published national total equals the sum of its regions.

### DA-2 (high): number tiles showed percentage changes between survey rounds

- **Source:** PSA SDG tables 3.2.1, 3.2.2, 3.2.s1 and others from the National Demographic and Health Survey. Their notes say regional rates cover the 10 years before each survey (national rates, 5 years).
- **Expected:** no implied trend where the data cannot support one.
- **Observed:** the NCR profile showed under-five mortality "19, 2025, +90.0% vs 2022" and infant mortality "+100.0% vs 2022"; BARMM showed −71.4% and −73.7%. The values match the source (NCR 10 → 19, BARMM 28 → 8), but the two rounds' 10-year windows overlap by about seven years, the estimates have sampling error that is not published with them, and the source flags some regional figures as based on 25–49 cases.
- **Impact:** a reader could take a change that may be sampling noise for a real doubling or collapse in child mortality.
- **Reproduce (before the fix):** open `/regions/ncr/` and read the under-five mortality tile.
- **Fix:** `StatTile.astro` shows no change label for survey estimates. The indicator pages still show each round, with the caveat.
- **Retest:** `tests/e2e/site.spec.ts` checks that the NCR under-five tile has no "vs" label while the registered-deaths tile keeps one.

### DA-3 (medium): MCP tools silently ignored arguments they do not take

- **Observed:** `compare_disease_rates` with `{ causes: "1-074", geo: "ncr" }` returned the national rate (53.8) instead of NCR's (50.9), because the tool's argument is `geos`; `get_historical_health_trends` with `from: "2030"` returned the whole series. The MCP SDK dropped unknown keys before the tool ran.
- **Impact:** an AI assistant could quote a figure for the wrong area or period. The response did name the area, but nothing flagged the mismatch.
- **Fix:** tool input schemas are strict (`additionalProperties: false`), so an unknown argument is a tool error that names it, as unknown parameters already are in the REST API.
- **Retest:** `tests/mcp.test.ts` checks the error, the corrected call (NCR, 50.9) and that every tool's schema is strict.

### DA-4 (low): `/mortality` returned an empty list for an unknown cause

- **Observed:** `GET /api/v1/mortality?cause=nope` returned 200 with no rows, while `/compare?causes=nope` returned 404 `unknown_cause`. An empty answer reads as "no deaths".
- **Fix:** `/mortality` (and `get_mortality_statistics`) return 404 `unknown_cause` with a hint.
- **Retest:** `tests/query.test.ts`.

### DA-5 (low): institutional population given as 0.3% in one caveat and 0.4% in another

- **Source:** 2024 census total population 112,729,484 and household population 112,325,293: the institutional population is 404,191, 0.36%.
- **Fix:** both caveats say about 0.4%.

### DA-6 (low): World Bank NCD mortality probability described as "about 25%"

- **Source:** World Bank SH.DYN.NCOM.ZS for the Philippines: 25.0 (2018), 25.3 (2019), 24.9 (2020), 31.9 (2021).
- **Fix:** the `ncd_mortality_30_70` caveat now says 25–32% in 2018–2021.

### DA-7 (no change needed): source unit labels that differ from their definitions

Verified against each table's definition, and already explained in the indicator caveats:

- SDG 3.6.1 road traffic deaths: unit field "percentage", definition and values per 100,000 population.
- SDG 3.4.1 NCD mortality: unit field "percentage", values match deaths per 1,000 population aged 30–70 (a recomputation from 2024 deaths and population gives 4.7, against the PSA's 5.0 for 2023).
- SDG 3.3.3 malaria incidence: the denominator is the population at risk, as the site's unit says, not the whole population.

## Checked and left as they are

- **Population growth rates** count whole years between census labels (2010 to 2024 = 14 years); the census dates (1 May 2010, 1 July 2024) are 14.2 years apart, so the API's compound growth for 2010–2024 is 1.435% a year against 1.41% on exact dates. This follows the documented rule for annual periods.
- **`/hospitals` with a year that has no data** returns the latest year with a note ("No figure for 1900; showing 2024"), and its `period` field gives the year shown.
- **Rates in the API and open data carry full floating-point precision** (since data version 1.0.1) so that small rates are not rounded to zero; pages round them to the indicator's decimals and show rates below that precision as "<0.1".
- **Map legends** give each class as "low–high"; a value equal to a boundary falls in the lower class.
- **Leading causes of death, 2023:** the PSA's ranked table and its full cause table agree for every cause in both.

## Cannot be verified

- **Revisions since retrieval.** Every figure was checked against the archived copy retrieved on 4 December 2026, with its SHA-256. A source revised after that date will differ until the next refresh, which re-downloads every source weekly and opens a pull request for review.
- **Which NDHS figures rest on 25–49 cases.** The source notes say such figures are marked, but the PC-Axis export carries no cell markers, so they cannot be identified or flagged individually; the caveat says so.
- **Rates the PSA computes** (crude birth and death rates, leading-cause rates) use the PSA's own projected populations, which are not published with the tables. They are reproduced as published; only their consistency with the counts could be checked.
- **Modelled estimates** from WHO, the World Bank and UN agencies (life expectancy, maternal mortality, TB and HIV incidence and others) are reproduced exactly; the models behind them cannot be re-run.
- **The PSA page for provisional 2025 cause-of-death figures** linked from the home page refused automated requests (HTTP 403); its address could not be checked.

## Re-running

The automated parts run on every build and in CI: `npm run data:build` (validation, reconciliation and the quality report), `npm test` (including data integrity, the dashboard, the cause hierarchy, the API and the MCP server) and `npm run test:e2e`. The cell-by-cell comparisons with the raw files described above were run separately for this audit.
