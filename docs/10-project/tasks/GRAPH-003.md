# GRAPH-003 — Component and relationship vocabulary expansion

**Status:** INTEGRATED historical implementation on main; original review/authorization context is historical. No retroactive approval of original candidates; current-stack R01–R09 review applies only to 4f3c148. Not whole-product DONE.

Current reconciliation2026-10-09: [status evidence audit](../reviews/2026-10-09-status-reconciliation.md).
**Historical packet status:** authorized by the user on 2026-09-20 ("so much stuff is missing, add them all"); not started.
**Owner:** DeepSeek integrator session-aa07373d-fb85-413b-b445-5ce57a3b4930
**Branch:** `deepseek/graph-003` **Worktree:** `.worktrees/graph-003` **Base:** current `main`

## Why this exists

Contract v0 knows seven node kinds and one flat `load_balancer`. The user's requirement is to model real
systems, and their first example was that a load balancer alone has at least two kinds (network/L4 and
application/L7). A seven-kind palette cannot express a video platform, a streaming service, a cloud
control plane or an LLM product. This is a contract change, so it is a task with its own ADR, not a UI
edit.

## Goal

A vocabulary rich enough to describe real architectures, with the same discipline as v0: one Rust
source of truth, a generated schema, generated browser types, an explicit relationship matrix, declared
units and bounds, and drift gates.

## Scope

### In scope

1. **Node kinds**, grouped and each with a distinct typed configuration:
   - Edge and routing: `dns`, `cdn`, `waf`, `network_load_balancer` (L4), `application_load_balancer`
     (L7), `api_gateway`, `reverse_proxy`.
   - Compute: `service`, `worker`, `serverless_function`, `container_platform` (an orchestrator or
     cluster), `virtual_machine`.
   - Data: `database` (with `role`: primary/replica and `shards`), `cache`, `search_index`,
     `object_storage`, `data_warehouse`, `time_series_store`, `vector_store`.
   - Messaging: `queue`, `event_stream`, `pub_sub_topic`.
   - Machine learning: `model_inference` (accelerator, batching, tokens per second),
     `embedding_service`, `training_job`.
   - Clients and identity: `web_client`, `mobile_client`, `external_system`, `identity_provider`.
2. **Configuration per kind** with units and bounds, following the existing `NodeConfiguration`
   discipline: one flat struct whose permitted keys are declared per kind, so a key used on the wrong
   kind is rejected rather than ignored.
3. **Relationships**: extend the existing six with at least `resolves_to`, `replicates_to`, `shards_to`,
   `streams_to`, `indexes`, `authenticates_with`, `observes`, `serves_from`, `embeds_into`. Each gets
   matrix rows, and the matrix stays a single Rust function that the generated artifacts derive from.
4. **Containment use**: `parent_id` already exists and must be usable for region, availability zone,
   virtual network and cluster membership, with the existing cycle and depth rules unchanged.
5. **Contract version bump** to `0.2.0`, regenerated JSON Schema and browser types, updated drift gates,
   and fixtures covering the new kinds, the new matrix rows and the containers.
6. An ADR recording the vocabulary decision, the rejected alternatives (a tagged union, a plugin
   registry, user-defined kinds) and the compatibility policy for a consumer on `0.1.0`.

### Non-goals

Changing validation semantics beyond what the new fields need. Simulation mapping for every new kind
(SIM-003). UI presentation (UI-004). Any per-kind cost or benchmark claim: a configuration field is
declared, not measured.

## Acceptance criteria

1. Every new kind is representable, validated and round-trips Rust → JSON → TypeScript → Rust.
2. A configuration key used on the wrong kind is rejected with the existing mismatch error.
3. Every new relationship has at least one permitted triple, and an impermissible triple is rejected.
4. Containers work: a region containing a virtual network containing services validates, and a
   containment cycle is still rejected.
5. `cargo test --workspace`, the generator drift gates, `pnpm contracts:check` and `pnpm build` pass.
6. The version bump breaks no existing fixture without an explicit, documented migration note.

## Risks

The matrix grows combinatorially. Mitigation: derive permitted triples from declared capabilities per
kind rather than hand-listing every pair, and test the derivation against representative rows.

## Authorization and review gates

Authorized by the user's direction to add the missing component vocabulary. No integration or DONE
without review at the recorded SHA.

## Evidence

**Candidate:** `39c3e7541208c40e1d6d286317eeb15f8895caf0` (`39c3e75`) on `deepseek/graph-003`, worktree
`.worktrees/graph-003`, base `main` @ `51e55c2`. Every command below was run at that SHA with a clean
working tree (`git status --short` empty before the run). Commits added on top of `51e55c2`:

- `506f96c` — the 0.2.0 vocabulary, the 23 new configuration keys, the capability-derived matrix, the
  version bump and the regenerated artifact chain.
- `ffcd1a2` — `CONTRACT_VERSION` anchored back to `SCHEMA_VERSION`; the two off-limits assertions
  anchored to the domain constant.
- `90db004` — valid fixtures for the new kinds, matrix rows and containers.
- `6f827b2` — the 0.1.0 sub-matrix kept a strict superset, and the four new invalid fixtures dropped.
- `39c3e75` — ADR-0013 and the contract documentation.

This Evidence section and the handoff are a documentation-only commit on top; they change no tested
code. The candidate SHA above is the code/documentation tip.

### Acceptance criteria

| # | Criterion | Disposition | Evidence |
|---|---|---|---|
| 1 | Every new kind is representable, validated and round-trips Rust → JSON → TypeScript → Rust | **met** | `valid/edge-routing.json`, `valid/data-and-messaging.json`, `valid/ml-and-identity.json` and `valid/containers.json` exercise the new kinds; `cargo test --workspace` and `pnpm test` pass; the contracts round-trip test validates every valid fixture against the committed schema with Ajv |
| 2 | A configuration key used on the wrong kind is rejected with the existing mismatch error | **met** | `config::tests::rejects_a_new_key_on_a_kind_that_does_not_declare_it` (`shards` on `queue` → `CONFIG_KIND_MISMATCH`), `rejects_a_field_from_another_kind`, `accepts_the_keys_declared_for_a_new_kind` |
| 3 | Every new relationship has at least one permitted triple, and an impermissible triple is rejected | **met** | `kinds::tests::every_relationship_has_a_permitted_triple` and `derived_rows_pin_the_new_capabilities`, which asserts positive and negative rows for all nine additions |
| 4 | Containers work, and a containment cycle is still rejected | **met** | `valid/containers.json` (region > availability_zone > virtual_network > container_platform > service, plus region > virtual_network > service) validates; the committed `validate__containment_cycle.json` still fails with `CONTAINMENT_CYCLE` in both the domain and API parity tests |
| 5 | `cargo test --workspace`, the drift gates, `pnpm contracts:check` and `pnpm build` pass | **met** | outputs below |
| 6 | The version bump breaks no existing fixture without an explicit, documented migration note | **met** | every 0.1.0 fixture is byte-unchanged and still validates; `kinds::tests::the_0_1_0_submatrix_is_unchanged` asserts the full 7 × 6 × 7 sub-matrix is exactly the 0.1.0 one; the compatibility policy is written in ADR-0013 and `SYSTEM_GRAPH.md` |

### Commands and output

```
$ cargo fmt --all -- --check
FMT EXIT 0

$ cargo clippy --workspace --all-targets -- -D warnings
    Finished `dev` profile [unoptimized + debuginfo] target(s) in 0.36s

$ cargo test --workspace
     Running unittests src/lib.rs (azmuth_hld_api)
test result: ok. 1 passed; 0 failed; 0 ignored; 0 measured; 0 filtered out
     Running unittests src/main.rs (azmuth_hld_api)
test result: ok. 0 passed; 0 failed; 0 ignored; 0 measured; 0 filtered out
     Running tests/health.rs (azmuth_hld_api)
test result: ok. 2 passed; 0 failed; 0 ignored; 0 measured; 0 filtered out
     Running tests/simulate.rs (azmuth_hld_api)
test result: ok. 9 passed; 0 failed; 0 ignored; 0 measured; 0 filtered out
     Running tests/validate.rs (azmuth_hld_api)
test result: ok. 9 passed; 0 failed; 0 ignored; 0 measured; 0 filtered out
     Running unittests src/lib.rs (azmuth_hld_domain)
test result: ok. 23 passed; 0 failed; 0 ignored; 0 measured; 0 filtered out
     Running tests/contract.rs (azmuth_hld_domain)
test result: ok. 4 passed; 0 failed; 0 ignored; 0 measured; 0 filtered out
     Running tests/generated_artifacts.rs (azmuth_hld_domain)
test result: ok. 3 passed; 0 failed; 0 ignored; 0 measured; 0 filtered out
     Running tests/schema_constraints.rs (azmuth_hld_domain)
test result: ok. 4 passed; 0 failed; 0 ignored; 0 measured; 0 filtered out
     Running unittests src/lib.rs (azmuth_hld_simulation)
test result: ok. 22 passed; 0 failed; 0 ignored; 0 measured; 0 filtered out
     Running tests/analytics.rs (azmuth_hld_simulation)
test result: ok. 22 passed; 0 failed; 0 ignored; 0 measured; 0 filtered out
     Running tests/network.rs (azmuth_hld_simulation)
test result: ok. 19 passed; 0 failed; 0 ignored; 0 measured; 0 filtered out
   Doc-tests: 0 passed; 0 failed in each crate
# 118 Rust tests passed, 0 failed.

$ pnpm typecheck
packages/contracts typecheck: Done
packages/ui typecheck: Done
apps/web typecheck: Done

$ pnpm test
packages/contracts test:  Test Files  2 passed (2)   Tests  13 passed (13)
packages/ui test:         Test Files  1 passed (1)   Tests   4 passed (4)
apps/web test:            Test Files 10 passed (10)  Tests 102 passed (102)
# 119 JS tests passed, 0 failed.

$ pnpm contracts:check
Generated contract types match the committed JSON Schemas.

$ pnpm build
dist/index.html                   0.90 kB │ gzip:   0.47 kB
dist/assets/index-kHuaUecG.css   51.61 kB │ gzip:   9.34 kB
dist/assets/index-VvGaVvgK.js   716.50 kB │ gzip: 193.28 kB
✓ built in 138ms

$ python3 scripts/check_repo.py
Repository integrity passed: state references, links, skill adapters, assignments and doc structure.
Not a substitute for application checks or Codex review.
```

### Decisions and deviations recorded

1. **`CONTRACT_VERSION` equals `SCHEMA_VERSION`.** The integrator ruled that `contract_version` is the
   build's claim about the contract it implements, so it moved to 0.2.0. The assertions that pinned the
   old literal are anchored to `azmuth_hld_domain::CONTRACT_VERSION` instead, so they cannot go stale.
   `crates/simulation/src/lib.rs` and `apps/api/tests/simulate.rs` each received exactly one assertion
   expression, because SIM-003 owns those paths.
2. **The first derived matrix silently widened a 0.1.0 rule.** Declaring `load_balancer` a request
   issuer made `load_balancer calls …` legal. `the_0_1_0_submatrix_is_unchanged` caught it; `load_balancer`
   was removed from `issues_requests`, making 0.2.0 a strict superset.
3. **The four new invalid fixtures were dropped.** The API parity test derives the expected `ErrorCode`
   from the fixture file name (`validate__<code>.json`), so a second fixture for an already-named code
   needs an edit in `apps/api`, which GRAPH-003 does not own. The wrong-kind, out-of-range and
   impermissible-triple cases stay covered by the Rust unit tests named under criteria 2 and 3.
4. **`apps/web/src` edits are minimal and marked.** `model.ts` gained entries in the exhaustive
   kind/relationship maps (forced by the regenerated unions) and the new relationships appended to the
   unnamed-connection preference order (the matrix now permits one where 0.1.0 permitted none);
   `persistence.ts` follows the renamed schema file. No presentation work: that is UI-004.
5. **`storage key` and the editor's declared `SCHEMA_VERSION` in `apps/web` were left unchanged.** They
   are not type-forced, and the concurrent workbench rebuild owns them. A document the editor writes
   still validates under 0.2.0.

