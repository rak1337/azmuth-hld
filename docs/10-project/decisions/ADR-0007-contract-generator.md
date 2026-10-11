# ADR-0007: Contract generator and canonical source

Status: Proposed, implemented. Current source received scoped review at4f3c148; original review deferral is historical, not retroactively approved. Formal decision acceptance is not inferred.
Current status evidence: [reconciliation](../reviews/2026-10-09-status-reconciliation.md).
Date: 2026-09-20

## Context

ADR-0003 requires transport types to be generated from a versioned contract and forbids hand-maintained
divergent models, but left the generator unresolved pending a round-trip spike. GRAPH-001 implemented
that spike for the System Graph.

## Decision

Rust types in `crates/domain` are the canonical source. `schemars` emits a committed, language-neutral
JSON Schema (`packages/contracts/schema/system-graph-0.1.0.schema.json`), and
`json-schema-to-typescript` generates committed TypeScript types (`packages/contracts/src/system-graph.ts`).
Two drift checks keep the chain honest: a Rust test compares the generated schema with the committed
file, and `pnpm contracts:check` compares the regenerated TypeScript with the committed file.

## Alternatives and consequences

`ts-rs` generates TypeScript directly from Rust with less tooling, but produces no language-neutral
artifact, so a non-Rust producer or consumer could not be validated against the contract. Hand-written
schema or types were rejected outright: they reintroduce exactly the divergence ADR-0003 forbids.

The chain now has three artifacts (Rust, schema, TypeScript) that can drift independently; the drift
checks are the mitigation and must run in CI. `schemars` also annotates integers with non-standard
formats (`uint16`, `uint32`), which validators must ignore or map explicitly.

## Scope notes for review

Configuration is a flat struct with a permitted key set per kind, so the kind/configuration mismatch is
detected by validation rather than made unrepresentable. A tagged union would make it unrepresentable
but interacts worse with strict unknown-field rejection; a reviewer should confirm or overturn that
tradeoff before the contract is frozen.

## Evidence and review references

GRAPH-001 task record and candidate; `docs/01-architecture/SYSTEM_GRAPH.md` v0. No review verdict exists.

## Revisit conditions

Revisit if a second language must consume the contract, if the JSON Schema toolchain blocks a needed
construct, if the drift checks prove noisy in practice, or when the user resumes reviews and the
generator choice is examined independently.
