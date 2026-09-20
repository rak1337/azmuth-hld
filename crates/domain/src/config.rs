//! Node configuration and edge behaviour, with declared units and bounds.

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
    /// Any engine not listed above.
    Other,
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

/// Kind-specific node configuration.
///
/// v0 keeps one struct with a permitted-key set per kind rather than a tagged union: it keeps the
/// wire form flat and lets `deny_unknown_fields` reject genuinely unknown keys. A field whose key is
/// not permitted for the node's kind is rejected with [`ErrorCode::ConfigKindMismatch`], so the
/// mismatch is detected rather than silently ignored. Making it unrepresentable would require a
/// tagged union whose serde/schema interaction is more fragile than this check.
#[derive(Debug, Clone, PartialEq, Eq, Default, Serialize, Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct NodeConfiguration {
    /// Desired replica count for `service`.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub replicas: Option<u32>,
    /// Worker concurrency for `worker`.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub concurrency: Option<u32>,
    /// Engine family for `database`.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub engine: Option<DatabaseEngine>,
    /// Eviction policy for `cache`.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub eviction: Option<EvictionPolicy>,
    /// Ordering guarantee for `queue`.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub ordering: Option<QueueOrdering>,
    /// Distribution algorithm for `load_balancer`.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub algorithm: Option<LoadBalancerAlgorithm>,
}

impl NodeConfiguration {
    /// Configuration keys permitted for a node kind.
    pub fn permitted_keys(kind: NodeKind) -> &'static [&'static str] {
        match kind {
            NodeKind::Service => &["replicas"],
            NodeKind::Worker => &["concurrency"],
            NodeKind::Database => &["engine"],
            NodeKind::Cache => &["eviction"],
            NodeKind::Queue => &["ordering"],
            NodeKind::LoadBalancer => &["algorithm"],
            NodeKind::External => &[],
        }
    }

    /// Reports whether every field is unset.
    pub fn is_empty(&self) -> bool {
        *self == Self::default()
    }

    /// Reports fields set for the wrong kind, and out-of-range values.
    pub fn validate(&self, kind: NodeKind, path: &str, errors: &mut Vec<GraphError>) {
        let present = [
            ("replicas", self.replicas.is_some()),
            ("concurrency", self.concurrency.is_some()),
            ("engine", self.engine.is_some()),
            ("eviction", self.eviction.is_some()),
            ("ordering", self.ordering.is_some()),
            ("algorithm", self.algorithm.is_some()),
        ];
        let permitted = Self::permitted_keys(kind);
        for (key, is_present) in present {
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
        if let Some(replicas) = self.replicas
            && !(1..=MAX_REPLICAS).contains(&replicas)
        {
            errors.push(GraphError::new(
                ErrorCode::InvalidUnitOrRange,
                format!("{path}/configuration/replicas"),
                format!("replicas must be between 1 and {MAX_REPLICAS}"),
            ));
        }
        if let Some(concurrency) = self.concurrency
            && !(1..=MAX_CONCURRENCY).contains(&concurrency)
        {
            errors.push(GraphError::new(
                ErrorCode::InvalidUnitOrRange,
                format!("{path}/configuration/concurrency"),
                format!("concurrency must be between 1 and {MAX_CONCURRENCY}"),
            ));
        }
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
    use super::{EdgeBehavior, NodeConfiguration};
    use crate::error::ErrorCode;
    use crate::kinds::NodeKind;

    #[test]
    fn rejects_a_field_from_another_kind() {
        let configuration = NodeConfiguration {
            engine: Some(super::DatabaseEngine::Postgres),
            ..NodeConfiguration::default()
        };
        let mut errors = Vec::new();
        configuration.validate(NodeKind::Service, "/nodes/0", &mut errors);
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
}
