# crates/simulation

Deterministic discrete-event simulation, implemented at SIM-001 and corrected under review remediation
(`model_version` `sim-0.2.0`).

Seeded SplitMix64, integer-millisecond time, strict `(time, sequence)` event ordering, one observation
cutoff of `min(planned window, simulated-time budget)`, a service/queue model with bounded or unbounded
waiting, event-derived metrics, hard event/time budgets, cancellation and snapshot/replay. Busy time
includes services still in progress at the observation boundary, clipped to it, so an overloaded system
cannot appear underutilised. Construction bounds (`MAX_SERVERS`, `MAX_SERVICE_MS`, overflow-free service
times) are checked before any state grows with caller input. The crate is pure: no clock, file system,
network, OS entropy or floating-point use.

Deriving a model from a System Graph is **not** implemented — no mapping is specified yet. See
`docs/04-simulation/CONTRACT.md` for the full contract and its explicit non-claims.

Unreviewed: the Codex review requested changes (R01, R03, R08) which are remediated here, and the fixes
need re-review at the recorded candidate SHA.

Commands: `cargo test -p azmuth-hld-simulation`.
