# GRAPH-003 handoff — component and relationship vocabulary 0.2.0

**Status:** candidate complete, unreviewed, not integrated. **Every handoff is immutable: never edit
this one, add a new one.**

- **Task ID:** GRAPH-003
- **Owner:** DeepSeek integrator session `session-aa07373d-fb85-413b-b445-5ce57a3b4930`
- **Timestamp:** 2026-09-20
- **Worktree:** `/Users/5thdimension/Documents/ChatGPT/azmuth-hld/.worktrees/graph-003`
- **Branch:** `deepseek/graph-003`
- **Base SHA:** `51e55c2` (`main`)
- **Candidate SHA:** `39c3e7541208c40e1d6d286317eeb15f8895caf0` (`39c3e75`); the Evidence and this
  handoff are a documentation-only commit on top
- **Dirty changes:** the worktree may hold the documentation-only Evidence/handoff commit. No other
  uncommitted change is expected; `git status --short` was empty before the validation run.
- **Preserved snapshot:** none taken; nothing was discarded.

## Commits

| SHA | What |
|---|---|
| `506f96c` | 0.2.0 vocabulary, 23 configuration keys, capability-derived matrix, version bump, regenerated chain |
| `ffcd1a2` | `CONTRACT_VERSION` anchored to `SCHEMA_VERSION`; off-limits assertions anchored to the domain constant |
| `90db004` | valid fixtures for the new kinds, matrix rows and containers |
| `6f827b2` | 0.1.0 sub-matrix made a strict superset; new invalid fixtures dropped |
| `39c3e75` | ADR-0013 and contract documentation |
| (docs-only) | Evidence in `tasks/GRAPH-003.md` and this handoff |

## Accepted requirements and ADRs

- GRAPH-003 packet, six acceptance criteria, all met (see the Evidence section of the packet).
- ADR-0007 canonical-source chain, followed exactly: Rust → committed JSON Schema → generated
  TypeScript, with both drift gates updated.
- ADR-0013 written: vocabulary decision, rejected alternatives, compatibility policy, version handling.
- ADR-0003 (domain contract ownership) and ADR-0008 (validation boundary) unchanged.

## Authorization and review

- User authorization: the 2026-09-20 direction to add the missing component vocabulary.
- Integrator ruling (this session): keep `CONTRACT_VERSION == SCHEMA_VERSION` and anchor the stale
  version assertions to the domain constant instead of decoupling the constants.
- Codex pre-code review: **not run** — the reviewer ruling came from the integrator, not an independent
  reviewer.
- Post-code review: **not run**; reviews remain deferred by the user. Not integrated, not DONE.

## Completed work

34 node kinds in seven groups, 15 relationships, a matrix derived from declared per-kind capabilities
(one Rust function, 1032 committed triples), 29 permitted configuration keys with units in the name
and explicit bounds, container kinds that make `parent_id` usable without changing its cycle or depth
rules, the `0.2.0` version bump through the whole generated chain, drift gates updated, and fixtures
covering the new kinds, matrix rows and containers.

## Unfinished acceptance criteria

None. The one scope reduction is recorded below.

## Checks

| Check | Command | Result |
|---|---|---|
| Rust format | `cargo fmt --all -- --check` | passed |
| Rust lint | `cargo clippy --workspace --all-targets -- -D warnings` | passed |
| Rust tests | `cargo test --workspace` | 118 passed, 0 failed |
| JS typecheck | `pnpm typecheck` | passed (contracts, ui, web) |
| JS tests | `pnpm test` | 119 passed, 0 failed |
| Type drift | `pnpm contracts:check` | passed |
| JS build | `pnpm build` | passed |
| Repo integrity | `python3 scripts/check_repo.py` | passed |

Not run: `pnpm lint` (not requested in this task), `pnpm e2e` (no UI behaviour changed; the palette is
UI-004), and any Codex review.

## Known issues and decisions a reviewer should see

1. `CONTRACT_VERSION == SCHEMA_VERSION == "0.2.0"`. `crates/simulation/src/lib.rs` and
   `apps/api/tests/simulate.rs` each received exactly one assertion-expression change, anchored to
   `azmuth_hld_domain::CONTRACT_VERSION`, because SIM-003 owns those paths.
2. The initial capability derivation widened `load_balancer calls …`; the exhaustive 0.1.0 sub-matrix
   test caught it and the kind was removed from `issues_requests`. 0.2.0 is now a strict superset.
3. Four intended invalid fixtures were dropped: the API parity test derives the expected `ErrorCode`
   from the fixture file name, so a second fixture for an already-named code needs an edit in
   `apps/api`, which this task does not own. The new wrong-kind, out-of-range and impermissible-triple
   cases are covered by Rust unit tests in `config.rs` and `kinds.rs`. A future task could extend the
   parity test with an explicit name→code table and re-add them.
4. Configuration for the new kinds is not offered by the workbench: `ConfigKey` still has the six
   0.1.0 keys, so `PERMITTED_CONFIG_KEYS` lists only those keys for the new kinds. UI-004 owns the
   presentation; Rust remains authoritative.
5. `apps/web/src/graph/persistence.ts` still uses the `0.1.0` local-storage key and
   `model.ts` still declares `SCHEMA_VERSION = "0.1.0"`. Both are non-type-forced and were left for the
   concurrent workbench rebuild; documents written by the editor still validate under 0.2.0.
6. Simulation mapping for the new kinds is **not** implemented (SIM-003). Until then the simulator maps
   a new kind to one server and the zero service-time fallback, and reports its assumptions. This is
   recorded in ADR-0013.

## Reserved paths, dependencies and preview ownership

- Touched: `crates/domain/**`, `packages/contracts/**`,
  `crates/simulation/src/lib.rs` (one assertion), `apps/api/tests/simulate.rs` (one assertion),
  `apps/web/src/graph/model.ts`, `apps/web/src/graph/persistence.ts`,
  `apps/web/src/graph/persistence.test.ts`, docs and `PROJECT_STATE.yaml`.
- Not touched: `packages/ui/**`, `content/**`, the preview ports.
- The schema artifact was renamed `system-graph-0.1.0.schema.json` →
  `system-graph-0.2.0.schema.json`; any concurrent branch importing the old path must follow.

## Exact next action and receiving owner

A Codex (or user) post-code review of `39c3e75` against the GRAPH-003 packet and ADR-0013, then
integration into `main` if approved. UI-004 may present the new vocabulary; SIM-003 must map the new
kinds and reconcile the version reporting. The integrator session is the receiving owner.
