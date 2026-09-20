---
name: azmuth-hld-rust
description: Implement Azmuth HLD Rust domain, contract, simulation and transport changes.
---

# azmuth-hld-rust

Covers `crates/domain`, `crates/simulation` and their transport in `apps/api`. This skill absorbed the
former `azmuth-hld-contracts` and `azmuth-hld-simulation` skills.

## Read first

- The task packet and its acceptance criteria
- `docs/01-architecture/SYSTEM_OVERVIEW.md`, `docs/09-engineering/CODING_STANDARDS.md`
- ADR-0003 (domain and rendering separation), ADR-0007 (canonical contract source), ADR-0008
  (validation boundary)
- For simulation work: ADR-0004, ADR-0011 (graph to model), ADR-0012 (traces and replay), and
  `docs/04-simulation/CONTRACT.md`

## Do

- Keep domain and simulation pure: no wall clock, no filesystem, no network, no operating-system
  entropy, and no floating point where an integer unit is declared.
- Keep transport in `apps/api`: bounds, status codes and composition only, never domain rules.
- Use typed errors for expected invalid input, and no panics at a user boundary.
- Declare units in field names, bound every untrusted input, and refuse rather than silently clamp.
- Order events by `(time, sequence)` with one seeded PRNG so a run replays exactly.
- Derive every metric from events, and report seed, model version, covered window and every assumption
  beside the numbers. No latency samples means unavailable, never zero.
- Change the contract only through the generated chain: Rust, then the committed JSON Schema, then the
  generated TypeScript, with the drift gates run.
- Run `cargo fmt --all`, `cargo clippy --workspace --all-targets -- -D warnings` and
  `cargo test --workspace`.

## Do not

- Never hand-edit a generated artifact.
- Never put a domain rule in transport, or a UI concern in the domain.
- Never report a figure the engine did not produce, or present a modelled result as measured performance.
- Never change serialization semantics without a compatibility review.

## Done means

Checks pass at a committed candidate, the evidence records exact commands and their results, and a
reviewer can trace each reported number to events and inputs.
