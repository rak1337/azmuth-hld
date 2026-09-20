# System Graph v0 contract

Status: **implemented, UNREVIEWED.** GRAPH-001 implemented this contract in `crates/domain` and
generated the browser types from it. The user deferred Codex reviews on 2026-09-20, so there is no
review verdict: this document describes what the code does, not what an independent reviewer approved.
Canonical source: Rust types in `crates/domain`. Generated artifacts:
`packages/contracts/schema/system-graph-0.1.0.schema.json` and `packages/contracts/src/system-graph.ts`.

## Version policy

`schema_version` is `major.minor.patch`; v0 is `0.1.0`. A document whose **major** is not `0` fails with
`UNKNOWN_MAJOR_VERSION`. Unknown keys anywhere in the document fail deserialization
(`deny_unknown_fields`), so unknown semantic fields are never silently dropped. v0 publishes **no**
digest and no canonical hash: `revision` is a caller-supplied opaque marker, and comparisons must not
assume key order. Migration fixtures are required only when a second version exists.

## Envelope

`schema_version`, `graph_id`, `revision`, `nodes`, `edges`, `provenance`. `nodes` and `edges` are
required (an empty graph states `[]` explicitly).

## Identifiers

`graph_id`, node ids and edge ids are opaque, caller-supplied, stable strings: 1–128 printable ASCII
bytes with no whitespace or control characters. The domain never generates an id, so validation stays
deterministic; id generation belongs to the API or UI layer. Renaming a label never changes identity.
Node ids are unique among nodes and edge ids among edges; the collections are separate namespaces.

## Node

`id`, `kind`, `label` (non-empty, ≤ 256 bytes), optional `parent_id`, optional `technology`
(`catalog_id` + `version`, referenced rather than copied), `configuration` and optional `source_refs`.

Kinds: `service`, `worker`, `database`, `cache`, `queue`, `load_balancer`, `external`.

`parent_id` expresses generic containment only. Container kinds (region, cluster, system) are **not**
part of v0; they need their own semantics and review.

Configuration is a flat struct with a permitted key set per kind: `service` → `replicas` (1–10 000),
`worker` → `concurrency` (1–1 000 000), `database` → `engine`, `cache` → `eviction`, `queue` →
`ordering`, `load_balancer` → `algorithm`, `external` → none. A key present for the wrong kind is
rejected with `CONFIG_KIND_MISMATCH`. The mismatch is detected rather than made unrepresentable,
because a tagged union interacts badly with strict unknown-field rejection; that tradeoff is recorded
in ADR-0007's scope notes and should be the first thing a reviewer revisits.

## Edge

`id`, `source`, `target`, `relationship` and optional `behavior`. A label is not behaviour.

Relationships: `calls`, `reads_from`, `writes_to`, `publishes_to`, `consumes_from`, `routes_to`.
`replicates_to`, `authenticates_with`, `depends_on` and `stores_in` from the blueprint are deferred to
v0.1 with their semantics.

Permitted matrix; any other triple yields `INVALID_RELATIONSHIP_MATRIX`:

| Relationship | Source kinds | Target kinds |
|---|---|---|
| `calls` | service, worker, external | service, external |
| `reads_from` | service, worker | database, cache |
| `writes_to` | service, worker | database, cache, queue |
| `publishes_to` | service, worker | queue |
| `consumes_from` | service, worker | queue |
| `routes_to` | load_balancer | service, external |

Behaviour carries explicit units in the field names and explicit bounds: `timeout_ms` (1–3 600 000),
`retries` (≤ 100), `backoff_ms` (≤ 60 000), `concurrency` (1–1 000 000) and `payload_bytes`.

## Cross-language numbers

32-bit-bounded fields travel as JSON numbers. `payload_bytes` travels as a **decimal string**, because
its range can exceed 2^53 − 1 and JavaScript would lose precision. A JSON number for that field is
rejected rather than rounded. A fixture pins `"9007199254740993"` (2^53 + 1) surviving exactly.

## Provenance

`provenance` holds `sources`, optional `note` and optional `recorded_at`. Each `SourceRef` has `kind`
(`human`, `document`, `import`, `simulation`, `measured`), `reference` (non-empty, ≤ 2048 bytes) and
optional `title` and `accessed`. An absent date means **unknown**, not today. DESIGN, SIMULATED and LIVE
sources stay distinguishable, as required before any telemetry or twin claim.

## Validation

No dangling edge endpoints; no duplicate ids; no missing parents; no containment cycles; nesting depth
≤ 8; configuration matching kind; declared ranges; node count ≤ 5 000; edge count ≤ 20 000; document size
≤ 2 MiB (enforced where parsing happens). **Dependency cycles are legitimate** and are not rejected —
only `parent_id` cycles are. Validation returns every failure in deterministic order and never partially
accepts a document: `validate` yields a `ValidGraph` or a list of errors, so an invalid document cannot
partly replace the current graph.

## Error shape

`code`, `path` (for example `/nodes/3/parent_id`), `message` and optional `offending_id`. The code set is
closed — adding one is a contract change because browsers may switch on it. Messages name the rule and
the location and never contain source content, imported text or secrets.

## Deliberately excluded from v0

Simulation semantics, events and metrics (SIM-001); view state, positions, selection and viewport
(UI-001, outside semantic identity per ADR-0003); persistence and migrations; capacity, cost, runtime,
deployment and telemetry metadata; container kinds; graph digests; the Engineering Knowledge Graph;
repository ingestion; 3D.

## What the generated schema enforces, and what only Rust enforces

The committed JSON Schema is derived from the Rust types and rules by `schemars` plus generated
constraint injection that reads the same constants and rule functions the validator uses. It therefore
enforces, without any hand-written duplicate of the rules:

- the `schema_version` major pattern, identifier shape and length, `revision` shape and
  non-blank label and reference text;
- node and edge collection maxima, and the declared numeric bounds on configuration and behaviour;
- per-node-kind configuration key sets: a key that is not permitted for the kind must be absent or
  `null`, matching the validator's "null means absent" rule.

It **cannot** express the referential invariants, which are enforced only by `validate`: duplicate
identifiers, dangling edge endpoints, missing parents, containment cycles, nesting depth, and the
relationship matrix — whose legality depends on the kinds of the referenced nodes. Of the ten committed
invalid fixtures, the schema rejects four and the remaining six are semantic-only. **Schema acceptance
is therefore not semantic validity**, and no consumer may present it as such. Closing that gap requires
invoking the Rust validator across a transport boundary, which is a separate reviewed task
(`docs/10-project/reviews/2026-09-20-deepseek-review-response.md`, R07b).

## Semantic validation boundary

Since GRAPH-002 the authoritative validator is reachable from the browser through
`POST /graphs/validate` in `apps/api`, which answers with a versioned `ValidationReport` (its own
`report_version`, independent of `schema_version`). This is what closes the referential gap above: an
import is judged by the real rules rather than by the schema, and all ten committed invalid fixtures are
now rejected across that boundary rather than four.

The editor treats the verdict as three states and never collapses "unknown" into "accepted": an
unreachable validator applies nothing, states which rules were not verified, and requires an explicit,
clearly labelled override. See ADR-0008 for the surface, its bounds and its non-goals — notably that the
route is unauthenticated and must not be exposed publicly before authentication and rate limiting are
reviewed.

The declared limits are not mutually consistent: a document at the collection maxima (5 000 nodes,
20 000 edges) serializes to 2 127 965 bytes, above the 2 MiB document limit, so it would be refused with
413 before validation. Reconciling the constants is returned to review; see
`docs/10-project/handoffs/GRAPH-002-measurement.md`.

## Verification

`cargo test -p azmuth-hld-domain` covers the fixture set, the Rust → JSON → Rust round-trip and the
presence of the derived schema constraints; `pnpm --filter @azmuth-hld/contracts test` validates the same
fixtures against the generated artifacts and proves the drift gate fails on a tampered declaration;
`pnpm contracts:check` fails when the committed TypeScript no longer matches the committed schema, and it
runs in CI. Regenerate with `cargo run -p azmuth-hld-domain --example export_schema` and `pnpm contracts:gen`.
None of this is review-approved.
