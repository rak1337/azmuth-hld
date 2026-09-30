# Azmuth HLD agent contract

**Status:** canonical. Read at every session start.

## Read at every session start

1. `PROJECT_STATE.yaml` — the live authorization and progress index.
2. `docs/README.md` — the documentation map, so you read the right file instead of all of them.
3. The current task packet under `docs/10-project/tasks/`, and the handoff named in state.
4. `docs/09-engineering/REVIEW_POLICY.md`, then the reviews referenced by the task.
5. Relevant accepted ADRs under `docs/10-project/decisions/`.
6. For browser surfaces, `docs/02-ui/DESIGN_STANDARD.md` (binding).
7. Only the skills you need, from `skills/INDEX.md`.

Inspect Git status and the actual worktree before touching files.

Azmuth HLD helps engineers learn, design, simulate and review systems using a shared System Graph.
Full vision: `docs/00-product/BLUEPRINT.md`.


## Current ownership — 2026-09-23

The user transferred the whole project to Codex: “not gonna use deepseek anymore, its all on you”.
Codex owned implementation and integration through 2026-09-29 and resumed on the user's 2026-09-30
continuation. The user plans to switch to a user-selected local model later; read the current state
handoff before assuming ownership. Keep
distinct plan and post-code review passes; do not present same-session review as independent review.
Historical branches, dirty worktrees and review records remain preserved. Start with the current
handoff in PROJECT_STATE.yaml; older task handoffs describe historical ownership.

## Current scope gate

**2026-09-30 direction:** repository restructuring (REPO-005) and UI-018/019/020/021 loaded-graph reading improvements are integrated; broader visual composition and parity review remain next; use root `PENDING_WORK.md` as the short queue. The detailed candidate history remains in the task, review and handoff records. This paragraph reflects the user's newer instruction.

The user authorized the M0.2–M0.5 chain (GRAPH-001, UI-001, SIM-001), then GRAPH-002, then the rename
(RENAME-001/RENAME-002), and on 2026-09-20 rejected the UI-001 surface and authorized a full workbench
rebuild: **UI-002, SIM-002 and UI-003**, with dark mode as the default, live simulation playback,
animated traffic and per-component drill-down. `skills/better-ui` and the vendored interface skills are
the UI standard.

A Codex stacked review at `docs/10-project/reviews/2026-09-20-codex-stacked-review.md` returned
**CHANGES_REQUESTED** against the earlier stack. Findings R01–R09 have been remediated pending
re-review; that verdict stays in force against the superseded SHAs and does not block the newly
authorized revamp work.

`KNOW-001` and every deferred area (repository ingestion, telemetry, digital twin, 3D, billing,
deployment) still require explicit user authorization. Do not create cloud resources or deploy.

The M0.2-M0.5 stack, GRAPH-002 and the rename are integrated into `main` without a Codex verdict, under
the recorded review deferral. Integration is not approval: no task is DONE and the standing verdict
still applies to the reviewed SHAs.

## Authority

Explicit current user direction > this agent contract and review policy > accepted ADRs for design >
architecture contracts > product blueprint > milestone/backlog > comments/history.
`PROJECT_STATE.yaml` is the progress and authorization index, not permission to rewrite architecture.
Surface conflicts and document decisions. The historical brief is not operative instructions.

## Coding gates

Every implementing model reads the recorded Codex pre-code input and post-code findings. Follow the
review lifecycle; never approve on another model's behalf, fabricate a review, or treat a chat summary
as a persisted approval. Review fixes within approved scope may proceed, but need re-review before
integration.

Use isolated worktrees for concurrent work. Only the designated integrator updates shared project
state and ownership records. Never overwrite another agent's dirty changes. Do not kill or restart an
unowned preview. Coordination is a manual policy, not an installed locking service.

## Architecture invariants

Rust owns domain validation and simulation semantics. UI state and rendering stay separate, and layout
is view data that never enters a contract document. Transport types are generated from the reviewed
versioned contract; never hand-maintain divergent domain models. Simulation numbers must come from
model events, with assumptions, seeds, versions and limits reported alongside. No fake precision, no
universal technology rankings, no unsupported AI claims. Nothing animates that the engine did not
report. Repository analysis, telemetry, digital twins and 3D remain deferred.

## Verification and completion

Repository integrity and documentation structure: `python3 scripts/check_repo.py`. It checks state
references, local links, skill adapters, assignment shape and the documentation structure rules in
`docs/README.md`; it cannot prove harness obedience and is not an application test.

Application checks at the current candidate: `cargo fmt --all -- --check`,
`cargo clippy --workspace --all-targets -- -D warnings`, `cargo test --workspace`; UI: the pinned pnpm
typecheck, lint, unit and Playwright browser journeys, plus the design-standard verification table for
any browser surface. These are verified only on the candidate branch until that candidate is reviewed
and integrated.

DONE requires applicable acceptance evidence, updated docs, resolved review findings and Codex
post-code approval of the exact candidate. Distinguish passed, failed, not run and not applicable.
Never call unexecuted browser or deployment checks verified.

Before ending: create a handoff from `docs/10-project/templates/HANDOFF.md`, reconcile task and state
through the integrator, and report completed work, changes, checks, decisions, known issues, blockers
and the next task. Implementation is authorized only within the scope recorded in `PROJECT_STATE.yaml`.
