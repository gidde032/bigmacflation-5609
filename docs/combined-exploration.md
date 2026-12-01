# Combined exploration contract

Ratified 2026-11-30: the user accepted the recommendations in the discovery
conversation, except the available years are restricted to 2004–2024.

## Behavior

- A directly accessible Explore section follows the Bottom Bun takeaways.
  Earlier story explorations remain independent. Use the existing exploratory
  price, affordability, and inflation visualizations.
- Three equal desktop columns, stacked on smaller screens; align bounded main
  visualization areas, with the inflation detail trend below. Preserve the
  existing page's visual language and story content.
- One shared Start year, End year, Region, searchable country picker, selection
  chips, active-country picker, Clear selection, and Reset all interface.
- Default and Reset all: 2004–2024, All regions, no selections, default table
  sorting, world camera. No persistence across refresh or URL state.
- Disable invalid endpoint combinations (start < end), including combinations
  with no common countries for the current region. Require valid USD price,
  GDP/local-price affordability, and local-price/CPI data at every year in the
  window for every country in the shared comparison set.
- The price and inflation charts and combined table use that common country
  set. Price ranks retain the full selected region as their reference population,
  including excluded countries; labels explain this distinction.
- Up to eight countries can be toggled from any chart or the table. Selection
  highlights rather than filters. The last selected country becomes active;
  inflation's detail trend and the map camera follow that active country.
  Deselecting the active country falls back to the most recent remaining pick.
- Hover highlights other charts temporarily, without selecting or moving the
  map. Selected countries share accent colors; retain map and bar metric colors.
- Changing years or region clears unavailable selections with a visible notice.
  Clicking a comparable map country outside the region switches to its region
  and clears out-of-region selections with a notice before selecting it.
- Region changes zoom the map to the region; an active country takes camera
  priority. With no active country, clearing selection returns to the region or
  world. Year changes alone preserve the manual camera. Pan/zoom is local and
  survives until the next explicit country/region action. Reset map view only
  resets the camera; Reset all resets the shared interface and camera.
- A map click zooms, toggles selection, and opens a pinned tooltip that survives
  camera movement. Escape, an accessible close button, or another map click
  dismisses/replaces it. Dragging must not select countries.
- Keep available affordability information for countries excluded from the
  common set, with an explanatory tooltip. Euro member shapes are informational;
  Hong Kong/Singapore markers behave like countries. Euro area remains
  informational because CPI is unavailable.
- Replace finale map region shortcuts with the shared Region control; retain
  camera-only zoom buttons and Reset map view. Use one sortable combined table
  with country selection; do not duplicate individual tables or shared controls.
- Controls, country activation, tooltips, and table sorting support keyboard
  and touch; respect reduced motion and avoid duplicate IDs across instances.
- Zoomed map countries outside the camera clip leave the Tab sequence; the
  shared country picker remains available for selecting any comparable place.
- Inflation trend points expose yearly values through focus, hover, and tap.
  Inspecting a point does not change the shared country selection.

## Architecture and delivery

1. Pure coverage, comparison, and selection logic in `src/lib/exploration.ts`;
   one finale component owns state and loads both CSVs once.
2. Add optional controlled chart interfaces while preserving standalone defaults.
   The parent owns integration and map changes; bounded agents own price and
   inflation chart adapters in separate files.
3. Add coverage/selection regression tests and browser interaction checks. Run
   `npm run check`, `npm test` (includes static production build).
4. Three cold reviewers: skeptical senior engineer, data/selection correctness,
   frontend/accessibility. Independently verify and triage findings; repair real
   issues with appropriate regression coverage and rerun affected checks.
5. Browser-check production preview at desktop/laptop, 390×844 and 844×390;
   inspect existing stories, tooltips, linked selection, data limits, map
   gestures, table sorting, reset, keyboard, and reduced motion. Save evidence.
6. Commit, push a PR against main, verify CI, and report the PR plus a manual
   inspection checklist. Leave merging and production deployment to the user.
