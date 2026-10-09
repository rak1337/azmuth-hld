# REPO-001 — Repository map and dead-code cleanup

**Status:** Scoped review; integrated into main at `2fe0547`, not DONE. Historical packet context follows.

Current reconciliation2026-10-09: [status evidence audit](../reviews/2026-10-09-status-reconciliation.md).
**Historical packet status:** authorized by the user's 2026-09-23 request to clarify backend/frontend, remove unnecessary material and audit protocol boundaries. Owner and integrator: Codex desktop. Branch `codex/repo-audit`; worktree `.worktrees/codex-repo-audit`; base `bf18859`.

## Scope

Correct the root and engineering documentation to describe the implemented stack and current entry points. Map frontend, backend, domain, simulation, generated contracts, tests and policy records. Remove files proven unused by import search and build checks. Inspect the HTTP contract and build scripts for concrete boundary or protocol drift; record findings rather than changing Rust semantics under this packet.

## Boundaries

Preserve reviews, handoffs, accepted ADRs and evidence as immutable history. Do not remove source whose use is dynamic or uncertain. No transport or simulation semantic changes, external service, deployment or dependency upgrade.

## Acceptance

The root README gives a reliable first run and repo map; docs no longer claim no application code exists. Deleted code has no imports. Repository integrity, typecheck, lint, tests, build and contract drift pass. A post-code review records any remaining documentation and protocol gaps. The UI-010 candidate remains in its separate worktree.
