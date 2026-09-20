/**
 * GENERATED FILE - DO NOT EDIT BY HAND.
 *
 * Source of truth: crates/domain (Rust). Regenerate with:
 *   cargo run -p azmuth-hld-domain --example export_schema
 *   pnpm --filter @azmuth-hld/contracts gen
 */

/**
 * Unsigned 64-bit value encoded as a decimal string so it stays exact in JavaScript.
 *
 * This interface was referenced by `Graph`'s JSON-Schema
 * via the `definition` "JsSafeU64".
 */
export type JsSafeU64 = string;
/**
 * A node in the System Graph.
 *
 * This interface was referenced by `Graph`'s JSON-Schema
 * via the `definition` "Node".
 */
export type Node = {
  configuration: NodeConfiguration;
  /**
   * Opaque node identifier, unique among nodes.
   */
  id: string;
  /**
   * Node kind.
   */
  kind: "service" | "worker" | "database" | "cache" | "queue" | "load_balancer" | "external";
  /**
   * Display label. Never used as a key.
   */
  label: string;
  /**
   * Optional containing node. Generic containment only in v0.
   */
  parent_id?: NodeId | null;
  /**
   * Sources backing this node.
   */
  source_refs?: SourceRef[];
  /**
   * Optional technology catalog reference.
   */
  technology?: TechnologyRef | null;
};
/**
 * Load-balancer distribution algorithm.
 *
 * This interface was referenced by `Graph`'s JSON-Schema
 * via the `definition` "LoadBalancerAlgorithm".
 */
export type LoadBalancerAlgorithm = "round_robin" | "least_connections" | "random";
/**
 * Database engine family. A hint for review, not a benchmark claim.
 *
 * This interface was referenced by `Graph`'s JSON-Schema
 * via the `definition` "DatabaseEngine".
 */
export type DatabaseEngine = "postgres" | "mysql" | "sqlite" | "other";
/**
 * Cache eviction policy.
 *
 * This interface was referenced by `Graph`'s JSON-Schema
 * via the `definition` "EvictionPolicy".
 */
export type EvictionPolicy = "lru" | "lfu" | "ttl" | "none";
/**
 * Queue ordering guarantee.
 *
 * This interface was referenced by `Graph`'s JSON-Schema
 * via the `definition` "QueueOrdering".
 */
export type QueueOrdering = "fifo" | "priority";
/**
 * Opaque, caller-supplied identifier for a node.
 *
 * This interface was referenced by `Graph`'s JSON-Schema
 * via the `definition` "NodeId".
 */
export type NodeId = string;
/**
 * Opaque, caller-supplied identifier for a edge.
 *
 * This interface was referenced by `Graph`'s JSON-Schema
 * via the `definition` "EdgeId".
 */
export type EdgeId = string;
/**
 * Opaque, caller-supplied identifier for a graph.
 *
 * This interface was referenced by `Graph`'s JSON-Schema
 * via the `definition` "GraphId".
 */
export type GraphId = string;
/**
 * Kind of a System Graph node.
 *
 * This interface was referenced by `Graph`'s JSON-Schema
 * via the `definition` "NodeKind".
 */
export type NodeKind = "service" | "worker" | "database" | "cache" | "queue" | "load_balancer" | "external";
/**
 * Kind of relationship an edge expresses.
 *
 * A label is not behaviour: behaviour lives in [`crate::EdgeBehavior`].
 *
 * This interface was referenced by `Graph`'s JSON-Schema
 * via the `definition` "Relationship".
 */
export type Relationship = "calls" | "reads_from" | "writes_to" | "publishes_to" | "consumes_from" | "routes_to";
/**
 * How a source record was obtained.
 *
 * This interface was referenced by `Graph`'s JSON-Schema
 * via the `definition` "SourceKind".
 */
export type SourceKind = "human" | "document" | "import" | "simulation" | "measured";

/**
 * Versioned System Graph document.
 */
export interface Graph {
  /**
   * Edges in this graph.
   *
   * @maxItems 20000
   */
  edges: Edge[];
  /**
   * Opaque graph identifier.
   */
  graph_id: string;
  /**
   * Nodes in this graph.
   *
   * @maxItems 5000
   */
  nodes: Node[];
  provenance: Provenance;
  /**
   * Caller-supplied change marker. v0 publishes no digest.
   */
  revision: string;
  /**
   * Contract version of this document, `major.minor.patch`.
   */
  schema_version: string;
}
/**
 * An edge in the System Graph.
 *
 * This interface was referenced by `Graph`'s JSON-Schema
 * via the `definition` "Edge".
 */
export interface Edge {
  behavior?: EdgeBehavior;
  /**
   * Opaque edge identifier, unique among edges.
   */
  id: string;
  /**
   * Expressed relationship.
   */
  relationship: "calls" | "reads_from" | "writes_to" | "publishes_to" | "consumes_from" | "routes_to";
  /**
   * Source node identifier.
   */
  source: string;
  /**
   * Target node identifier.
   */
  target: string;
}
/**
 * Declared behaviour with explicit units.
 */
export interface EdgeBehavior {
  /**
   * Base backoff in whole milliseconds.
   */
  backoff_ms?: number | null;
  /**
   * Maximum in-flight requests.
   */
  concurrency?: number | null;
  /**
   * Payload size in bytes, as a decimal string.
   */
  payload_bytes?: JsSafeU64 | null;
  /**
   * Retry attempts after the first try.
   */
  retries?: number | null;
  /**
   * Request timeout in whole milliseconds.
   */
  timeout_ms?: number | null;
}
/**
 * Kind-specific configuration.
 */
export interface NodeConfiguration {
  /**
   * Distribution algorithm for `load_balancer`.
   */
  algorithm?: LoadBalancerAlgorithm | null;
  /**
   * Worker concurrency for `worker`.
   */
  concurrency?: number | null;
  /**
   * Engine family for `database`.
   */
  engine?: DatabaseEngine | null;
  /**
   * Eviction policy for `cache`.
   */
  eviction?: EvictionPolicy | null;
  /**
   * Ordering guarantee for `queue`.
   */
  ordering?: QueueOrdering | null;
  /**
   * Desired replica count for `service`.
   */
  replicas?: number | null;
}
/**
 * Pointer to one source record.
 *
 * This interface was referenced by `Graph`'s JSON-Schema
 * via the `definition` "SourceRef".
 */
export interface SourceRef {
  /**
   * Optional access date. Absent means unknown, not today.
   */
  accessed?: string | null;
  /**
   * How the source was obtained.
   */
  kind: "human" | "document" | "import" | "simulation" | "measured";
  /**
   * URL, path or identifier. Never contains secrets.
   */
  reference: string;
  /**
   * Optional human title.
   */
  title?: string | null;
}
/**
 * Reference to a technology catalog entry.
 *
 * Catalog metadata is referenced, never copied into the graph.
 *
 * This interface was referenced by `Graph`'s JSON-Schema
 * via the `definition` "TechnologyRef".
 */
export interface TechnologyRef {
  /**
   * Stable catalog identifier.
   */
  catalog_id: string;
  /**
   * Catalog entry version.
   */
  version: string;
}
/**
 * Provenance for the document as a whole.
 */
export interface Provenance {
  /**
   * Optional free-text note.
   */
  note?: string | null;
  /**
   * Optional recording date. Absent means unknown.
   */
  recorded_at?: string | null;
  /**
   * Source records backing this document.
   */
  sources?: SourceRef[];
}
/**
 * Declared edge behaviour. Units live in the field names; every bound is explicit.
 *
 * This interface was referenced by `Graph`'s JSON-Schema
 * via the `definition` "EdgeBehavior".
 */
export interface EdgeBehavior1 {
  /**
   * Base backoff in whole milliseconds.
   */
  backoff_ms?: number | null;
  /**
   * Maximum in-flight requests.
   */
  concurrency?: number | null;
  /**
   * Payload size in bytes, as a decimal string.
   */
  payload_bytes?: JsSafeU64 | null;
  /**
   * Retry attempts after the first try.
   */
  retries?: number | null;
  /**
   * Request timeout in whole milliseconds.
   */
  timeout_ms?: number | null;
}
/**
 * Kind-specific node configuration.
 *
 * v0 keeps one struct with a permitted-key set per kind rather than a tagged union: it keeps the
 * wire form flat and lets `deny_unknown_fields` reject genuinely unknown keys. A field whose key is
 * not permitted for the node's kind is rejected with [`ErrorCode::ConfigKindMismatch`], so the
 * mismatch is detected rather than silently ignored. Making it unrepresentable would require a
 * tagged union whose serde/schema interaction is more fragile than this check.
 *
 * This interface was referenced by `Graph`'s JSON-Schema
 * via the `definition` "NodeConfiguration".
 */
export interface NodeConfiguration1 {
  /**
   * Distribution algorithm for `load_balancer`.
   */
  algorithm?: LoadBalancerAlgorithm | null;
  /**
   * Worker concurrency for `worker`.
   */
  concurrency?: number | null;
  /**
   * Engine family for `database`.
   */
  engine?: DatabaseEngine | null;
  /**
   * Eviction policy for `cache`.
   */
  eviction?: EvictionPolicy | null;
  /**
   * Ordering guarantee for `queue`.
   */
  ordering?: QueueOrdering | null;
  /**
   * Desired replica count for `service`.
   */
  replicas?: number | null;
}
/**
 * Provenance attached to a graph or a node.
 *
 * This interface was referenced by `Graph`'s JSON-Schema
 * via the `definition` "Provenance".
 */
export interface Provenance1 {
  /**
   * Optional free-text note.
   */
  note?: string | null;
  /**
   * Optional recording date. Absent means unknown.
   */
  recorded_at?: string | null;
  /**
   * Source records backing this document.
   */
  sources?: SourceRef[];
}
