# UI-002 handoff — start here

**Status:** record, immutable history. Never edit; add a new handoff.

## Identity

Project: **Azmuth HLD**. Checkout root: `/Users/5thdimension/Documents/ChatGPT/azmuth-hld` (renamed by
the user; `main` is at `70e2fa2` and carries the coordination half). Latest candidate in the stack is
`3159597631ca1948b4fd4ad989dba38eaa9a4cfd` on `deepseek/rename-azmuth` / `.worktrees/rename-azmuth`,
which is where the local preview runs.

## Why this handoff exists

The user rejected the UI-001 surface as unusable and as not a visualizing tool, and then specified what
they want instead: dark mode, something they can play with, visually appealing, live visualization
driven by changing components, simulation, animated traffic, and the ability to see what is happening
inside every part of the system. This document is the entry point for that work. Read it first, then the
packets.

## Authorization

Recorded in `PROJECT_STATE.yaml` under `authorization` and `authorized_not_started`.

- **Authorized:** UI-002, SIM-002, UI-003, with the dark-mode, playable and animated-visualization
  requirements added on 2026-09-20. The example graph is the web service topology in
  [UI-002](../tasks/UI-002.md).
- **Still excluded:** KNOW-001, repository ingestion, production telemetry, digital twin, 3D, billing,
  external deployment.
- **Reviews:** deferred by the user. No integration, no DONE, no verdict is claimed anywhere. The Codex
  verdict `CHANGES_REQUESTED` remains in force against the superseded SHAs of the older stack.

## Read before writing UI code

1. [The design standard](../../02-ui/DESIGN_STANDARD.md) — binding. Dark-first, the exact motion
   values, radius and surface rules, and the verification procedure that must be produced.
2. `skills/better-ui/SKILL.md` and its siblings `better-colors`, `better-typography`, `better-layout`
   and `better-accessibility`, **vendored in this repository** at commit
   `267330e1adfc66a718fb65fa6918c1f06d0a689e` (MIT). They are on disk and need no installation; read
   the files directly if the session skill catalog does not list them.
3. [ADR-0011](../decisions/ADR-0011-graph-to-simulation-model.md) before any simulation code: contract
   v0 declares no service time and no arrival rate, so those are run inputs and must be echoed as
   assumptions.
4. [ADR-0012](../decisions/ADR-0012-simulation-traces-and-replay.md) before any animation code: a run
   returns a bounded trace and the browser replays it. Nothing animates that the engine did not report.

## What happened, in one paragraph

UI-001 built a workbench spike whose acceptance criteria were empty states and refusals rendered as
text, and which put visual design and edge authoring out of scope. It passed 94 JS tests and 10 browser
journeys and was still unusable: no canvas on first load, no way to draw an edge, no simulation
surface, developer prose as product copy. The user's rejection and the measured defects are recorded in
[the failure record](../reviews/2026-09-20-UI-001-failure-record.md). The lesson to carry: assert the
outcome, look at the running product, and verify motion at 10% speed before reporting a candidate.

## What is new on disk

- [The design standard](../../02-ui/DESIGN_STANDARD.md), plus the vendored `better-*` interface skills
  and their adapters under `.agents/skills/` and `.claude/skills/`.
- [ADR-0011](../decisions/ADR-0011-graph-to-simulation-model.md) — graph to simulation model.
- [ADR-0012](../decisions/ADR-0012-simulation-traces-and-replay.md) — traces, replay and truncation.
- [UI-002](../tasks/UI-002.md) — workbench rebuild, dark-first, with the exact example topology.
- [SIM-002](../tasks/SIM-002.md) — multi-station model, trace and `POST /graphs/simulate`.
- [UI-003](../tasks/UI-003.md) — live playback, traffic animation, drill-down and live re-run.

## Exact next action

1. Confirm the working tree state: `git -C /Users/5thdimension/Documents/ChatGPT/azmuth-hld status
   --short`. The coordination documents for this handoff may be uncommitted; commit them on `main`
   before branching so the packets, the design standard and the vendored skills travel with the
   branches.
2. Create the two worktrees from the latest candidate:

   ```
   git -C /Users/5thdimension/Documents/ChatGPT/azmuth-hld worktree add \
     .worktrees/ui-002 -b deepseek/ui-002 3159597631ca1948b4fd4ad989dba38eaa9a4cfd
   git -C /Users/5thdimension/Documents/ChatGPT/azmuth-hld worktree add \
     .worktrees/sim-002 -b deepseek/sim-002 3159597631ca1948b4fd4ad989dba38eaa9a4cfd
   ```

3. Add both to `coordination/ASSIGNMENTS.json` with the fields the file already uses, and keep
   `authorized_not_started` in `PROJECT_STATE.yaml` current.
4. Clean rebuild before trusting any test count: the worktrees predate the directory rename and their
   compiled artifacts bake the old `CARGO_MANIFEST_DIR`, which silently collapses the Rust suite.
   `cargo clean` in each worktree, or remove their `target/` directories.
5. Start with **UI-002 criteria 1 and 9**: a canvas that exists at zero nodes, a one-click example
   graph, and a dark-first token layer. That is the fastest path to a surface the user can look at and
   judge, and every later packet builds on those tokens. In parallel, SIM-002 can proceed in its own
   worktree because it touches only Rust.

## Claims that must not be made

No candidate is reviewed, integrated or DONE. Do not describe a run as validated. Do not present a
figure the engine did not report, and do not animate anything that is not in the trace. The preview on
ports 5173 and 8080 is user-reserved: do not stop or restart it without asking, and never reuse port
3080, which is the harness GUI.

## Open questions carried forward

1. Contract limits versus the document byte limit (GRAPH-002 measurement) — unreconciled.
2. `/graphs/validate` and the new `/graphs/simulate` are unauthenticated; auth and rate limiting are
   unreviewed.
3. Whether simulation parameters should become contract fields (ADR-0011, open question 1).
4. Whether the engine should execute declared timeouts and retries (ADR-0011, open question 2).
5. Whether traces should be pageable, and whether runs should be persisted server-side
   (ADR-0012, open questions).
