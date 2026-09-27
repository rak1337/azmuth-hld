# UI-013 canvas-control evidence

**Status:** candidate evidence, 2026-09-27. Captured by `tests/e2e/ui013-controls.spec.ts` in Chromium with the real local Rust API and Vite frontend. Eight images cover closed/open controls at 1280×720 and 1440×900 in dark and light themes. The snapshots were inspected at original size. A geometry assertion measured the trigger and expanded panel against all 25 cards and found no overlap in these four states. The disclosed actions are visible; Overview closes the panel, and keyboard Enter → Tab → Escape returns focus to the trigger.

| Severity | Location | Before | After | Why |
| --- | --- | --- | --- | --- |
| HIGH, resolved in this scope | `apps/web/src/components/Canvas.tsx` and `apps/web/src/styles.css` | Four actions permanently occupied a 202px cluster over top-right graph cards at 1280 | One 40px-high labelled trigger rests in empty top-left margin; actions expand horizontally in that margin only on demand | The canvas is the primary content and controls should not obscure a card |
| MEDIUM, open UI012-R01 | large reference card labels and relationship routes | Names truncate and paths densely cross | Unchanged | A reader still needs clearer path tracing and longer names |
| LOW, open | narrow screens below 700px | Expanded tools use a vertical fallback | Not measured in a mobile browser | Touch and mobile layout remain unverified |

[Closed 1280 dark](closed-1280-dark.png) · [Open 1280 dark](open-1280-dark.png) · [Closed 1280 light](closed-1280-light.png) · [Open 1280 light](open-1280-light.png)  
[Closed 1440 dark](closed-1440-dark.png) · [Open 1440 dark](open-1440-dark.png) · [Closed 1440 light](closed-1440-light.png) · [Open 1440 light](open-1440-light.png)

The reduced-motion browser journey ran in the focused suite. This task changes no animation or simulation playback state. A DevTools Animations panel replay at 10% and dedicated 25-node frame-rate readings were not run; neither is claimed verified. Firefox/WebKit and mobile touch were not run. Approval here can only be for this bounded control relocation, not for the user's broader UI quality goal.
