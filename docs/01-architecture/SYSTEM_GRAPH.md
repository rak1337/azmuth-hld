# System Graph contract (0.3.0)

Status: **implemented, UNREVIEWED.** GRAPH-001 implemented this contract in `crates/domain` and
generated the browser types from it; GRAPH-003 expanded the component and relationship vocabulary and
raised the version to 0.2.0. GRAPH-004 adds the WAF and CDN request path and a declared columnar
warehouse engine at 0.3.0. The earlier combined review remains open; GRAPH-004 has its own scoped
review record. This document describes code, not an independent whole-product verdict.
Canonical source: Rust types in `crates/domain`. Generated artifacts:
`packages/contracts/schema/system-graph-0.3.0.schema.json` and `packages/contracts/src/system-graph.ts`.
The vocabulary decision and its compatibility policy are ADR-0013.

## Version policy

`schema_version` is `major.minor.patch`; the current contract is `0.3.0`. A document whose **major**
is not `0` fails with `UNKNOWN_MAJOR_VERSION`, so a `0.1.0` document is still accepted: all seven
0.1.0 kinds, all six 0.1.0 relationships and every field keep their meaning, and the 0.1.0
sub-matrix is unchanged. Unknown keys anywhere in the document fail deserialization
(`deny_unknown_fields`), so unknown semantic fields are never silently dropped. The contract publishes
**no** digest and no canonical hash: `revision` is a caller-supplied opaque marker, and comparisons
must not assume key order.

`CONTRACT_VERSION` equals `SCHEMA_VERSION`. The two Rust tests that report the contract a build was
compiled against assert against that constant rather than a literal, so a version bump cannot leave
them stale.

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

Kinds, grouped (34):

- Edge and routing: `dns`, `cdn`, `waf`, `network_load_balancer` (L4), `application_load_balancer`
  (L7), `api_gateway`, `reverse_proxy`.
- Compute: `service`, `worker`, `serverless_function`, `container_platform`, `virtual_machine`.
- Data: `database`, `cache`, `search_index`, `object_storage`, `data_warehouse`, `time_series_store`,
  `vector_store`.
- Messaging: `queue`, `event_stream`, `pub_sub_topic`.
- Machine learning: `model_inference`, `embedding_service`, `training_job`.
- Clients and identity: `web_client`, `mobile_client`, `external_system`, `identity_provider`.
- Containment: `region`, `availability_zone`, `virtual_network`.
- Retained 0.1.0 names: `load_balancer` (the generic distributor; prefer the L4/L7 kinds) and
  `external` (the 0.1.0 name for `external_system`). Both stay valid; removing them is reserved for
  1.0.0.

`parent_id` expresses containment. Region, availability zone, virtual network, cluster
(`container_platform`) and any other node can be a parent or a child, so a region containing an
availability zone containing a virtual network containing a cluster containing services validates.
The rules are unchanged: a missing parent fails with `MISSING_PARENT`, a containment cycle with
`CONTAINMENT_CYCLE`, and nesting deeper than 8 with `NESTING_TOO_DEEP`.

Configuration is one flat struct with a permitted key set per kind; a key present for the wrong kind
is rejected with `CONFIG_KIND_MISMATCH` rather than ignored or clamped. The mismatch is detected
rather than made unrepresentable, because a tagged union interacts badly with strict unknown-field
rejection (ADR-0007 scope note, ADR-0013 decision). Units live in the field names
(`ttl_seconds`, `memory_mb`, `retention_days`, `tokens_per_second_limit`) and every bound is an
explicit constant mirrored into the schema. No field has a non-empty default; a value is a
declaration the document makes, never a measured or benchmarked property.

The permitted keys are `replicas` and `concurrency` (0.1.0 counts); `engine`, `eviction`, `ordering`,
`algorithm` (0.1.0 family choices); and the 0.2.0 keys `role`, `shards`, `partitions`, `record_type`,
`ttl_seconds`, `waf_mode`, `orchestrator`, `node_count`, `os_family`, `runtime`, `memory_mb`,
`search_engine`, `storage_class`, `vector_metric`, `dimensions`, `accelerator`, `max_batch_size`,
`tokens_per_second_limit`, `epochs`, `retention_days`, `identity_protocol`, `tls_termination` and
`sticky_sessions`. `NodeConfiguration::permitted_keys` in `crates/domain/src/config.rs` is the single
source for which kind permits which key, and the schema's per-kind rules are generated from it.

## Edge

`id`, `source`, `target`, `relationship` and optional `behavior`. A label is not behaviour.

Relationships, 15: `calls`, `reads_from`, `writes_to`, `publishes_to`, `consumes_from`, `routes_to`,
`resolves_to`, `replicates_to`, `shards_to`, `streams_to`, `indexes`, `authenticates_with`,
`observes`, `serves_from`, `embeds_into`.

The matrix is **derived** in one Rust function, `is_allowed`, from declared per-kind capabilities
(whether a kind issues or serves requests, reads or writes state, is a message channel, routes
traffic, is a name resolver, is replicable or shardable, indexes, authenticates, observes, serves
from an origin, or stores embeddings). There is no hand-listed pair table. The committed
`relationship-matrix.json` holds all 1077 permitted triples, generated by calling `is_allowed` over
every combination, so the browser reads the rule rather than re-implementing it; any other triple
yields `INVALID_RELATIONSHIP_MATRIX`.

The 0.1.0 permitted triples are a strict subset: for the seven 0.1.0 kinds and six 0.1.0
relationships the permitted set is exactly what 0.1.0 permitted, asserted exhaustively (7 × 6 × 7).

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
≤ 2 MiB (enforced where parsing happens). These are independent upper bounds: staying under the node
and edge counts does not guarantee that the serialized document fits under 2 MiB. **Dependency cycles
are legitimate** and are not rejected —
only `parent_id` cycles are. Validation returns every failure in deterministic order and never partially
accepts a document: `validate` yields a `ValidGraph` or a list of errors, so an invalid document cannot
partly replace the current graph.

## Error shape

`code`, `path` (for example `/nodes/3/parent_id`), `message` and optional `offending_id`. The code set is
closed — adding one is a contract change because browsers may switch on it. Messages name the rule and
the location and never contain source content, imported text or secrets.

## Deliberately excluded

Simulation mapping for the 0.2.0 kinds (SIM-003); simulation semantics, events and metrics (SIM-001);
view state, positions, selection and viewport (UI-001, outside semantic identity per ADR-0003);
per-component interiors and presentation of the new vocabulary (UI-004); persistence and migrations;
cost, capacity, runtime, deployment and telemetry metadata; graph digests; the Engineering Knowledge
Graph; repository ingestion; 3D.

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
unavailable validator applies nothing, states which rules were not verified, and requires an explicit,
clearly labelled override. See ADR-0008 for the surface, its bounds and its non-goals — notably that the
route is unauthenticated and must not be exposed publicly before authentication and rate limiting are
reviewed.

The [GRAPH-002 measurement](../10-project/handoffs/GRAPH-002-measurement.md) found that one document at
both collection maxima (5 000 nodes, 20 000 edges) serialized to 2 127 965 bytes, above the 2 MiB body
limit; the API would refuse it with 413 before validation. The [current local-stack review](../10-project/reviews/2026-09-28-current-stack-rereview.md)
accepts these as independent limits and leaves clearer limit presentation as a P3 follow-up. This does
not imply that every document below the collection maxima fits within the byte limit.

## Verification

`cargo test -p azmuth-hld-domain` covers the fixture set, the Rust → JSON → Rust round-trip and the
presence of the derived schema constraints; `pnpm --filter @azmuth-hld/contracts test` validates the same
fixtures against the generated artifacts and proves the drift gate fails on a tampered declaration;
`pnpm contracts:check` fails when the committed TypeScript no longer matches the committed schema, and it
runs in CI. Regenerate with `cargo run -p azmuth-hld-domain --example export_schema` and `pnpm contracts:gen`.
None of this is review-approved.
