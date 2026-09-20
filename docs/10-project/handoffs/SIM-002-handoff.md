# SIM-002 handoff — 2026-09-20

**Status:** record, immutable history. Never edit; add a new handoff.

## Identity

- Task: SIM-002 — Multi-station model, trace and simulation route, `docs/10-project/tasks/SIM-002.md`.
- Owner: DeepSeek implementer (delegated worker), session `session-aa07373d-fb85-413b-b445-5ce57a3b4930`.
- Branch: `deepseek/sim-002`. Worktree: `.worktrees/sim-002`.
- Base SHA (the integrator's durability commit of the previous agent's work):
  `1f0dd2f`. Candidate SHA: `aee06b8b7798cb8d9b476a7872ac5623fe3cac9f` (`aee06b8`).
- Commits on top of the base:
  - `216895f` — correct multi-station routing, accounting and trace semantics (the eleven-test backlog).
  - `aee06b8` — `POST /graphs/simulate`, transport bounds, typed refusals, API tests and fixture.
  - a third, documentation-only commit records this handoff and the packet's Evidence section.
- Status: **implemented and verified locally; UNREVIEWED; not integrated. Not DONE.**

## Authorization

Authorized by the user on 2026-09-20 with the workbench rebuild and extended the same day with the trace
requirement. Post-code review is deferred by the user. No review exists and this handoff is not an
approval. `main` was not merged into.

## Completed work

- **Engine corrections.** The eleven failing tests at the base were a mix of defects and stale
  expectations. Five were engine defects: request-identity collision between pre-scheduled ingress ids
  and routed ids; `external` pass-through stations ending journeys instead of routing; a terminal
  station's completion never dispatching its backlog; buckets omitting occupied time still running at
  the observation boundary; and `NetworkEngine::new` refusing on `max_events`, which made
  `StopReason::EventBudgetExhausted` unreachable. The packet's Evidence section records each with the
  side that was wrong.
- **`model::from_graph`** at model version `sim-0.3.0`: one station per node ordered by identifier,
  servers from `replicas`/`concurrency`, edges deduplicated by ordered pair with the count reported,
  ingress derived from in-degree zero, equal-split round-robin routing, pass-through `external`
  stations, and the declared assumptions echoed.
- **Multi-station execution** with strictly `(time, sequence)` ordering, SplitMix64 as the only
  randomness, per-station queues and server pools, rejection as backpressure, end-to-end latency from
  ingress creation to journey end, and a snapshot that resumes exactly.
- **Bounded trace** with typed events (`arrival`, `enqueue`, `service_start`, `service_end`,
  `rejection`, `route`, `journey_end`), per-event queue depth and busy servers, and a truncation report
  with kept and dropped counts. Aggregates and buckets are accumulated as events happen, so truncation
  never changes a metric.
- **Declared time buckets** per station with width and count echoed, and queue depth as a declared
  time-weighted reduction built from per-bucket enqueues.
- **`POST /graphs/simulate`** in `apps/api`: transport and composition only (ADR-0003). One response
  shape per outcome class with `outcome`, `model_version`, `contract_version` and
  `contract_version_seen`; typed refusals with no metrics; transport bounds on duration, scheduled
  arrivals, retained trace events, bucket count and body size, each refused rather than clamped and
  each named with its limit and observed value.
- **Tests and fixtures.** `tests/network.rs` is 19/19. `apps/api/tests/simulate.rs` has 9 cases, over
  the committed example document `apps/api/tests/fixtures/ui-002-example.json` (eight nodes, ten
  edges) which is submitted to `/graphs/validate` and then `/graphs/simulate`.

## Checks (run at candidate `aee06b8`, clean tree)

Passed: `cargo fmt --all -- --check`; `cargo clippy --workspace --all-targets -- -D warnings`;
`cargo test --workspace` — 107 passed / 0 failed across 15 test binaries (domain 23, simulation 63,
api 21); `python3 scripts/check_repo.py` — repository integrity passed.

Real HTTP evidence on `127.0.0.1:18080` (ports 5173, 8080 and 3080 were never touched and the process
was stopped after capture): the example run is byte-identical across two separate process invocations
(SHA-256 `cc2a30a3…`), and the refusal matrix was exercised with `curl` (validator rejection, unknown
ingress, `duration_over_limit` with cap/limit/observed, 415, unparseable body, 413). Full output is in
the packet's Evidence section.

Not run: CI (no remote); a combined merge integration; any web, PNPM or browser check (SIM-002 does not
touch `apps/web/**` or `packages/ui/**`); any deployment check.

## Decisions and known limitations

- **Equal split is round-robin over distinct successors, not a fork.** ADR-0011 decision 6 says traffic
  is split equally; one request goes to one successor, and a station with `n` successors gives each one
  in every `n` completions. A duplicated edge pair is deduplicated before the run and cannot inflate
  downstream load. The module documentation previously described forking; it now matches the code.
- **A pass-through crossing is an arrival plus a zero-latency completion.** An `external` station owns
  no server and never queues, so it emits no `enqueue` and no `service_start`; its completion carries
  station latency 0 and the end-to-end latency, then it routes or ends the journey. This keeps
  per-station completions derivable from the trace and `capacity_ms` honestly 0.
- **`max_events` is a runtime budget.** `NetworkEngine::new` no longer refuses when the schedule
  exceeds it; the run stops and reports `EventBudgetExhausted`. The hard construction guard is the
  scheduler sequence space, and arrivals-per-run are capped in transport, where the packet puts that
  bound. This is a deliberate divergence from the single-station `Scenario::validate`, which rejects
  scheduled arrivals over `max_events`.
- **Three refusal codes are unreachable through the route**: `too_many_stations` (validation enforces
  `MAX_NODES == MAX_STATIONS`), `unresolvable_route` (a dangling edge is `DANGLING_EDGE` first) and
  `zero_servers` (`replicas`/`concurrency` are bounded at 1..). They are covered by an exhaustive
  mapping unit test and recorded rather than claimed as end-to-end cases.
- **Serde derives were added to `azmuth-hld-simulation`** so the response carries the engine's own
  report types. `TraceKind`'s serialized names are pinned to `as_str()` by a unit test. The report
  types are `Serialize` only; the request's run inputs are the domain's `RunInputs`, which is
  `Serialize + Deserialize` with `deny_unknown_fields`, so the request shape and the echoed shape
  cannot diverge.
- **Transport caps are compiled constants**: body 2 MiB, duration one day, 1,000,000 scheduled
  arrivals, 1,000,000 retained trace events, 10,000 buckets. They are echoed in `bounds` in every
  response.
- **Not modelled** remains as ADR-0011 declares: no timeout, retry or backoff execution, no cache hit
  ratio, no database internals or replication lag, no network round-trip time, no autoscaling, no
  payload-size effect, no cost model. The eight statements are echoed in every response.
- The transport is **unauthenticated**, which remains an open question recorded by the packet; it must
  not be exposed publicly before authentication and rate limiting are designed and reviewed.

## Exact next action

Review SIM-002 at `aee06b8` before integration. UI-003 replays the trace this route returns; its
playback layer should read `result.trace` for frames and `result.series` for bucketed runs, and must
label truncated playback wherever `result.truncation.truncated` is true. If the equal-split assumption
ever changes a bottleneck conclusion in a reviewed run, ADR-0011's revisit condition is met.

Receiving owner: the next session or human continuing Azmuth HLD; read `AGENTS.md`,
`PROJECT_STATE.yaml` and this handoff first.
