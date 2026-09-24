# REPO-002 — Reconcile live repository guidance

**Status:** guidance candidate `2c0580a` approved by [scoped post-code review](../reviews/2026-09-25-repo002-post-code.md) and integrated into main at `e83680b`; no DONE claim. **Owner/integrator:** Codex desktop. **Worktree/branch:** `.worktrees/codex-repo-002`, `codex/repo-002`. **Base:** `dbb133f`. **Priority:** P1. **Authorization:** user's ongoing request to clean the repository, clarify frontend/backend and protocols.

## Goal

The initial REPO-001 map exists, but live guidance still calls the implemented 0.3.0 System Graph a superseded draft; the root README does not map content, coordination and infrastructure; UI-010 backlog text says a browser rebaseline is open after UI-011 completed; the harness guide presents the historical DeepSeek adapter as a current path; and `PROJECT_STATE.yaml` claims KNOW-001 and all releases are automatically authorized while canonical AGENTS.md explicitly gates knowledge and deferred areas. These contradictions make the repo harder to navigate and risk out-of-scope work.

## Scope and boundaries

Correct only living guidance and status indexes: root README, docs map, harness guide, backlog, state authorization wording, `content/README.md`, `infra/README.md`, and the status preface of `docs/10-project/milestones/M0.1.md`. Preserve the milestone's historical body, immutable review/handoff records, ADRs, historical task packets, adapter files and milestone-specific Playwright configs. The latter are still referenced by `scripts/verify_candidate.sh` or historical reproduction. No product code, schema, HTTP route, simulation semantics, dependency or deployment change. Do not retroactively characterize historical work as authorized or approved; describe its current review status.

## Acceptance

1. A new reader can identify frontend, backend, source-of-truth crates, generated contracts, content, tests, coordination, docs and local-only infrastructure from the root README.
2. The docs map correctly labels the implemented 0.3.0 System Graph and the historical DeepSeek entry point. Live backlog rows do not claim UI-011 work is still pending.
3. The state index and AGENTS.md agree that further KNOW-001 and deferred-area work needs explicit scope authorization; historical integrations remain recorded, no DONE claim.
4. `python3 scripts/check_repo.py`, link/JSON parsing, `git diff --check` and a diff audit pass. Application test/build reruns are not required for guidance-only edits; run if a touched file changes a gate.

Risks: historical records are intentionally numerous; deleting them would erase provenance. This packet improves navigation and status rather than claiming the whole repository is refactored.
