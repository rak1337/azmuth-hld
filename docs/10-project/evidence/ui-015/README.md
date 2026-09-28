# UI-015 relationship-focus evidence

**Status:** candidate browser evidence, 2026-09-28. Chromium at the candidate worktree preview `127.0.0.1:5196`, using the local Rust API. [Measurements](measurements.json) capture the DOM state at 1280×720 and 1440×900 in dark/light, plus hover, clear, selected relationship, request following and reduced motion. The five original-size captures were inspected.

| Severity | Location | Before | After | Why |
| --- | --- | --- | --- | --- |
| HIGH, resolved in this scope | `apps/web/src/components/Canvas.tsx`, `GraphEdge.tsx` | All 46 relationship routes competed when a component was selected | Selecting Application front door keeps six incident routes at group opacity 1 and quiets 40 others to 0.22 at all four size/theme states | The reader can trace immediate connections without losing the overall graph |
| MEDIUM, resolved in this scope | `apps/web/src/styles.css` selected route | A later base path rule overrode the earlier accent stroke, so selected routes computed as grey | The selected or hovered path now computes to the accent stroke at 2px; the duplicate earlier rule was removed | Selection needed a visible static cue beyond opacity |
| MEDIUM, resolved in this scope | quiet route hover and clear | No isolation behavior existed | Hover restores a quiet route to opacity 1; clearing selection restores all 46; selecting one relationship quiets 45 | Context remains discoverable and reversible |
| MEDIUM, open | large selection overlay | The inspector can cover downstream nodes and route detail | Unchanged | Its footprint still hurts workbench readability and needs a separate bounded UI task |

[Node focus 1280 dark](node-1280-dark.png) · [1280 light](node-1280-light.png) · [1440 dark](node-1440-dark.png) · [1440 light](node-1440-light.png) · [Selected relationship 1280 dark](edge-1280-dark.png)

Following a request leaves the new context cue inactive (zero context-muted routes) while the existing trace cue dims nine of ten unrelated edges in the eight-node example. Reduced motion preserves six focused and 40 quiet routes and sets their transition duration to zero. The existing request-following, moving-dot, reduced-motion and edge-inspection browser journeys pass. This task changes no simulation event, trace, path geometry or graph document.

Not verified: Firefox/WebKit, touch, 200% zoom, RTL, DevTools 10%-speed animation replay and dedicated 25-node playback frame-rate measurement. The task does not claim whole-workbench visual approval while the inspector footprint and wider UI dissatisfaction remain open.
