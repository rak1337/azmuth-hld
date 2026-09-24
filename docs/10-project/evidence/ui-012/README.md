# UI-012 evidence

**Status:** exact product candidate `dfbcb1dda11760bfbd2ad55cf516200769cf5089`, 2026-09-25. Local browser evidence; no deployment claim.

The 25-component video graph opens at 1:1 on the entry side at 1440×900 and 1280×720. The minimap renders all 25 nodes and its SVG uses the same box as its panel. Overview fits all 25 cards; Read from start restores 1:1. The smaller eight-node example retains the full fit. A resize keeps the reading zoom, and the initial 0×0 resize observation no longer displaces the camera.

| Severity | Location | Before | After | Why |
| --- | --- | --- | --- | --- |
| P2 | `apps/web/src/components/Canvas.tsx:274`, `apps/web/src/App.tsx:207` | 25-node document opened as an illegible whole-system thumbnail | 1:1 entry camera on a newly loaded large graph, with explicit Overview | Type-size and progressive disclosure: source-side cards can be read without losing full-system navigation |
| P2 | `apps/web/src/components/Canvas.tsx:401`, `:754` | MiniMap was an empty, clipped rectangle | Node dimensions are supplied; SVG and panel are both 180×120, all 25 nodes visible | Navigation control must show the system it purports to navigate |
| P3 | `apps/web/src/components/Canvas.tsx:359` | An initial resize could reanchor from 0×0 and send the camera to the lower right | Invalid first size is skipped; later resizes retain the reader's camera | View should not jump under the reader |

Screenshots inspected: [1440 dark](video-reading-1440-dark.png), [1440 light](video-reading-1440-light.png), [1280 dark](video-reading-1280-dark.png), [1280 light](video-reading-1280-light.png). [1440 overview](video-overview-1440-light.png) and [1280 overview](video-overview-1280-light.png) show the alternate whole graph view. Long card names and dense relationship paths remain visible limitations; the next visual pass should improve selection, path emphasis and compact chrome. These do not change contract or simulation output.

**Passed:** `pnpm typecheck`, `pnpm lint`, `pnpm test` (19 contracts, 9 UI package, 354 web), `pnpm contracts:check`, `pnpm build`, `python3 scripts/check_repo.py`, `git diff --check`; complete Chromium suite 96 passed, 11 pre-existing skips, zero failed. The earlier focused run passed 15/15. Reduced-motion journeys passed in the full suite. The full suite also printed example-topology frame readings at 0.25×, 0.5×, 1×, 2×, 4× and 8× on a Mac mini with Apple M4 and 16 GB memory; this is a local measurement of existing playback, not a performance claim for a 25-node simulation. Camera changes are immediate, so a 10% motion replay of this change is not applicable. Firefox/WebKit, mobile touch, deployment and a dedicated 25-node frame-rate run were not performed.
