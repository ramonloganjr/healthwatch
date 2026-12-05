# ADR 0001: Static-first, no database

- Status: accepted
- Date: 2026-12-05

## Context

The master brief suggests a stack with PostgreSQL/PostGIS, a Python API and object storage. HealthWatch 1.0 publishes about 36,500 observations for the nation and 18 regions, from about 80 public tables that change weekly at most. Volunteers will maintain it.

## Decision

Rebuild all data from archived source files on every build into one JSON bundle; render the site statically from it; serve the API and MCP server from the same bundle loaded into memory by serverless functions. Publish open data as static files (CSV, JSON, XLSX, Parquet, GeoJSON). No database.

## Consequences

- Every figure is reproducible from files in Git; reviewers see data changes as diffs.
- Nothing can change a published figure outside the pipeline; there is no database to secure, back up or migrate.
- Hosting cost and latency are low; the site works offline and from a CDN.
- Limits: the bundle must fit in function memory and build time. At province or municipal scale, revisit (DuckDB over Parquet, or PostgreSQL fed by the same pipeline) behind the same API ([roadmap](../roadmap.md)).
