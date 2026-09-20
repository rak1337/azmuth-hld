# crates/simulation

Deterministic discrete-event simulation, implemented at SIM-001 (`model_version` `sim-0.1.0`).

Seeded SplitMix64, integer-millisecond time, strict `(time, sequence)` event ordering, a service/queue
model with bounded or unbounded waiting, event-derived metrics, hard event/time budgets, cancellation and
snapshot/replay. The crate is pure: no clock, file system, network, OS entropy or floating-point use.

Deriving a model from a System Graph is **not** implemented — no mapping is specified yet. See
`docs/04-simulation/CONTRACT.md` for the full contract and its explicit non-claims.

Unreviewed: the user deferred Codex reviews on 2026-09-20.

Commands: `cargo test -p visulog-simulation`.
