# REPO-004 — Consolidate duplicate inspector CSS

**Status:** Scoped candidate `c212a54` integrated at `ed0fa65`; not DONE. Historical packet context follows.

Current reconciliation2026-10-09: [status evidence audit](../reviews/2026-10-09-status-reconciliation.md).
**Historical packet status:** amended plan. **Owner/reviewer/integrator:** Codex desktop, sole owner. **Branch/worktree:** `codex/repo-004`, `.worktrees/codex-repo-003`. **Base:** `3f342569f8342a3a9a34cf2b18f224e61dd2788e`. **Authorization:** user's repository refactor direction. The earlier API-duplicate claim was a read-range error, corrected in [the review correction](../reviews/2026-09-28-repo004-plan-correction.md).

## Outcome and scope

The selected-station drilldown repeats the same padding/margin/border CSS in two locations. Keep the earlier logical-border declaration and remove the later physical-border duplicate without changing browser geometry. Touch only `apps/web/src/styles.css` and task/review/ownership records. The API router has exactly one body-limit layer already and is out of scope. No new feature, limit value, transport shape or simulation semantics.

## Acceptance and verification

The selected Simulate drilldown still computes 8px bottom padding/margin and a 1px solid token border in dark and light. Run web build, focused browser inspection, repository integrity and diff check. Rust and API tests are not applicable to this CSS-only change. No new test case is warranted for identical declaration removal.

**Risk:** CSS cascade could change behavior; compare real computed styles before and after. **Pre-code review:** original approval superseded by [the corrected review](../reviews/2026-09-28-repo004-plan-correction.md). **Post-code review:** pending exact candidate.
