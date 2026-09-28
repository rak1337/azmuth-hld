# UI-014 component-name evidence

**Status:** candidate browser evidence, 2026-09-28. Chromium at the candidate worktree preview `127.0.0.1:5196`, proxied to the local Rust API. The four captures were inspected at original size after dismissing the template toast and closing the library where it opened by default. [Measurements](measurements.json) record actual DOM bounds for all 25 cards in each state. The 1:1 entry camera was observed at both widths.

| Severity | Location | Before | After | Why |
| --- | --- | --- | --- | --- |
| HIGH, resolved in this scope | `apps/web/src/styles.css` node labels | Five video-reference names needed more than one line and appeared ellipsised | All five render on two lines; none of the 25 names measures as clipped in four size/theme states | The diagram should name components without forcing selection or a native tooltip |
| MEDIUM, resolved in this scope | `packages/ui/src/tokens.css` and `apps/web/src/graph/layout.ts` | A 76px card could not fit a two-line name plus kind and summary | The card and router both measure 92px; all 25 cards paint at 92px with kind and summary contained | Card content and connection routes must share geometry |
| MEDIUM, open UI012-R01 | dense relationship paths | Multiple paths compete in the large graph | Unchanged | A separate path-tracing pass is still needed |

[1280 dark](1280-dark.png) · [1280 light](1280-light.png) · [1440 dark](1440-dark.png) · [1440 light](1440-light.png)

The artificial long unbroken name was clamped to two lines, stayed inside the card and retained the full string in its `title`; selecting a card also exposes its complete name in the inspector. This probe changed only browser DOM text for measurement. Existing geometry/layout unit checks and focused Chromium journeys cover routed card bounds, entry/Overview and control overlap. The task changes no motion or simulation semantics; dedicated playback frame-rate and DevTools 10%-speed checks were not run. Firefox, WebKit, mobile touch, 200% zoom and RTL were not run. This evidence supports the bounded label fix, not an overall UI quality verdict.
