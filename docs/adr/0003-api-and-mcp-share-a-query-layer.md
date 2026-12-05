# ADR 0003: The REST API and MCP server share one query layer

- Status: accepted
- Date: 2026-12-05

## Context

The brief asks for a REST API and an MCP server that both keep source, period, units, methodology and limitations with every answer. Two implementations would drift apart.

## Decision

- `src/lib/query.ts` implements every query over the bundle, with no framework or runtime dependencies, and returns results with the datasets they used and their notes.
- `envelope()` turns a result into the documented response (data, meta with versions, sources and notes, links).
- `src/lib/api-handler.ts` routes and validates HTTP requests against `ENDPOINTS` in `src/lib/api-spec.ts`; the OpenAPI document and the developer portal are generated from the same specification.
- `src/lib/mcp.ts` registers tools from `MCP_TOOLS` in the same specification and calls the same query functions.
- The MCP server is stateless Streamable HTTP with JSON responses, so it runs on serverless functions; the same server runs over stdio locally.

## Consequences

- One behaviour, documented once, tested once (`tests/api.test.ts`, `tests/mcp.test.ts`).
- Adding an endpoint means adding it to the specification, the query layer and the router's dispatch; tests fail if the documented example does not work.
- Rate limiting is per function instance (best effort); edge caching carries most load.
