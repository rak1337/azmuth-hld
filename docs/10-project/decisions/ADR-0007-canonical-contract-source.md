# ADR-0007: Canonical contract source and generated transport types

**Status:** Accepted, implemented at GRAPH-001. Reconstructed on 2026-09-20 from the GRAPH-001 packet
and handoff, because the decision was cited as `ADR-0007` in project state and assignments while no
file existed.

Date: 2026-09-20 (decision taken during GRAPH-001)

## Context

The System Graph contract has to exist as Rust domain types and as browser transport types. Two
independently maintained definitions drift, and drift in a contract is silent: the browser keeps
compiling while disagreeing with the authority that validates and simulates.

## Decision

Rust is the canonical source of contract semantics.

1. `crates/domain` defines the contract with `serde` and `schemars`.
2. A committed JSON Schema is generated from those types.
3. `json-schema-to-typescript` generates the committed browser types in `packages/contracts`.
4. Drift is gated rather than trusted: a Rust test regenerates the schema and compares, `pnpm
   contracts:check` verifies the committed TypeScript, and a tamper test proves the gate fails when a
   generated artifact is edited by hand.

Generator versions are pinned, and regeneration is a reviewable diff.

## Alternatives and consequences

**Hand-maintaining both definitions** was rejected: it is the drift this project exists to avoid.

**Schema-first, with JSON Schema as the authority** was rejected: it would move contract semantics out
of Rust, weakening typed invariants and the referential rules that a schema cannot express.

**Consequences.** A contract change becomes a three-artifact diff and cannot be made silently. Any
material contract change needs its own ADR and a version review. The generator chain is a build
dependency that must stay pinned.

## Revisit conditions

Revisit if a second consumer language appears, if the generator chain blocks a required schema feature,
or if the committed artifacts repeatedly need hand-correction.

## Evidence and review references

- `docs/10-project/tasks/GRAPH-001.md`
- `docs/10-project/handoffs/GRAPH-001-handoff.md`
- `docs/10-project/decisions/ADR-0003-domain-contract.md`
