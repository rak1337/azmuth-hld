# ADR-0004: Deterministic behavioral simulation

Status: Accepted direction
Date: 2026-09-20

## Context

The user supplied the complete product blueprint, selected Rust and requested preparation without application implementation.

## Decision

Use discrete-event simulation with explicit seed, stable tie ordering, integer simulated time, model version and bounded execution. The pure engine has no wall clock, network or UI dependency.

## Alternatives and consequences

Animation-driven metrics misrepresent behavior. A separate service or WASM target is unnecessary before profiling.

## Revisit conditions

Calibrate empirical parameters later; always distinguish modeled, measured and unknown.
