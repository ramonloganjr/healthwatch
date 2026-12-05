# HealthWatch

**by BetterGov.PH** · *Advancing Public Health Through Open Data.*

HealthWatch is an independent, open-source platform for Philippine health statistics. It covers mortality and causes of death, disease surveillance, maternal and child health, non-communicable diseases and healthcare capacity, drawn from official Philippine and international sources. Every figure shows its source, period, unit and kind of estimate (official count, census, survey, modelled, projection or computed), and nothing is estimated where the data are missing.

- Website: https://healthwatch.bettergov.ph/ (English) and https://healthwatch.bettergov.ph/fil/ (Filipino)
- Open data: CSV, JSON, Excel, Parquet and GeoJSON at `/data/`
- REST API: `/api/v1/`, described by OpenAPI 3.1 at `/openapi.json`
- MCP server for AI assistants: `/mcp`
- For language models: `/llms.txt` and `/llms-full.txt`

> HealthWatch does not provide medical advice, diagnoses, treatment recommendations or emergency medical services. In a medical emergency in the Philippines, call 911 or go to the nearest hospital. HealthWatch is not an official government source; consult the original publishers for official figures.

## What is in it

| Area | Contents |
| --- | --- |
| Data | 98 indicators, about 36,500 observations, 80 source datasets from 11 organisations (PSA, DOH, WHO, World Bank and others), the nation and its 18 regions |
| Pages | National overview, disease surveillance, infectious diseases, non-communicable diseases, mortality, healthcare capacity, 18 regional profiles, a map explorer, historical trends, disease comparison, indicator, condition and dataset pages, open data, developer portal, methodology, sources, research, and the about, FAQ, privacy, terms, accessibility and disclaimer pages, in English and Filipino |
| Charts | Choropleth and bubble maps, time series with intervals, small multiples, stacked bars, ranked bars with intervals, scatter, treemap, ridgeline, population pyramid, heatmap, weekly epidemic curve and calendar. Each has a data table, a source line, downloads and keyboard access |
| Computed figures | Age-standardised death rates (WHO World Standard Population, direct method, 95% intervals), cause-specific death rates, hospital beds per 10,000. Formulas are on the methodology page and in [docs/methodology.md](docs/methodology.md) |

## Quick start

Requires Node.js 24 (see `.nvmrc`).

```bash
npm ci
npm run dev           # builds the data bundle, then http://localhost:4321
```

The development server does not run the API or MCP server. To try the whole platform as it is deployed:

```bash
npm run build         # data bundle, 500+ static pages, site audit
npm run serve         # site + /api/v1 + /mcp on http://localhost:4322
```

## Scripts

| Command | What it does |
| --- | --- |
| `npm run dev` | Development server (rebuilds the data bundle first) |
| `npm run build` | Data bundle → static site in `dist/` → site audit (`scripts/audit-site.ts`) |
| `npm run serve` | Serves `dist/` with the REST API, MCP endpoint and production security headers |
| `npm run check` | TypeScript and Astro type checks |
| `npm test` | Unit, statistics, data integrity, API contract and MCP tests (Vitest) |
| `npm run test:e2e` | End-to-end, accessibility (axe, light and dark) and responsive tests (Playwright) |
| `npm run data:ingest` | Downloads every registered source into `data/raw/` with provenance |
| `npm run data:build` | Validates the archived sources and writes the data bundle and open-data files |
| `npm run data:refresh` | Both of the above |
| `npm run docs:gen` | Regenerates the data dictionary, source registry, methodology and quality report in `docs/` |
| `npm run csp:update` | Rewrites the Content-Security-Policy script hashes in `vercel.json` after an inline script changes |
| `npm run mcp:stdio` | Runs the MCP server over stdio for local AI clients |

## How it works

```
data/registry/*.json ──► scripts/ingest.ts ──► data/raw/ (archived originals + SHA-256 provenance)
                                                   │
                                                   ▼
                                    scripts/build-data.ts (parse, validate, reconcile, derive)
                                                   │
                     ┌─────────────────────────────┼──────────────────────────────┐
                     ▼                             ▼                              ▼
          src/generated/site.json        public/data/v1/* (open data)     docs/ (generated reference)
                     │
       ┌─────────────┴──────────────┐
       ▼                            ▼
  Astro static site          src/lib/query.ts ──► REST API (api/v1.ts) and MCP server (api/mcp.ts)
  (dist/, 500+ pages)
```

There is no database: every figure on the site, in the files, in the API and in MCP answers comes from one bundle, rebuilt from archived source files and checked on every build. See [docs/architecture.md](docs/architecture.md) and the decision records in [docs/adr/](docs/adr/).

## Documentation

| Topic | Document |
| --- | --- |
| Product requirements | [docs/prd.md](docs/prd.md) |
| Architecture and stack | [docs/architecture.md](docs/architecture.md) |
| Installation and deployment | [docs/deployment.md](docs/deployment.md) |
| Data engineering (ingestion, validation, derivation) | [docs/data-engineering.md](docs/data-engineering.md) |
| Data dictionary | [docs/data-dictionary.md](docs/data-dictionary.md) |
| Source registry | [docs/source-registry.md](docs/source-registry.md) |
| Statistical methodology | [docs/methodology.md](docs/methodology.md) |
| REST API and MCP server | [docs/api-and-mcp.md](docs/api-and-mcp.md) |
| Design system | [docs/design-system.md](docs/design-system.md) |
| English and Filipino | [docs/i18n.md](docs/i18n.md) |
| Security, privacy and data governance | [docs/security-and-privacy.md](docs/security-and-privacy.md) |
| Testing | [docs/testing.md](docs/testing.md) |
| Audits | [data quality](docs/audits/data-quality.md), [accessibility](docs/audits/accessibility.md) |
| Roadmap | [docs/roadmap.md](docs/roadmap.md) |

## Contributing

Engineers, data scientists, epidemiologists, researchers, health professionals, designers, journalists, translators and civic-tech volunteers are welcome. Read [CONTRIBUTING.md](CONTRIBUTING.md) and the [Code of Conduct](CODE_OF_CONDUCT.md). To report a wrong figure, use the "Report a data issue" page on the site. To report a security problem, follow [SECURITY.md](SECURITY.md).

## Licences

- Code: [MIT](LICENSE).
- Data: each figure stays under its publisher's terms; the compilation and the figures HealthWatch computes are CC BY 4.0. Some sources are non-commercial (WHO) and one is not in bulk downloads because its licence is not stated. See [DATA_LICENSE.md](DATA_LICENSE.md).
- Brand assets in `branding/` belong to BetterGov.PH and are not covered by the MIT licence.

HealthWatch is a BetterGov.PH project. It is independent of the Philippine government and of the organisations whose data it republishes.
