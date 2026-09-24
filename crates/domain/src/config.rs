//! Node configuration and edge behaviour, with declared units and bounds.
//!
//! Every field is a **declaration** about the intended component, never a measurement: no default is
//! supplied and no value here is presented as measured performance. Units live in the field names
//! (`ttl_seconds`, `memory_mb`, `tokens_per_second_limit`) so a reader never guesses a scale.

use schemars::JsonSchema;
use serde::{Deserialize, Serialize};

use crate::error::{ErrorCode, GraphError};
use crate::kinds::NodeKind;
use crate::numbers::JsSafeU64;

/// Maximum `replicas` value.
pub const MAX_REPLICAS: u32 = 10_000;
/// Maximum `concurrency` value.
pub const MAX_CONCURRENCY: u32 = 1_000_000;
/// Maximum `timeout_ms` value (one hour).
pub const MAX_TIMEOUT_MS: u32 = 3_600_000;
/// Maximum `retries` value.
pub const MAX_RETRIES: u16 = 100;
/// Maximum `backoff_ms` value (one minute).
pub const MAX_BACKOFF_MS: u32 = 60_000;
/// Maximum `shards` value.
pub const MAX_SHARDS: u16 = 1_024;
/// Maximum `partitions` value.
pub const MAX_PARTITIONS: u16 = 1_024;
/// Maximum `ttl_seconds` value (seven days).
pub const MAX_TTL_SECONDS: u32 = 604_800;
/// Minimum `memory_mb` value.
pub const MIN_MEMORY_MB: u32 = 128;
/// Maximum `memory_mb` value (1 TiB).
pub const MAX_MEMORY_MB: u32 = 1_048_576;
/// Maximum `node_count` value.
pub const MAX_NODE_COUNT: u32 = 10_000;
/// Maximum `dimensions` value.
pub const MAX_DIMENSIONS: u32 = 65_536;
/// Maximum `max_batch_size` value.
pub const MAX_BATCH_SIZE: u32 = 4_096;
/// Maximum `tokens_per_second_limit` value.
///
/// This is a **declared ceiling** on a configured model, not a measured throughput and not a benchmark
/// result. Nothing in this contract observes real token generation.
pub const MAX_TOKENS_PER_SECOND_LIMIT: u32 = 10_000_000;
/// Maximum `retention_days` value.
pub const MAX_RETENTION_DAYS: u32 = 36_500;
/// Maximum `epochs` value.
pub const MAX_EPOCHS: u32 = 100_000;

/// Database engine family. A hint for review, not a benchmark claim.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "snake_case")]
pub enum DatabaseEngine {
    /// PostgreSQL.
    Postgres,
    /// MySQL or a compatible engine.
    Mysql,
    /// SQLite.
    Sqlite,
    /// ClickHouse, a column-oriented analytical database.
    Clickhouse,
    /// Any engine not listed above.
    Other,
}

/// Role a database node plays in a replicated topology.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "snake_case")]
pub enum DatabaseRole {
    /// Accepts writes.
    Primary,
    /// Read-only copy of a primary.
    Replica,
}

/// Cache eviction policy.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "snake_case")]
pub enum EvictionPolicy {
    /// Least recently used.
    Lru,
    /// Least frequently used.
    Lfu,
    /// Time to live.
    Ttl,
    /// No eviction.
    None,
}

/// Queue ordering guarantee.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "snake_case")]
pub enum QueueOrdering {
    /// First in, first out.
    Fifo,
    /// Priority ordered.
    Priority,
}

/// Load-balancer distribution algorithm.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "snake_case")]
pub enum LoadBalancerAlgorithm {
    /// Rotate through targets.
    RoundRobin,
    /// Prefer the target with fewest connections.
    LeastConnections,
    /// Choose a random target.
    Random,
}

/// Compute accelerator a model workload is declared to run on.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "snake_case")]
pub enum Accelerator {
    /// General-purpose CPU.
    Cpu,
    /// Graphics processor.
    Gpu,
    /// Tensor processor.
    Tpu,
    /// Neural processor.
    Npu,
}

/// Runtime family for a serverless function.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "snake_case")]
pub enum Runtime {
    /// Node.js.
    Node,
    /// Python.
    Python,
    /// Go.
    Go,
    /// JVM.
    Java,
    /// .NET.
    Dotnet,
    /// Any runtime not listed above.
    Other,
}

/// Search engine family for a search index.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "snake_case")]
pub enum SearchEngine {
    /// Elasticsearch.
    Elasticsearch,
    /// OpenSearch.
    Opensearch,
    /// Apache Solr.
    Solr,
    /// Any engine not listed above.
    Other,
}

/// DNS record type a name resolves to.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "snake_case")]
pub enum DnsRecordType {
    /// IPv4 address.
    A,
    /// IPv6 address.
    Aaaa,
    /// Canonical name.
    Cname,
    /// Mail exchange.
    Mx,
    /// Text record.
    Txt,
}

/// Whether a web application firewall blocks or only reports.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "snake_case")]
pub enum WafMode {
    /// Reject matching requests.
    Block,
    /// Report matching requests without rejecting them.
    Detect,
}

/// Container orchestrator family.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "snake_case")]
pub enum Orchestrator {
    /// Kubernetes.
    Kubernetes,
    /// Amazon ECS.
    Ecs,
    /// HashiCorp Nomad.
    Nomad,
    /// Any orchestrator not listed above.
    Other,
}

/// Operating-system family of a virtual machine.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "snake_case")]
pub enum OsFamily {
    /// Linux.
    Linux,
    /// Windows.
    Windows,
    /// Any family not listed above.
    Other,
}

/// Object-storage access class.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "snake_case")]
pub enum StorageClass {
    /// Frequently accessed.
    Standard,
    /// Infrequently accessed.
    InfrequentAccess,
    /// Archival.
    Archive,
}

/// Distance metric a vector store is declared to use.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "snake_case")]
pub enum VectorMetric {
    /// Cosine similarity.
    Cosine,
    /// Euclidean distance.
    Euclidean,
    /// Dot-product similarity.
    DotProduct,
}

/// Authentication protocol an identity provider speaks.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "snake_case")]
pub enum IdentityProtocol {
    /// OpenID Connect.
    Oidc,
    /// SAML.
    Saml,
    /// OAuth 2.0.
    Oauth2,
    /// Any protocol not listed above.
    Other,
}

/// Every configuration key, in declaration order.
///
/// The schema generator iterates this list, so a key added here cannot be forgotten by
/// `inject_configuration_kind_rules`. [`NodeConfiguration::present`] is asserted to have the same keys
/// in the same order.
pub const CONFIGURATION_KEYS: [&str; 29] = [
    "replicas",
    "concurrency",
    "engine",
    "eviction",
    "ordering",
    "algorithm",
    "role",
    "shards",
    "partitions",
    "record_type",
    "ttl_seconds",
    "waf_mode",
    "orchestrator",
    "node_count",
    "os_family",
    "runtime",
    "memory_mb",
    "search_engine",
    "storage_class",
    "vector_metric",
    "dimensions",
    "accelerator",
    "max_batch_size",
    "tokens_per_second_limit",
    "epochs",
    "retention_days",
    "identity_protocol",
    "tls_termination",
    "sticky_sessions",
];

/// Kind-specific node configuration.
///
/// The contract keeps one struct with a permitted-key set per kind rather than a tagged union: it keeps
/// the wire form flat and lets `deny_unknown_fields` reject genuinely unknown keys. A field whose key is
/// not permitted for the node's kind is rejected with [`ErrorCode::ConfigKindMismatch`], so the
/// mismatch is detected rather than silently ignored. Making it unrepresentable would require a
/// tagged union whose serde/schema interaction is more fragile than this check; the alternatives are
/// recorded in ADR-0007 and ADR-0013.
///
/// Every optional field is omitted when unset. The contract declares **no non-empty defaults**: a
/// default here would be a claim the document did not make.
#[derive(Debug, Clone, PartialEq, Eq, Default, Serialize, Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct NodeConfiguration {
    // --- 0.1.0 keys, retained ---
    /// Desired replica count for `service`, and for stores that support read replicas.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub replicas: Option<u32>,
    /// Worker or executor concurrency for `worker`.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub concurrency: Option<u32>,
    /// Declared engine for `database` and `data_warehouse`.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub engine: Option<DatabaseEngine>,
    /// Eviction policy for `cache`.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub eviction: Option<EvictionPolicy>,
    /// Ordering guarantee for `queue`.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub ordering: Option<QueueOrdering>,
    /// Distribution algorithm for the load-balancer kinds.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub algorithm: Option<LoadBalancerAlgorithm>,

    // --- 0.2.0 keys ---
    /// Primary or replica role for `database`.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub role: Option<DatabaseRole>,
    /// Declared shard count for a shardable store.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub shards: Option<u16>,
    /// Declared partition count for a channel.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub partitions: Option<u16>,
    /// Record type for `dns`.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub record_type: Option<DnsRecordType>,
    /// Declared time-to-live in whole seconds for `dns` and `cdn`.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub ttl_seconds: Option<u32>,
    /// Whether `waf` blocks or only reports.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub waf_mode: Option<WafMode>,
    /// Orchestrator family for `container_platform`.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub orchestrator: Option<Orchestrator>,
    /// Declared node count for `container_platform`.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub node_count: Option<u32>,
    /// Operating-system family for `virtual_machine`.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub os_family: Option<OsFamily>,
    /// Runtime family for `serverless_function`.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub runtime: Option<Runtime>,
    /// Declared memory in whole mebibytes for `serverless_function`.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub memory_mb: Option<u32>,
    /// Search engine family for `search_index`.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub search_engine: Option<SearchEngine>,
    /// Access class for `object_storage`.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub storage_class: Option<StorageClass>,
    /// Distance metric for `vector_store`.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub vector_metric: Option<VectorMetric>,
    /// Declared embedding dimension count for `vector_store` and `embedding_service`.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub dimensions: Option<u32>,
    /// Compute accelerator for an ML workload.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub accelerator: Option<Accelerator>,
    /// Declared maximum inference batch size for `model_inference`.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub max_batch_size: Option<u32>,
    /// Declared tokens-per-second ceiling for `model_inference`. A declaration, not a measurement.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub tokens_per_second_limit: Option<u32>,
    /// Declared training epoch count for `training_job`.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub epochs: Option<u32>,
    /// Declared retention in whole days for `time_series_store`.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub retention_days: Option<u32>,
    /// Authentication protocol for `identity_provider`.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub identity_protocol: Option<IdentityProtocol>,
    /// Whether an edge component is declared to terminate TLS.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub tls_termination: Option<bool>,
    /// Whether a distributor is declared to pin a client to a target.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub sticky_sessions: Option<bool>,
}

impl NodeConfiguration {
    /// Configuration keys permitted for a node kind.
    ///
    /// A key that is not listed for the kind is rejected, not ignored. A kind with an empty set carries
    /// no configuration.
    pub fn permitted_keys(kind: NodeKind) -> &'static [&'static str] {
        match kind {
            NodeKind::Service => &["replicas"],
            NodeKind::Worker => &["concurrency"],
            NodeKind::Database => &["engine", "role", "shards"],
            NodeKind::Cache => &["eviction"],
            NodeKind::Queue => &["ordering", "partitions"],
            NodeKind::LoadBalancer => &["algorithm", "tls_termination", "sticky_sessions"],
            NodeKind::External => &[],
            NodeKind::Dns => &["record_type", "ttl_seconds"],
            NodeKind::Cdn => &["ttl_seconds", "tls_termination"],
            NodeKind::Waf => &["waf_mode"],
            NodeKind::NetworkLoadBalancer => &["algorithm", "tls_termination"],
            NodeKind::ApplicationLoadBalancer => {
                &["algorithm", "tls_termination", "sticky_sessions"]
            }
            NodeKind::ApiGateway => &["tls_termination", "sticky_sessions"],
            NodeKind::ReverseProxy => &["tls_termination", "sticky_sessions"],
            NodeKind::ServerlessFunction => &["runtime", "memory_mb"],
            NodeKind::ContainerPlatform => &["orchestrator", "node_count"],
            NodeKind::VirtualMachine => &["os_family"],
            NodeKind::SearchIndex => &["search_engine", "shards"],
            NodeKind::ObjectStorage => &["storage_class"],
            NodeKind::DataWarehouse => &["engine", "replicas"],
            NodeKind::TimeSeriesStore => &["retention_days", "replicas"],
            NodeKind::VectorStore => &["vector_metric", "dimensions", "shards"],
            NodeKind::EventStream => &["partitions"],
            NodeKind::PubSubTopic => &["partitions"],
            NodeKind::ModelInference => {
                &["accelerator", "max_batch_size", "tokens_per_second_limit"]
            }
            NodeKind::EmbeddingService => &["accelerator", "dimensions"],
            NodeKind::TrainingJob => &["accelerator", "epochs"],
            NodeKind::WebClient => &[],
            NodeKind::MobileClient => &[],
            NodeKind::ExternalSystem => &[],
            NodeKind::IdentityProvider => &["identity_protocol"],
            NodeKind::Region => &[],
            NodeKind::AvailabilityZone => &[],
            NodeKind::VirtualNetwork => &[],
        }
    }

    /// Reports whether every field is unset.
    pub fn is_empty(&self) -> bool {
        *self == Self::default()
    }

    /// The key/presence pairs for every declared field, in [`CONFIGURATION_KEYS`] order.
    fn present(&self) -> [(&'static str, bool); 29] {
        [
            ("replicas", self.replicas.is_some()),
            ("concurrency", self.concurrency.is_some()),
            ("engine", self.engine.is_some()),
            ("eviction", self.eviction.is_some()),
            ("ordering", self.ordering.is_some()),
            ("algorithm", self.algorithm.is_some()),
            ("role", self.role.is_some()),
            ("shards", self.shards.is_some()),
            ("partitions", self.partitions.is_some()),
            ("record_type", self.record_type.is_some()),
            ("ttl_seconds", self.ttl_seconds.is_some()),
            ("waf_mode", self.waf_mode.is_some()),
            ("orchestrator", self.orchestrator.is_some()),
            ("node_count", self.node_count.is_some()),
            ("os_family", self.os_family.is_some()),
            ("runtime", self.runtime.is_some()),
            ("memory_mb", self.memory_mb.is_some()),
            ("search_engine", self.search_engine.is_some()),
            ("storage_class", self.storage_class.is_some()),
            ("vector_metric", self.vector_metric.is_some()),
            ("dimensions", self.dimensions.is_some()),
            ("accelerator", self.accelerator.is_some()),
            ("max_batch_size", self.max_batch_size.is_some()),
            (
                "tokens_per_second_limit",
                self.tokens_per_second_limit.is_some(),
            ),
            ("epochs", self.epochs.is_some()),
            ("retention_days", self.retention_days.is_some()),
            ("identity_protocol", self.identity_protocol.is_some()),
            ("tls_termination", self.tls_termination.is_some()),
            ("sticky_sessions", self.sticky_sessions.is_some()),
        ]
    }

    /// Pushes an `INVALID_UNIT_OR_RANGE` error when a declared value falls outside its bounds.
    fn check_bound(
        path: &str,
        key: &str,
        value: Option<u64>,
        minimum: u64,
        maximum: u64,
        errors: &mut Vec<GraphError>,
    ) {
        if let Some(value) = value
            && !(minimum..=maximum).contains(&value)
        {
            errors.push(GraphError::new(
                ErrorCode::InvalidUnitOrRange,
                format!("{path}/configuration/{key}"),
                format!("{key} must be between {minimum} and {maximum}"),
            ));
        }
    }

    /// Reports fields set for the wrong kind, and out-of-range values.
    pub fn validate(&self, kind: NodeKind, path: &str, errors: &mut Vec<GraphError>) {
        let permitted = Self::permitted_keys(kind);
        for (key, is_present) in self.present() {
            if is_present && !permitted.contains(&key) {
                errors.push(GraphError::new(
                    ErrorCode::ConfigKindMismatch,
                    format!("{path}/configuration/{key}"),
                    format!(
                        "field `{key}` is not valid for node kind `{}`",
                        kind.as_str()
                    ),
                ));
            }
        }

        Self::check_bound(
            path,
            "replicas",
            self.replicas.map(u64::from),
            1,
            u64::from(MAX_REPLICAS),
            errors,
        );
        Self::check_bound(
            path,
            "concurrency",
            self.concurrency.map(u64::from),
            1,
            u64::from(MAX_CONCURRENCY),
            errors,
        );
        Self::check_bound(
            path,
            "shards",
            self.shards.map(u64::from),
            1,
            u64::from(MAX_SHARDS),
            errors,
        );
        Self::check_bound(
            path,
            "partitions",
            self.partitions.map(u64::from),
            1,
            u64::from(MAX_PARTITIONS),
            errors,
        );
        Self::check_bound(
            path,
            "ttl_seconds",
            self.ttl_seconds.map(u64::from),
            1,
            u64::from(MAX_TTL_SECONDS),
            errors,
        );
        Self::check_bound(
            path,
            "node_count",
            self.node_count.map(u64::from),
            1,
            u64::from(MAX_NODE_COUNT),
            errors,
        );
        Self::check_bound(
            path,
            "memory_mb",
            self.memory_mb.map(u64::from),
            u64::from(MIN_MEMORY_MB),
            u64::from(MAX_MEMORY_MB),
            errors,
        );
        Self::check_bound(
            path,
            "dimensions",
            self.dimensions.map(u64::from),
            1,
            u64::from(MAX_DIMENSIONS),
            errors,
        );
        Self::check_bound(
            path,
            "max_batch_size",
            self.max_batch_size.map(u64::from),
            1,
            u64::from(MAX_BATCH_SIZE),
            errors,
        );
        Self::check_bound(
            path,
            "tokens_per_second_limit",
            self.tokens_per_second_limit.map(u64::from),
            1,
            u64::from(MAX_TOKENS_PER_SECOND_LIMIT),
            errors,
        );
        Self::check_bound(
            path,
            "epochs",
            self.epochs.map(u64::from),
            1,
            u64::from(MAX_EPOCHS),
            errors,
        );
        Self::check_bound(
            path,
            "retention_days",
            self.retention_days.map(u64::from),
            1,
            u64::from(MAX_RETENTION_DAYS),
            errors,
        );
    }
}

/// Declared edge behaviour. Units live in the field names; every bound is explicit.
#[derive(Debug, Clone, PartialEq, Eq, Default, Serialize, Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct EdgeBehavior {
    /// Request timeout in whole milliseconds.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub timeout_ms: Option<u32>,
    /// Retry attempts after the first try.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub retries: Option<u16>,
    /// Base backoff in whole milliseconds.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub backoff_ms: Option<u32>,
    /// Maximum in-flight requests.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub concurrency: Option<u32>,
    /// Payload size in bytes, as a decimal string.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub payload_bytes: Option<JsSafeU64>,
}

impl EdgeBehavior {
    /// Reports whether every field is unset.
    pub fn is_empty(&self) -> bool {
        *self == Self::default()
    }

    /// Reports out-of-range values.
    pub fn validate(&self, path: &str, errors: &mut Vec<GraphError>) {
        if let Some(timeout_ms) = self.timeout_ms
            && !(1..=MAX_TIMEOUT_MS).contains(&timeout_ms)
        {
            errors.push(GraphError::new(
                ErrorCode::InvalidUnitOrRange,
                format!("{path}/behavior/timeout_ms"),
                format!("timeout_ms must be between 1 and {MAX_TIMEOUT_MS}"),
            ));
        }
        if let Some(retries) = self.retries
            && retries > MAX_RETRIES
        {
            errors.push(GraphError::new(
                ErrorCode::InvalidUnitOrRange,
                format!("{path}/behavior/retries"),
                format!("retries must not exceed {MAX_RETRIES}"),
            ));
        }
        if let Some(backoff_ms) = self.backoff_ms
            && backoff_ms > MAX_BACKOFF_MS
        {
            errors.push(GraphError::new(
                ErrorCode::InvalidUnitOrRange,
                format!("{path}/behavior/backoff_ms"),
                format!("backoff_ms must not exceed {MAX_BACKOFF_MS}"),
            ));
        }
        if let Some(concurrency) = self.concurrency
            && !(1..=MAX_CONCURRENCY).contains(&concurrency)
        {
            errors.push(GraphError::new(
                ErrorCode::InvalidUnitOrRange,
                format!("{path}/behavior/concurrency"),
                format!("concurrency must be between 1 and {MAX_CONCURRENCY}"),
            ));
        }
    }
}

#[cfg(test)]
mod tests {
    use super::{
        CONFIGURATION_KEYS, DatabaseEngine, DatabaseRole, EdgeBehavior, MAX_EPOCHS,
        NodeConfiguration, VectorMetric,
    };
    use crate::error::ErrorCode;
    use crate::kinds::NodeKind;

    #[test]
    fn rejects_a_field_from_another_kind() {
        let configuration = NodeConfiguration {
            engine: Some(DatabaseEngine::Postgres),
            ..NodeConfiguration::default()
        };
        let mut errors = Vec::new();
        configuration.validate(NodeKind::Service, "/nodes/0", &mut errors);
        assert_eq!(errors.len(), 1);
        assert_eq!(errors[0].code, ErrorCode::ConfigKindMismatch);
    }

    #[test]
    fn accepts_the_keys_declared_for_a_new_kind() {
        let configuration = NodeConfiguration {
            role: Some(DatabaseRole::Replica),
            shards: Some(16),
            ..NodeConfiguration::default()
        };
        let mut errors = Vec::new();
        configuration.validate(NodeKind::Database, "/nodes/0", &mut errors);
        assert!(errors.is_empty(), "{errors:?}");
    }

    #[test]
    fn rejects_a_new_key_on_a_kind_that_does_not_declare_it() {
        let configuration = NodeConfiguration {
            shards: Some(4),
            ..NodeConfiguration::default()
        };
        let mut errors = Vec::new();
        configuration.validate(NodeKind::Queue, "/nodes/0", &mut errors);
        assert_eq!(errors.len(), 1);
        assert_eq!(errors[0].code, ErrorCode::ConfigKindMismatch);
    }

    #[test]
    fn rejects_out_of_range_values() {
        let behavior = EdgeBehavior {
            timeout_ms: Some(0),
            retries: Some(super::MAX_RETRIES + 1),
            ..EdgeBehavior::default()
        };
        let mut errors = Vec::new();
        behavior.validate("/edges/0", &mut errors);
        assert_eq!(errors.len(), 2);
        assert!(
            errors
                .iter()
                .all(|error| error.code == ErrorCode::InvalidUnitOrRange)
        );
    }

    #[test]
    fn rejects_out_of_range_0_2_0_values() {
        let configuration = NodeConfiguration {
            epochs: Some(MAX_EPOCHS + 1),
            dimensions: Some(0),
            vector_metric: Some(VectorMetric::Cosine),
            ..NodeConfiguration::default()
        };
        let mut errors = Vec::new();
        configuration.validate(NodeKind::VectorStore, "/nodes/0", &mut errors);

        // `epochs` is not permitted for a vector store either, so it reports a kind mismatch; the
        // dimension bound is reported independently.
        assert!(
            errors
                .iter()
                .any(|error| error.code == ErrorCode::ConfigKindMismatch)
        );
        assert!(errors.iter().any(|error| {
            error.code == ErrorCode::InvalidUnitOrRange
                && error.path.ends_with("/configuration/dimensions")
        }));
    }

    #[test]
    fn declared_keys_and_presence_list_agree() {
        let configuration = NodeConfiguration::default();
        let names: Vec<&str> = configuration
            .present()
            .iter()
            .map(|(key, _)| *key)
            .collect();
        assert_eq!(names, CONFIGURATION_KEYS);
    }

    #[test]
    fn every_declared_key_is_permitted_by_at_least_one_kind() {
        for key in CONFIGURATION_KEYS {
            let permitted_somewhere = NodeKind::ALL
                .iter()
                .any(|kind| NodeConfiguration::permitted_keys(*kind).contains(&key));
            assert!(permitted_somewhere, "`{key}` is permitted by no kind");
        }
    }

    #[test]
    fn every_permitted_key_is_declared() {
        for kind in NodeKind::ALL {
            for key in NodeConfiguration::permitted_keys(kind) {
                assert!(
                    CONFIGURATION_KEYS.iter().any(|declared| declared == key),
                    "`{key}` is permitted for {} but is not a declared field",
                    kind.as_str()
                );
            }
        }
    }
}
