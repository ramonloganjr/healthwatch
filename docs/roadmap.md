# Maintenance and scalability roadmap

## Maintenance cadence

| When | What |
| --- | --- |
| Weekly (automated) | Data refresh workflow: re-download sources, rebuild, test, open a pull request if anything changed. Dependabot updates. |
| Each data pull request | Check changed figures against publishers; read the quality summary; changelog entry for revisions. |
| Monthly | Review open data issues and corrections; check source URLs still resolve; review CodeQL and audit findings. |
| Quarterly | Accessibility pass with a screen reader on the main journeys; review Filipino strings with native speakers; re-read the methodology for sources that changed their methods. |
| Yearly | Review licences of every source; review the disclaimer (change `DISCLAIMER_VERSION` if material); review the privacy statement. |
| On a new census or survey round | Add the round; re-base derived rates (for example the 2024 census for age-standardised rates); record boundary changes. |

## Next data (in priority order)

Each needs its source, licence and method checked before it is added. Planned and evaluated sources are listed on the Sources page and in [source-registry.md](source-registry.md).

1. Weekly notifiable-disease counts beyond dengue (DOH Epidemiology Bureau surveillance reports), where published in a reusable form.
2. Regional figures from the 2022 National Demographic and Health Survey with their confidence intervals.
3. Health workforce by cadre and region; PhilHealth coverage and claims, where published as open statistics.
4. Provincial detail for indicators the PSA already publishes by province, after a disclosure review for small areas.
5. Immunization coverage by region and antigen from administrative data, reconciled with survey estimates.

## Features

- Province-level maps (needs provincial boundaries and a disclosure review).
- Data version history: browse figures as they were at an earlier data version.
- Alerts by e-mail or feed when a source updates (opt-in, without accounts if possible).
- More chart types where data support them (funnel plots for comparing regional rates with control limits).
- Firefox and WebKit in the end-to-end suite; screen-reader regression scripts.

## Scaling

| Pressure | Signal | Response |
| --- | --- | --- |
| Bundle size | `site.json` above ~25 MB or build above a few minutes | Split the bundle by topic; load per-topic data in the API |
| Many observations (province or municipal) | Hundreds of thousands of rows | Query Parquet files with DuckDB inside the functions, or a managed PostgreSQL/PostGIS database fed by the same pipeline, keeping the API contract |
| API traffic | Rate-limit hits, function cost | Longer edge caching (responses change only on deploy); a shared rate-limit store; encourage bulk downloads |
| Many contributors | Review backlog | CODEOWNERS for data, methodology and translation; a data steward role |

## Governance

HealthWatch is a BetterGov.PH volunteer project. Decisions that change what figures mean (methods, sources, disclaimers) are recorded as decision records in [adr/](adr/) and announced in the changelog.
