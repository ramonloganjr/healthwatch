# Data engineering

How a figure gets from a publisher to the site, the files, the API and MCP answers.

## 1. Registry

`data/registry/` declares everything the pipeline knows:

| File | Declares |
| --- | --- |
| `sources.json` | Organisations: type, what they offer, access, status (ingested, planned, evaluated, reference) |
| `datasets.json` | Source datasets: where and how to download (`pxweb`, `worldbank`, `who-gho`, `zip-csv`, `file`), publisher, originator, licence, kind of estimate, geography, frequency |
| `indicators.json` | Indicators: id, label, unit, measure, topic, kind of estimate, definition, caveat, formula (if derived), SDG code, datasets in priority order |
| `conditions.json` | Diseases and conditions: ICD-10/ICD-11 codes, summary, data gaps, related indicators and causes of death |
| `regions.json` | The 18 regions with PSGC codes, slugs, names, island groups; international comparators |

## 2. Ingestion (`npm run data:ingest`)

`scripts/ingest.ts` downloads each dataset and archives the response byte for byte in `data/raw/`, with a provenance sidecar in `data/raw/provenance/`: URL, method, request body (for PX-Web queries), retrieval time, SHA-256, size and the source's own "last updated" stamp. Requests are retried with backoff. Nothing is transformed here, so every published figure can be traced to a hashed original.

## 3. Build (`npm run data:build`)

`scripts/build-data.ts`:

1. **Parses** PX files (PSA OpenSTAT, `scripts/lib/px.ts`), World Bank and WHO GHO JSON, and CSV inside ZIP archives.
2. **Resolves areas** to PSGC region codes (`scripts/lib/geo.ts`), handling renamed regions and the 2024 creation of the Negros Island Region. Rows that are not areas (residence abroad or not stated) are left out and logged.
3. **Turns source symbols into statuses**: a number becomes `ok` (or `zero`); each symbol a table defines maps to `not_available`, `not_applicable`, `not_yet_available` or `suppressed`; an undefined symbol is treated as not available and logged.
4. **Flags** values: `preliminary`, `revised`, `projection`, `survey`, `modelled`, `derived`, `small_numbers`, `boundary_change`.
5. **Validates** every value (see the checks in [audits/data-quality.md](audits/data-quality.md)). Errors stop the build.
6. **Reconciles** figures published in more than one table: the indicator's first-listed dataset wins; the others are compared with it and disagreements reported.
7. **Derives** documented figures:
   - cause-specific death rates per 100,000 (2024 registered deaths ÷ 2024 census population);
   - age-standardised death rates by direct standardisation to the WHO World Standard Population (normalised weights, 18 age groups, 85+ combined), with a Poisson-based 95% interval and a small-numbers flag below 20 deaths (`directStandardise` in `src/lib/stats.ts`, tested against hand-worked examples and the published per-million standard);
   - hospital beds per 10,000 population in census years.
8. **Writes** `src/generated/site.json`, `public/data/v1/` (observations in CSV, JSON, XLSX and Parquet; per-indicator series; per-dataset CSV; catalogues; manifest), `public/geo/` (TopoJSON and GeoJSON), and prints the quality summary.

Datasets whose licence is not stated are written to the series files (so the site can show them with citation) but left out of bulk files and per-dataset downloads.

## 4. Adding a source

1. Check the licence and the publisher's methodology. Record both.
2. Add the organisation (if new), the dataset and its indicators to `data/registry/`.
3. `npm run data:ingest -- <dataset-id>`; inspect the archived file.
4. Add parsing in `build-data.ts` if the format is new; map every area, breakdown and symbol (the build will tell you what it does not recognise).
5. `npm run data:build`, then `npm test` (data integrity) and `npm run docs:gen`.
6. Add the indicator to the relevant pages, check the charts, and describe the source in the pull request.

## 5. Refresh and review

The scheduled workflow re-downloads everything weekly and opens a pull request when a hash changes. Reviewers check the changed figures against the publisher, read the quality summary, and record revisions to already-published figures in the changelog.
