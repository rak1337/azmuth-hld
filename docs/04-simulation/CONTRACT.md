# Simulation contract — draft

**Status:** living policy, partly implemented. ADR-0004, ADR-0011 and ADR-0012 govern the implemented semantics.

Run inputs include graph revision, scenario, workload, seed, model version and resource limits. Order events by simulated timestamp and deterministic monotonic sequence. Prefer integer time units; decide unit/range in review. Specify PRNG and version when implemented. Snapshot/replay must include scheduler and RNG state. Metrics derive from completed/failed events with explicit denominators, warm-up and sample counts. Empty latency samples are unavailable, never zero. Include queue bounds, backpressure, cancellation and maximum event/time/memory budgets. Validate tiny analytically solvable cases, conservation of requests, deterministic replay, tie ordering, overload and cancellation. Browser animation is an event projection; no invented throughput, confidence or live-system claim.
