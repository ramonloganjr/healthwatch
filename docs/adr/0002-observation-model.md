# ADR 0002: One observation model with explicit status and flags

- Status: accepted
- Date: 2026-12-05

## Context

Sources mix counts, rates, survey estimates with intervals, modelled estimates and projections, and mark gaps with symbols (`..`, `-`, `NA`, `....`) whose meanings differ between tables. Secondary sites often turn gaps into zeros or blanks without explanation.

## Decision

Every figure is one observation: indicator, area (PSGC or ISO3), period, optional breakdown, value (or null), optional interval, **status** (`ok`, `zero`, `not_applicable`, `not_available`, `not_yet_available`, `suppressed`), **flags** (`preliminary`, `revised`, `projection`, `survey`, `modelled`, `derived`, `small_numbers`, `boundary_change`), the source symbol, and the dataset id. Indicators carry their unit, kind of estimate, definition, caveat and formula; datasets carry provenance and licence.

## Consequences

- Missing is never zero, and every consumer (pages, files, API, MCP) can explain why a value is missing.
- Kinds of estimate are visible everywhere (badges, API fields, flags).
- Integrity rules are testable on the whole bundle (`tests/data-integrity.test.ts`).
