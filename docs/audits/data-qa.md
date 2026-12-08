# Data QA audit

Audit of 8 December 2026, data version 1.1.1 (36,544 observations, 98 indicators, 82 archived source datasets). It repeats the [data accuracy audit](data-accuracy.md) of 5 December against today's sources and adds checks for integrity, consistency, completeness and pipeline reliability. Most of these checks are now permanent tests in `tests/source-trace.test.ts`, so every build repeats them.

The standard is zero errors: every published figure equals its authoritative source, or is a documented calculation from it, and no missing value reads as zero.

## Result

No published value was wrong. Nothing in the dataset needed correcting.

The audit made three changes:

| ID | Finding | Change |
| --- | --- | --- |
| QA-1 | Two series breaks in source data were published without a warning: government nurses (PSA) and physicians, nurses and midwives per 1,000 (World Bank). The values match their sources, but a reader comparing years across the break would be misled. | Caveats added to four indicators (data version 1.1.1) |
| QA-2 | The weekly data refresh reported WHO datasets as changed when only the order of fields in the JSON response had changed. Every refresh opened a review for no change in the data. | `ingest` now compares JSON by content, so a reordered file is logged as unchanged |
| QA-3 | The checks in the 5 December audit were one-off scripts. | They are now 55 tests in `tests/source-trace.test.ts`, run by `npm test` and in CI |

One problem outside the dataset remains open: see [Pipeline](#pipeline).

## Accuracy: every figure against its source

The tests read the archived files in `data/raw/` with their own PC-Axis reader, their own region matcher and their own copy of the WHO World Standard Population. They share no code with the build, so a bug in the build cannot hide itself.

| Check | Coverage | Result |
| --- | --- | --- |
| Archived files are the files their provenance records describe (SHA-256, size, dataset metadata) | 82 of 82 datasets | All match |
| Archived files are still what the publishers serve: a fresh `npm run data:ingest` on 8 December | 82 datasets | No revisions: 82 unchanged, 5 of them only reordered (QA-2) |
| Every published PSA value is a cell of its source table, under its region | 45 PSA OpenSTAT tables, derived figures excluded | All present |
| Male and female values are under the right sex | All sex breakdowns | All match |
| Key tables copied cell for cell, by row and column label: deaths by cause (2023, 2024), deaths and births by region, vital events, bed capacity, census | At least 6,775 numeric cells | All match |
| National totals against the sum of regions | All PSA tables with both | Every gap is explained by rows that are not regions (abroad, not stated) or, for the census, by the embassy counts in the table's notes |
| World Bank values by country and year, in both directions (nothing extra, nothing missing) | 11 countries | All match exactly |
| WHO GHO values and uncertainty intervals | All WHO indicators | All match exactly |
| OpenDengue weekly and annual counts | All dengue series | All match exactly |
| Crude death rates by cause (deaths ÷ 2024 census × 100,000) | All causes and regions, 2024 | All recompute exactly; zero only where deaths are zero |
| Age-standardised death rates, 95% intervals and small-number flags | All causes and regions, 2024 | All recompute exactly |
| Hospital beds per 10,000, with Regions VI and VII on the boundaries of the bed table | 108 rates | All recompute to the stored 2 decimal places |
| HFEP 2027 funding | Every facility row | Covered by `tests/funding.test.ts`; the BetterGov file still matches its published SHA-256 |

## Integrity and consistency

The build (`scripts/build-data.ts`) stops on any of these, and none occurred:

- an unknown indicator, area or breakdown;
- a value from a dataset not registered for its indicator;
- a status that does not match its value;
- a negative value;
- a malformed period;
- an interval that does not contain its value;
- the same value twice in one table.

The build also compares every figure that two tables both publish: 115 figures, no disagreements.

Separate checks for this audit found:

- no duplicate observations across the bundle;
- no percentage above 100 that the source does not itself publish;
- male and female values that add up to the total wherever the source gives all three;
- ownership breakdowns (public and private) that add up to the total.

The site, API and MCP server read the same bundle. The 5 December cross-check of the three still holds: the API tests run against today's bundle and pass.

## Completeness

- Every regional series has every region in its latest period, or the gap is the source's own and is listed in the [data quality report](data-quality.md).
- Every indicator has a definition, unit, source, licence and period.
- Missing values carry their status (not available, suppressed, not applicable). None are stored as zero. The barangay health station years fixed in data version 1.0.2 remain correct.

## Plausibility: large changes from one year to the next

44 series change by more than half from one period to the next. Each was checked against its source table:

- **All 44 are faithful to the source.** Most are:
  - rounding of very small rates;
  - malaria, which swings with outbreaks;
  - WHO's modelled suicide estimates;
  - the World Bank maternal mortality ratio in 2021;
  - PSA fetal deaths in 1998.
- **Two are breaks in how the source counts, not real changes (QA-1).** These now carry caveats on the site, in the API and in the data dictionary:
  - Government nurses (PSA): 5,975 in 2018, then 15,111 in 2019 (0.56 to 1.40 per 10,000). The source table does not explain the jump.
  - World Bank physicians and nurses: physicians per 1,000 fall from 1.24 in 2009 to 0.54 in 2010, and nurses and midwives from 5.53 to 2.65. The World Bank does not explain the break.

## Pipeline

**Fixed: false changes (QA-2).** WHO's API sometimes returns the same records with their fields in a different order. `ingest` compared bytes, so it saw a change, and the weekly refresh workflow opened a review with nothing to review. The workflow branch of 7 December held only such reorders. `ingest` now compares the JSON with its keys sorted, logs `= id unchanged (same content, reordered)` and keeps the archived file.

**Open: the weekly refresh cannot open its review.** The GitHub workflow fails at its last step because the repository does not allow GitHub Actions to create pull requests. Until that setting is enabled (Settings → Actions → General → Workflow permissions → "Allow GitHub Actions to create and approve pull requests"), source revisions are caught only when someone runs `npm run data:ingest` by hand. This audit did that on 8 December and found no revisions.

## Checks run

| Command | Result |
| --- | --- |
| `npm run data:ingest` | 82 datasets, 0 changed |
| `npm run build` (data, docs, site, site audit) | 0 errors; 6 warnings and 14 notes, all source quirks listed in the data quality report; 521 pages pass the site audit |
| `npm run check` | 0 errors |
| `npx vitest run` | 198 tests pass, including 55 source-trace tests |
| `npx playwright test` | 100 pass, 1 skipped |

## What this audit cannot verify

- **Whether a publisher's own figures are right.** The audit proves that HealthWatch matches PSA, WHO, the World Bank and OpenDengue. It cannot prove that those sources are correct. Where they contradict themselves (a break in a series, a total that does not add up), the site says so.
- **Revisions after 8 December 2026.** Until the refresh workflow can open its review, rerun `npm run data:ingest` before relying on the data being current.
- **BetterGov Budget's citizen review of HFEP rows.** The rows are checked against the official documents (see the [HFEP verification](hfep-verification.md)). Corrections BetterGov makes later arrive only through a new download.
