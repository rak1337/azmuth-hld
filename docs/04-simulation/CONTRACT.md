# Simulation contract — implemented (unreviewed)

Status: **implemented at SIM-001 and corrected under review remediation, UNREVIEWED.** Model version
`sim-0.2.0`. A change to any semantic below requires a model-version bump. The `0.1.0 → 0.2.0` bump
changed utilisation semantics: busy time now includes service intervals that are still in progress at
the observation boundary, so an overloaded system can no longer appear underutilised.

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

An event at exactly the cutoff **is** processed; the run stops when the next event's time exceeds it.
Arrivals are scheduled at `0, interval, 2 * interval, ...` while strictly less than the window, so the
arrival count is `ceil(duration / interval)`.

**One observation cutoff** bounds both event processing and utilisation:
`cutoff = min(duration_ms, limits.max_sim_time_ms)`. Ties go to the simulated-time budget, because an
explicit resource bound is the tighter statement of intent and must not be masked by the planned window.
Reaching the cutoff, draining the queue or exhausting the events all observe the whole cutoff window;
an event budget or a cancellation observes only up to the last processed event. Observation time is a
property of the run, never of the last event that happened to occur, so a budget that falls between two
events is still reported as the boundary.

## Generator

SplitMix64 with the scenario seed, algorithm name `splitmix64` and a single `u64` of state. It is not a
cryptographic generator. `range_inclusive` reduces with the remainder, so values are very slightly
biased towards the low end of the range; the bias is bounded by `span / 2^64`, is documented rather than
hidden, and rejection sampling is left for a later task. The span is computed as `max - min` and the
full-range request (`0, u64::MAX`) is handled before any `+ 1`, so no accepted range can overflow.

Only constant and uniform-integer distributions exist. Exponential or empirical distributions would
introduce floating-point sampling and therefore replay drift, so they are deliberately absent.

## Model

One service/queue pair: `servers` parallel servers, each request requiring
`service_ms + uniform(0, jitter_ms)` of service, and a waiting line that is either unbounded or bounded
by `capacity`. A request arriving at a full queue is **rejected**, which is the backpressure signal. A
newly arrived request never overtakes a request that is already waiting: dispatch always serves the
front of the line first.

Construction bounds are checked before any state grows with caller input: `servers` is at most
`MAX_SERVERS` (10 000), `service_ms + jitter_ms` must not overflow and must not exceed `MAX_SERVICE_MS`
(one day of simulated time), and the pre-scheduled arrival count must fit `limits.max_events`. These are
construction guards for accepted inputs; a memory budget is still a declared non-claim rather than a
tested safeguard.

## Metrics

Every value derives from events the engine processed:

- `arrivals`, `completed`, `rejected`, `in_system`, `events_processed`.
- `busy_ms` — total server time occupied, **including any service still in progress at the observation
  boundary**, clipped to that boundary. Completed-request latency excludes unfinished requests;
  utilisation does not, because an occupied server is occupied whether or not the request finished
  inside the window. Busy time is derived from the record of started services rather than accumulated
  per read, so repeated reads and snapshot resumes cannot double count.
- `capacity_ms` — `servers * covered_ms`.
- `utilisation_permille` — `busy_ms * 1000 / capacity_ms`, truncated to whole per-mille, or `None` when
  capacity is zero.
- `planned_duration_ms` and `covered_ms`. `covered_ms` is the observation boundary: the cutoff when it
  was reached, the last processed event when an event budget or cancellation stopped the run earlier,
  and the last processed event for a report taken from a running engine. Utilisation uses `covered_ms`
  as its denominator and says so.
- `latency` — `Unavailable` when no request completed, otherwise nearest-rank `count`, `min_ms`,
  `median_ms`, `p95_ms`, `max_ms` over the sorted samples. Nearest rank means index
  `ceil(p * n) - 1`. **An empty sample set is unavailable, never zero.**
- `stop` — `None` while the engine is still running, otherwise `DurationReached`, `Drained`,
  `EventBudgetExhausted`, `TimeBudgetExhausted` or `Cancelled`. `Metrics::is_final` distinguishes a
  running snapshot from a completed report, so a partial observation cannot be presented as a result.
- `seed`, `model_version`, `scenario_id`, `graph_revision` for provenance.

Conservation of requests is asserted: `arrivals == completed + rejected + in_system`.

## Limits, cancellation and replay

`limits.max_events` and `limits.max_sim_time_ms` stop a run with a distinct stop reason. `Engine::cancel`
stops at the next step boundary and reports `Cancelled`; a cancelled run's metrics cover only the window
it actually simulated. `Engine::snapshot` captures the scheduler, generator, server and queue state and
all counters, and restoring it continues the run exactly — a property covered by a test that compares a
restored run with an uninterrupted one.

## Validation

`cargo test -p azmuth-hld-simulation` covers analytically solvable single-server and two-server fixtures
with hand-computed expected values, conservation, rejected overload, deterministic replay, tie ordering,
cancellation, both budgets, empty latency samples and snapshot restoration. No fixture compares
floating-point values, because none exist.

## Explicit non-claims

No empirical calibration, confidence interval, warm-up analysis, memory budget or live-system claim
exists. Nothing here predicts a real deployment. Browser animation would be an event projection of these
events and is not implemented.
