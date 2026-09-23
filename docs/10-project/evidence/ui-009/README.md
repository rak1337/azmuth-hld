# UI-009 overlap recovery evidence

**Status:** candidate evidence, 2026-09-23.

The focused Playwright test `tests/e2e/ui009-overlap.spec.ts` passed four Chromium journeys at 1280x720 and 1440x900, dark and light, against API 8091 and web 5191 from the isolated candidate worktree. It drags one card onto another, observes the notice, focuses Arrange and activates it with Enter, then checks that the notice clears. The dark journeys emulate reduced motion. Screenshots captured the overlap state before recovery: [dark 1280](overlap-dark-1280.png), [light 1280](overlap-light-1280.png), [dark 1440](overlap-dark-1440.png), [light 1440](overlap-light-1440.png). The screenshot state does not certify a drag-free result; the test asserts that after the action.

No animation was added. Animations-panel 10%-speed replay was not run. Safari/Firefox, touch, mobile, a screen reader and arbitrary dense graphs were not tested. The notice is a geometry report; Arrange is an available recovery action, not a guarantee for every possible layout.

| Severity | Location | Before | After | Why |
|---|---|---|---|---|
| HIGH, resolved | `apps/web/src/App.tsx`, global Enter handler | Focused Arrange button did not activate because Enter toggled playback | Enter reaches focused controls | Keyboard activation must work for recovery and other buttons |
| MEDIUM, resolved | `apps/web/src/components/Canvas.tsx` and `apps/web/src/styles.css` | Overlapping cards had no explanation | Static overlap message and Arrange action, visible in both themes/sizes | A reader can identify and recover from an impossible route arrangement |

Scoped design disposition: **Approve** for the four inspected desktop states and reduced-motion journeys. Unverified coverage is named above.
