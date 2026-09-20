# Changelog

## Unreleased — 2026-09-20

### Review remediation — UI-001 (R02, R04–R07)

- R02: id generation no longer interprets a loaded opaque id as a number. A counter is adopted only from
  a safe-integer suffix below a declared cap, the search is bounded and provably terminating, and a
  suffix the numeric scheme cannot produce is used once that space is unusable. The reported trigger
  (`node-9007199254740992`) now completes instead of stalling.
- R04: a node that contains other nodes can no longer be deleted, because that would leave dangling
  `parent_id` references. The refusal is explained in a notice, recorded in no history, and the
  container can be deleted once its children are gone.
- R05: a kind change that would leave an incident relationship outside the permitted matrix is refused
  rather than silently reinterpreted. The matrix is read from `relationship-matrix.json`, generated from
  Rust `is_allowed`, so the browser holds no second copy of the rule.
- R06: the inspector's pending kind choice is tagged with the node it belongs to, so an unsubmitted
  draft made for one node cannot appear on or mutate another.
- R07b: import and save enforce the strengthened generated schema, refuse documents above the declared
  byte limit at the parse boundary, and no longer report success as though validity were established.
  Every result states that the check is structural only and lists the six referential rules that remain
  Rust-only. Closing that gap needs a transport boundary that is returned to review rather than
  improvised here.
- The `?benchmark=<n>` fixture is capped at the contract's node maximum.

### Review remediation — GRAPH-001 (R07a, R09)

- R09: CI now runs `pnpm contracts:check` in the web job, and a new test proves the gate exits non-zero
  when a generated declaration is deliberately tampered with, so JSON Schema → TypeScript drift is
  actually enforced rather than merely available.
- R07a: the committed JSON Schema is now derived from the same Rust constants and rule functions the
  validator uses — version pattern, identifier shape and length, collection maxima, numeric bounds, text
  lengths and per-kind configuration key sets. The schema rejects 4 of the 10 committed invalid fixtures;
  the other 6 are referential invariants that JSON Schema cannot express and remain Rust-only. That gap
  is documented explicitly and returned for review as R07b rather than papered over.

### UI-001 canvas and design spike (candidate, unreviewed, not integrated)

- Replaced the placeholder workbench shell with a 2D System Graph editor over the generated contract:
  pure editor model and reducer (add, rename, change kind with configuration reset, permitted
  configuration edit, move, delete with edge cleanup, select, load, reset, undo, redo), deterministic
  counter-based ids and grid positions, and view state (position, selection) kept out of the contract
  document.
- Added `@xyflow/react` canvas, a keyboard-operable `role="tree"` system tree as the accessible
  alternative, an inspector with focus restoration to the tree after deletion, and a toolbar with add,
  undo, redo, save and load. **The canvas is not itself accessible and no WCAG conformance is claimed.**
- Added `localStorage` persistence validated with `ajv` against the committed JSON Schema; an invalid
  or corrupt document is refused and never partially loaded. Rust remains the authoritative validator
  and no HTTP import route exists.
- Added unit tests for the reducer and persistence, keyboard browser journeys that use no pointer
  input, and a measured 500-node benchmark whose numbers are written to
  `docs/10-project/handoffs/UI-001-benchmark.md` and explicitly labelled as a single local measurement
  on one machine, not a release budget or a promise.
- Every empty region states that it is empty in text; no graph, metric, recommendation or evidence
  content is invented.
- Unreviewed and unintegrated when first built; a Codex post-code review later requested changes
  (R02, R04–R07) which are being remediated on this branch.

### BOOT-001 executable foundation (candidate, not integrated)

- Pinned Rust 1.94.0 (rustfmt, Clippy), Node 26.8.2 and pnpm 12.5.1; committed `Cargo.lock` and `pnpm-lock.yaml`.
- Cargo workspace: `visulog-domain`, `visulog-simulation` and `visulog-api`, which serves `GET /health` as typed JSON.
- pnpm workspace: `@visulog/web` (React/Vite workbench shell with explicit empty states), `@visulog/ui` (design tokens and one primitive) and `@visulog/contracts` (placeholder only; generator unresolved per ADR-0003).
- Executable checks: Rust format, Clippy and tests; web typecheck, lint, unit tests and a Playwright smoke journey; repository integrity check; CI workflow defined for Rust, web and integrity jobs.
- Retired the preparation-only guard and recorded the user-granted pre-code review override for BOOT-001.
- No graph contract, simulation engine or canvas: those remain with GRAPH-001, SIM-001 and UI-001.

### Preparation — 2026-09-20

- Prepared Rust-first project documentation, structure, coordination, review gates and skills.
