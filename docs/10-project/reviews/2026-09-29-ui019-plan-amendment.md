# UI-019 relationship navigation amendment

**Status:** APPROVED 2026-09-29. **Reviewer:** Codex desktop, distinct plan pass after inspecting the candidate browser's component walk; not independent. **Base:** `cbe00c315a27597b40bb31790d5e0f8b0ef37780`. This amends [UI-019](../tasks/UI-019.md) and its [pre-code review](2026-09-29-ui019-pre-code.md).

The existing walk names every incoming and outgoing relationship but renders them as static text. Allow a reader to activate a relationship row and jump to its declared other endpoint, using the existing `WalkStep` identifiers and `onStepIndexChange`. Use native buttons, visible focus and clear hover cues; preserve the current component order, previous/next, jump list and simulation report boundary. This is document navigation, not a claim that the relationship is a simulated request path. Verify one branch on the 25-component reference in a real browser and ensure keyboard activation works.

The first UI-019 browser capture also showed the expanded map strip covering the Client and identity group heading. Move it into the open band to the right and verify group-label geometry at 1280×720 and 1440×900. This placement correction is within the original plan.

**Verdict:** APPROVED within UI-019 for this bounded navigation and placement correction. Exact-candidate post-code review remains required.
