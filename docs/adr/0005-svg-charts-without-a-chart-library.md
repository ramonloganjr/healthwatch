# ADR 0005: Hand-built SVG charts instead of a chart or map library

- Status: accepted
- Date: 2026-12-05

## Context

The brief lists ECharts, D3, Observable Plot, MapLibre and deck.gl as options. HealthWatch needs about a dozen chart types, server rendering (charts readable before JavaScript), a data table and source line on every chart, keyboard access, both themes from CSS variables, and small pages on slow mobile connections. Maps are 18 regions, not tiled base maps.

## Decision

Build charts as React components that render SVG on the server and hydrate as islands, using small D3 modules for the maths (`d3-geo` projections, `d3-hierarchy` treemaps) and TopoJSON for boundaries. No canvas, no WebGL, no tile server.

## Consequences

- Charts are in the HTML (indexable, printable, usable before hydration) and styled by the same tokens as the site, in both themes.
- Accessibility is under our control: roles, labels, focusable marks, keyboard tooltips, tables.
- Much less JavaScript than a general chart library or WebGL map.
- More code to own; new chart types take more work. Revisit if HealthWatch needs dense point data or base maps (MapLibre would then be the candidate).
