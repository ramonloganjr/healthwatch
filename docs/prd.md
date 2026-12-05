# Product requirements: HealthWatch 1.0

## Problem

Philippine health statistics are published by many bodies (the Philippine Statistics Authority, the Department of Health and its bureaus, the Food and Nutrition Research Institute, WHO, the World Bank) in different formats, places and release cycles. Finding a figure, knowing what kind of figure it is, comparing regions fairly and citing the source correctly takes expertise and time. Secondary sites often drop the source, the period or the caveats, and some fill gaps with guesses.

## Purpose

An open, independent, bilingual platform that brings verified, attributed Philippine health statistics together, shows them clearly, explains their limits, and makes them reusable by people and machines, without ever inventing a figure.

## Users and needs

| User | Needs |
| --- | --- |
| Citizens, students | Plain-language overviews; "what does this mean"; Filipino |
| Journalists | Latest figure with source and period; regional comparisons; charts to cite; corrections log |
| Local government and health officers | Regional profile beside the national figure; capacity data; downloads |
| Researchers, epidemiologists | Provenance, methods, intervals, full series, bulk files, API |
| Civic technologists, developers | Stable API, OpenAPI, open files, MCP server for AI tools |
| AI assistants and answer engines | Machine-readable pages, llms.txt, MCP tools that return sources and limits |

## Requirements

### Data integrity (must)

- Only figures from archived, attributed public sources, or computed from them by a published formula.
- Each figure is labelled: administrative count, census, survey estimate, modelled estimate, projection, or derived.
- Missing is never zero; the reason is shown.
- Source, period, unit, licence and retrieval date travel with every figure: on pages, in files, in the API and in MCP answers.
- Every build validates the data and publishes a quality report.

### Content (must)

The pages listed in the README, in English and Filipino; condition pages that say what the data can and cannot show; methodology, sources, datasets, research and citation guidance; the medical and data disclaimer before first use and on every page footer.

### Interaction (must)

Charts with filters, tooltips, legends, full-screen, data tables and downloads; a map explorer, trends explorer and comparison tool that keep their state in the URL; search.

### Openness (must)

CSV, JSON, Excel, Parquet and GeoJSON downloads; a versioned REST API with OpenAPI 3.1; a read-only MCP server; MIT code and documented data licences.

### Quality (must)

WCAG 2.2 AA; light and dark themes; mobile first; Core Web Vitals targets LCP ≤ 2.5 s, INP ≤ 200 ms, CLS ≤ 0.1; works offline for pages already visited; strict security headers; no tracking.

### Non-goals (1.0)

- Real-time surveillance or alerts: HealthWatch republishes released data, with dates.
- Individual-level or facility-level patient data of any kind.
- Forecasts or model estimates of its own, beyond simple documented derivations.
- Medical advice.

## Success measures

- Zero figures without source and period (enforced by tests).
- Zero unresolved data-integrity errors at build; every quality warning explained.
- Zero axe WCAG 2.2 A/AA violations on audited pages in both themes.
- Corrections acknowledged and logged in the changelog.

## Constraints and risks

| Risk | Mitigation |
| --- | --- |
| Sources change format or URL | Archived originals with hashes; ingestion fails loudly; weekly refresh opens a reviewed pull request |
| Under-registration of deaths (notably BARMM) | Caveats on every mortality view and in API notes; registration is named as a cause of regional differences |
| Licences unclear | Licence per dataset; unclear licences excluded from bulk downloads |
| Misreading of survey or modelled figures | Kind-of-figure badges, intervals, methodology links, interval-overlap guidance |
| Re-identification from small counts | Aggregates only; small-number flags; source suppression kept |
| Translation quality | Filipino marked as draft until reviewed by native speakers |
