# Changelog

## Unreleased — 2026-09-20

### Review remediation — GRAPH-001 (R07a, R09)

- R09: CI now runs `pnpm contracts:check` in the web job, and a new test proves the gate exits non-zero
  when a generated declaration is deliberately tampered with, so JSON Schema → TypeScript drift is
  actually enforced rather than merely available.
- R07a: the committed JSON Schema is now derived from the same Rust constants and rule functions the
  validator uses — version pattern, identifier shape and length, collection maxima, numeric bounds, text
  lengths and per-kind configuration key sets. The schema rejects 4 of the 10 committed invalid fixtures;
  the other 6 are referential invariants that JSON Schema cannot express and remain Rust-only. That gap
  is documented explicitly and returned for review as R07b rather than papered over.

### GRAPH-001 System Graph contract v0 (candidate, not integrated)

- Implemented the versioned contract in `crates/domain`: envelope, nodes, edges, kind-specific
  configuration, edge behaviour with explicit units and bounds, provenance and a closed error-code set.
- Validation: dangling endpoints, duplicate ids, missing parents, containment cycles, nesting depth,
  relationship matrix, configuration/kind mismatch, declared ranges and document limits. Dependency
  cycles are accepted; errors are deterministic and never partial.
- Cross-language numbers: `payload_bytes` travels as a decimal string so values above 2^53 - 1 stay exact.
- Generator decision (ADR-0007): Rust is canonical, `schemars` emits a committed JSON Schema, and
  `json-schema-to-typescript` generates committed browser types, each with a drift check.
- Added 5 valid and 10 invalid shared fixtures under `packages/contracts/fixtures`, exercised from both
  Rust and TypeScript; `docs/01-architecture/SYSTEM_GRAPH.md` now describes the implemented v0.
- Unreviewed: the user deferred Codex reviews, so this contract has no approval and is not integrated.

### BOOT-001 executable foundation (candidate, not integrated)

- Pinned Rust 1.94.0 (rustfmt, Clippy), Node 26.8.2 and pnpm 12.5.1; committed `Cargo.lock` and `pnpm-lock.yaml`.
- Cargo workspace: `visulog-domain`, `visulog-simulation` and `visulog-api`, which serves `GET /health` as typed JSON.
- pnpm workspace: `@visulog/web` (React/Vite workbench shell with explicit empty states), `@visulog/ui` (design tokens and one primitive) and `@visulog/contracts` (placeholder only; generator unresolved per ADR-0003).
- Executable checks: Rust format, Clippy and tests; web typecheck, lint, unit tests and a Playwright smoke journey; repository integrity check; CI workflow defined for Rust, web and integrity jobs.
- Retired the preparation-only guard and recorded the user-granted pre-code review override for BOOT-001.
- No graph contract, simulation engine or canvas: those remain with GRAPH-001, SIM-001 and UI-001.

### Preparation — 2026-09-20

- Prepared Rust-first project documentation, structure, coordination, review gates and skills.
