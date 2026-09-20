# System Graph v0 — draft for M0.2 review

Status: design proposal, no schema/code implemented. Do not mistake this draft for an approved wire contract. Rust is the planned semantic source; generator selection is unresolved.

Graph envelope: schema_version, graph_id, revision, nodes, edges and provenance. IDs are opaque stable strings scoped to a graph; renaming labels must not change identity. Node and edge IDs must be unique within their respective collections. A separate ViewState document stores positions, viewport, expanded containers and selection keyed by graph revision/node IDs.

Node: id, kind, label, optional parent_id, optional technology reference (catalog ID + version), typed configuration and source references. Initial kinds proposed: service, worker, database, cache, queue, load_balancer and external. Hierarchical container kinds require explicit review before schema freeze. Technology catalog metadata is referenced rather than copied into every graph.

Edge: id, source, target, relationship and typed behavior. Relationships initially calls, reads_from, writes_to, publishes_to, consumes_from and routes_to. Define an allowed source-kind/relationship/target-kind matrix before implementation. A label is not behavior. Timeout, retries, backoff, concurrency and payload size require explicit units and bounds.

Validation: no dangling references, duplicate IDs, missing parents or containment cycles; configuration must match kind. Dependency cycles are potentially legitimate and must not be rejected as containment cycles. Reject nonfinite/negative durations and capacities. Bound import bytes, node/edge counts and nesting. Unknown major versions fail with actionable errors; never silently drop unknown semantic fields. Extension and minor-version policy requires M0.2 decision.

Error shape proposal: code, document path, human message and offending identifier where safe. No source content or secrets in errors/logs. Import is transactional: invalid documents do not partly replace the current graph.

Cross-language numbers: encode values exceeding JavaScript's safe integer range as decimal strings, or constrain their bounds explicitly. Units live in field names or a typed unit schema. Decide canonical ordering/hash behavior before using graph digests for comparisons. Do not use UI labels as keys.

Acceptance fixtures: minimal service→database graph, hierarchy, invalid dangling edge, duplicate ID, containment cycle, legitimate dependency cycle, invalid unit/range, unknown version and a Rust→JSON→browser→JSON→Rust semantic round-trip. Migration fixtures are required when a second version exists; do not invent a migration from a nonexistent version.

Open decisions: ID generation, final enum/matrix, field defaults, optional versus null, provenance schema, generator and format version strategy. Resolve via the pre-code review before publishing executable contracts.
