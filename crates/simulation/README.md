# crates/simulation

Deterministic Rust discrete-event engine. BOOT-001 creates the crate skeleton only.

The scheduler, model definitions and metrics are owned by SIM-001 / M0.5 (ADR-0004) and must be reviewed before implementation. This crate stays pure: no wall clock, network, storage or UI dependency.
