# SIM-003 handoff — 2026-09-20

**Status:** record, immutable history. Never edit; add a new handoff.

## Identity

- Task: SIM-003 — Load scales, capacity analysis and scaling guidance,
  `docs/10-project/tasks/SIM-003.md`.
- Owner: DeepSeek implementer (delegated worker), session `session-aa07373d-fb85-413b-b445-5ce57a3b4930`.
- Branch: `deepseek/sim-003`. Worktree: `.worktrees/sim-003`. Base: `main` at `51e55c2`.
- Candidate SHA: `2370134b0f063d09d50fa7a3ecd73e1c85878b33` (`2370134`).
- Commits on top of the base:
  - `611db54` — load-rate conversion, the sweep, modelled saturation and throughput saturation,
    headroom, and derived guidance with a re-simulated projection (`crates/simulation`).
  - `9150c4a` — `POST /graphs/capacity`, transport bounds and typed refusals (`apps/api`).
  - `1d00ce1` — the throughput knee is defined by the completion plateau, not an unreachable
    utilisation ceiling.
  - `2370134` — a derived server-count change on a kind with no capacity field reports that it is not
    contract-expressible.
  - a documentation-only commit records this handoff and the packet's Evidence section.
- Status: **implemented and verified locally; UNREVIEWED; not integrated. Not DONE.**

## Authorization

Authorized by the user's direction. Post-code review is deferred. No review exists and this handoff is
not an approval. `main` was not merged into. `crates/domain/**`, `apps/web/**`, `packages/ui/**`,
`packages/contracts/**` and `content/**` were not touched.

## Completed work

- **Load as a rate.** `LoadRate { value, unit }` with `per_second`, `per_minute` and `per_hour`.
  Conversion is `interval_ms = ceil(unit_ms / value)`, echoed with the unit, the interval, the
  effective rate and the rule. The rate is per ingress stream, matching the engine's arrival rule, and
  the aggregate effective rate is echoed beside the ingress count.
- **A load sweep.** `LoadSweep::Range { start, step, count }` expands in requests per hour, so mixed
  units add without a hidden conversion; `LoadSweep::Explicit { loads }` is verbatim and must be
  strictly increasing. Each point clones the model derived once from the graph, overrides only the
  arrival interval, and runs `NetworkEngine`. Per point it reports per-station utilisation,
  queue depth, arrivals, completions, rejections and in-system, end-to-end latency percentiles,
  conservation, stop reason and the observation boundary.
- **Modelled saturation.** The first complete point whose peak station exceeds the declared
  `utilisation_threshold_permille`, naming the station and `utilisation_permille`, with the definition
  echoed. **Throughput saturation** is the first complete point whose network `completed` count does
  not exceed the point below it — the modelled point at which the network stops adding completed work —
  naming the peak station and `completed`. **Headroom** is the highest load whose point is inside the
  declared p95 latency and rejection budgets; when every point qualifies it reports `sweep_exhausted`
  rather than presenting the top as a proven ceiling.
- **Derived scaling guidance.** For the binding station: offered work in per-mille of one server,
  the smallest integer server count that clears the threshold, and the largest service time the current
  servers absorb. Both are applied to a clone of the model, re-run at the binding load, and reported
  with the derivation, the prediction, whether the contract can express the change, and a
  `matched`/`did_not_match` verdict with the numbers.
- **`KIND_CAPACITY`**, keyed by `NodeKind`, is the per-kind parameter table: `service` by `replicas`,
  `worker` by `concurrency`, every other kind on service time. A new kind is a row.
- **`POST /graphs/capacity`**, transport and composition only (ADR-0003). Bounds: body, duration,
  scheduled arrivals per point, retained trace events, buckets (the same as `/graphs/simulate`) plus
  `sweep_points` 64 and `sweep_scheduled_arrivals` 4,000,000. Refusals are typed, carry no metrics and
  name the cap, limit and observed value. The run carries no arrival interval; a body that declares one
  is unreadable rather than silently overridden.
- **Tests.** `crates/simulation/tests/capacity.rs` (10) and `apps/api/tests/capacity.rs` (9), plus four
  module unit tests. `cargo test --workspace` is 130 passed / 0 failed across 14 binaries.

## Checks (run at candidate `2370134`, clean tree)

Passed: `cargo fmt --all -- --check` (exit 0); `cargo clippy --workspace --all-targets -- -D warnings`
(no warnings); `cargo test --workspace` — 130 passed / 0 failed across 14 test binaries (api 31,
domain 23, simulation 76); `python3 scripts/check_repo.py` — repository integrity passed.

Real HTTP evidence on `127.0.0.1:18081` (ports 5173, 8080 and 3080 were never touched and the process
was stopped after capture): the example sweep is byte-identical across two separate process invocations
(SHA-256 `b71432a5…`), and the refusal matrix was exercised with `curl` (six named caps, empty,
unordered, zero-rate and zero-step sweeps, threshold and budget refusals, validator rejection, the
unknown `arrival_interval_ms` field, 415 and 413). The full output and the recorded sweep are in the
packet's Evidence section.

Not run: CI (no remote); a combined merge integration; any web, PNPM or browser check (SIM-003 does not
touch `apps/web/**` or `packages/ui/**`); any deployment check; any independent code review.

## Decisions and known limitations

- **The throughput knee is the completion plateau, not 1000 per-mille.** A finite simulated window
  cannot reach full utilisation because servers ramp up from the first arrival; the recorded example
  asymptotes at 996. The first implementation used the utilisation ceiling and was replaced in
  `1d00ce1`; the packet records both the mistake and the fix.
- **Range points are echoed in requests per hour.** The range is defined in rate space with a common
  denominator; the declared sweep is echoed verbatim beside the expanded points, so a caller sees both.
- **`sim-0.3.0` is unchanged.** The engine's mapping and execution are untouched; capacity analysis is a
  new analysis and route over the same model, with its own response contract `0.1.0`. SIM-002's
  recorded evidence stays valid.
- **A sweep point retains at most one trace event.** No point's trace is returned and aggregates and
  buckets are accumulated as events happen (ADR-0012), so retention cannot change a metric; the
  assumption is echoed so the reduction is not silent.
- **A server-count change on a non-scalable kind is derived and re-simulated but labelled
  `expressible_in_contract: false`.** It is a model projection showing what the constraint would do,
  not a change the graph can express. The recommended candidate is the service-time change for those
  kinds.
- **Incomplete points are excluded from the analysis.** A point that stopped at an event or time budget
  has a partial denominator; it is reported per point with `complete: false` and its index is listed in
  `summary.incomplete_points`.
- **`did_not_match` is exercised by a unit test, not a route case.** A projection that misses the
  prediction is a property of the model and is not something a caller can request deterministically;
  `capacity::tests::a_projection_that_misses_its_prediction_says_so` asserts the verdict directly. This
  is recorded rather than claimed as an end-to-end case.
- **Response size is bounded but not small.** A 64-point sweep over a 5,000-station graph returns
  320,000 station summaries. The request body cap and the station cap bound it, but a reviewer should
  decide whether the sweep cap should be tighter before this is exposed beyond local use.
- **The transport is unauthenticated**, which remains an open question recorded by SIM-002 and applies
  at least as strongly to a route that runs many simulations per request.
- **No ADR was added.** The capacity semantics (conversion rule, plateau definition, guidance
  derivation) are recorded in the module documentation and the packet Evidence. If the project wants
  them as a decision record, an ADR is the next documentation step.

## Exact next action

Review SIM-003 at `2370134` before integration. UI-004 consumes this route; it should render
`saturation`, `throughput_saturation` and `headroom` as modelled figures with their `definition`
strings, and present `guidance.candidates[*].projection` as a projection labelled with its `verdict`,
never as a measurement. If `GRAPH-003` adds node kinds, add rows to `KIND_CAPACITY` — no contract change
is required by this packet.

Receiving owner: the next session or human continuing Azmuth HLD; read `AGENTS.md`,
`PROJECT_STATE.yaml` and this handoff first.
