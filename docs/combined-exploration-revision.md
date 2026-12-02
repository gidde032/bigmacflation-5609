# Combined exploration revision

## Decision state

Behavior and layout decisions agreed with the user on 2026-11-30. The
implementation plan below was RATIFIED by the user's explicit approval. This
revision supersedes conflicting parts of the original combined-exploration
contract.

Reference: user-supplied Screenshot 2026-11-30 at 10.49.44 PM.png. It shows
large empty chart headers, cropped price ranks, inflation bars above an
offscreen detail trend, and shared controls above the viewport.

## Agreed behavior and layout

- Scope: the combined Explore finale only; earlier standalone explorations
  retain their behavior and layout.
- One country may be selected, or none. Initial state has no selection.
  Selecting a different country replaces the selection. Selecting the same
  country again clears it.
- Activation through a price line/name, map country/marker, inflation bar, or
  combined-table country synchronizes every chart. The selected price line and
  inflation bar are emphasized; the map zooms and opens pinned details; the
  inflation trend shows that country's yearly Big Mac and CPI indices.
- Preserve current temporary cross-chart hover emphasis. Hover does not select
  a country, replace the detail trend, or move the map camera.
- Escape, tooltip close, or map-background click dismisses map details only.
  Selection remains. A new country selection opens its details. Reset map view
  preserves selection and the other charts while closing map details and
  resetting the camera (updated by the user after preview approval).
- Shared controls contain only Start year, End year, Region, and Reset all.
  Remove country search, selection picker, focus picker, selection chips, and
  Clear selection. A noninteractive selected-country label is permitted.
- At 100% browser zoom, target 1366x768 and verify 1280x800 and 1440x900.
  Beneath the site navigation, the section heading, shared controls, all three
  charts, short descriptions, and selected-country trend fit simultaneously
  without page scrolling. Remove the unused header space in charts 1 and 2.
- Render the entire bump chart, including its full rank range and year axis,
  within its panel. The inflation bar list may scroll internally. Automatically
  reveal its selected bar without scrolling the page or moving other panels.
- Condense introductory/explanatory copy; longer methodology and source text
  may move into expandable details. Preserve metric definitions and provenance.
- Retain existing eligibility and numerical calculations, table sorting and
  activation, informational excluded-country/Euro-member details, out-of-region
  map activation, and unavailable-selection notices. Year changes preserve an
  available selection and update its values; coverage loss clears it without
  imposing a new camera movement. Retain manual pan/zoom and reduced motion.
- Small/mobile screens retain readable stacked charts and page scrolling.
- Push incremental commits to the existing feature branch for live PR history.
  User hands-on review follows implementation, independent review/repair, and
  successful local/browser checks. Merging is outside this revision's scope.

## Ratified implementation plan

1. **Selection and linked interactions (high impact).** Replace the finale's
   multi-selection/focus split with one nullable selected-country source of
   truth in the shared contract. Update the parent and controlled chart
   adapters, remove country controls, and synchronize map details with every
   selection source. Keep dismissal and camera actions distinct from selection.
   Update meaningful selection and eligibility regressions.
2. **One-screen desktop layout (high impact).** Compact the section and controls,
   derive a viewport-aware panel budget, remove padded chart headers, and adapt
   bump geometry to show every rank and the year axis. Reserve visible space
   for the inflation trend and short explanation, bound the bar list, and reveal
   the selected bar locally. Maintain the existing visual language and responsive
   stacked fallback. Update instructions to describe one-country selection.
3. **Integration and browser acceptance (high impact).** Run `npm run check`
   and `npm test`. Update both browser suites for the revised contract and run
   against a fresh production preview. Assert panel/control/trend visibility at
   all agreed desktop viewports, full bump bounds, selected-bar visibility, and
   no page scrolling during selection. Exercise selection from all four
   sources, hover, deselection, tooltip dismissal, camera reset, year/region
   changes, missing coverage, excluded places, gestures, keyboard/touch, reduced
   motion, mobile portrait/landscape, and earlier independent charts. Inspect
   screenshots in empty and selected states.
4. **Independent review and repair (high impact).** After parent acceptance,
   run three cold read-only reviewers: skeptical senior engineering,
   data/selection correctness, and frontend/accessibility/layout. Give them the
   revised contract and integrated files, without implementation conversation.
   Reproduce and triage findings, repair accepted issues with regression
   coverage, and rerun affected checks. Record review and verification evidence.
5. **Preview handoff and PR history (medium impact).** Commit and push coherent
   validated milestones as work progresses. Refresh the existing PR description
   around the final behavior and check CI. Leave a fresh local production
   preview running and provide its exact URL, verification results, and a
   specific user interaction checklist.

The parent owns shared state/types, the map adapter, outer layout, integration,
tests, commits, and final acceptance. Bounded implementers may own the price
chart and inflation chart in disjoint files after the shared interface is
specified. No agent may commit or push except the parent.

Estimated elapsed effort: 60-120 minutes, excluding unusually slow external CI.
The most uncertain work is preserving readability while fitting the full bump
chart and inflation trend at the smallest target viewport. Independent review
and repair is the other substantial cost. This approval covers the complete
implementation/review/repair/check cycle, without intermediate approval gates.

## Delivery evidence

Implemented on the existing `finn-combined-exploration` branch and pushed to
[PR #13](https://github.com/gidde032/bigmacflation-5609/pull/13). The implementation
and verification/repair milestones are separate commits. The
[review record](combined-review.md) contains accepted findings, failing-before /
passing-after evidence, final validation commands, screenshots, and the current
hands-on interaction checklist. Three independent reviewers completed the pass;
two accepted issues were repaired and independently rechecked. Local checks,
33 Node contracts, and 130 browser assertions pass.
