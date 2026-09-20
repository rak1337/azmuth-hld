# Codex post-code review — BOOT-001 through SIM-001

**Status:** record, immutable history. Never edit; add a new record.

Date: 2026-09-20. Reviewer: Codex, user-requested review in the VisuLog task. Implementer: DeepSeek 4.1 Flash (user identification). Phase: post-code. **Overall verdict: CHANGES_REQUESTED. Do not integrate the stack or resume new feature scope on the strength of this review.**

This is the feedback DeepSeek must read and acknowledge before its next implementation session. No product code was changed by the reviewer. No implementation branch was merged, rebased or approved on someone else's behalf. This review does not itself authorize further feature work.

## Exact reviewed revisions

Main coordination snapshot: `f2add2f`. All four candidate worktrees were clean when inspected.

| Task | Base SHA | Candidate SHA | Verdict |
|---|---|---|---|
| BOOT-001 | ec2993e739ececaf4a4de0e8827442c7f7e7d5bd | d20fb270a683e5b8838b0b9dc57f691824cb7d18 | APPROVED for the limited bootstrap code; no integration performed |
| GRAPH-001 | d20fb270a683e5b8838b0b9dc57f691824cb7d18 | f1bc74605b4c2d3f75cfa67f7f82472c5777e357 | CHANGES_REQUESTED: R09; also coordinate R07 with UI |
| UI-001 | f1bc74605b4c2d3f75cfa67f7f82472c5777e357 | 7ac12a0e37271dc0fc2ab979bb7926e3ada0b7b9 | CHANGES_REQUESTED: R02, R04–R07 |
| SIM-001 | 7ac12a0e37271dc0fc2ab979bb7926e3ada0b7b9 | 522caef0823ff07563ad200fc40c4cba1c38c443 | CHANGES_REQUESTED: R01, R03, R08; inherits earlier blockers |

Files/line numbers below are relative to the candidate checkout. The combined candidate is `.worktrees/sim-001`; the affected earlier-task files are inherited there. Approval of BOOT-001 covers the bootstrap only, not a production deployment, unchanged future candidates, or the entire stack. Local checks used the combined candidate; the isolated historical BOOT suite was not separately rerun.

## Findings

### R01 — P1: Utilization omits every unfinished service interval

Location: `crates/simulation/src/engine.rs:228–233, 322–324`; tests currently encode the error in `crates/simulation/tests/analytics.rs`.

`busy_ms` increases only at ServiceEnd. A request still being served at the window boundary, cancellation or event cutoff contributes zero, although its server was occupied. Reproduced with duration=100 ms, arrivals every 50 ms, one server, service=1000 ms, no jitter: the server is busy for the entire window, but the result is busy_ms=0 and utilization=0/1000. The existing backlog fixture also expects 780/950 even though the server is continuously busy through 950 ms. This would make an overloaded architecture appear underutilized.

Required fix: account for each active service interval through the actual observation boundary, without double counting when metrics are read repeatedly or a snapshot resumes. Completed-request latency should still exclude unfinished requests. Correct the analytic expectations rather than preserving the current tests. Add duration, cancellation/event-budget, multiserver and snapshot/repeated-metrics cases; bump the model version for changed semantics.

### R02 — P1: A valid imported ID can freeze Add node indefinitely

Location: `apps/web/src/graph/model.ts:199–203` and `apps/web/src/graph/reducer.ts:76–84`.

Load an otherwise valid graph with ID `node-9007199254740992`. `counterFromDocument` accepts it as a finite Number. In `nextGeneratedId`, `counter + 1 === counter` at that value, so the candidate ID remains the existing ID and the do/while never exits. Clicking Add node blocks the browser thread. This is a valid opaque ASCII ID under the Rust contract, not a malformed-input-only concern. The arithmetic and counter extraction were reproduced; the unbounded loop was deliberately not run in the user's browser.

Required fix: use a bounded collision-safe generator that does not interpret arbitrary opaque IDs as an incrementable unsafe Number. Preserve loaded IDs. Test the safe-integer boundary, larger numeric suffixes, long suffixes and collisions, with a bounded completion expectation.

### R03 — P2: The planned duration can override an earlier simulated-time budget

Location: `crates/simulation/src/engine.rs:192–200, 218–225`.

`step` checks duration before max_sim_time_ms. With duration=100, arrival interval=200 (one arrival), service=1000 and max_sim_time_ms=50, the next completion exceeds both limits. Reproduced result: DurationReached with covered_ms=100, despite the hard time budget being 50. A second case (duration=1000, one service ending at 500, time budget=100) stops with covered_ms=0 because no event occurred between zero and the cutoff. The first case unequivocally misreports the controlling bound; the second exposes the need to define observation time independently of the last processed event.

Required fix: determine the earliest applicable observation cutoff and report its stop reason consistently; use the same boundary for utilization. Specify equal-limit precedence and distinguish a running snapshot from a completed report. Test a cutoff between events, one next event exceeding both limits, equal limits, and events exactly on the boundary.

### R04 — P2: Deleting a parent produces dangling containment references

Location: `apps/web/src/graph/reducer.ts:277–284`.

Load the committed valid `hierarchy.json`, delete `svc-api`: `worker-indexer` and `cache-sessions` remain with parent_id=`svc-api`. Edge cleanup alone does not preserve the contract. The reducer output was reproduced and Ajv accepts/saves it, while Rust rejects it with MissingParent.

Required fix: choose and document a safe deletion rule (reject while children exist, explicitly reparent, or deliberate subtree deletion). Apply it atomically with edge/layout/selection changes. Regression tests must validate the resulting graph through the authoritative rules and cover undo/redo, descendants and incident edges.

### R05 — P2: Changing kind leaves relationships invalid for the new kind

Location: `apps/web/src/graph/reducer.ts:230–235`.

On a two-service `calls` graph, changing the target to `queue` clears configuration but retains the `calls` edge. This violates the accepted relationship matrix. Reproduced reducer output remains accepted by schema-only persistence. The ordinary inspector action can therefore corrupt a previously valid graph.

Required fix: validate incident relationships before committing a kind change. Reject with a clear explanation or use an explicit, undoable edge-resolution action; do not silently change relationship meaning. Test incoming/outgoing edges, each relevant kind transition and undo/redo against Rust fixtures or a parity-checked rule source.

### R06 — P2: An unsubmitted kind draft leaks to a different node

Location: `apps/web/src/components/Inspector.tsx:104, 121`; `apps/web/src/App.tsx:230–235`.

The Inspector stays mounted when node selection changes, so its kindDraft state survives. In Chromium: select service node A, choose Queue without submitting, then select service node B. The selector still says Queue although B is a service; pressing Change kind changes B using A's draft. Form keys do not reset state owned by the Inspector itself.

Required fix: scope drafts to node identity or reset them on selection changes. Cover switching directly between nodes, deselect/reselect and undo/load replacement. A browser regression should verify B's kind control starts with B's actual kind and that A's unsubmitted draft cannot mutate B.

### R07 — P2: Schema success is treated as import validity when known-invalid graphs pass it

Location: `apps/web/src/graph/persistence.ts:42–44, 54–58, 88`; generated schema and Rust validation are the relevant boundary.

Ajv checks the structural schema only. I ran the committed invalid fixture corpus through the exact schema/options: all nine `validate__*.json` fixtures were accepted, including unknown major version, duplicate IDs, dangling references, containment cycles, invalid configuration/ranges and forbidden relationships. Only the unknown-field parse fixture was rejected. The load operation then replaces the current document and announces success. This fails the UI task's invalid-document rejection criterion, and R04/R05 demonstrate that this is reachable from ordinary edits as well as edited storage. A note that Rust is authoritative does not actually invoke it.

Required fix: keep a single authoritative rule source and make import/save enforce the required version, bounds and semantic invariants before replacement. Generate expressible constraints from Rust and choose a reviewed way to apply semantic validation; do not independently fork domain rules in ad hoc TypeScript. If executing Rust requires a new bridge/route outside the current scope, propose that focused plan first. Add parity tests for the existing invalid corpus and assert that failed load/save leaves the previous document/storage intact. Enforce the declared byte/count limits at the real parse boundary.

### R08 — P2: Full-range integer jitter panics before its overflow guard

Location: `crates/simulation/src/rng.rs:47–50`; accepted input comes from `scenario.rs`.

`max - min + 1` overflows for `range_inclusive(0, u64::MAX)` before `span == 0` can handle the full range. Reproduced with the debug library: caught panic, “attempt to add with overflow”. Scenario validation permits jitter_ms=u64::MAX, so Engine can encounter this on its first ServiceStart. Release overflow behavior also differs from the debug behavior, undermining predictable execution for accepted inputs.

Required fix: use deliberate checked/wrapping or widened arithmetic for the full-range case, or reject unsupported scenario bounds explicitly. Review service_ms+jitter/time overflow semantics as part of the boundary decision. Add full-range, single-value and near-maximum tests, plus an engine-level accepted-or-rejected input test under debug and release.

### R09 — P2: CI never executes the generated TypeScript drift check

Location: `.github/workflows/ci.yml:28–33` (workflow inherited by GRAPH-001); `packages/contracts/scripts/check.mjs`.

GRAPH-001 adds `pnpm contracts:check`, but no workflow step runs it. Rust tests detect Rust→JSON Schema drift; they cannot detect JSON Schema→TypeScript drift. The TypeScript fixture test uses `JSON.parse(...) as Graph`, so it does not establish that generated declarations were regenerated. A stale or manually edited declaration can typecheck while the intended drift gate never runs in CI.

Required fix: add `pnpm contracts:check` to CI after install, and preserve the Rust schema comparison. Prove the gate fails when a generated declaration is deliberately changed in an isolated test checkout. The current artifacts pass the check locally; this finding concerns the missing ongoing enforcement, not a claimed existing artifact mismatch.

## Executed verification

At combined candidate `522caef0823ff07563ad200fc40c4cba1c38c443`:

- `cargo fmt --all -- --check`: PASS.
- `cargo clippy --workspace --all-targets -- -D warnings`: PASS.
- `cargo test --workspace`: PASS, 43 tests (2 API, 13 domain, 28 simulation).
- `pnpm typecheck`, `pnpm lint`: PASS.
- `pnpm test`: PASS, 62 tests (7 contracts, 2 UI primitives, 53 web).
- `pnpm contracts:check`: PASS.
- `pnpm build`: PASS, with a 557.65 kB minified JavaScript chunk warning; not treated as a blocker without a measured budget.
- `pnpm e2e`: PASS, all four Chromium journeys with real API/web servers. Port availability was checked first; test servers stopped afterward.
- `python3 scripts/check_repo.py`: PASS in main and the combined worktree.
- Targeted reviewer probes: Rust library programs in temporary directories reproduced R01/R03/R08; transpiled existing reducer/model plus the committed schema reproduced R02/R04/R05/R07; an additional headless Chromium interaction reproduced R06. A separate reviewer-owned Vite server was stopped afterward. API errors in that extra UI-only probe were expected because it did not start the API.

No product or test source was modified to run these probes. Existing tests passing is not evidence against the findings: several SIM expectations currently reproduce the wrong utilization formula, and the browser suite does not exercise the problematic graph transitions.

Not run: clean-machine dependency installation, remote CI (no configured remote), branch protection, multi-harness interruption/resume, a combined integration merge, release-mode Rust tests, full accessibility audit, cross-browser testing, or a repeat of the performance benchmark. No production-readiness claim is made.

## Follow-ups and interpretation

- No System Graph→simulation mapping exists; that is explicitly outside this spike. Do not invent that mapping as a review fix.
- The simulation constructor allocates from caller-supplied server/arrival counts before event processing. `servers=u32::MAX` with a one-event budget passes validation; I checked validation only and did not attempt the huge allocation. Before exposing this engine to external inputs, set checked resource limits/fallible allocation or streaming arrivals. A memory budget is currently a declared non-claim, not a tested safeguard.
- The benchmark query accepts an uncapped node count. Keep diagnostic graph generation bounded and preferably dev/test-only before wider use.
- Main's task/state docs need integrator reconciliation: AGENTS still describes BOOT-only scope, state says M0.5 while milestone_file points at M0.1, and GRAPH/UI task headings still describe a pre-implementation state. The candidate worktrees also carry older coordination snapshots. Use current main review/state when resuming, without overwriting code branches blindly.
- The browser round-trip test currently checks JSON parse/stringify with a type assertion and the Rust test separately reads the original fixture. Strengthen the acceptance evidence with an actual cross-process round-trip and typed producer when revisiting contract tests; do not describe the current pair as exchanging emitted bytes.

## Required DeepSeek response before further work

1. Read this complete review and the recorded task scope, acknowledge all R01–R09, and record `fixed / disputed / deferred` with evidence for each. Leave reviewer verdicts intact.
2. Prioritize R01/R02, then the other blocking findings. A fix must add a regression for the reported trigger rather than merely adjust expected output to match the implementation.
3. Keep fixes in the owning task branch. If the selected validation strategy or resource model expands architecture/scope, prepare the focused plan for review first. Do not add new product features as part of remediation.
4. Reconcile changed bases through the stack in dependency order, record new candidate SHAs and rerun combined checks. This review does not authorize integration, and rewritten candidates do not inherit exact-SHA approval.
5. Request Codex re-review with the finding disposition table, corrected candidate SHAs, full diff and executed evidence. Integration/DONE stays blocked for GRAPH/UI/SIM until the findings are resolved or explicitly accepted under REVIEW_POLICY.md.

Suggested user handoff: “Read docs/10-project/reviews/2026-09-20-codex-stacked-review.md in main before changing anything. Acknowledge every finding and give a bounded remediation plan. Address review findings before continuing features, preserve review gates, and return new SHAs and regression evidence for Codex re-review.”
