# Architecture

HealthWatch is a static-first site with a small serverless layer. The data are rebuilt from archived source files on every build, so there is no database to run or to drift out of date.

## Components

| Component | Technology | Where |
| --- | --- | --- |
| Source registry | JSON | `data/registry/` |
| Ingestion | TypeScript (Node 24), `fetch`, PX-Web API, ZIP/CSV | `scripts/ingest.ts`, `scripts/lib/` |
| Raw archive | Original bytes + provenance sidecars (SHA-256) | `data/raw/` |
| Build and validation | TypeScript | `scripts/build-data.ts` |
| Data bundle | JSON | `src/generated/site.json` (build artefact) |
| Open data | CSV, JSON, XLSX, Parquet, GeoJSON, TopoJSON | `public/data/v1/`, `public/geo/` (build artefacts) |
| Site | Astro 7 (static output), React 19 islands, Tailwind CSS 4 | `src/` |
| Charts and maps | Hand-built SVG with d3-geo, d3-hierarchy, topojson-client | `src/components/islands/`, `src/components/charts/` |
| Offline | Workbox service worker via @vite-pwa/astro | `astro.config.mjs` |
| Query layer | TypeScript, runtime-agnostic | `src/lib/query.ts` |
| REST API | Vercel Node function (Web Request/Response) | `api/v1.ts` → `src/lib/api-handler.ts` |
| MCP server | `@modelcontextprotocol/sdk`, stateless Streamable HTTP; stdio for local use | `api/mcp.ts`, `scripts/mcp-stdio.ts` → `src/lib/mcp.ts` |
| Hosting | Vercel (static + functions); headers and rewrites in `vercel.json` | |

## Data flow

1. `data:ingest` downloads each registered source and archives the bytes with a sidecar recording URL, method, request body, retrieval time, SHA-256, size and the source's own "last updated" stamp. Nothing is transformed at this stage.
2. `data:build` parses every archived file, resolves area names to PSGC codes, turns source symbols into statuses, validates every value, reconciles figures published in more than one table, computes derived figures, and writes the bundle, the open-data files and the quality report. Any unknown area, breakdown, symbol or indicator stops the build.
3. `astro build` renders about 515 pages from the bundle (two languages), with charts rendered on the server and hydrated where interaction is needed. `scripts/audit-site.ts` then checks the output.
4. At request time, the API and MCP functions load the same bundle once per instance and answer from memory.

## Code layout

```
api/                 Vercel functions (thin wrappers)
data/registry/       sources, datasets, indicators, conditions, regions
data/raw/            archived source files + provenance
scripts/             ingest, build-data, audit-site, gen-docs, serve, mcp-stdio
src/
  components/        layout, ui (Astro), charts core and islands (React)
  i18n/              en.ts, fil.ts, helpers
  layouts/Base.astro HTML shell, metadata, JSON-LD, disclaimer gate
  lib/               data access (site.ts), formatting, stats, API spec, query layer, MCP, methodology
  pages/             routes: thin wrappers for / and /fil/, plus generated files (openapi.json, llms.txt, robots.txt)
  views/             page bodies shared by both languages
tests/               Vitest suites; tests/e2e Playwright suites
docs/                this documentation
```

## Key design decisions

- **No database** ([ADR 0001](adr/0001-static-first-no-database.md)). Around 36,500 observations fit in memory; a static bundle is cheaper, faster, auditable in Git and impossible to edit outside the pipeline.
- **One observation model with explicit status and flags** ([ADR 0002](adr/0002-observation-model.md)).
- **One query layer for API, MCP and tests** ([ADR 0003](adr/0003-api-and-mcp-share-a-query-layer.md)). The OpenAPI document and the developer portal are generated from the same endpoint specification (`src/lib/api-spec.ts`) the router uses.
- **Strict CSP with script hashes** ([ADR 0004](adr/0004-csp-with-script-hashes.md)).
- **Custom SVG charts rather than a chart library** ([ADR 0005](adr/0005-svg-charts-without-a-chart-library.md)).

## Performance

- Pages are static HTML; JavaScript is loaded only for interactive islands (`client:visible` or `client:idle` where possible).
- Typical page weight is 33–41 KB compressed HTML; series data are fetched per indicator (`/data/v1/series/{id}.json`) only by pages that need them.
- Fonts are self-hosted, Latin subsets precached by the service worker.
- API responses are cached at the edge (`s-maxage=3600`, `stale-while-revalidate`) with ETags.

## Scaling

The bundle grows linearly with observations. Up to a few hundred thousand observations, the current design holds (build time and function memory are the limits to watch). Beyond that, or for province or municipal detail, see [roadmap](roadmap.md): split the bundle per topic, or move the query layer onto DuckDB over the Parquet files, keeping the same API.
