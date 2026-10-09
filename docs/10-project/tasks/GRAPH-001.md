# GRAPH-001 — System Graph contract v0

**Status:** INTEGRATED historical implementation on main; original review/authorization context is historical. No retroactive approval of original candidates; current-stack R01–R09 review applies only to 4f3c148. Not whole-product DONE.

Current reconciliation2026-10-09: [status evidence audit](../reviews/2026-10-09-status-reconciliation.md).
Historical packet status: READY for pre-code review. No contract code exists; `docs/01-architecture/SYSTEM_GRAPH.md` is still a draft, not an approved wire contract.
Release: R0; milestone M0.2; priority P0.
Owner: unassigned. Integrator: DeepSeek session `session-aa07373d-fb85-413b-b445-5ce57a3b4930`.
Base: to be `deepseek/boot-001` @ `d20fb270a683e5b8838b0b9dc57f691824cb7d18`, because GRAPH-001 depends on BOOT-001 and BOOT-001 is not yet reviewed or integrated.
Plan revision: the commit that adds this file; resolve with
`git log -1 --format=%H -- docs/10-project/tasks/GRAPH-001.md`.

## Why this packet exists

`SYSTEM_GRAPH.md` ends with: "Open decisions: ID generation, final enum/matrix, field defaults, optional
versus null, provenance schema, generator and format version strategy. Resolve via the pre-code review
before publishing executable contracts." This packet resolves each of those with a concrete proposal so
a reviewer can accept, amend or reject them before any executable contract is published. No Codex
pre-code review has been obtained for this task.

## Goal

Define and implement a versioned System Graph contract in Rust that is (a) semantically validated,
(b) serializable without cross-language number or unit drift, (c) provably round-trippable to the
browser through generated types, and (d) explicit about what v0 deliberately excludes.

## Scope

### In scope

1. **Contract types in `crates/domain`** — envelope, node, edge, provenance, typed configuration,
   bounded numeric fields, opaque IDs, and the error shape.
2. **Validation** — every rule and fixture listed under Acceptance, with deterministic error ordering.
3. **Serialization** — JSON via serde with strict unknown-field handling and an explicit
   cross-language number rule.
4. **Version policy** — `schema_version` semantics, unknown-major rejection, minor-version and unknown
   semantic field behaviour, and an explicit statement that v0 publishes **no** graph digest.
5. **Generator decision (ADR-0007)** — make Rust the canonical source, emit a committed JSON Schema,
   generate committed browser types from it, and add a drift check. Compare against `ts-rs` and record
   the rejected alternative with its consequence.
6. **Fixtures and tests** — the acceptance fixture list, plus a Rust → JSON → generated-TypeScript →
   JSON → Rust semantic round-trip.
7. **Documentation** — promote `docs/01-architecture/SYSTEM_GRAPH.md` from draft to accepted contract,
   add ADR-0007, and record the resolved decisions.

### Non-goals

Simulation semantics, events or metrics (SIM-001 / ADR-0004); canvas, layout, selection or ViewState
(UI-001 — ViewState stays outside semantic identity per ADR-0003); persistence, migrations (no prior
version exists), telemetry or live data (R12); the Engineering Knowledge Graph; repository ingestion
(R9); 3D; capacity, cost, runtime-state and deployment metadata (deferred, they invite fake precision);
container node kinds (region/cluster/system); graph digests; HTTP import routes beyond what a test
needs.

## Resolved decisions proposed for review

| Open decision | Proposal |
|---|---|
| Canonical source | Rust types in `crates/domain`; a language-neutral JSON Schema is emitted and committed as the interchange artifact |
| Generator | `schemars` for JSON Schema, then `json-schema-to-typescript` into `packages/contracts/src/`; committed output plus a regenerate-and-diff check. `ts-rs` rejected: no language-neutral artifact, so non-Rust producers could not be validated |
| ID generation | IDs are opaque, caller-supplied strings (1–128 ASCII bytes, no whitespace or control characters). The domain never generates IDs, so it stays deterministic and pure; an id source is injected at the API layer in a later task |
| ID uniqueness | Unique within `nodes` and within `edges` separately, as drafted. Node/edge collections are distinct namespaces and errors carry a document path |
| Format version | `"schema_version": "0.1.0"`. Unknown **major** fails with `UNKNOWN_MAJOR_VERSION`; a **newer minor** is accepted only because v0 adds no required fields; unknown semantic fields fail (`deny_unknown_fields`) and are never silently dropped |
| Node kinds (v0) | `service`, `worker`, `database`, `cache`, `queue`, `load_balancer`, `external`. Container kinds need their own review and are deferred |
| Hierarchy | `parent_id` is retained as generic containment with `MISSING_PARENT` and `CONTAINMENT_CYCLE` validation, without freezing container-kind semantics |
| Relationships (v0) | `calls`, `reads_from`, `writes_to`, `publishes_to`, `consumes_from`, `routes_to`. `replicates_to`, `authenticates_with`, `depends_on`, `stores_in` are deferred to v0.1 with their semantics |
| Relationship matrix | `calls`: service/worker/external → service/external. `reads_from`: service/worker → database/cache. `writes_to`: service/worker → database/cache/queue. `publishes_to`: service/worker → queue. `consumes_from`: service/worker → queue. `routes_to`: load_balancer → service/external. Any other triple fails with `INVALID_RELATIONSHIP_MATRIX` |
| Defaults | No implicit defaults anywhere. Every field is required or explicitly optional |
| Optional vs null | `Option<T>` omits the key; `null` is rejected for optional fields so "absent" and "explicitly empty" never blur |
| Configuration | Kind-specific typed structs per node kind (`CONFIG_KIND_MISMATCH` becomes impossible by construction), not a free-form map |
| Units | Carried in field names for v0 (`timeout_ms`, `payload_bytes`); a typed unit schema is deferred |
| Cross-language numbers | 32-bit-bounded fields serialize as JSON numbers; any field whose range can exceed 2^53−1 (`payload_bytes`) serializes as a decimal **string**. Both are fixture-tested |
| Bounds | Declared constants: ≤ 5,000 nodes, ≤ 20,000 edges, nesting depth ≤ 8, and a 2 MiB document limit enforced where parsing happens. Constants only — no performance claim |
| Provenance | `SourceRef { kind, reference, title?, accessed? }` with `kind` in human/document/import/simulation/measured, plus `note?` and `recorded_at?`; unknown dates stay absent. DESIGN, SIMULATED and LIVE provenance stay distinguishable |
| Digest / ordering | v0 publishes no digest and no canonical hash. `revision` is a caller-supplied opaque string. Comparisons must not assume key order |
| Transactional import | Expressed as `validate` returning `Result<ValidGraph, Vec<GraphError>>`; "invalid documents never partly replace the current graph" is enforced where a graph is actually replaced (a later API task) |

## Acceptance criteria

1. Contract types exist in `crates/domain` with no framework, transport, storage or clock dependency.
2. Every validation rule in the table above is enforced and covered by a fixture test.
3. `GraphError { code, path, message, offending_id? }` with a closed `ErrorCode` set; error order is
   deterministic; no validation message contains source content or secrets.
4. Fixtures pass: minimal service→database; valid hierarchy; **legitimate dependency cycle accepted**;
   dangling edge; duplicate node ID; duplicate edge ID; containment cycle; missing parent; matrix
   violation; out-of-range value; unknown major version; unknown field; `null` for an optional field;
   a `payload_bytes` value above 2^53−1 round-tripping exactly.
5. Round-trip: Rust → JSON → Rust is semantically equal for every valid fixture; Rust → JSON →
   generated TypeScript (typechecked) → JSON → Rust is semantically equal.
6. JSON Schema and generated TypeScript are committed, and a drift check fails when either is stale.
7. `docs/01-architecture/SYSTEM_GRAPH.md` is rewritten from draft to accepted v0 with the resolved
   decisions; ADR-0007 records the generator decision and the rejected alternative.
8. Codex post-code review of the exact candidate before integration, per `REVIEW_POLICY.md`.

## Required validation

| Check | Command | Expected |
|---|---|---|
| Rust format | `cargo fmt --all -- --check` | exit 0 |
| Rust lint | `cargo clippy --workspace --all-targets -- -D warnings` | exit 0 |
| Domain tests | `cargo test -p azmuth-hld-domain` | all fixtures pass |
| Workspace tests | `cargo test --workspace` | no regression in BOOT-001 checks |
| Schema drift | `pnpm contracts:check` | generated artifacts match the Rust source |
| Contract types | `pnpm --filter @azmuth-hld/contracts typecheck` | exit 0 |
| Browser round-trip | `pnpm --filter @azmuth-hld/contracts test` | semantic equality after TS round-trip |
| Repo integrity | `python3 scripts/check_repo.py` | pass |

## Dependencies and base strategy

- Depends on BOOT-001, which is built but **unreviewed and unintegrated**. GRAPH-001 therefore branches
  from `deepseek/boot-001` @ `d20fb27` as a stacked branch. If BOOT-001 changes after review, GRAPH-001
  must rebase and be re-reviewed; this is declared rather than hidden.
- New dependencies: `schemars` (Rust) and `json-schema-to-typescript` (dev tool). Adding them is a
  dependency-set change that the reviewer is being asked to approve.
- Reserved paths: `crates/domain/**`, `packages/contracts/**`, `docs/01-architecture/SYSTEM_GRAPH.md`,
  `docs/10-project/decisions/ADR-0007-*.md`.

## Risks

| Risk | Mitigation / gate |
|---|---|
| Freezing a schema before it is reviewed | Every open decision is proposed here explicitly; the reviewer can amend before code |
| Cross-language number drift | Explicit decimal-string rule plus an above-2^53 fixture |
| Generator churn or drift | Committed artifacts plus a regenerate-and-diff check |
| Scope creep into simulation, canvas or persistence | Explicit non-goals; those belong to SIM-001, UI-001 and a later persistence task |
| Stacking on an unreviewed base | Declared above; BOOT-001 is reviewed separately |
| Hierarchy deferred but fixtures required | `parent_id` is generic containment only; container kinds stay out of v0 |
| No reviewer available in this harness | Recorded as a blocker; coding needs either a Codex pre-code review or a fresh user-granted override for this task |

## Review request

A Codex reviewer should assess this packet at the recorded base and plan revision, and persist findings
(ID, P0–P3, file/line, impact, required resolution, validation) with an explicit
**APPROVED / CHANGES_REQUESTED / BLOCKED** verdict, in particular on the relationship matrix, the
generator choice, the strict unknown-field policy, and whether any v0 decision would be expensive to
reverse once browser types are generated.

The BOOT-001 pre-code override does **not** extend to GRAPH-001. No verdict exists, and no override has
been recorded for this task.
