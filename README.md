<div align="center">

<a href="https://health.bettergov.ph/">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="branding/healthwatch_healthwatch-logo-footer.svg">
    <img src="branding/healthwatch_healthwatch-logo.svg" alt="HealthWatch" width="420">
  </picture>
</a>

**Advancing Public Health Through Open Data**

Open, verified Philippine health statistics, with every figure traced to an official source.

[![CI](https://github.com/ramonloganjr/healthwatch/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/ramonloganjr/healthwatch/actions/workflows/ci.yml)
[![CodeQL](https://github.com/ramonloganjr/healthwatch/actions/workflows/codeql.yml/badge.svg?branch=main)](https://github.com/ramonloganjr/healthwatch/actions/workflows/codeql.yml)
[![Code licence: MIT](https://img.shields.io/badge/code-MIT-0b4fd9?style=flat-square)](LICENSE)
[![Data licence: CC BY 4.0](https://img.shields.io/badge/data-CC%20BY%204.0-0b4fd9?style=flat-square)](DATA_LICENSE.md)
[![WCAG 2.2 AA](https://img.shields.io/badge/accessibility-WCAG%202.2%20AA-0b4fd9?style=flat-square)](docs/audits/accessibility.md)
[![OpenAPI 3.1](https://img.shields.io/badge/API-OpenAPI%203.1-0b4fd9?style=flat-square&logo=openapiinitiative&logoColor=white)](docs/api-and-mcp.md#rest-api)
[![MCP server](https://img.shields.io/badge/MCP-server-0b4fd9?style=flat-square&logo=modelcontextprotocol&logoColor=white)](docs/api-and-mcp.md#mcp-server)

[Website](https://health.bettergov.ph/) · [Filipino](https://health.bettergov.ph/fil/) · [Open data](https://health.bettergov.ph/data/) · [API](https://health.bettergov.ph/developers/) · [Documentation](docs/README.md) · [Report a data issue](https://health.bettergov.ph/report-issue/)

</div>

> [!IMPORTANT]
> HealthWatch does not provide medical advice, diagnoses, treatment recommendations or emergency medical services. In a medical emergency in the Philippines, call **911** or go to the nearest hospital. HealthWatch is independent and is not an official government source; consult the original publishers for official figures.

## Contents

- [Overview](#overview)
- [Features](#features)
- [Technology stack](#technology-stack)
- [Architecture](#architecture)
- [Getting started](#getting-started)
- [Deployment](#deployment)
- [REST API](#rest-api)
- [MCP server](#mcp-server)
- [Data transparency](#data-transparency)
- [Quality, accessibility and security](#quality-accessibility-and-security)
- [Documentation](#documentation)
- [Contributing](#contributing)
- [Licences](#licences)

## Overview

HealthWatch is an independent, open-source platform for Philippine health statistics. It brings together mortality and causes of death, disease surveillance, maternal and child health, non-communicable diseases and healthcare capacity from official Philippine and international sources, for the country and each of its 18 regions, in English and Filipino.

**Objectives**

- Make official health statistics easy to find, read, compare and reuse, without changing what the publishers reported.
- Show, beside every figure, its source, period, unit and kind of estimate (official count, census, survey, modelled, projection or computed by HealthWatch).
- Never fill a gap with a guess: a missing value is shown as missing, with the reason, and never as zero.
- Serve people, programs and AI assistants from the same verified data, through the website, open-data files, a REST API and an MCP server.

**Intended audience:** public health professionals and researchers, policy makers and local government units, journalists, students, civic-tech developers, and members of the public who want to understand the state of health in the Philippines.

| At a glance | |
| --- | --- |
| Indicators | 98 |
| Observations | 36,544 |
| Source datasets | 80, from the Philippine Statistics Authority (PSA), the World Health Organization, the World Bank, OpenDengue and UN OCHA, covering figures produced by the PSA, the Department of Health (DOH), DOST-FNRI, NAMRIA and others |
| Areas | The Philippines and its 18 regions |
| Conditions | 33 condition pages with ICD-10 and ICD-11 codes |
| Languages | English and Filipino |

## Features

- **Leading causes of death:** the home page ranks the top five communicable and non-communicable causes of death in the latest year of registered deaths, by number of deaths or by age-standardised death rate, with trends, a regional map and related figures from other sources.
- **Topic pages:** national overview, disease surveillance, infectious diseases, non-communicable diseases, mortality and healthcare capacity.
- **Health facility funding:** the DOH Health Facilities Enhancement Program for 2027, facility by facility, in the NEP, the House bill and the Senate committee report, with the movements between them, regional and facility-type comparisons, and a link from every amount to the page of the official document that prints it (data: People's Budget Coalition × BetterGov.PH, checked against the documents).
- **Regional profiles** for all 18 regions, a map explorer, historical trends and a disease comparison tool.
- **Reference pages** for every indicator, condition and source dataset, with definitions, formulas, coverage and provenance.
- **Charts built for reading:** choropleth and bubble maps, time series with intervals, small multiples, stacked and ranked bars, scatter, treemap, ridgeline, population pyramid, heatmap, weekly epidemic curve and calendar. Each has a data table, a source line, downloads and keyboard access, and respects reduced motion.
- **Computed figures, shown with their method:** age-standardised death rates with 95% intervals, cause-specific death rates and hospital beds per 10,000 population.
- **Open data** in CSV, JSON, Excel, Parquet and GeoJSON.
- **Machine access:** a read-only REST API described by OpenAPI 3.1, an MCP server for AI assistants, and `llms.txt` / `llms-full.txt`.
- **Light and dark themes**, offline access to visited pages (PWA), and schema.org structured data on every page.

## Technology stack

| Layer | Technologies |
| --- | --- |
| Site framework | [![Astro](https://img.shields.io/badge/Astro-7-BC52EE?style=flat-square&logo=astro&logoColor=white)](https://astro.build/) [![Vite](https://img.shields.io/badge/Vite-646CFF?style=flat-square&logo=vite&logoColor=white)](https://vite.dev/) [![PWA](https://img.shields.io/badge/PWA-vite--pwa-5A0FC8?style=flat-square&logo=pwa&logoColor=white)](https://vite-pwa-org.netlify.app/frameworks/astro) |
| Interactive components | [![React](https://img.shields.io/badge/React-19-087EA4?style=flat-square&logo=react&logoColor=white)](https://react.dev/) [![Lucide](https://img.shields.io/badge/Lucide-icons-F56565?style=flat-square&logo=lucide&logoColor=white)](https://lucide.dev/) |
| Styling | [![Tailwind CSS](https://img.shields.io/badge/Tailwind%20CSS-4-06B6D4?style=flat-square&logo=tailwindcss&logoColor=white)](https://tailwindcss.com/) Figtree, Inter and JetBrains Mono (Fontsource, self-hosted) |
| Charts and maps | [![D3](https://img.shields.io/badge/d3--geo%20%26%20d3--hierarchy-F9A03C?style=flat-square&logo=d3&logoColor=white)](https://d3js.org/) TopoJSON (`topojson-client`); SVG charts without a chart library ([ADR 0005](docs/adr/0005-svg-charts-without-a-chart-library.md)) |
| Language and runtime | [![TypeScript](https://img.shields.io/badge/TypeScript-5.9-3178C6?style=flat-square&logo=typescript&logoColor=white)](https://www.typescriptlang.org/) [![Node.js](https://img.shields.io/badge/Node.js-24-5FA04E?style=flat-square&logo=nodedotjs&logoColor=white)](https://nodejs.org/) [![npm](https://img.shields.io/badge/npm-CB3837?style=flat-square&logo=npm&logoColor=white)](https://www.npmjs.com/) |
| API and AI access | [![OpenAPI](https://img.shields.io/badge/OpenAPI-3.1-6BA539?style=flat-square&logo=openapiinitiative&logoColor=white)](https://spec.openapis.org/oas/v3.1.0) [![MCP](https://img.shields.io/badge/MCP%20SDK-1.32-000000?style=flat-square&logo=modelcontextprotocol&logoColor=white)](https://modelcontextprotocol.io/) [![Zod](https://img.shields.io/badge/Zod-4-3E67B1?style=flat-square&logo=zod&logoColor=white)](https://zod.dev/) |
| Data pipeline | PX-Web (PSA OpenSTAT), WHO GHO and World Bank JSON parsers in `scripts/`; [![Apache Parquet](https://img.shields.io/badge/Parquet-hyparquet-50ABF1?style=flat-square&logo=apacheparquet&logoColor=white)](https://github.com/hyparam/hyparquet) `fflate` (ZIP and XLSX); [![sharp](https://img.shields.io/badge/sharp-images-99CC00?style=flat-square&logo=sharp&logoColor=white)](https://sharp.pixelplumbing.com/) for icons |
| Database | None, by design: one versioned data bundle built from archived sources ([ADR 0001](docs/adr/0001-static-first-no-database.md)) |
| Testing | [![Vitest](https://img.shields.io/badge/Vitest-5-6E9F18?style=flat-square&logo=vitest&logoColor=white)](https://vitest.dev/) ![Playwright](https://img.shields.io/badge/Playwright-1.65-2EAD33?style=flat-square) ![axe-core](https://img.shields.io/badge/axe--core-accessibility-663399?style=flat-square) |
| Hosting | [![Vercel](https://img.shields.io/badge/Vercel-static%20%2B%20functions-000000?style=flat-square&logo=vercel&logoColor=white)](https://vercel.com/) |
| CI/CD and security | [![GitHub Actions](https://img.shields.io/badge/GitHub%20Actions-2088FF?style=flat-square&logo=githubactions&logoColor=white)](.github/workflows) [![CodeQL](https://img.shields.io/badge/CodeQL-181717?style=flat-square&logo=github&logoColor=white)](.github/workflows/codeql.yml) [![Dependabot](https://img.shields.io/badge/Dependabot-025E8C?style=flat-square&logo=dependabot&logoColor=white)](.github/dependabot.yml) |

Exact versions are pinned in [`package.json`](package.json) and [`package-lock.json`](package-lock.json).

## Architecture

There is no database and no server-side state. Every figure on the site, in the open-data files, in the API and in MCP answers comes from one data bundle, rebuilt from archived source files and checked on every build.

```mermaid
flowchart TD
  R["data/registry/*.json<br/>sources, datasets, indicators"] --> I["scripts/ingest.ts<br/>download and archive"]
  I --> RAW["data/raw/<br/>original files + SHA-256 provenance"]
  RAW --> B["scripts/build-data.ts<br/>parse · validate · reconcile · derive"]
  B --> S["src/generated/site.json<br/>data bundle"]
  B --> O["public/data/v1/<br/>open data: CSV, JSON, XLSX, Parquet"]
  B --> D["docs/<br/>generated reference"]
  S --> A["Astro static site<br/>500+ pages, English and Filipino"]
  S --> Q["src/lib/query.ts<br/>shared query layer"]
  Q --> API["REST API<br/>api/v1.ts"]
  Q --> MCP["MCP server<br/>api/mcp.ts"]
```

| Path | Contents |
| --- | --- |
| `api/` | Vercel functions: thin wrappers around the REST API and MCP handlers |
| `branding/` | Official HealthWatch and BetterGov.PH artwork, used as supplied |
| `data/registry/` | The registry of sources, datasets, indicators, conditions and regions |
| `data/raw/` | Archived source files and their provenance records |
| `scripts/` | Ingestion, data build, site audit, documentation generator, local server, MCP over stdio |
| `src/components/` | Layout and UI components (Astro) and chart islands (React) |
| `src/i18n/` | English and Filipino interface strings |
| `src/lib/` | Data access, formatting, statistics, API specification, query layer, MCP server, methodology |
| `src/pages/`, `src/views/` | Routes for both languages and the page bodies they share; generated files (`openapi.json`, `llms.txt`, `robots.txt`) |
| `tests/` | Vitest suites; Playwright suites in `tests/e2e/` |
| `docs/` | Project documentation and architecture decision records |

More detail: [docs/architecture.md](docs/architecture.md) and the decision records in [docs/adr/](docs/adr/).

## Getting started

### Prerequisites

- [Node.js](https://nodejs.org/) 24 (see [`.nvmrc`](.nvmrc)) and npm.
- No API keys, accounts or database: every source is public and archived in the repository.
- For the end-to-end tests: a Playwright browser (`npx playwright install chromium`).

### Installation

```bash
git clone https://github.com/ramonloganjr/healthwatch.git
cd healthwatch
nvm use            # optional: switches to the Node.js version in .nvmrc
npm ci
```

### Environment configuration

Configuration is optional. Copy [`.env.example`](.env.example) to `.env` to override the defaults. HealthWatch needs no secrets; never commit a `.env` file.

| Variable | Used for | Default |
| --- | --- | --- |
| `SITE_URL` | Canonical URLs, sitemap, structured data, `llms.txt`, OpenAPI servers | `https://health.bettergov.ph` |
| `PUBLIC_REPO_URL` | "Report a data issue" and "View source" links | `https://github.com/ramonloganjr/healthwatch` |
| `PORT` | `npm run serve` | `4322` |

### Local development

```bash
npm run dev        # builds the data bundle, then serves http://localhost:4321
```

The development server does not run the API or MCP server. To run the whole platform as it is deployed:

```bash
npm run build      # data bundle, static site in dist/, then the site audit
npm run serve      # site + /api/v1 + /mcp on http://localhost:4322
```

### Scripts

| Command | What it does |
| --- | --- |
| `npm run dev` | Development server (rebuilds the data bundle first) |
| `npm run build` | Data bundle, static site in `dist/`, then the site audit (`scripts/audit-site.ts`) |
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

## Deployment

Production runs on Vercel, configured entirely by [`vercel.json`](vercel.json): the site is static files in `dist/`, and the API and MCP server are the Node functions in `api/`, which read the data bundle. The same file sets the security headers (Content-Security-Policy with script hashes, HSTS, `X-Frame-Options`, `Permissions-Policy`, `Cross-Origin-Opener-Policy`, `Referrer-Policy`) and caching.

1. Import the repository in Vercel (framework preset: Astro; no adapter needed).
2. Set `SITE_URL` and `PUBLIC_REPO_URL` for Production.
3. Deploy. `npm run build` stops if the site audit fails, so a broken link, a missing page title or a script the Content-Security-Policy would block never ships.

Any static host can serve `dist/`; the API and MCP handlers run on any JavaScript runtime with the Web `Request` / `Response` API ([`scripts/serve.ts`](scripts/serve.ts) is a complete Node reference). Every Vercel deployment is immutable, so rolling back restores the site, API and data together. See [docs/deployment.md](docs/deployment.md).

## REST API

Free, read-only, no key required. Base URL: `https://health.bettergov.ph/api/v1/`, described by OpenAPI 3.1 at [`/openapi.json`](https://health.bettergov.ph/openapi.json), with an interactive playground on the [developer page](https://health.bettergov.ph/developers/).

| Endpoint | Returns |
| --- | --- |
| `GET /metadata` | Data version, freshness, counts, licences, status and flag meanings |
| `GET /health-indicators`, `/health-indicators/{id}` | The indicator catalogue, or one indicator's definition, formula, caveats and sources |
| `GET /statistics` | Values for an indicator by area, breakdown and period, as JSON or CSV |
| `GET /trends` | Series with change, percent change, moving average and CAGR |
| `GET /regions`, `/regions/{code}` | Regions, and a regional profile beside national values |
| `GET /mortality` | Deaths, crude or age-standardised death rates by ICD-10 cause, ranked |
| `GET /hospitals` | Hospitals, beds, beds per 10,000, barangay health stations, health workers |
| `GET /funding/hfep`, `/funding/hfep/facilities` | Health facility funding (HFEP 2027) in the NEP, the House bill and the Senate committee report, by facility, with the official page of each amount |
| `GET /diseases`, `/diseases/{slug}` | Conditions with ICD codes, data gaps and related figures |
| `GET /compare` | Age-standardised rates for several causes and areas, with interval-overlap readings |
| `GET /datasets`, `/datasets/{id}`, `/sources` | Source datasets with full provenance; organisations and licences |
| `GET /quality`, `/methodology` | The data quality report; methodology topics |

```bash
curl -s "https://health.bettergov.ph/api/v1/mortality?geo=PH&measure=asdr&level=cause"
```

Every response carries `meta.sources` (dataset, citation, URL, licence, retrieval time) and `meta.notes` (caveats for those figures). Unknown parameters are rejected with a hint; the limit is 120 requests per minute per client address, reported in `X-RateLimit-*` headers; responses are cacheable with ETags; any origin may read. Within `/api/v1/`, fields may be added but never removed or renamed. Full reference: [docs/api-and-mcp.md](docs/api-and-mcp.md).

## MCP server

A read-only [Model Context Protocol](https://modelcontextprotocol.io/) server at `https://health.bettergov.ph/mcp` (Streamable HTTP, stateless) lets AI assistants answer from HealthWatch data with sources. Its instructions tell assistants to use only the figures the tools return and to state period, unit, source and kind of estimate.

```bash
claude mcp add --transport http healthwatch https://health.bettergov.ph/mcp
```

Clients that only support local servers can use `npx -y mcp-remote https://health.bettergov.ph/mcp`; from this repository, `npm run data:build && npm run mcp:stdio` runs it over stdio.

| Tools (all read-only and idempotent) | |
| --- | --- |
| `search_health_datasets` | `get_disease_statistics` |
| `get_regional_health_profile` | `compare_disease_rates` |
| `get_mortality_statistics` | `get_hospital_capacity` |
| `get_health_facility_funding` | |
| `get_historical_health_trends` | `get_health_indicators` |
| `get_dataset_provenance` | `get_statistical_methodology` |
| `get_data_quality_report` | |

It also offers three resources (`healthwatch://methodology`, `healthwatch://indicators`, `healthwatch://sources`) and a prompt, `answer_with_sources`, that answers a question with citations and limitations.

## Data transparency

### Sources

Data come from official publishers: PSA OpenSTAT (civil registration and vital statistics, censuses, the National Demographic and Health Survey, the Philippine National Health Accounts, and DOH tables such as the Field Health Services Information System), the WHO Global Health Observatory, the World Bank, OpenDengue and UN OCHA boundaries (from NAMRIA and the PSA). The [source registry](docs/source-registry.md) lists every dataset with its publisher, URL, licence and retrieval date.

### Methodology

- **Kinds of figures:** every value is labelled as an administrative count, census, survey estimate, modelled estimate, projection or derived figure, and flagged where it is preliminary, revised, projected, based on small numbers or affected by a boundary change.
- **Derived figures:** cause-specific death rates per 100,000 (registered deaths divided by the census population), age-standardised death rates by direct standardisation to the WHO World Standard Population with Poisson-based 95% intervals, and hospital beds per 10,000 in census years.
- **Classification:** causes of death follow the WHO ICD-10 Mortality Tabulation List 1, as the PSA tabulates them; areas use PSGC region codes, including the Negros Island Region created in 2024.

Formulas, worked examples and interpretation notes: [docs/methodology.md](docs/methodology.md) and the site's [methodology page](https://health.bettergov.ph/methodology/).

### Validation

1. **Archive:** each source file is stored byte for byte with a provenance record (URL, request, retrieval time, SHA-256, size and the source's own update date), so any figure can be traced to a hashed original.
2. **Parse and map:** every area, breakdown and source symbol is mapped explicitly; anything unrecognised is reported, and rows that are not areas are left out and logged.
3. **Validate:** every value is checked; errors stop the build.
4. **Reconcile:** figures published in more than one table are compared, and disagreements are reported.
5. **Test:** the test suite checks the data against the sources, statistical functions against hand-worked examples, and the site, API and MCP server end to end.
6. **Review:** a weekly workflow re-downloads every source and opens a pull request when anything changes, for a person to check against the publisher before merging.

The current results are published in the [data quality report](docs/audits/data-quality.md), and the [data accuracy audit](docs/audits/data-accuracy.md) traces every published figure to its archived source. The [data QA audit](docs/audits/data-qa.md) repeats those checks against current sources, and `tests/source-trace.test.ts` runs them on every build.

### Accuracy considerations

- Registered deaths understate mortality where civil registration is incomplete, notably in BARMM.
- Some deaths are recorded with ill-defined causes, and counts change with population growth and ageing; use age-standardised rates to compare areas.
- Survey and modelled estimates carry uncertainty and are not directly comparable with counts.
- Rates based on fewer than 20 events are flagged as unstable.
- HealthWatch shows the latest published data with its date; it is not a real-time surveillance system.

To report a figure that does not match its source, use the [Report a data issue](https://health.bettergov.ph/report-issue/) page or open a [data issue](https://github.com/ramonloganjr/healthwatch/issues/new?template=data-issue.yml). Corrections are recorded in the [changelog](CHANGELOG.md).

## Quality, accessibility and security

- **Continuous integration:** every push and pull request runs the data build, type checks, Vitest suites, the production build with its site audit, and the Playwright end-to-end, accessibility and responsive tests ([ci.yml](.github/workflows/ci.yml)), plus CodeQL analysis and a dependency audit.
- **Accessibility:** WCAG 2.2 AA is the target. Automated axe scans run in light and dark themes, with keyboard access, reduced-motion support and data tables for every chart. See the [accessibility audit](docs/audits/accessibility.md).
- **Privacy:** no accounts, analytics, tracking cookies or third-party scripts; HealthWatch publishes aggregate statistics only, in line with the Data Privacy Act of 2012. See [docs/security-and-privacy.md](docs/security-and-privacy.md).
- **Security:** a strict Content-Security-Policy with script hashes, validated API input, read-only endpoints and rate limiting.

## Documentation

| Topic | Document |
| --- | --- |
| Documentation index | [docs/README.md](docs/README.md) |
| Product requirements | [docs/prd.md](docs/prd.md) |
| Architecture and decisions | [docs/architecture.md](docs/architecture.md), [docs/adr/](docs/adr/) |
| Installation and deployment | [docs/deployment.md](docs/deployment.md) |
| Data engineering | [docs/data-engineering.md](docs/data-engineering.md) |
| Data dictionary | [docs/data-dictionary.md](docs/data-dictionary.md) |
| Source registry | [docs/source-registry.md](docs/source-registry.md) |
| Statistical methodology | [docs/methodology.md](docs/methodology.md) |
| REST API and MCP server | [docs/api-and-mcp.md](docs/api-and-mcp.md) |
| Design system | [docs/design-system.md](docs/design-system.md) |
| English and Filipino | [docs/i18n.md](docs/i18n.md) |
| Security, privacy and data governance | [docs/security-and-privacy.md](docs/security-and-privacy.md) |
| Testing | [docs/testing.md](docs/testing.md) |
| Audits | [Data quality](docs/audits/data-quality.md), [data accuracy](docs/audits/data-accuracy.md), [data QA](docs/audits/data-qa.md), [HFEP funding verification](docs/audits/hfep-verification.md), [accessibility](docs/audits/accessibility.md) |
| Roadmap | [docs/roadmap.md](docs/roadmap.md) |
| Changes | [CHANGELOG.md](CHANGELOG.md) |

## Contributing

Engineers, data scientists, epidemiologists, researchers, health professionals, designers, journalists, translators and civic-tech volunteers are welcome.

- **Contribute:** read [CONTRIBUTING.md](CONTRIBUTING.md) and the [Code of Conduct](CODE_OF_CONDUCT.md), then open a pull request; the [template](.github/pull_request_template.md) lists the checks to run.
- **Report a bug or accessibility problem:** open a [bug report](https://github.com/ramonloganjr/healthwatch/issues/new?template=bug.yml).
- **Report a wrong or missing figure:** use the site's [Report a data issue](https://health.bettergov.ph/report-issue/) form or open a [data issue](https://github.com/ramonloganjr/healthwatch/issues/new?template=data-issue.yml).
- **Report a security vulnerability:** do not open a public issue; follow [SECURITY.md](SECURITY.md) to report it privately.

## Licences

- **Code:** [MIT](LICENSE).
- **Data:** each figure stays under its publisher's terms. The compilation and the figures HealthWatch computes are [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Some sources are non-commercial (WHO), and one is left out of bulk downloads because its licence is not stated. See [DATA_LICENSE.md](DATA_LICENSE.md).
- **Brand assets** in [`branding/`](branding/) belong to BetterGov.PH and are not covered by the MIT licence.

HealthWatch is independent of the Philippine government and of the organisations whose data it republishes.

---

<div align="center">

<a href="https://bettergov.ph">
  <img src="docs/assets/bettergovph-logo-tile.svg" alt="BetterGov.PH" width="220">
</a>

**HealthWatch by [BetterGov.PH](https://bettergov.ph)**

</div>
