# REPO-004 — Remove duplicated runtime declarations

**Status:** planned. **Owner/reviewer/integrator:** Codex desktop, sole owner. **Branch/worktree:** `codex/repo-004`, `.worktrees/codex-repo-003`. **Base:** `3f342569f8342a3a9a34cf2b18f224e61dd2788e`. **Authorization:** user's repository refactor direction and P3 findings in the [current-stack review](../reviews/2026-09-28-current-stack-rereview.md).

## Outcome and scope

The API router installs the same `DefaultBodyLimit::max(MAX_DOCUMENT_BYTES)` layer twice, and the selected-station drilldown repeats the same padding/margin/border CSS in two locations. Keep one declaration for each without changing response framing or browser geometry. Touch only `apps/api/src/lib.rs`, `apps/web/src/styles.css` and task/review/ownership records. No new feature, limit value, transport shape or simulation semantics.

## Acceptance and verification

The router has exactly one body-limit layer; existing API tests still return 413 before parse and 415 for wrong content type. The selected Simulate drilldown still computes 8px bottom padding/margin and a 1px solid token border in dark and light. Run Rust format, clippy and API tests, web build, focused browser inspection, repository integrity and diff check. No new test case is warranted for identical declaration removal.

**Risk:** CSS cascade or Axum layer order could change behavior; compare real computed styles and existing route outcomes. **Pre-code review:** pending. **Post-code review:** pending.
