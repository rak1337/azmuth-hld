# SIM-001 handoff — 2026-09-20

**Status:** record, immutable history. Never edit; add a new handoff.

## Identity

- Task: SIM-001 — Deterministic simulation engine spike, `docs/10-project/tasks/SIM-001.md`.
- Owner: DeepSeek implementer/integrator, session `session-aa07373d-fb85-413b-b445-5ce57a3b4930`.
- Branch: `deepseek/sim-001`. Worktree: `.worktrees/sim-001`.
- Base SHA (stacked on the unreviewed UI-001 candidate): `7ac12a0e37271dc0fc2ab979bb7926e3ada0b7b9`.
- Candidate SHA: `522caef0823ff07563ad200fc40c4cba1c38c443`. Working tree clean.
- Plan revision: `957232a` on `main`, cherry-picked into the branch as `35b4931`.
- Status: **implemented and verified locally; UNREVIEWED; not integrated. Not DONE.**

## Authorization

Covered by `docs/10-project/reviews/M0.2-M0.5-override-and-review-deferral.md`. No review exists and this
handoff is not an approval.

## Completed work

- `crates/simulation` engine at model version `sim-0.1.0`: integer-millisecond `SimTime`, strict
  `(time, sequence)` event ordering with arrivals pre-scheduled, SplitMix64 generator, single
  service/queue model with bounded or unbounded waiting and rejection as backpressure, dispatch that never
  lets an arrival overtake a waiting request.
- Event-derived metrics with explicit denominators, a covered window distinct from the planned window,
  truncated per-mille utilisation, nearest-rank latency whose empty case is `Unavailable`, and an asserted
  conservation identity.
- Hard event and simulated-time budgets, step-boundary cancellation, and snapshot/restore.
- 13 analytic fixture tests with hand-computed expectations (single server without queueing, single server
  with backlog and rejection, two servers, ties, overload, empty latency, replay, cancellation, both
  budgets, snapshot, provenance) plus 15 unit tests.
- Docs: `docs/04-simulation/CONTRACT.md` promoted from draft to the implemented contract,
  `crates/simulation/README.md` and `CHANGELOG.md` updated.

## Checks (run by the integrator at candidate `522caef`)

Passed: `cargo fmt --all -- --check`; `cargo clippy --workspace --all-targets -- -D warnings`;
`cargo test --workspace` — 10 suites green including 15 simulation unit tests and 13 analytic fixtures;
`pnpm typecheck`; `pnpm lint`; `pnpm test` — 62 tests; `pnpm contracts:check`; `python3
scripts/check_repo.py`.

Purity audit: `grep` over `crates/simulation` for `std::time`, `SystemTime`, `Instant`, `f64`, `f32`,
`thread_rng`, `rand::`, `std::fs`, `std::net`, `std::env` and `File` returned **no matches**.

Not run: CI (no remote); combined integration tests on a merge; any deployment check. Not applicable:
browser and benchmark checks (no UI change on this branch).

## Decisions and known limitations

- An event exactly at `duration_ms` is processed; the run stops when the next event exceeds it.
- Arrivals are pre-scheduled at engine creation, which fixes the tie rule (an arrival outruns a
  completion scheduled later) and bounds the queue by the window. A scenario whose arrivals exceed the
  event budget is rejected at creation.
- `range_inclusive` reduces with the remainder, so values are slightly biased towards the low end. The
  bias is bounded by `span / 2^64` and is documented rather than hidden; rejection sampling is deferred.
- Only constant and uniform-integer distributions exist. Floating-point sampling was deliberately avoided
  so replay cannot drift between platforms.
- **No model is derived from a System Graph.** The run only echoes a `graph_revision` string. No mapping
  from nodes and edges to arrivals, servers or service times is specified, and inventing one would be
  fake precision. This is the most important gap for anyone continuing the work.
- No calibration, confidence interval, warm-up analysis, memory budget or live-system claim exists.
- Everything stacks on three unreviewed candidates (`d20fb27`, `f1bc746`, `7ac12a0`).

## Exact next action

The authorized M0.2–M0.5 chain is complete as unreviewed candidates. The next action belongs to the user:
either resume Codex reviews and integrate BOOT-001, GRAPH-001, UI-001 and SIM-001 in dependency order at
their recorded SHAs, or authorize further scope explicitly. Deriving a simulation model from the System
Graph, and KNOW-001, are **not** authorized today.

Receiving owner: the next session or human continuing Azmuth HLD; read `AGENTS.md`,
`PROJECT_STATE.yaml` and this handoff first.
