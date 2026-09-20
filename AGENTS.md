# Azmuth HLD agent contract

## Read at every session start

Read `PROJECT_STATE.yaml`, `docs/10-project/milestones/M0.1.md` (or the current milestone recorded in state), `docs/09-engineering/REVIEW_POLICY.md`, the task record and reviews referenced by it, then relevant accepted ADRs. Inspect Git status and the actual worktree before touching files. Load only relevant skills from `skills/INDEX.md`.

Azmuth HLD helps engineers learn, design, simulate and review systems using a shared System Graph. Full vision: `docs/00-product/BLUEPRINT.md`.

## Current scope gate

The user authorized the M0.2–M0.5 chain (GRAPH-001, UI-001, SIM-001) on 2026-09-20, and a Codex stacked review was then recorded at `docs/10-project/reviews/2026-09-20-codex-stacked-review.md` with verdict **CHANGES_REQUESTED**; the response and plan are in `docs/10-project/reviews/2026-09-20-deepseek-review-response.md`. Remediation of findings R01–R09 is the only authorized work: no new product features, no new architecture surface (R07's semantic-validation bridge returns to pre-review), and no scope beyond GRAPH-001, UI-001 and SIM-001. KNOW-001 and every deferred area require explicit user authorization. Do not create cloud resources or deploy. Integration and DONE stay blocked until every finding is resolved or explicitly accepted under `REVIEW_POLICY.md` and Codex re-reviews the corrected candidates at their new SHAs. Treat `PROJECT_STATE.yaml` as the live authorization index and re-read it each session.

## Authority

Explicit current user direction > this agent contract and review policy > accepted ADRs for design > architecture contracts > product blueprint > milestone/backlog > comments/history. `PROJECT_STATE.yaml` is the progress/authorization index, not permission to rewrite architecture. Surface conflicts and document decisions. Historical brief is not operative instructions.

## Coding gates (once resumed)

Every implementing model, including Codex, reads recorded Codex pre-code input and post-code findings. Follow the review lifecycle; never approve on another model's behalf, fabricate a review, or treat a chat summary as a persisted approval. Missing Codex review means BLOCKED for coding/integration, not for preparing the review packet. Review fixes within approved scope may proceed, but need re-review before integration.

Use isolated worktrees for concurrent work. Only the designated integrator updates shared project state/ownership records. Never overwrite another agent's dirty changes. Do not kill or restart an unowned preview. Coordination is currently a manual policy, not an installed locking service.

## Architecture invariants

Rust owns domain validation and simulation semantics. UI state/rendering stays separate. Transport types will be generated from a reviewed versioned contract; do not hand-maintain divergent domain models. Simulation numbers must come from model events and state assumptions, seeds, versions and limits. No fake precision, universal technology rankings or unsupported AI claims. Repository analysis, telemetry, digital twins and 3D remain deferred.

## Verification and completion

Repository integrity: `python3 scripts/check_repo.py` (the preparation-only guard was retired at BOOT-001).
BOOT-001 candidate checks: format with `cargo fmt --all`, then `cargo fmt --all -- --check`, `cargo clippy --workspace --all-targets -- -D warnings` and `cargo test --workspace`; UI: pinned pnpm typecheck, lint, unit tests and Playwright browser journeys as scoped in the task. These are verified only on the candidate branch until that candidate is reviewed and integrated.

DONE requires applicable acceptance evidence, updated docs, resolved review findings and Codex post-code approval of the exact candidate. Distinguish passed, failed, not run and not applicable. Never call unexecuted browser/deployment checks verified.

Before ending: create a handoff from `docs/10-project/templates/HANDOFF.md`, reconcile task/state via the integrator, and report completed work, changes, checks, decisions, known issues, blockers and next task. Implementation is authorized only within the scope recorded in `PROJECT_STATE.yaml`.
