# UI-010 visual and browser evidence

**Status:** candidate evidence, 2026-09-23. Captures from the isolated UI-010 worktree, local API 8094 and web 5194. No deployment claim.

The six UI-010 Chromium journeys cover empty states (dark/light), a loaded example at 1440×900 and 1280×720 (dark/light), library search, adding a generated kind, library toggling, and the Design/Simulate split. Captures: [empty dark](empty-dark.png), [empty light](empty-light.png), [design 1440 dark](design-1440-dark.png), [design 1440 light](design-1440-light.png), [design 1280 dark](design-1280-dark.png), [design 1280 light](design-1280-light.png), plus `library-*` and `simulate-*` captures for both sizes and themes. The 1280 capture was inspected after moving canvas actions clear of the ingress group; the toast was moved to the open space at lower left after that inspection.

Focused journeys passed: UI-010 six, UI-008 eight, UI-009 four, validation boundary three, and one selected-detail reduced-motion journey, 22 total. The 381 unit tests, typecheck, lint, build, contract drift and repository integrity passed after the UI changes. A broad historical browser run stopped at a cap of 20 failures after 66 passes, 11 existing skips and seven unrun journeys. Its UI-004/UI-006 tests include pre-UI-008 assumptions that interiors live inside cards and that the earlier two-region shell remains fixed; some have been migrated, but the whole suite is not green. The targeted current-surface journeys are the scoped UI-010 gate. No whole-product test-pass claim is made.

The broad run recorded the existing engine-driven example on an Apple Silicon Mac16,10 at 8 nodes, 1000 ms covered and 1851 events: 0.25× 60.34 fps, 0.5× 60.28 fps, 1× 60.6 fps, 2× 60.87 fps, 4× 64.7 fps, 8× 63.78 fps. These readings are from Chromium's test clock on this machine, not a cross-device guarantee. The final CSS-only placement adjustment did not change playback code. Reduced motion was exercised in the focused UI-008 and selected-detail journeys. Animations-panel replay at 10% speed, screen reader, touch, Safari, Firefox and deployment were not verified.

| Severity | Location | Before | After | Why |
|---|---|---|---|---|
| HIGH, resolved | `apps/web/src/App.tsx`, `components/ComponentLibrary.tsx`, `styles.css` | No persistent vocabulary and playback dominated the first view | Searchable generated library, named diagram and separate Design/Simulate controls | The graph and how to build it are now the first reading path |
| MEDIUM, resolved | `apps/web/src/graph/layout.ts`, `packages/ui/src/tokens.css` | Eight-node example shrank into five small columns | Curated three-stage view coordinates and smaller cards | The example remains readable beside the library without changing graph semantics |
| MEDIUM, resolved | `apps/web/src/components/Canvas.tsx`, `styles.css` | Empty minimap and canvas actions competed with content | Empty minimap removed; actions moved into unused upper-right area | No dead blank map and no covered ingress group label |
| MEDIUM, resolved | `apps/web/src/styles.css` | Success toast covered the Job queue in the compact capture | Toast anchored into lower-left open canvas area | The notice no longer hides the diagram it describes |

Scoped design disposition: **Approve** for the inspected desktop diagram states. Historical suite rebaseline and unverified platforms remain follow-up work, not evidence of passing coverage.
