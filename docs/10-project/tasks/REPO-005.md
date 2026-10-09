# REPO-005 — simplify the active repository surface

**Status:** Corrected structure candidate integrated on main at `77f6142`; not whole-product DONE. Historical packet context follows.

Current reconciliation2026-10-09: [status evidence audit](../reviews/2026-10-09-status-reconciliation.md).
**Historical packet status:** in progress. **Owner:** Codex, sole integrator. **Base:** `304044e`; **branch/worktree:** `codex/repo-005-structure`, `.worktrees/codex-repo-003`. **Authorization:** user's 2026-09-29 request to restructure before more features.

## Scope

Make `PENDING_WORK.md` the short current queue; trim model-specific legacy adapters, duplicate project skills and unused screenshot evidence; keep useful decisions, contracts, task/review records and the working app. Document the frontend/backend map and skill provenance. Update the integrity guard to match the remaining discovery paths.

## Acceptance

- No missing local links, dangling active skill adapters or state references.
- Codex and Claude each have a discoverable, valid `SKILL.md` for every kept project skill.
- Removed evidence has no filename references in tracked docs; Git history remains the historical archive.
- Repo integrity, diff check and relevant application checks pass. No new test case is required for file navigation and cleanup.

## Risk and review

Symlink discovery cannot be proved by the link integrity check alone. Avoid deleting historical reviewed code or referenced decision evidence. Inspect the changed tree in a distinct post-code pass before integration. Product implementation remains paused until this cleanup is complete.
