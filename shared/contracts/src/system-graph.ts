/**
 * GENERATED FILE - DO NOT EDIT BY HAND.
 *
 * Source of truth: backend/domain (Rust). Regenerate with:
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
  kind:
    | "service"
    | "worker"
    | "database"
    | "cache"
    | "queue"
    | "load_balancer"
    | "external"
    | "dns"
    | "cdn"
    | "waf"
    | "network_load_balancer"
    | "application_load_balancer"
    | "api_gateway"
    | "reverse_proxy"
    | "serverless_function"
    | "container_platform"
    | "virtual_machine"
    | "search_index"
    | "object_storage"
    | "data_warehouse"
    | "time_series_store"
    | "vector_store"
    | "event_stream"
    | "pub_sub_topic"
    | "model_inference"
    | "embedding_service"
    | "training_job"
    | "web_client"
    | "mobile_client"
    | "external_system"
    | "identity_provider"
    | "region"
    | "availability_zone"
    | "virtual_network";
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
 * Compute accelerator a model workload is declared to run on.
 *
 * This interface was referenced by `Graph`'s JSON-Schema
 * via the `definition` "Accelerator".
 */
export type Accelerator = "cpu" | "gpu" | "tpu" | "npu";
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
export type DatabaseEngine = "postgres" | "mysql" | "sqlite" | "clickhouse" | "other";
/**
 * Cache eviction policy.
 *
 * This interface was referenced by `Graph`'s JSON-Schema
 * via the `definition` "EvictionPolicy".
 */
export type EvictionPolicy = "lru" | "lfu" | "ttl" | "none";
/**
 * Authentication protocol an identity provider speaks.
 *
 * This interface was referenced by `Graph`'s JSON-Schema
 * via the `definition` "IdentityProtocol".
 */
export type IdentityProtocol = "oidc" | "saml" | "oauth2" | "other";
/**
 * Container orchestrator family.
 *
 * This interface was referenced by `Graph`'s JSON-Schema
 * via the `definition` "Orchestrator".
 */
export type Orchestrator = "kubernetes" | "ecs" | "nomad" | "other";
/**
 * Queue ordering guarantee.
 *
 * This interface was referenced by `Graph`'s JSON-Schema
 * via the `definition` "QueueOrdering".
 */
export type QueueOrdering = "fifo" | "priority";
/**
 * Operating-system family of a virtual machine.
 *
 * This interface was referenced by `Graph`'s JSON-Schema
 * via the `definition` "OsFamily".
 */
export type OsFamily = "linux" | "windows" | "other";
/**
 * DNS record type a name resolves to.
 *
 * This interface was referenced by `Graph`'s JSON-Schema
 * via the `definition` "DnsRecordType".
 */
export type DnsRecordType = "a" | "aaaa" | "cname" | "mx" | "txt";
/**
 * Role a database node plays in a replicated topology.
 *
 * This interface was referenced by `Graph`'s JSON-Schema
 * via the `definition` "DatabaseRole".
 */
export type DatabaseRole = "primary" | "replica";
/**
 * Runtime family for a serverless function.
 *
 * This interface was referenced by `Graph`'s JSON-Schema
 * via the `definition` "Runtime".
 */
export type Runtime = "node" | "python" | "go" | "java" | "dotnet" | "other";
/**
 * Search engine family for a search index.
 *
 * This interface was referenced by `Graph`'s JSON-Schema
 * via the `definition` "SearchEngine".
 */
export type SearchEngine = "elasticsearch" | "opensearch" | "solr" | "other";
/**
 * Object-storage access class.
 *
 * This interface was referenced by `Graph`'s JSON-Schema
 * via the `definition` "StorageClass".
 */
export type StorageClass = "standard" | "infrequent_access" | "archive";
/**
 * Distance metric a vector store is declared to use.
 *
 * This interface was referenced by `Graph`'s JSON-Schema
 * via the `definition` "VectorMetric".
 */
export type VectorMetric = "cosine" | "euclidean" | "dot_product";
/**
 * Whether a web application firewall blocks or only reports.
 *
 * This interface was referenced by `Graph`'s JSON-Schema
 * via the `definition` "WafMode".
 */
export type WafMode = "block" | "detect";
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
 * Grouped by role. The first seven variants are the 0.1.0 vocabulary, retained unchanged so a 0.1.0
 * document keeps parsing; `load_balancer` is the v0 generic distributor and `external` is the v0 name
 * for a system outside the boundary (see `external_system`). Both are documented as legacy in
 * ADR-0013 and are scheduled for removal only at 1.0.0.
 *
 * This interface was referenced by `Graph`'s JSON-Schema
 * via the `definition` "NodeKind".
 */
export type NodeKind =
  | "service"
  | "worker"
  | "database"
  | "cache"
  | "queue"
  | "load_balancer"
  | "external"
  | "dns"
  | "cdn"
  | "waf"
  | "network_load_balancer"
  | "application_load_balancer"
  | "api_gateway"
  | "reverse_proxy"
  | "serverless_function"
  | "container_platform"
  | "virtual_machine"
  | "search_index"
  | "object_storage"
  | "data_warehouse"
  | "time_series_store"
  | "vector_store"
  | "event_stream"
  | "pub_sub_topic"
  | "model_inference"
  | "embedding_service"
  | "training_job"
  | "web_client"
  | "mobile_client"
  | "external_system"
  | "identity_provider"
  | "region"
  | "availability_zone"
  | "virtual_network";
/**
 * Kind of relationship an edge expresses.
 *
 * A label is not behaviour: behaviour lives in [`crate::EdgeBehavior`]. The first six variants are the
 * 0.1.0 vocabulary, retained unchanged.
 *
 * This interface was referenced by `Graph`'s JSON-Schema
 * via the `definition` "Relationship".
 */
export type Relationship =
  | "calls"
  | "reads_from"
  | "writes_to"
  | "publishes_to"
  | "consumes_from"
  | "routes_to"
  | "resolves_to"
  | "replicates_to"
  | "shards_to"
  | "streams_to"
  | "indexes"
  | "authenticates_with"
  | "observes"
  | "serves_from"
  | "embeds_into";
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
  relationship:
    | "calls"
    | "reads_from"
    | "writes_to"
    | "publishes_to"
    | "consumes_from"
    | "routes_to"
    | "resolves_to"
    | "replicates_to"
    | "shards_to"
    | "streams_to"
    | "indexes"
    | "authenticates_with"
    | "observes"
    | "serves_from"
    | "embeds_into";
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
   * Compute accelerator for an ML workload.
   */
  accelerator?: Accelerator | null;
  /**
   * Distribution algorithm for the load-balancer kinds.
   */
  algorithm?: LoadBalancerAlgorithm | null;
  /**
   * Worker or executor concurrency for `worker`.
   */
  concurrency?: number | null;
  /**
   * Declared embedding dimension count for `vector_store` and `embedding_service`.
   */
  dimensions?: number | null;
  /**
   * Declared engine for `database` and `data_warehouse`.
   */
  engine?: DatabaseEngine | null;
  /**
   * Declared training epoch count for `training_job`.
   */
  epochs?: number | null;
  /**
   * Eviction policy for `cache`.
   */
  eviction?: EvictionPolicy | null;
  /**
   * Authentication protocol for `identity_provider`.
   */
  identity_protocol?: IdentityProtocol | null;
  /**
   * Declared maximum inference batch size for `model_inference`.
   */
  max_batch_size?: number | null;
  /**
   * Declared memory in whole mebibytes for `serverless_function`.
   */
  memory_mb?: number | null;
  /**
   * Declared node count for `container_platform`.
   */
  node_count?: number | null;
  /**
   * Orchestrator family for `container_platform`.
   */
  orchestrator?: Orchestrator | null;
  /**
   * Ordering guarantee for `queue`.
   */
  ordering?: QueueOrdering | null;
  /**
   * Operating-system family for `virtual_machine`.
   */
  os_family?: OsFamily | null;
  /**
   * Declared partition count for a channel.
   */
  partitions?: number | null;
  /**
   * Record type for `dns`.
   */
  record_type?: DnsRecordType | null;
  /**
   * Desired replica count for `service`, and for stores that support read replicas.
   */
  replicas?: number | null;
  /**
   * Declared retention in whole days for `time_series_store`.
   */
  retention_days?: number | null;
  /**
   * Primary or replica role for `database`.
   */
  role?: DatabaseRole | null;
  /**
   * Runtime family for `serverless_function`.
   */
  runtime?: Runtime | null;
  /**
   * Search engine family for `search_index`.
   */
  search_engine?: SearchEngine | null;
  /**
   * Declared shard count for a shardable store.
   */
  shards?: number | null;
  /**
   * Whether a distributor is declared to pin a client to a target.
   */
  sticky_sessions?: boolean | null;
  /**
   * Access class for `object_storage`.
   */
  storage_class?: StorageClass | null;
  /**
   * Whether an edge component is declared to terminate TLS.
   */
  tls_termination?: boolean | null;
  /**
   * Declared tokens-per-second ceiling for `model_inference`. A declaration, not a measurement.
   */
  tokens_per_second_limit?: number | null;
  /**
   * Declared time-to-live in whole seconds for `dns` and `cdn`.
   */
  ttl_seconds?: number | null;
  /**
   * Distance metric for `vector_store`.
   */
  vector_metric?: VectorMetric | null;
  /**
   * Whether `waf` blocks or only reports.
   */
  waf_mode?: WafMode | null;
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
 * The contract keeps one struct with a permitted-key set per kind rather than a tagged union: it keeps
 * the wire form flat and lets `deny_unknown_fields` reject genuinely unknown keys. A field whose key is
 * not permitted for the node's kind is rejected with [`ErrorCode::ConfigKindMismatch`], so the
 * mismatch is detected rather than silently ignored. Making it unrepresentable would require a
 * tagged union whose serde/schema interaction is more fragile than this check; the alternatives are
 * recorded in ADR-0007 and ADR-0013.
 *
 * Every optional field is omitted when unset. The contract declares **no non-empty defaults**: a
 * default here would be a claim the document did not make.
 *
 * This interface was referenced by `Graph`'s JSON-Schema
 * via the `definition` "NodeConfiguration".
 */
export interface NodeConfiguration1 {
  /**
   * Compute accelerator for an ML workload.
   */
  accelerator?: Accelerator | null;
  /**
   * Distribution algorithm for the load-balancer kinds.
   */
  algorithm?: LoadBalancerAlgorithm | null;
  /**
   * Worker or executor concurrency for `worker`.
   */
  concurrency?: number | null;
  /**
   * Declared embedding dimension count for `vector_store` and `embedding_service`.
   */
  dimensions?: number | null;
  /**
   * Declared engine for `database` and `data_warehouse`.
   */
  engine?: DatabaseEngine | null;
  /**
   * Declared training epoch count for `training_job`.
   */
  epochs?: number | null;
  /**
   * Eviction policy for `cache`.
   */
  eviction?: EvictionPolicy | null;
  /**
   * Authentication protocol for `identity_provider`.
   */
  identity_protocol?: IdentityProtocol | null;
  /**
   * Declared maximum inference batch size for `model_inference`.
   */
  max_batch_size?: number | null;
  /**
   * Declared memory in whole mebibytes for `serverless_function`.
   */
  memory_mb?: number | null;
  /**
   * Declared node count for `container_platform`.
   */
  node_count?: number | null;
  /**
   * Orchestrator family for `container_platform`.
   */
  orchestrator?: Orchestrator | null;
  /**
   * Ordering guarantee for `queue`.
   */
  ordering?: QueueOrdering | null;
  /**
   * Operating-system family for `virtual_machine`.
   */
  os_family?: OsFamily | null;
  /**
   * Declared partition count for a channel.
   */
  partitions?: number | null;
  /**
   * Record type for `dns`.
   */
  record_type?: DnsRecordType | null;
  /**
   * Desired replica count for `service`, and for stores that support read replicas.
   */
  replicas?: number | null;
  /**
   * Declared retention in whole days for `time_series_store`.
   */
  retention_days?: number | null;
  /**
   * Primary or replica role for `database`.
   */
  role?: DatabaseRole | null;
  /**
   * Runtime family for `serverless_function`.
   */
  runtime?: Runtime | null;
  /**
   * Search engine family for `search_index`.
   */
  search_engine?: SearchEngine | null;
  /**
   * Declared shard count for a shardable store.
   */
  shards?: number | null;
  /**
   * Whether a distributor is declared to pin a client to a target.
   */
  sticky_sessions?: boolean | null;
  /**
   * Access class for `object_storage`.
   */
  storage_class?: StorageClass | null;
  /**
   * Whether an edge component is declared to terminate TLS.
   */
  tls_termination?: boolean | null;
  /**
   * Declared tokens-per-second ceiling for `model_inference`. A declaration, not a measurement.
   */
  tokens_per_second_limit?: number | null;
  /**
   * Declared time-to-live in whole seconds for `dns` and `cdn`.
   */
  ttl_seconds?: number | null;
  /**
   * Distance metric for `vector_store`.
   */
  vector_metric?: VectorMetric | null;
  /**
   * Whether `waf` blocks or only reports.
   */
  waf_mode?: WafMode | null;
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

/** Every `NodeKind` the contract declares, in schema order. Generated, never hand-written. */
export const NODE_KINDS = [
  "service",
  "worker",
  "database",
  "cache",
  "queue",
  "load_balancer",
  "external",
  "dns",
  "cdn",
  "waf",
  "network_load_balancer",
  "application_load_balancer",
  "api_gateway",
  "reverse_proxy",
  "serverless_function",
  "container_platform",
  "virtual_machine",
  "search_index",
  "object_storage",
  "data_warehouse",
  "time_series_store",
  "vector_store",
  "event_stream",
  "pub_sub_topic",
  "model_inference",
  "embedding_service",
  "training_job",
  "web_client",
  "mobile_client",
  "external_system",
  "identity_provider",
  "region",
  "availability_zone",
  "virtual_network",
] as const satisfies readonly NodeKind[];

/** Every `Relationship` the contract declares, in schema order. Generated, never hand-written. */
export const RELATIONSHIPS = [
  "calls",
  "reads_from",
  "writes_to",
  "publishes_to",
  "consumes_from",
  "routes_to",
  "resolves_to",
  "replicates_to",
  "shards_to",
  "streams_to",
  "indexes",
  "authenticates_with",
  "observes",
  "serves_from",
  "embeds_into",
] as const satisfies readonly Relationship[];
