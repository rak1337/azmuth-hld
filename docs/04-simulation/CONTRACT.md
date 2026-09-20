# Simulation contract — implemented (unreviewed)

Status: **implemented at SIM-001, UNREVIEWED.** The user deferred Codex reviews on 2026-09-20, so this
describes what `crates/simulation` does, not what an independent reviewer approved. Model version
`sim-0.1.0`. A change to any semantic below requires a model-version bump.

## Purity

The crate contains no wall clock, file system, network, operating-system entropy or floating-point
arithmetic. The only entropy is the scenario seed, so a run is reproducible on any platform. This is
enforced by review of the source and by a purity audit in the task handoff, not by the type system.

## Run inputs

A `Scenario` carries an identifier, a `seed`, the planned window in whole milliseconds, the arrival
process, the service process, the queue bound and hard budgets. Nothing is defaulted silently, and a
scenario whose arrivals exceed `limits.max_events` is rejected before a run starts. The run also echoes
a `graph_revision` string for provenance.

**Deriving a model from a System Graph is not implemented.** No mapping from nodes and edges to
arrivals, servers or service times is specified, and inventing one would be fake precision. The engine
is currently driven by an explicit scenario only.

## Time and ordering

Simulated time is whole milliseconds in an integer `SimTime` newtype. Events run in strict
`(time, sequence)` order, where `sequence` is assigned when the event is scheduled. Arrivals are all
scheduled when the engine is created, so at an equal timestamp an arrival outruns a completion that was
scheduled later during the run.

An event at exactly `duration_ms` **is** processed; the run stops when the next event's time exceeds it.
Arrivals are scheduled at `0, interval, 2 * interval, ...` while strictly less than the window, so the
arrival count is `ceil(duration / interval)`.

## Generator

SplitMix64 with the scenario seed, algorithm name `splitmix64` and a single `u64` of state. It is not a
cryptographic generator. `range_inclusive` reduces with the remainder, so values are very slightly
biased towards the low end of the range; the bias is bounded by `span / 2^64`, is documented rather than
hidden, and rejection sampling is left for a later task.

Only constant and uniform-integer distributions exist. Exponential or empirical distributions would
introduce floating-point sampling and therefore replay drift, so they are deliberately absent.

## Model

One service/queue pair: `servers` parallel servers, each request requiring
`service_ms + uniform(0, jitter_ms)` of service, and a waiting line that is either unbounded or bounded
by `capacity`. A request arriving at a full queue is **rejected**, which is the backpressure signal. A
newly arrived request never overtakes a request that is already waiting: dispatch always serves the
front of the line first.

## Metrics

Every value derives from events the engine processed:

- `arrivals`, `completed`, `rejected`, `in_system`, `events_processed`.
- `busy_ms` — total server time spent serving; `capacity_ms` — `servers * covered_ms`.
- `utilisation_permille` — `busy_ms * 1000 / capacity_ms`, truncated to whole per-mille, or `None` when
  capacity is zero.
- `planned_duration_ms` and `covered_ms`. `covered_ms` is the planned window when it was reached, and the
  elapsed simulated time when a budget or cancellation stopped the run earlier. Utilisation uses
  `covered_ms` as its denominator and says so.
- `latency` — `Unavailable` when no request completed, otherwise nearest-rank `count`, `min_ms`,
  `median_ms`, `p95_ms`, `max_ms` over the sorted samples. Nearest rank means index
  `ceil(p * n) - 1`. **An empty sample set is unavailable, never zero.**
- `stop` — `DurationReached`, `Drained`, `EventBudgetExhausted`, `TimeBudgetExhausted` or `Cancelled`.
- `seed`, `model_version`, `scenario_id`, `graph_revision` for provenance.

Conservation of requests is asserted: `arrivals == completed + rejected + in_system`.

## Limits, cancellation and replay

`limits.max_events` and `limits.max_sim_time_ms` stop a run with a distinct stop reason. `Engine::cancel`
stops at the next step boundary and reports `Cancelled`; a cancelled run's metrics cover only the window
it actually simulated. `Engine::snapshot` captures the scheduler, generator, server and queue state and
all counters, and restoring it continues the run exactly — a property covered by a test that compares a
restored run with an uninterrupted one.

## Validation

`cargo test -p visulog-simulation` covers analytically solvable single-server and two-server fixtures
with hand-computed expected values, conservation, rejected overload, deterministic replay, tie ordering,
cancellation, both budgets, empty latency samples and snapshot restoration. No fixture compares
floating-point values, because none exist.

## Explicit non-claims

No empirical calibration, confidence interval, warm-up analysis, memory budget or live-system claim
exists. Nothing here predicts a real deployment. Browser animation would be an event projection of these
events and is not implemented.
