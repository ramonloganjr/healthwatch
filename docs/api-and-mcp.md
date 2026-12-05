# REST API and MCP server

Both are free, read-only and need no key. Both answer from the same query layer (`src/lib/query.ts`) and the same data bundle as the site, and both return the source, period, unit, kind of estimate and limitations with every figure. The developer portal on the site (`/developers/`) has an interactive playground.

## REST API

- Base: `https://healthwatch.bettergov.ph/api/v1/`
- Description: OpenAPI 3.1 at `/openapi.json`, generated from `src/lib/api-spec.ts`, which is also what the router validates against.

| Endpoint | Returns |
| --- | --- |
| `GET /` | Index of endpoints |
| `GET /metadata` | Data version, freshness, counts, licences, status and flag meanings |
| `GET /health-indicators` | Indicator catalogue (`topic`, `q`, `estimate_type`, `international`, paging) |
| `GET /health-indicators/{id}` | One indicator: definition, unit, formula, caveats, coverage, breakdowns, sources |
| `GET /statistics` | Values (`indicator` required; `geo`, `breakdown`, `period`, `from`, `to`, `status`, `all_breakdowns`, `format=json\|csv`, paging) |
| `GET /trends` | Series with change, percent change, moving average (`window`), CAGR |
| `GET /regions`, `GET /regions/{code}` | Regions; a regional profile beside national values (code, slug or name) |
| `GET /mortality` | Deaths, crude or age-standardised rates by ICD-10 cause, ranked (`measure`, `level`, `cause`, `year`, `geo`). `level` is `chapter`, `cause` or `all`; only `all` includes sub-causes, such as land transport accidents under transport accidents |
| `GET /hospitals` | Hospitals and beds by ownership, beds per 10,000, BHS, government health workers |
| `GET /funding/hfep` | Health facility funding (HFEP 2027): each budget version's total (NEP, House bill, Senate committee report) by component, what the Senate committee report changes, totals by region, and the printed totals they were checked against (`geo`) |
| `GET /funding/hfep/facilities` | One row per facility component with its amount in each version, the Senate change, and the page of each official document that prints it (`geo`, `component`, `status`, `q`, `sort`, `format=json\|csv`, paging) |
| `GET /diseases`, `GET /diseases/{slug}` | Conditions with ICD codes, data gaps, related figures |
| `GET /compare` | Age-standardised rates for several causes and areas, with interval-overlap readings |
| `GET /datasets`, `GET /datasets/{id}` | Source datasets with full provenance |
| `GET /sources` | Organisations and licences |
| `GET /quality` | Checks, warnings, notes and rows left out |
| `GET /methodology` | Methodology topics (`topic`) |

### Response envelope

```json
{
  "data": "…",
  "meta": {
    "api_version": "1.0.0",
    "data_version": "1.1.0",
    "generated_at": "…",
    "sources": [{ "dataset": "…", "citation": "…", "url": "…", "license": "…", "retrieved_at": "…" }],
    "notes": ["…caveats for these figures…", "HealthWatch is not medical advice and not an official government source."],
    "pagination": { "page": 1, "per_page": 100, "total": 1, "pages": 1 }
  },
  "links": { "self": "…", "next": null, "prev": null }
}
```

`value` is `null` when there is no figure, and `status` says why; `flags` mark preliminary, revised, projected, survey, modelled, derived and small-number figures and boundary changes.

### Errors, limits, caching, versions

- Errors: `{ "error": { "status", "code", "message", "hint" } }` with 400 (bad or unknown parameter), 404 (unknown indicator, area, path), 405 (not GET), 429 (rate limit), 500.
- Unknown query parameters are rejected (so typos do not silently return the wrong data).
- Rate limit: 120 requests per 60 seconds per client address and function instance, reported in `X-RateLimit-*` headers; `Retry-After` on 429. For bulk use, download `/data/v1/`.
- Caching: `Cache-Control: public, max-age=300, s-maxage=3600, stale-while-revalidate=86400`; `ETag` with `If-None-Match` → 304.
- CORS: any origin may read.
- Versioning: the major version is in the path. Within v1, fields may be added, never removed or renamed. A breaking change gets `/api/v2/` with at least six months of overlap.

### Examples

```bash
curl -s "https://healthwatch.bettergov.ph/api/v1/statistics?indicator=under5_mortality_rate&geo=PH,barmm"
curl -s "https://healthwatch.bettergov.ph/api/v1/mortality?geo=PH&measure=asdr&level=cause"
curl -s "https://healthwatch.bettergov.ph/api/v1/statistics?indicator=crude_death_rate&geo=PH&format=csv" -o cdr.csv
```

## MCP server

- Endpoint: `https://healthwatch.bettergov.ph/mcp`, Streamable HTTP, stateless, JSON responses. `GET` from a browser returns a short JSON description.
- Server instructions tell the assistant to use only figures the tools return, to give period, unit, source and kind of estimate, to report missing values by status, and that HealthWatch is not medical advice.

### Tools

All tools are annotated read-only, idempotent, non-destructive and closed-world.

| Tool | Does |
| --- | --- |
| `search_health_datasets` | Finds indicators, conditions and datasets by keyword |
| `get_disease_statistics` | Values for an indicator, or every indicator linked to a disease |
| `get_regional_health_profile` | Latest key figures for a region beside the national value |
| `compare_disease_rates` | Age-standardised death rates with 95% intervals for causes × areas, and whether intervals overlap |
| `get_mortality_statistics` | Deaths, crude or age-standardised rates by cause, ranked |
| `get_hospital_capacity` | Hospitals, beds, beds per 10,000, BHS, health workers |
| `get_health_facility_funding` | HFEP 2027 allocations by budget version, with the largest facility rows matching the filters and their source pages |
| `get_historical_health_trends` | Series with change, CAGR and moving average |
| `get_health_indicators` | Catalogue, or one indicator's full definition |
| `get_dataset_provenance` | Publisher, URL, licence, retrieval time, checksum, notes |
| `get_statistical_methodology` | How a kind of figure is produced and read |
| `get_data_quality_report` | Checks, warnings, notes and rows left out |

Every answer is the API envelope as JSON text, with links made absolute. Bad input returns `isError: true` with a hint.

### Resources and prompt

- `healthwatch://methodology` (Markdown), `healthwatch://indicators` (JSON), `healthwatch://sources` (JSON).
- Prompt `answer_with_sources(question)`: answer from HealthWatch tools, cite sources, state limitations.

### Connecting

```bash
claude mcp add --transport http healthwatch https://healthwatch.bettergov.ph/mcp
```

Desktop clients that only support local servers can use `npx -y mcp-remote https://healthwatch.bettergov.ph/mcp`. To run the server locally over stdio from this repository: `npm run data:build && npm run mcp:stdio`.

## Testing

`tests/api.test.ts` calls every documented endpoint with its documented example and checks the envelope, sources, headers, errors, ETags, CSV and paging; it also checks that OpenAPI documents every endpoint and parameter. `tests/mcp.test.ts` connects a real MCP client (in memory and over HTTP) and calls every tool with its documented example.
