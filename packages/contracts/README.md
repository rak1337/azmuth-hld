# packages/contracts

Generated browser transport types for the versioned System Graph contract. **Rust is canonical**
(ADR-0003, ADR-0007); nothing here is hand-written except the generator scripts and tests.

## Contents

- `schema/system-graph-0.2.0.schema.json` — committed JSON Schema emitted from `crates/domain`. The
  file name follows the Rust `SCHEMA_VERSION`, so a contract bump renames it.
- `src/system-graph.ts` — committed TypeScript generated from that schema. Do not edit by hand.
- `schema/relationship-matrix.json` — the permitted source-kind/relationship/target-kind triples, built by
  calling Rust `is_allowed`, so no browser re-implements the matrix.
- `schema/contract-limits.json` — the declared limits, taken from the Rust constants.
- `schema/validation-report-0.1.0.schema.json` and `src/validation-report.ts` — the versioned report
  contract of the semantic validation boundary (GRAPH-002), also generated from `crates/domain`. The
  report carries its own `report_version`, independent of a document's `schema_version`.
- `fixtures/` — shared fixtures used by both the Rust contract tests and the browser-side tests, so both
  languages are exercised against the same bytes.
- `tests/roundtrip.test.ts` — validates the fixtures against the committed schema with Ajv and proves a
  typed round-trip is lossless.
- `tests/drift-gate.test.ts` — proves the generated-TypeScript gate fails when a declaration is tampered
  with, so the gate cannot pass by never running.

## Regenerating

    cargo run -p azmuth-hld-domain --example export_schema
    pnpm --filter @azmuth-hld/contracts gen

`pnpm contracts:check` (or `pnpm --filter @azmuth-hld/contracts check`) fails when any committed TypeScript
artifact is stale, and Rust tests fail when a committed schema is stale. CI runs the gate.

The contracts are implemented but **unreviewed**: a Codex review requested changes that have been
remediated, and the user is reviewing the result later.
