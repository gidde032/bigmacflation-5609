# Big MacFlation

CSCI 5609 narrative visualization project using Svelte 5, SvelteKit 2, TypeScript, and D3 7.

## Prerequisites

- Node.js 20.19+ or 22.12+
- npm

## Commands

```sh
npm ci
npm run dev
npm run check
npm run build
npm test
npm run preview
```

`npm test` builds the static site and runs the Node contract, gesture, and camera lifecycle tests. The development server prints its local URL. `npm run preview` serves the static production build for local review.

Responsive CSS contract tests cover layout structure but do not replace a visual review. Check the rendered shell at 390 × 844 (portrait) and 844 × 390 (landscape) after layout changes.

## Data

The canonical CSV files, [`bigmac_clean.csv`](bigmac_clean.csv) and [`bigmac_cpi_merged.csv`](bigmac_cpi_merged.csv), live at the repository root, with byte-for-byte browser copies in `static/data/`. The merged file joins local Big Mac prices with the World Bank indicator FP.CPI.TOTL (Consumer price index, 2010 = 100); [`scripts/build_bigmac_cpi_merged.py`](scripts/build_bigmac_cpi_merged.py) rebuilds it from the cleaned Big Mac data and the checked-in CPI snapshot at [`scripts/world_bank_cpi.csv`](scripts/world_bank_cpi.csv). Saudi Arabia's 2004 `local_price` is corrected from 2.4 to 9.0 because 2.4 was the USD price, not the local-currency price.

The affordability map measures how many Big Macs one day of GDP per capita buys (GDP per capita ÷ 365 ÷ local Big Mac price); its country geometry comes from `world-atlas/countries-110m.json`, based on Natural Earth.

## Adding a chart

The three charts each have their own `.chart-region` in `src/routes/+page.svelte`. The price region holds `PriceStory`, which renders `PriceGuidedChart` beside the story and `BumpChart` below it. The affordability region holds `AffordabilityStory`, which renders `AffordabilityMap`. The inflation region holds `InflationStory`, containing the guided chart and `InflationComparison`. `CombinedExploration` adds controlled instances of all three exploratory charts after the takeaways. Add new chart components under `src/lib/components` and keep pure logic in `src/lib/*.ts`. Put browser-served assets or data under `static` and reference them using SvelteKit's `base` path when building URLs.

## Scrollytelling with `Scroll.svelte`

Import the shared container from `$lib/components/Scroll.svelte`. It follows the course lecture's `Scroll` API, which is based on Lea Verou's svelte-scrolly. Svelte 5 runes components use snippets, so pass the visualization as a `viz` snippet instead of `<div slot="viz">`.

```svelte
<Scroll bind:progress layout="story-first" storyWidth="1fr" vizWidth="1fr" gap="4rem" vizTop="2em" margin={30}>
	<!-- story step elements -->
	{#snippet viz()}<MyChart />{/snippet}
</Scroll>
```

- `progress` (bindable, 0–100) is the share of the story column above the reading line. The reading line is the middle of the viewport, or 80% of its height in the overlap layout.
- Derive steps and stages from `progress` with `$derived` and fixed thresholds. Give the steps equal heights so the thresholds line up with them.
- `layout` is `story-first`, `viz-first`, or `overlap`. Below 720px, every layout uses overlap: the story scrolls over the sticky viz.
- In overlap, story elements let pointer events through. Set `pointer-events: auto` and a solid background on your step cards.
- `margin` is the space in px between the sticky viz and the bottom of the viewport. Set `--scroll-tail` on an ancestor to keep the viz pinned after the last step.
- Call `scrollToProgress(value)` on the component instance (`bind:this`) to jump to a point in the story.

`AffordabilityStory.svelte` and `PriceStory.svelte` are complete examples.

## Camera controls for the affordability map

In laptop Chrome, use **Skip to explore the map** (or finish the affordability
story), then choose **Use hand controls** and allow camera access. The live
mirrored webcam appears behind the map. Point to preview and hold over the same
country for **1.2 seconds** to select it; the cursor's progress ring fills while
you hold. Movement within the country is allowed. Move away and return to clear
it. Pinch thumb/index and move to pan; pinch with both hands and spread/bring
them together to zoom. Starting a pinch cancels the dwell. Mouse and keyboard
selection also highlight one country and pin its details without automatic zoom.
Select it again to clear.

**Enlarge map** preserves the same map, years, selection, and camera. Escape or
**Return to inline map** closes enlargement. The skeleton toggle and map-opacity
slider appear when the camera is on. Years and Reset use normal controls.
Camera processing stays on the device and video is never uploaded or recorded.
Stopping camera mode, returning to the guided story, or leaving the map releases
the webcam; restart explicitly to continue. Tracking pauses in a hidden tab.
Camera failures leave normal map controls available. The combined Explore map
does not offer camera mode.

The [ratified contract](docs/camera-map.md) records scope and acceptance criteria.
The model is checked in; dev/build copies the runtime from the locked MediaPipe
dependency and verifies the model hash, without downloading assets during build.
The production GitHub Pages HTTPS site supports camera permission; every model,
worker, and WASM URL respects `/bigmacflation-5609`.

After `npm test`, start a fresh `npm run preview` server and run:

```sh
node scripts/check_camera_map.mjs
```

This optional Chrome check uses a fake camera for actual model execution and
synthetic landmarks for deterministic gesture/UI checks. It saves three synthetic
screenshots under `docs/screenshots/`. It does not establish real-webcam gesture
comfort; use the [manual review checklist](docs/camera-map.md#manual-webcam-review).

## Camera year scrubber for the price chart

In laptop Chrome, scroll to the full price chart (or use **Skip to explore the
chart**), then choose **Use hand controls** and allow camera access. The chart
enlarges to fit the screen, with a mirrored webcam preview beside it. Move your
hand left or right to sweep the years; the right-hand labels reorder to show each
place's rank in that year. The middle 70% of the camera frame covers 2004–2024.

Pinch thumb and index at one year, move to another, and release to pin that
window. The two biggest rank climbers and two biggest fallers between its end
years are coloured and listed. Release on the same year to clear it. Losing the
hand or pinching with both hands drops an unfinished drag and keeps the pinned
window. **From**, **To**, and **Clear** do the same without a camera. **Close** or
Escape returns to the page and releases the webcam. Video stays on the device.

The button is not shown on phone-sized screens, and the combined Explore chart
does not offer camera mode. The logic is in `src/lib/yearScrub.ts`; the hand
tracking is shared with the affordability map.

After `npm test`, start a fresh `npm run preview` server and run:

```sh
node scripts/check_bump_camera.mjs
node scripts/check_bump_camera_review.mjs
```

This optional Chrome check uses a fake camera and synthetic hand landmarks. It
does not establish real-webcam comfort, so also try it with your own camera.

## Combined exploration

The final **Explore** section follows the takeaways and links all three charts.
Its shared controls offer only 2004–2024, require an end year after the start
year, and compare countries with valid USD price, affordability, and CPI data
in every year of the chosen window. The default window has 34 comparable
countries; coverage notes explain the exclusions. Price ranks still count the
full selected region. The map retains other available affordability values.

Select one country by clicking a price line/name, map country/marker, inflation
bar, or table country. Clicking another replaces it; clicking the selected
country again clears it. Selection highlights all three charts, zooms the map
and opens its details, and shows the country's inflation trend. Hover provides
temporary shared emphasis without changing selection or the camera.

At 100% zoom, the combined charts, short descriptions, inflation trend, and
Start year / End year / Region / Reset all controls fit one desktop viewport
(target 1366 × 768, also checked at 1280 × 800 and 1440 × 900). The price chart
shows every rank; the inflation bars scroll within their panel and automatically
reveal the selected country. Smaller screens use stacked charts.

Escape, the map close button, or map-background clicking dismisses country
details while keeping selection. Region changes and unavailable data clear
affected selection with an explanation. **Reset map view** resets the camera and dismisses its tooltip while
preserving selection and the other charts; **Reset all** restores all shared defaults. Earlier explorations remain
independent.

The [behavior contract and implementation plan](docs/combined-exploration.md)
record the agreed feature; the [ratified revision](docs/combined-exploration-revision.md) describes the latest edits. For browser validation, run `npm test`, start a fresh
`npm run preview` server, and in another terminal run:

```sh
node scripts/check_combined_browser.mjs
node scripts/check_combined_review.mjs
node scripts/check_combined_revision_review.mjs
```

These optional local checks require Chrome/Chromium and save screenshots under
`docs/screenshots/`. Set `BROWSER_EXECUTABLE` if Chrome is installed elsewhere.
Restart the preview server after rebuilding, so its asset manifest matches the
current build. CI runs the application check, Node tests, and static build.

## GitHub Pages

The static build uses the production base path /bigmacflation-5609, writes the SvelteKit shell to build/index.html, and includes a 404.html fallback. The GitHub Pages workflow configures Pages, builds the site, and uploads only the build directory as the deployment artifact. In the repository’s Pages settings, set the deployment source to **GitHub Actions** so Pages serves that artifact rather than the branch README.
