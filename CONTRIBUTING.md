# Contributing to HealthWatch

Thank you for helping. HealthWatch is used to understand public health, so accuracy and honesty about limits matter more than features. Engineers, data scientists, epidemiologists, researchers, health professionals, designers, journalists, translators and civic-tech volunteers are all welcome.

By taking part you agree to the [Code of Conduct](CODE_OF_CONDUCT.md).

## Ground rules for data

1. **Never type, estimate or "fill in" a figure.** Every value must come from an archived source file in `data/raw/`, downloaded by `npm run data:ingest` with its provenance sidecar (URL, request, retrieval time, SHA-256).
2. **Missing is not zero.** Keep the source's symbol and give the value a status (`not_available`, `not_applicable`, `not_yet_available`, `suppressed`).
3. **Label the kind of figure.** Administrative counts, census counts, survey estimates, modelled estimates, projections and figures HealthWatch computes are shown differently and must stay distinguishable.
4. **Document anything computed.** A derived figure needs a formula on the indicator, a methodology section, a test, and the `derived` flag.
5. **Check the licence before adding a source.** If the licence is not stated, the source can be shown with citation but is excluded from bulk downloads (see [DATA_LICENSE.md](DATA_LICENSE.md)).
6. **No personal or identifiable data.** Aggregates only; small counts are flagged and, where a source suppresses, kept suppressed.

## Ways to help

- **Report a wrong figure or a missing source**: use the site's "Report a data issue" page, which fills in the page and figure for you, or open a data issue.
- **Add a source**: register it in `data/registry/` (organisation in `sources.json`, dataset in `datasets.json`, indicators in `indicators.json`), run `npm run data:ingest -- <dataset-id>` and `npm run data:build`, and fix every validation error. Explain in the pull request why the source is reliable and how it is licensed.
- **Review methodology**: epidemiologists and statisticians, please read [docs/methodology.md](docs/methodology.md) and open issues for anything wrong or unclear.
- **Translate**: Filipino strings are in `src/i18n/fil.ts`; see [docs/i18n.md](docs/i18n.md). Native-speaker review is especially welcome.
- **Code and design**: see the issues labelled `good first issue`, and [docs/architecture.md](docs/architecture.md) and [docs/design-system.md](docs/design-system.md).

## Development

```bash
npm ci
npm run dev                # http://localhost:4321
npm run check && npm test  # before every pull request
npm run build              # includes the site audit
npm run serve              # site + API + MCP on http://localhost:4322
npm run test:e2e           # needs `npx playwright install chromium`, or PW_CHANNEL=chrome
```

Conventions:

- TypeScript strict mode; no `any` without a comment.
- Pages are thin: routes in `src/pages/` render views in `src/views/`, for both `/` (English) and `/fil/` (Filipino).
- Interactive charts are React islands in `src/components/islands/`; everything else is static Astro.
- Text a visitor reads goes through `t()` in `src/i18n/`, unless the page is long-form English (`translation="none"`).
- Server code shared by the API and MCP server (`src/lib/query.ts`, `api-handler.ts`, `mcp.ts`) uses `.js` import specifiers so it runs as Node ESM on Vercel.
- If you change an inline `<script>`, run `npm run csp:update` and commit `vercel.json` (the build fails otherwise).
- The author credit is metadata only. The build fails if it becomes visible on a page.

## Accessibility checklist (manual, for any change to the interface)

Automated checks (axe, in `npm run test:e2e`) catch only part of the problems. For every change to a page, component or chart, check by hand:

- [ ] **Keyboard only**: every control can be reached with Tab, used with Enter/Space/arrow keys, and the focus ring is visible. Nothing traps focus except the disclaimer dialog, which must release it once acknowledged.
- [ ] **Screen reader** (VoiceOver, NVDA or TalkBack): headings make an outline; charts announce a title and their latest value; the data table is reachable; live updates (filters, explorer) are announced once, not repeatedly.
- [ ] **Zoom to 200% and 400%** (or a 320 px wide window): no horizontal scrolling of the page, no text cut off, no overlapping labels.
- [ ] **Colour**: information is never only in colour (labels, patterns or position say it too); text contrast at least 4.5:1, chart marks and focus rings at least 3:1, in light **and** dark themes.
- [ ] **Reduced motion**: with "reduce motion" on, nothing animates except essential state changes.
- [ ] **Filipino**: the page works at `/fil/…`, with longer strings not breaking the layout.
- [ ] **Charts**: title, unit, period, source line, "kind of figure" badge, a table view and a download; tooltips work with keyboard focus as well as with the pointer.

## Pull requests

- One topic per pull request; describe what changes and why, and link the issue.
- `npm run check`, `npm test` and `npm run build` pass (CI also runs the end-to-end tests).
- Add a line to [CHANGELOG.md](CHANGELOG.md) under "Unreleased" for anything a visitor or API user would notice, and for every data revision.
- Data changes are reviewed by a second person against the publisher's page before merging.
- By contributing you agree that your code is released under the MIT licence and your documentation and compilation work under CC BY 4.0.
