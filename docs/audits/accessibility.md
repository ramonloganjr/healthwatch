# Accessibility audit

Target: WCAG 2.2 level AA. This report records what has been checked, what was fixed, and what remains. Re-run the automated part with `npm run build && npm run test:e2e`.

## Automated audit: 5 December 2026

- Tool: axe-core (via `@axe-core/playwright`), rules tagged WCAG 2.0, 2.1 and 2.2 A and AA, in Chrome.
- Pages (15): home, national overview, mortality, NCR profile, map explorer, historical trends, compare, an indicator page (under-five mortality), a condition page (dengue), open data, developers, methodology, disclaimer, Filipino home, Filipino healthcare capacity.
- Each page in **light and dark** themes, after charts and islands have loaded: 30 scans.
- Also checked automatically: one `h1` per page, skip link first in tab order, landmarks; no horizontal scrolling on 21 pages at a phone width (Pixel 7) and at desktop width; disclaimer dialog operable by keyboard and not dismissable by Escape; no Content-Security-Policy or script errors.

### Result

**0 violations** after the fixes below.

### Found and fixed in this audit

| Issue (axe rule) | Where | Fix |
| --- | --- | --- |
| Interactive marks inside an element with role `img` (`nested-interactive`) | Ranked bar charts, scatter plots, stacked bars with linked labels | The chart SVG is a labelled `group` when it contains links; `img` otherwise |
| Links distinguished by colour only (`link-in-text-block`) | Links inside paragraphs and notes on several pages | Links in running text are underlined |
| Scrollable regions not reachable by keyboard (`scrollable-region-focusable`) | Code examples on the developer portal and elsewhere | `tabindex="0"` on scrollable code blocks |
| Page wider than the screen on phones | Pages with charts below the fold or in an auto-sized grid | Charts scale to their container before hydration; the comparison tool's grid tracks can shrink |
| Two `h1` elements | Every page (no-JavaScript disclaimer notice) | The notice heading is an `h2` |

## Manual checks

Designed in, but not yet verified by a person with this audit: keyboard operation of every island (filters, explorers, chart focus with arrow keys, table toggles), visible focus in both themes, reduced motion, and zoom.

Needed before claiming full conformance:

- A keyboard-only pass of every island and a check of focus visibility in both themes.
- Reduced-motion and 200% zoom checks on every page type.
- A full screen-reader pass (VoiceOver on iOS and macOS, NVDA on Windows, TalkBack on Android) of the main journeys: disclaimer, overview, a regional profile, the map explorer, a download.
- 400% zoom / 320 CSS px reflow check on every page type.
- Review of Filipino pages by native speakers who use assistive technology.
- Cognitive accessibility review of the plain-language summaries.

The manual checklist for contributors is in [CONTRIBUTING.md](../../CONTRIBUTING.md#accessibility-checklist-manual-for-any-change-to-the-interface).
