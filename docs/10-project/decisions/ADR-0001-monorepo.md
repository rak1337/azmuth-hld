# ADR-0001: Rust-first modular monorepo

Status: Accepted
Date: 2026-09-20

## Context

The user supplied the complete product blueprint, selected Rust and requested preparation without application implementation.

## Decision

Keep apps/web for the browser, apps/api for the future Rust HTTP entry point, crates/domain and crates/simulation for pure Rust semantics, packages/contracts for generated browser contracts and packages/ui for shared browser primitives. Keep one backend deployable initially.

## Alternatives and consequences

Separate repositories and early microservices increase coordination and deployment burden.

## Revisit conditions

Split deployables only for measured isolation or scaling needs.
