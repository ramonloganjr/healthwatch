# HFEP 2027 funding: verification against the official documents

Verification of 5 December 2026 of the health facility funding data on HealthWatch (`/healthcare-capacity/facility-funding/`, `/api/v1/funding/hfep`, MCP `get_health_facility_funding`). The acceptance criterion is that every amount is the one printed in the official document it cites.

## Sources

| Role | Document or dataset | SHA-256 |
| --- | --- | --- |
| Published data | BetterGov Budget, FY2027 Senate committee report dataset (`senate-2027-dataset.zip`, built 2026-11-21, commit `ceaf01a`), HFEP rows; People's Budget Coalition × BetterGov.PH, CC BY 4.0, under citizen review | `8352ac49…ff88d` (matches BetterGov's published value; the projects file matches BetterGov's manifest) |
| Senate committee report | Senate Committee on Finance, Committee Report on HB 10858, Annex A-2: DOH HFEP (born-digital PDF, 5 pages), archived in `data/raw/files/` | `87ff59ac…0e5dd` (matches BetterGov's published value) |
| House bill | HB 10858 (FY2027 GAB), third reading, Volume I-B, pp. 877–893, as hosted by BetterGov | `4cc0f17e…986b9` |
| NEP | FY2027 NEP, DOH Health Facilities Enhancement Program (scanned, 13 pages), as hosted by BetterGov | `da273672…c267d` |
| Cross-check only | HFEP 2027 Facilities Explorer (`hfep.simple-systems.dev`, repository `csiiiv/hfep_explorer_2027`, `data/csv/comp_final.csv`) | not published: no licence |

## Method

1. **Build checks** (every build, `scripts/lib/hfep.ts`): the archived file's SHA-256 must equal the published one; every row's amounts must be whole, non-negative pesos; `vs_house` and `vs_nep` must equal Senate minus House and Senate minus NEP; the status must describe the amounts; a row with an amount must cite the page that prints it; no two rows may be the same facility component with the same amounts; every region must be known; the rows must add up, by version and component, to the totals printed in the documents. Any failure stops the build.
2. **Page by page** (`scripts/verify-hfep-pages.ts`, run for this audit): for every amount, the cited page of the cited document was read with `pdftotext -layout`, and the facility's name had to appear with that amount, in its component's column. For the Senate, the amount checked is the amendment, which is what Annex A-2 prints.
3. **Cross-check** with the HFEP explorer: facility by facility, version by version.

## Results

| Check | Result |
| --- | --- |
| Printed totals, House bill (by component and total) | Infrastructure ₱5,990,046,000; equipment ₱3,900,913,000; vehicles ₱130,700,000; total ₱10,021,659,000: rows match exactly |
| Printed totals, Senate Annex A-2 amendments | Infrastructure +₱2,855,000,000; equipment +₱2,631,400,000; vehicles +₱5,000,000; total +₱5,491,400,000: rows match exactly, so the committee report is ₱15,513,059,000 |
| Printed totals, NEP | Infrastructure and vehicles match; equipment and the total differ by ₱140,000 (H-1) |
| Row arithmetic and status | 905 of 905 rows consistent |
| Amounts found on their cited page, with name and column | 1,283 of 1,298 automatically; the other 15 read by hand (H-4): all 1,298 confirmed |
| Cross-check with the HFEP explorer | NEP and House totals agree to the peso; Senate differences explained in H-3 |

## Findings

### H-1: the NEP's printed total is ₱140,000 more than its rows (document error, reported)

The NEP prints a grand total of ₱14,472,659,000, with ₱6,834,203,000 for equipment; its facility rows add up to ₱14,472,519,000 and ₱6,834,063,000. The difference sits in primary care equipment for Metro Manila: the printed subtotal (₱31,680,000, NEP p. 2) is ₱140,000 more than its 24 printed rows (₱31,540,000). ₱140,000 is the amount of the City of Navotas, Tangos Health Center, which the NCR total (₱31,820,000, p. 3) adds again under a separate "Navotas City" heading. HealthWatch publishes the rows and shows both figures; the build allows this difference only at exactly ₱140,000.

### H-2: one facility name unreadable in the source dataset (corrected, amounts unchanged)

BetterGov's NEP rows come from the scanned NEP, and one facility is named "cYanmGtalo Tab]". NEP p. 10 prints Governor Benjamin T. Romualdez General Hospital and Schistosomiasis Center (Leyte, Region VIII) with ₱10,000,000 infrastructure and ₱30,000,000 equipment, the row's amounts. HealthWatch shows the printed name and marks the correction on the page, in the API and in the open data.

### H-3: the HFEP explorer reverses two Senate cuts (cross-check; nothing published from it)

Annex A-2 p. 5 prints (100,000,000), a reduction, for the infrastructure of both Dr. Jose N. Rodriguez Memorial Hospital and Sanitarium (House ₱610,000,000 → Senate ₱510,000,000) and Valenzuela Medical Center (House ₱100,000,000 → ₱0), and +₱200,000,000 equipment for Valenzuela. BetterGov's dataset has these signs; the explorer's component columns record both as +₱100,000,000, which puts its Senate infrastructure ₱400,000,000 above the printed total (its total column is ₱200,000,000 above). Its notes acknowledge the Rodriguez sign only. It also splits facilities whose names are spelled differently in the NEP and the House bill (for example Angadanan, Las Piñas, Datu Halun Sakilan) into a "dropped" and an "inserted" row, where BetterGov pairs them.

### H-4: names spelled differently in the official documents (no change)

The 15 amounts not found automatically are all on their cited page, in the right column, under a different spelling: the Senate annex prints "Conception District Hospital" (House: Concepcion) and "Northern Samar Provincial Hospital" (House: North Samar); the scanned NEP reads "Heaith", "Medicai", "Paraiiaque", "Parafiaque", "lloilo", "Integragted", "Hospial", "Marihataq" and "Birthing Facility 11", and the NEP itself prints "Staion". HealthWatch keeps the names as the House bill prints them, as BetterGov does.

### H-5: program lines named differently in the NEP and the House bill (shown as printed)

The NEP's "5. Completion of Drug Abuse Treatment and Rehabilitation Centers" and the House bill's "5. Drug Abuse Treatment and Rehabilitation Centers" appear as separate lines, and state universities are "7.j" under "7. Other Health Care Facilities" in the NEP but "8. State Universities" in the House bill. They are not merged, because the documents do not say they are the same line; the page says so.

### H-6: the pairing of NEP and House rows is BetterGov's

The NEP → House bill movements depend on BetterGov's pairing of rows by facility name and component. A facility in only one version may be the same facility under another name; the chart says so. The House bill → Senate movements follow Annex A-2 row by row.

## Cannot be verified

- **That BetterGov's copies of the NEP and the House bill are the official publications.** The House bill and NEP pages were read from the copies BetterGov hosts (hashes above); they were not compared with copies from the DBM or the House of Representatives. The Senate annex is the copy whose hash BetterGov publishes; according to BetterGov, the committee report's files were prepared by the Senate's Legislative Budget Research and Monitoring Office on 19 November 2026 and shared with BetterGov on 20 November.
- **The legislative status after the committee report**: Senate floor amendments, the bicameral conference and the enacted FY2027 General Appropriations Act are not in these sources and are not shown.
- **Releases, obligations and spending**: not covered; the page and the API say so.
- **BetterGov's review status**: BetterGov marks the dataset as under citizen review. The checks above cover every HFEP amount and total, not its other programs.

## Re-running

`npm run data:build` runs the build checks. `npx tsx scripts/verify-hfep-pages.ts` (needs `pdftotext`) repeats the page-by-page check; it downloads the cited PDFs to a temporary folder.
