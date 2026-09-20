# packages/contracts

Generated browser transport types for the versioned System Graph contract. **Rust is canonical**
(ADR-0003, ADR-0007); nothing here is hand-written except the generator scripts and tests.

## Contents

- `schema/system-graph-0.1.0.schema.json` — committed JSON Schema emitted from `crates/domain`.
- `src/system-graph.ts` — committed TypeScript generated from that schema. Do not edit by hand.
- `fixtures/` — shared fixtures used by both the Rust contract tests and the browser-side tests, so both
  languages are exercised against the same bytes.
- `tests/roundtrip.test.ts` — validates the fixtures against the committed schema with Ajv and proves a
  typed round-trip is lossless.

## Regenerating

    cargo run -p visulog-domain --example export_schema
    pnpm --filter @visulog/contracts gen

`pnpm contracts:check` (or `pnpm --filter @visulog/contracts check`) fails when the committed TypeScript
is stale, and a Rust test fails when the committed schema is stale.

The contract is implemented but **unreviewed**: the user deferred Codex reviews on 2026-09-20.
