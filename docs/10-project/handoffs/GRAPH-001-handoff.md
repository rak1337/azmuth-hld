# GRAPH-001 handoff — 2026-09-20

**Status:** record, immutable history. Never edit; add a new handoff.

## Identity

- Task: GRAPH-001 — System Graph contract v0, `docs/10-project/tasks/GRAPH-001.md`.
- Owner: DeepSeek implementer/integrator, session `session-aa07373d-fb85-413b-b445-5ce57a3b4930`.
- Branch: `deepseek/graph-001`. Worktree: `.worktrees/graph-001`.
- Base SHA (stacked on the unreviewed BOOT-001 candidate): `d20fb270a683e5b8838b0b9dc57f691824cb7d18`.
- Candidate SHA: `f1bc74605b4c2d3f75cfa67f7f82472c5777e357`. Working tree clean.
- Status: **implemented and verified locally; UNREVIEWED; not integrated. Not DONE.**

## Authorization

Covered by the user decision recorded in
`docs/10-project/reviews/M0.2-M0.5-override-and-review-deferral.md`: implementation of GRAPH-001,
UI-001 and SIM-001 authorized, pre-code review overridden, post-code review deferred by the user. No
review exists, and this handoff is not an approval.

## Completed work

- `crates/domain` now implements the v0 contract: envelope, node, edge, kind-specific configuration,
  bounded edge behaviour with units, provenance, opaque ids, `JsSafeU64`, a closed error-code set and
  deterministic validation with declared limits.
- 5 valid and 10 invalid shared fixtures in `packages/contracts/fixtures`, consumed by both languages.
- Rust: 9 unit tests, 4 contract tests (fixtures, round-trip, schema drift, id/label/version rules),
  1 simulation wiring test, 2 API tests.
- Generator chain (ADR-0007): `schemars` JSON Schema plus `json-schema-to-typescript` browser types,
  both committed, with a Rust drift test and `pnpm contracts:check`.
- Docs: `docs/01-architecture/SYSTEM_GRAPH.md` rewritten as the implemented v0 contract; ADR-0007 added;
  `packages/contracts/README.md` and `CHANGELOG.md` updated.

## Checks (exact commands at candidate `f1bc746`)

Passed: `cargo fmt --all -- --check`; `cargo clippy --workspace --all-targets -- -D warnings`;
`cargo test --workspace` (16 tests total); `pnpm contracts:check`; `pnpm typecheck`; `pnpm lint`;
`pnpm test` (17 tests: 7 contracts + 2 ui + 8 web); `pnpm build`; `pnpm e2e` (2 Playwright journeys,
real servers, no console errors); `python3 scripts/check_repo.py`. No servers left running.

Not run: CI (no remote), combined integration tests on a merge, any deployment check, accessibility
audit, performance measurement. Not applicable: simulation behaviour tests (SIM-001 does not exist).

## Decisions and deviations

- Deviations from the GRAPH-001 packet, recorded because reviews are deferred:
  1. `null` is **accepted** for an optional field and means absent (packet proposed rejecting it).
     Enforcing rejection would have made the JSON Schema disagree with runtime behaviour, which is worse
     than the ambiguity the rule removed. A fixture pins the behaviour.
  2. Configuration/kind mismatch is **detected** (`CONFIG_KIND_MISMATCH`) rather than unrepresentable,
     because a tagged union interacts badly with strict unknown-field rejection.
  3. JSON Schema is emitted as draft 2020-12 and `json-schema-to-typescript` handled it without a
     draft-07 fallback.
  4. `schemars` annotates integers with non-standard formats (`uint16`, `uint32`); the Ajv test
     registers them as no-ops.
- The generated TypeScript root type is named `Graph` (from the schema title), not `SystemGraph`.

## Known issues and blockers

- No review verdict exists; integration into `main` and any DONE claim remain blocked by the user's
  deferred-review decision.
- Everything is stacked on an unreviewed base: GRAPH-001 depends on the unreviewed BOOT-001 candidate.
- `EdgeBehavior` appears twice in the generated types (`EdgeBehavior1`) because of a schema default;
  harmless but worth cleaning when the generator decision is reviewed.
- No HTTP route exposes the contract yet: validation is available as a library only. Wiring import and
  validation over the API belongs to a later task.

## Exact next action

Implement UI-001 (canvas and design spike) on a new branch stacked on
`f1bc74605b4c2d3f75cfa67f7f82472c5777e357`, then SIM-001. If the user resumes reviews first, review the
candidates at their recorded SHAs in dependency order (BOOT-001, GRAPH-001, then UI-001/SIM-001) and
integrate only what is approved.

Receiving owner: the next session or human continuing Azmuth HLD; read `AGENTS.md`,
`PROJECT_STATE.yaml` and this handoff first.
