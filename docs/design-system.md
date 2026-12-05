# Design system

HealthWatch follows the BetterGov.PH visual identity shared with CrimeWatch: a deep blue masthead, white and pale-blue paper, Figtree display type over Inter text. On top of that it uses a square-edged component language: structure comes from 1px rules, alignment and a consistent spacing rhythm, not from rounded containers or decoration. Tokens are CSS custom properties in `src/styles/global.css`, exposed to Tailwind CSS 4 through `@theme`. `tests/design-system.test.ts` enforces the rules marked **(tested)** below.

## Shape

- **No rounded corners anywhere (tested).** Every Tailwind `--radius-*` token is `0`, no `rounded-*` utility is used, and no SVG mark has `rx`/`ry`. This covers cards, buttons, inputs, selects, checkboxes, menus, dialogs, badges, tooltips, skeletons and chart marks.
- Icons use square line caps and mitred joins. Data lines keep round joins so a sharp turn never draws a spike past the plotted value.
- Shadows only lift layers that float over content (menus, dialogs, tooltips). Cards sit flat on a hairline rule.

## Colour

| Token | Light | Dark | Use |
| --- | --- | --- | --- |
| `--hw-masthead` | `#274fd8` | `#1f43c0` | Masthead (brand blue) |
| `--hw-navy` | `#0b4fd9` | `#7ea6f8` | Links, primary actions, selected states, series 1 |
| `--hw-ink` / `-2` / `-3` / `-4` | `#0c1b33` / `#2b3a55` / `#4a5670` / `#5e6a80` | `#eef3fb` / `#c8d2e4` / `#9eabc3` / `#8a97b0` | Text, in decreasing emphasis; all meet 4.5:1 on every paper |
| `--hw-paper` / `-2` / `-3` | `#ffffff` / `#f4f7fc` / `#e6ecf5` | `#0b1220` / `#111b2e` / `#18253d` | Backgrounds |
| `--hw-rule` / `-strong` | `#dbe3ef` / `#9fb2cc` | `#22314c` / `#3b4d70` | Dividers and card edges (decorative) |
| `--hw-control` | `#7a889f` | `#62759a` | Borders that identify a control (inputs, selects, checkboxes): 3:1 or more on every surface (WCAG 1.4.11) |
| `--hw-good` / `--hw-warn` / `--hw-bad` | `#006939` / `#8a5a00` / `#b42525` | `#4cc38a` / `#f3c25a` / `#f28b8b` | Status, always with an icon or word |

Dark mode is chosen separately for each token, not an automatic inversion. Text tokens meet WCAG 2.2 AA (4.5:1) on their backgrounds in both themes; the axe scans in `tests/e2e/a11y.spec.ts` check rendered pages.

## Chart colour

- **Categorical** series use `--hw-series-1…8` in fixed order (blue, orange, green, amber, pink, dark green, violet, red). A series keeps its colour when others are filtered out. More than 8 series fold into "Other" or small multiples; the treemap names at most seven and draws the rest in a muted neutral.
- Both categorical palettes pass the dataviz palette checks (lightness band, chroma, colour-vision separation of neighbours) against their own surface. In the light theme slots 3–5 are below 3:1 against white, so every chart that uses them also has direct labels, a legend and a table view.
- **Text on a filled mark** uses the matching `--hw-series-ink-*` or `--hw-seq-ink-*` token (4.5:1 or more), never the series colour itself.
- **Sequential** (choropleths, heatmaps): one hue, five steps `--hw-seq-1…5`, light to dark.
- **Diverging**: blue `--hw-div-low` ↔ neutral `--hw-div-mid` ↔ orange `--hw-div-high`.
- **No data** is a neutral grey-blue (`--hw-nodata`) with a hatched pattern and a legend entry: never the lowest colour step, never zero.
- Colour never carries meaning alone: legends, direct labels, tables and patterns do too.

## Type

- **Figtree** for display (headings, headline figures), **Inter** for text, numbers and interface (tabular figures in tables and charts), **JetBrains Mono** only for code, endpoints and identifiers. All self-hosted (`@fontsource-variable/*`).
- **One scale (tested):** 12, 13, 14, 15, 17, 18, 20, 24 and 30 px for fixed sizes; headings and headline figures use fluid `clamp()` sizes of 24 px and up. Text inside charts uses a smaller chart scale of 11, 12 and 13 px. Tailwind's named sizes (`text-sm`, `text-lg`…) are not used, because they fall off the scale.
- Labels (`.hw-label`) are 12 px Inter semibold in sentence case: no uppercase tracking, no monospace labels.
- Body text is 17 px with a 1.6 line height; line length is capped near 80 characters.

## Spacing and layout

- A 4 px base: control heights of 32 px (small) and 40 px, chart-frame padding of 24 px (16 px on small screens), section rhythm in multiples of 8.
- Content aligns to one left edge inside `Container`; numbers align right in tables.
- Breakpoints follow Tailwind's (`md` 768, `lg` 1024, `xl` 1280). Grids collapse to one column below `lg`; filter toolbars wrap; wide tables and heatmaps scroll horizontally inside their frame rather than the page.

## Components

Shared classes in `global.css` give every surface the same dimensions and states:

| Class | What it is |
| --- | --- |
| `.card`, `.card-hover` | Flat surface with a hairline rule. Hover (links only) draws a navy edge; pressed shows paper-2. No lift. |
| `.hw-btn` + `-primary` / `-secondary` / `-sm` | Buttons: 40 px (32 px small), square, one border width. Primary is filled navy; secondary has a navy outline; the base button has a neutral control outline that turns navy on hover. `.on-dark` variants for the masthead and footer. |
| `.hw-seg` | Segmented control (chart views, sort order): the selected segment is filled navy. |
| `.hw-badge` | Square badges for kind-of-figure, status and formats; projection is dashed. |
| `.hw-toolbar` | Filter bar above explorers and indexes: paper-2 with a 2 px ink top rule. |
| `.hw-label` | Field and section labels. |
| `.hw-tip` | Chart tooltip: surface, strong rule, 2 px ink top rule, shadow. |
| `.glass` | The sticky navigation bar only: translucent, with backdrop blur over the page as it scrolls. Solid fallback with `prefers-reduced-transparency`, in forced-colours mode and without `backdrop-filter`. |
| `.hw-popover` | Menus, the search dialog and the disclaimer: solid surface, strong rule, large shadow. Solid on purpose: text never sits over other text, and a menu inside the translucent bar could not blur the page anyway. |

Form controls are styled globally: square, `--hw-control` border, navy on hover, a 2 px focus outline with a 2 px offset on every interactive element, custom square checkboxes and select chevrons for both themes, and system colours in forced-colours mode.

| Group | Components |
| --- | --- |
| Layout | Masthead, PageMasthead, Footer, LongForm, DisclaimerGate, DisclaimerTerms, LanguageToggle, ThemeToggle, PhaseBanner, Logo |
| UI | Button, CardLink, Container, Section, SectionHeading, StatTile, Sparkline, Notice, EstimateBadge, DownloadLinks, Breadcrumbs, ExternalHint, SocialIcon |
| Charts (islands) | TrendChart, BarList, Stacked, Scatter, RegionMap (choropleth and bubbles), SmallMultiples, Treemap, Ridgeline, PopulationPyramid, Heatmap, WeeklyCases (epidemic curve and calendar) |
| Explorers (islands) | GeoExplorer, TrendExplorer, DiseaseCompare, OpenDataExplorer, ApiPlayground, SiteSearch |

Every chart is framed the same way (`src/components/charts/core.tsx`): measure label, title, kind-of-figure badge, legend, the plot, notes, a source line with period and licence, and actions for full screen, a data table and a CSV download of that table. Bulk and per-indicator downloads in other formats are on the Open data page. Charts render on the server at a default width and scale to their container until they hydrate; tooltips follow the pointer and keyboard focus.

## Chart marks

- Thin square bars anchored at the baseline, 2 px lines, square point markers (hollow for preliminary or projected values), a diamond for the national figure in scatter plots, and squares for bubble maps (area proportional to the value).
- Missing values are hatched and labelled, never drawn as zero.
- Hover shows one moving element (a highlight band, an outline or a crosshair) and a tooltip. Charts with many marks (ranked bars, maps, heatmaps, trends, treemaps, ridgelines, weekly cases) memoise their mark layer, so hovering re-renders only that element and the tooltip.

## Motion

Motion explains a change; it never decorates. Everything below is turned off with `prefers-reduced-motion`, and the server-rendered chart is already in its final state, so a chart reads correctly before JavaScript loads, without it, and with motion off **(tested)**.

- **Entrance, once per chart.** Charts hydrate shortly before they scroll into view. A chart that is off screen at that point is *armed* (marks held at zero); when it enters the viewport bars grow from the baseline, points scale in, solid lines draw along their length and fills fade in, staggered by a few milliseconds per mark (at most about half a second in all). Charts already on screen when the page loads do not replay an entrance.
- **Data changes.** After the entrance a chart is *live*: changing a filter, sort or view moves marks to their new place (rows glide when re-sorted, bars ease to new lengths, lines and areas morph, map fills cross-fade) over 460 ms with one easing curve (`--hw-ease`).
- **Interface.** Menus drop in over 160 ms; tooltips fade in 120 ms and follow the pointer with a 90 ms transform.
- **Cost.** Bars, points, rows and outlines move by `transform` and `opacity`, which the browser composites without re-layout. Geometry lives in CSS custom properties (`--b`, `--w`, `--h`, `--x`, `--y`) set by helpers in `core.tsx` (`barX`, `barY`, `dot`, `rowY`, `stagger`, `lineStyle`). Transitions pause while a chart is being resized, so resizing never animates.

## Brand assets

Logos and icons come from `branding/` unchanged (see the placement table in the master prompt). Do not recolour or redraw them.
