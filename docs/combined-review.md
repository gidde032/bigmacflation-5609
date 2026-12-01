# Combined exploration review and verification

## Single-country and viewport revision

The ratified [revision contract](combined-exploration-revision.md) was reviewed
by three independent, fresh read-only agents: skeptical senior engineering,
data/selection correctness, and frontend/accessibility/layout. The data reviewer
reported no actionable findings. Two findings were accepted and repaired:

| Finding | Severity | Repair and regression |
| --- | --- | --- |
| Hover recreated linked state and reran bar reveal, snapping the list back during manual scrolling | High; skeptical reviewer | Gate reveal by selection, window, region, reset, list dimensions, and result ordering; ignore stale deferred actions. Native wheel and selected-country hover regressions preserve manual scroll. |
| Shrinking 1440×900 to 1366×768 left the selected bar below the visible list | Medium; frontend reviewer | Observe list dimensions and reveal the selected bar after resize without moving page scroll or keyboard focus. |

`scripts/check_combined_revision_review.mjs` contains four checks: two for
manual scrolling/hover, one for resize, and one for Reset all. Against the
unpatched reveal behavior, the three bug checks failed and Reset all passed.
With the repairs, all four pass. The resize reproduction keeps the pointer
outside the bar list so incidental hover cannot mask the failure.

Both reviewers independently verified the repairs against the final production
preview. Native wheel input advanced the list normally with or without a
selection; hover preserved its position. Shrinking the viewport revealed Japan
by changing list scrollTop from 0 to 109, with no page movement or focus change.
Neither reviewer reported remaining actionable concerns or runtime exceptions.

Final local verification:

- `npm run check`: zero errors and warnings.
- `npm test`: production static build; 33 tests pass, none skipped.
- `node scripts/check_combined_browser.mjs`: 114 checks pass, including empty
  and selected desktop states at 1366×768, 1280×800, and 1440×900, full rank
  bounds, selected-bar visibility, linked interactions, keyboard/touch/pinch,
  reduced motion, mobile stacking, and earlier standalone independence.
- `node scripts/check_combined_review.mjs`: all 12 existing/adapted regression
  checks pass.
- `node scripts/check_combined_revision_review.mjs`: all four repair regressions
  pass. Total browser assertions: 130.
- Parent inspected the desktop, laptop, large desktop, empty, mobile portrait,
  landscape, mobile map, and mobile inflation screenshots in `docs/screenshots/`.
  An additional parent sweep selected all 34 comparable countries at 1366×768
  and confirmed synchronized state/details and a visible trend in every case.

## Current manual review checklist

- Open Explore directly and through navigation at 100% zoom. Confirm all three
  complete panels, descriptions, year/region controls, and selected-country
  trend fit beneath navigation; check the full bump labels for readability.
- Select Japan through a price line/name, Brazil through the map, Indonesia
  through a bar, and a country through the combined table. Each replaces the
  previous country everywhere, zooms the map, pins its details, and updates the
  trend. Clicking the selected country again clears all shared selection.
- Hover another country: temporary shared emphasis must not change selection,
  trend, or camera. Scroll the bar list normally; it must remain where browsed.
  Selecting a distant country from the bump chart should reveal its bar locally.
- Select Japan at 1440×900, then shrink to 1366×768: its bar and trend remain
  visible, and local bar reveal does not scroll the page.
- Close map details with Escape, the close button, or background clicking.
  Selection and the trend remain. Reset map view dismisses its tooltip while
  retaining selection and both other charts;
  Reset all restores defaults and the list position.
- Change years/regions. To check coverage loss, select Russia with end year
  2022, then extend to 2024: selection clears with an explanation while the
  camera stays put. Inspect excluded/Euro-member places for useful information.
- Inspect annual point values by hover/focus/tap; check map dragging/pinch,
  table sorting, mobile charts, and the earlier independent explorations.

## Post-preview reset-map adjustment

The user requested that pressing Reset map view dismiss the map tooltip while
leaving selection and the price/inflation charts unchanged. Its dedicated
handler closes local map details and resets the camera without changing shared
selection or hover state. The existing reset-map browser regression now checks
tooltip dismissal, the world camera, unchanged selection, identical price and
inflation chart content, and unchanged inflation-list scroll position. The updated reset assertion failed
against the previous behavior and passes after the change. Local type/build
checks and all 33 tests pass; all 12 map/selection regressions and four bar
scroll/resize regressions pass against the refreshed preview.

## Original implementation review (4d5da26; historical)

The record below describes the implementation before the ratified revision;
its older multi-country manual checklist and check counts are historical.

Three independent cold reviewers inspected the integrated implementation:
skeptical senior engineering, data/selection integrity, and frontend/accessibility.

Accepted findings and repairs:

| Finding | Severity | Repair |
| --- | --- | --- |
| Manual gestures were overwritten by unfinished named zoom transitions | High | Interrupt the named camera transition when a user gesture starts |
| Losing the active country's coverage during a year change moved the camera | Medium; two reviewers agreed | Reconcile selection/detail without issuing a camera action |
| Reset map view dismissed pinned details | Medium | Reset only the camera |
| Map background clicks could not dismiss pinned details | Medium | Delegate background dismissal while preserving country activation and drag suppression |
| Zoomed-offscreen countries remained invisible Tab stops | Medium | Restrict the map's Tab sequence to countries with land inside the clipped camera and visible markers; keep the global country picker |
| Euro-member accessible names omitted country identity | Medium | Include the country name before the aggregate explanation |
| Inflation's annual values lacked keyboard/touch access | Medium; two reviewers agreed | Focusable, labeled points with visible hover/focus/tap details and Escape dismissal |

Parent browser inspection also caught an initial deep link landing above the
finale when asynchronous story charts expanded. The initial Explore link is
corrected once shared data and chart DOM are ready. Pinned map values now resolve
the current endpoint rows when years change rather than retaining old values.

`scripts/check_combined_review.mjs` reproduces the review findings independently.
Before repair, its original seven cases all failed. The country-name case was
added from the frontend report. The repaired browser suite checks each contract.
`scripts/check_combined_browser.mjs` exercises the complete linked journey and
responsive layouts. Run both against a fresh production preview after `npm test`.

Targeted repair review caught a bounding-box shortcut that still admitted invisible
land for concave/multipart countries. The final visibility check measures actual
clipped polygon area, with Saudi Arabia/China and Costa Rica/United States cases.

The data reviewer cross-checked all 1,050 permitted window/region combinations:
country sets, endpoint ranks, country identities, CSV/static consistency, and
clean/CPI price/region agreement. No numerical or identity mismatch was found.

Final local validation: `npm run check` reports zero errors/warnings; `npm test`
builds the static site and passes 33 Node contracts with zero skipped tests.
The production Chrome journey passes 45 checks, including native touch input,
pinch, keyboard/pointer activation, reduced motion, independent story controls,
and desktop/mobile layouts. All nine review regressions pass; the skeptical
reviewer's final repair spot check found no additional issues. Mobile checks
use browser emulation; manual inspection on the user's devices is still useful.

## Manual review checklist

- Start at Explore through navigation, and open the page directly with `#explore`.
- Confirm three readable desktop columns and usable stacked mobile charts.
- Confirm 2004–2024 limits, invalid endpoint disabling, and coverage explanations.
- Select multiple countries through price lines, inflation bars, the map/markers,
  and the table; verify shared accents and the active-country detail/camera.
- Change regions, including clicking a country outside the current region;
  confirm affected selections clear with an explanation.
- Inspect an excluded country and a Euro member; verify useful information
  without a misleading shared comparison.
- Pin map details, pan/zoom during camera motion, change years, dismiss with
  Escape/background/close, and distinguish Reset map view from Reset all.
- Use keyboard and touch to inspect annual inflation point values.
- Sort the combined table, inspect endpoint/rank population labels, and reset.
- Revisit the three earlier stories and independent exploration controls.
