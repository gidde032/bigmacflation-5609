# Camera interaction for the standalone affordability map

Ratified 2026-12-10. This feature targets a laptop webcam in Chrome and must
work on the public GitHub Pages site without a backend or API key.

Selection revised after real-webcam feedback: the user ratified a 1.2-second
country dwell to replace pinch-release selection, preserving pan/zoom behavior.

## Experience contract

- Offer camera mode only after the affordability story unlocks exploration.
- Show mirrored live video behind a translucent, geographically correct map.
  Provide adjustable map opacity and an optional enlarged view of the same map.
- Show hand skeletons, a fingertip cursor, country emphasis, and a compact
  gesture/status guide. Skeletons can be hidden.
- Point to preview a country; hold over the same country for 1.2 seconds to
  select it. Show a progress ring and tolerate movement within that country.
  Fire once, requiring the pointer to leave the country and return before
  selecting it again. Pinching cancels dwell progress immediately.
  Hold a pinch and move to pan. Pinch with both hands and change their distance
  to zoom around their midpoint. Two-hand navigation takes priority.
- Pinches navigate without selecting. Cancel pending selection on tracking
  loss, two-hand navigation, or interruption by normal controls.
- Highlight one selected country and pin its details without automatic zoom.
  Selecting it again clears selection. Hands, mouse, and keyboard share this
  lifecycle. Close/Escape/background activation dismiss details; selection is
  cleared by activating the selected country again. Details follow year changes.
- Keep years, region shortcuts, zoom buttons, and Reset as normal controls.
- Request camera access only after an explicit button activation. Keep all
  camera processing on the device and never upload or record camera frames.
- Stop camera tracks and inference when disabled, when the map leaves view,
  when returning to the guided story, or when the component is destroyed.
  Pause processing while the document is hidden. Require explicit restart after
  automatic shutdown. Leaving the enlarged view returns to the inline map.
- Explain loading, denied permission, absent/busy cameras, and model failures;
  preserve the normal map and offer retry.
- Preserve the existing story, combined exploration, metric colors, keyboard,
  mouse, touch, and reduced-motion behavior. Mobile camera support and hand
  control of years/Reset are deferred. Combined camera integration is deferred
  until the standalone result has been reviewed.

## Implementation and delivery plan

1. Record this contract and create the feature branch.
2. Use a version-pinned MediaPipe Hand Landmarker, lazy loaded in a dedicated
   worker. Package model/WASM files in the static artifact. Keep only one frame
   in flight; close transferred bitmaps and release all resources on shutdown.
3. Separate pure gesture interpretation and coordinate mapping from camera
   lifecycle. Route gesture actions through the existing D3 zoom state and
   limits. Account for mirrored video, cover cropping, SVG scaling, and resize.
4. Test gesture transitions and coordinates; run application checks, static
   production build, and existing browser checks. Browser-check the production
   base path, asset loading, model execution, permission failures, selection,
   enlargement, shutdown, and independent earlier/combined interactions.
5. Commit, push, and open a draft PR with documentation, validation evidence,
   and a local preview/manual webcam checklist before marking it ready.

The five steps are authorized for completion. Stop for an unforeseen product
tradeoff or open design question; resolve routine implementation decisions.
Real-webcam comfort and hand tracking quality require human review and are not
established by synthetic landmark tests or a fake camera stream.

## Acceptance criteria

- The production artifact includes the pinned model, worker, and WASM assets;
  all URLs work under `/bigmacflation-5609` on GitHub Pages over HTTPS.
- Neither camera permission nor tracking assets are requested on normal page
  load or during guided storytelling/combined exploration.
- Selection never moves the camera; normal and hand selection agree, including
  the Euro area, Hong Kong, Singapore, and informational Euro-member shapes.
- Pinch-drag, two-hand gestures, tracking loss, and stale results never select.
- Map camera limits remain 1–8; normal controls and hand gestures use one D3
  transform. Pointing aligns with the visible video and map in both sizes.
- Enlarging retains selection and camera state; leaving enlargement restores
  focus. All camera controls are keyboard accessible.
- Normal controls remain usable when the camera/model cannot start. Camera
  tracks, pending startup, workers, timers, and bitmaps are cleaned up.
- Existing application checks and combined browser regressions remain green.

## References

- Google: <https://ai.google.dev/edge/mediapipe/solutions/vision/hand_landmarker/web_js>
- Course slides supplied privately by the user: *13-AI in FP4 + Scalable
  Visualization*, pages 4 and 6. Do not publish the course PDF in this repository.

## Implementation notes

- `handGestures.ts` interprets palm-normalized pinch distances with hysteresis,
  an 80 ms open-hand rearm and the original 10 CSS-pixel drag threshold.
  `CountryDwell` selects after 1200 ms over the same country, independently of
  fingertip displacement; switching targets or interruption cancels progress.
  A completed target stays latched until the pointer leaves, so navigation,
  year controls, or enlargement do not repeatedly toggle selection.
  Tracking gaps over 250 ms cancel gestures. Identity follows
  nearest wrists rather than unstable model result ordering.
- `handTracking.ts` owns the stream/worker, handles late permission replies and
  frame conversions across stop/restart, and schedules at most 20 frames/second
  with one in flight. Hidden tabs pause inference. Startup/inference timeouts
  release resources and expose retry.
- The worker tries GPU inference, with CPU fallback. The CPU module loader has
  a separate URL so the SDK can recreate its consumed module factory after a
  GPU initialization failure. Both loaders refer to the same local WASM binary.
- The existing D3 zoom transform remains the only map camera. Landmark geometry
  uses centered mirrored cover cropping, then the SVG screen matrix for camera
  actions. Hit testing uses the rendered country/marker under the cursor.
- Enlargement uses Chrome's popover top layer, keeps the same DOM/map, contains
  keyboard focus, makes background siblings inert, and restores focus/scroll
  settings on exit. Camera controls never appear in the combined instance.
- The model is version 1 (7.8 MB), verified by SHA-256 before every build. The
  exact MediaPipe 1.3.0 package supplies the module runtime and license/notice.
  The first camera activation downloads roughly 23 MB of model/runtime assets;
  ordinary page/story use does not fetch them. Builds have no model-network step.

## Validation

Application check: zero errors/warnings. `npm test` builds the static site and
passes 65 tests, including 24 gesture/geometry/dwell regressions and 8 camera
lifecycle regressions. Existing combined browser suites passed 114, 12, and 4 checks,
including desktop/laptop, 390×844, 844×390, keyboard, touch, reset, independent
stories, and reduced motion.

`node scripts/check_camera_map.mjs` passes 33 checks against the production
preview at the Pages base path. It runs the actual GPU and CPU models on Chrome's
fake camera, then uses injected landmarks for repeatable UI gestures. It covers
lazy loading, selection, point alignment, pan/zoom, enlargement/focus, year changes,
tracking cleanup, guided-story return, offscreen shutdown, and permission failure. The
screenshots below use that fake camera and synthetic skeleton, not a real person:

- [Inline camera map](screenshots/camera-map-inline.png)
- [Dwell progress ring](screenshots/camera-map-dwell.png)
- [Enlarged camera map](screenshots/camera-map-enlarged.png)

The initial real-webcam review exposed tremor activating pan during attempted
pinch selection. The ratified dwell revision removes this competition and has
regressions for movement within a country, interrupted dwell, and repeat firing.

## Session completion

The user accepted the revised interaction on 2026-12-10 and requested session
closure. All five ratified steps are complete; [PR #14](https://github.com/gidde032/bigmacflation-5609/pull/14)
is ready for review. Automated validation above passes, including CI on the
final implementation. The manual checklist below remains available for future
webcam regression review; automated checks do not establish real-webcam comfort.

The feature has not been merged or deployed to the public site. Merging lets
the existing main-branch Pages workflow publish the verified static artifact.
Camera integration into combined exploration remains a separate future decision.

## Manual webcam review

Start the production preview with `npm run preview`, open
<http://localhost:4173/bigmacflation-5609/> in laptop Chrome, and use **Skip to
explore the map**. If port 4173 is busy, use the URL printed by Vite.

1. Choose **Use hand controls** and grant camera access. Confirm video is
   mirrored, countries remain geographically correct, and your hand/cursor align.
2. Point at a large country for 1.2 seconds. Confirm the progress ring, outline,
   and pinned details without zoom, allowing natural hand tremor within the
   country. Keep pointing and verify selection does not repeat. Move away and
   return for another full dwell to clear; dwell on a different country to select it.
3. Hold a pinch and move to pan. Release without selecting. With both hands
   pinching, spread and bring them together to zoom. Release both before pointing.
4. Remove/reintroduce a hand during a gesture. Confirm no jump or accidental
   selection; show an open hand before resuming. Test ordinary room lighting.
5. Zoom toward Hong Kong, Singapore, or the Euro area and inspect their markers.
   Euro-member shapes should explain their membership rather than invent values.
6. Enlarge the map. Repeat pointing/selection, verify year/camera state persists,
   and use Escape to return with focus on **Enlarge map**. Check Tab/Shift+Tab.
7. Adjust opacity and hide/show the skeleton. Choose years with normal controls;
   selected details should update without moving the map. Check mouse click,
   Enter/Space, drag, zoom buttons, Ctrl/⌘+scroll, and Reset with the camera on.
8. Stop camera mode and confirm the webcam light turns off. Restart, then scroll
   back into the guided story or onward out of the map; confirm automatic shutdown.
   Returning to exploration should require explicit restart.
9. Hide the tab and return: inference pauses while hidden. Deny camera permission
   and check the recovery message and normal map controls; allow access and retry.

Record targeting accuracy, unwanted clicks/jumps, tracking lag, and whether the
gesture guide makes the interaction clear. These observations determine whether
to tune the standalone experience before considering combined integration.
