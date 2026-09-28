# UI-016 browser evidence

**Status:** candidate verification, 2026-09-28. **Browser:** local Chromium in Codex in-app browser; 1280×720 dark Design and 1440×900 light Simulate. **Reference:** 25 components, 46 relationships, Application front door selected.

| Severity | Location | Before | After | Why |
| --- | --- | --- | --- | --- |
| HIGH, resolved | `apps/web/src/styles.css:795` | Selected panel measured 336×552 at 1280×720 and concealed downstream nodes | Compact panel measured 300×302 at 1280×720; 300×378 at 1440×900 | Layout and reading order: Upload intake, cache and Recommendation remain visible beside the selection |
| MEDIUM, resolved | `apps/web/src/App.tsx:790` | Design showed run-derived station drilldown and interior above document controls | Design shows Name, Kind and configuration first; Simulate retains both run views | Progressive disclosure: editing controls match the current view |
| MEDIUM, resolved | `apps/web/src/sim/SelectionOverlay.tsx:45` | The taller panel was the only way to reach all controls | Visible button expands from 302 to about 533px at 1280×720; Enter activates it; body scroll remains available | Focus and keyboard access: full detail remains reachable |

Live browser inspection showed dark compact Design and light compact Simulate. The browser screenshots were inspected in the session but were not saved as durable files. The four size/theme captures required by the design standard are incomplete; dark 1440 and light 1280 were not inspected. Reduced motion: existing Chromium journey passed. DevTools 10% replay, dedicated 25-node frame-rate measurements, mobile/touch, RTL and 200% zoom were not run. The existing simulation journey logged frame-rate readings for an eight-node graph at all playback speeds; those readings do not establish 25-node performance. No new test case was added.
