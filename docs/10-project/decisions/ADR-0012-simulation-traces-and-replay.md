# ADR-0012: Simulation traces and client-side replay

**Status:** accepted under recorded user authorization 2026-09-20; post-code review deferred by the user.

## Context

The user requires the workbench to animate traffic, show what is happening inside each component, and
be playable: change a parameter, watch the system respond. Aggregate `Metrics` cannot animate
anything, and the UI-001 shell demonstrated the end state of having no per-event evidence at all: a
hard-coded empty timeline.

Two obvious implementations were available: stream events from the server in real time, or return a
bounded trace that the browser replays.

## Decision

1. **A run returns a bounded trace of typed events plus the aggregate metrics.** Each event carries at
   least: sequence, `time_ms`, station, request identity, event kind (arrival, enqueue, service start,
   service completion, rejection, route, journey end), and for completion events the station latency
   and the end-to-end latency. It also carries enough derived state to render a frame without the client
   inventing anything: queue depth and busy server count at that instant.

2. **Animation is client-side replay of the trace, never real-time streaming.** The playback clock is
   UI state. This keeps the engine pure and wall-clock free, makes a frame reproducible, lets the user
   scrub backwards, and keeps transport simple and reviewable.

3. **Determinism is preserved end to end**: the same graph plus the same run inputs plus the same seed
   produce the same metrics *and* the same trace, so the same playback position renders the same frame.

4. **Trace caps are explicit and truncation is never silent.** When the trace exceeds its cap the
   response states that it was truncated and reports how many events were kept and how many were
   dropped. The UI labels truncated playback wherever it renders it.

5. **Long runs stay animatable through declared time buckets.** Where a run is too large for a full
   trace, the response carries per-station time-bucketed series (queue depth, utilisation, arrivals,
   completions, rejections) with the bucket width and count declared. Buckets are a declared reduction
   of real events, not an invented curve, and the UI renders them as buckets rather than as continuous
   precision.

6. **Aggregates remain authoritative for reported numbers.** Frame state is derived from events. If a
   frame-derived value disagrees with an aggregate, the aggregate is what is reported and the
   disagreement is a bug.

7. **Transport bounds stay in the API**, and the model's own caps are domain-side and typed, following
   the boundary already drawn by ADR-0003 and ADR-0008.

## Alternatives and consequences

**Real-time streaming** was rejected: it couples the engine to a wall clock, makes a run
non-reproducible, prevents scrubbing backwards, and adds a long-lived transport surface that would need
authentication and rate limiting before it could be exposed at all.

**Aggregates only** was rejected because it cannot do the job the user asked for. A timeline, a moving
packet and a per-station queue depth are all sequences of events, not totals.

**Consequences.** Response sizes grow with run length, so the caps and the bucketed fallback are part
of the contract from the first version rather than a later optimisation. The UI gains a playback layer
whose only input is the trace, which makes it testable as a pure function and screenshottable at a
fixed position. SIM-002 implements the trace; UI-003 replays it.

## Open questions carried forward

1. Whether a trace should be pageable so a long run can be scrubbed fully without a bucketed fallback.
2. Whether runs should be persisted server-side so a trace can be re-fetched instead of held in memory.

## Evidence and review references

- [ADR-0011](ADR-0011-graph-to-simulation-model.md)
- [SIM-002 packet](../tasks/SIM-002.md)
- [UI-003 packet](../tasks/UI-003.md)
- [The UI-001 failure record](../reviews/2026-09-20-UI-001-failure-record.md)
