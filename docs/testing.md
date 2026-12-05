# Testing

| Suite | Command | Covers |
| --- | --- | --- |
| Type checks | `npm run check` | Astro and TypeScript, strict |
| Statistics | `npm test` (`tests/stats.test.ts`) | Direct age standardisation against hand-worked examples, invariance and edge cases; the WHO standard against the published per-million values; trend helpers |
| Data integrity | `tests/data-integrity.test.ts` | Every observation references known indicators, areas, breakdowns and datasets; missing ≠ zero; flags and intervals valid; unique keys; survey/modelled/derived labelling; formulas for derived indicators; licences and provenance for datasets; small-number flags |
| API contract | `tests/api.test.ts` | Every documented endpoint with its documented example; envelope, sources, headers; errors (400/404/405), CORS, ETag/304, CSV, paging, rate limiting; OpenAPI documents every endpoint and parameter |
| MCP interoperability | `tests/mcp.test.ts` | A real MCP client over in-memory and HTTP transports: tool list and annotations, every tool's documented example, schema validation, errors, resources, prompt |
| Disclaimer | `tests/disclaimer.test.ts` | English wording matches the specification word for word; Filipino complete; changes detected by hash |
| Internationalisation | `tests/i18n.test.ts` | Filipino keys valid, placeholders and markup preserved, navigation and disclaimer translated, fallbacks, language paths |
| Query layer | `tests/query.test.ts` | Area name resolution, trend arithmetic, comparison readings, envelope, CSV escaping |
| Site audit | `npm run build` (post-build) | Author name not visible on any page; lang, title, description, canonical and one h1 per page; every internal link and asset resolves; CSP allows every inline script |
| End-to-end | `npm run test:e2e` | Disclaimer flow (pointer and keyboard, decline, Filipino); axe WCAG 2.2 A/AA on 15 pages in light and dark themes with no CSP or script errors; no sideways scrolling on 21 pages at phone and desktop widths; search, language switch, theme, explorer state, tables, 404, service worker, author metadata; API, MCP and CSP over HTTP; API playground |

## Running the end-to-end tests

```bash
npm run build
npx playwright install chromium     # once; or use an installed Chrome:
PW_CHANNEL=chrome npm run test:e2e
```

Playwright starts `npm run serve` on port 4330 (override with `E2E_PORT`).

## Not automated (yet)

- Screen reader passes (VoiceOver, NVDA, TalkBack): see the manual checklist in [CONTRIBUTING.md](../CONTRIBUTING.md).
- Cross-browser runs in Firefox and WebKit: add Playwright projects when CI time allows.
- Load testing of the API: the API is cached at the edge and rate limited; run a load test against a preview deployment before heavy promotion.
- Core Web Vitals in the field: measure with Lighthouse or PageSpeed Insights against the production URL.
