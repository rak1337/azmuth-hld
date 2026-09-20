//! Node kinds and the permitted relationship matrix.
//!
//! Container kinds (region, cluster, system) and the remaining blueprint relationships
//! (`replicates_to`, `authenticates_with`, `depends_on`, `stores_in`) need their own semantics and are
//! deferred to v0.1.

use schemars::JsonSchema;
use serde::{Deserialize, Serialize};

/// Kind of a System Graph node.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "snake_case")]
pub enum NodeKind {
    /// Request-serving application component.
    Service,
    /// Background or asynchronous processor.
    Worker,
    /// Durable data store.
    Database,
    /// In-memory cache.
    Cache,
    /// Message queue or stream.
    Queue,
    /// Traffic distributor.
    LoadBalancer,
    /// System outside the modelled boundary.
    External,
}

impl NodeKind {
    /// Every kind in v0.
    pub const ALL: [Self; 7] = [
        Self::Service,
        Self::Worker,
        Self::Database,
        Self::Cache,
        Self::Queue,
        Self::LoadBalancer,
        Self::External,
    ];

    /// Stable wire name.
    pub const fn as_str(self) -> &'static str {
        match self {
            Self::Service => "service",
            Self::Worker => "worker",
            Self::Database => "database",
            Self::Cache => "cache",
            Self::Queue => "queue",
            Self::LoadBalancer => "load_balancer",
            Self::External => "external",
        }
    }
}

/// Kind of relationship an edge expresses.
///
/// A label is not behaviour: behaviour lives in [`crate::EdgeBehavior`].
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "snake_case")]
pub enum Relationship {
    /// Synchronous or asynchronous request.
    Calls,
    /// Reads state from a store.
    ReadsFrom,
    /// Writes state to a store or queue.
    WritesTo,
    /// Publishes messages.
    PublishesTo,
    /// Consumes messages.
    ConsumesFrom,
    /// Routes traffic to a target.
    RoutesTo,
}

impl Relationship {
    /// Every relationship in v0.
    pub const ALL: [Self; 6] = [
        Self::Calls,
        Self::ReadsFrom,
        Self::WritesTo,
        Self::PublishesTo,
        Self::ConsumesFrom,
        Self::RoutesTo,
    ];

    /// Stable wire name.
    pub const fn as_str(self) -> &'static str {
        match self {
            Self::Calls => "calls",
            Self::ReadsFrom => "reads_from",
            Self::WritesTo => "writes_to",
            Self::PublishesTo => "publishes_to",
            Self::ConsumesFrom => "consumes_from",
            Self::RoutesTo => "routes_to",
        }
    }
}

/// Reports whether the v0 matrix permits this source-kind/relationship/target-kind triple.
pub fn is_allowed(source: NodeKind, relationship: Relationship, target: NodeKind) -> bool {
    use NodeKind::{Cache, Database, External, LoadBalancer, Queue, Service, Worker};
    use Relationship::{Calls, ConsumesFrom, PublishesTo, ReadsFrom, RoutesTo, WritesTo};

    match relationship {
        Calls => {
            matches!(source, Service | Worker | External) && matches!(target, Service | External)
        }
        ReadsFrom => matches!(source, Service | Worker) && matches!(target, Database | Cache),
        WritesTo => {
            matches!(source, Service | Worker) && matches!(target, Database | Cache | Queue)
        }
        PublishesTo => matches!(source, Service | Worker) && matches!(target, Queue),
        ConsumesFrom => matches!(source, Service | Worker) && matches!(target, Queue),
        RoutesTo => matches!(source, LoadBalancer) && matches!(target, Service | External),
    }
}

#[cfg(test)]
mod tests {
    use super::{NodeKind, Relationship, is_allowed};

    #[test]
    fn matrix_accepts_documented_triples() {
        assert!(is_allowed(
            NodeKind::Service,
            Relationship::ReadsFrom,
            NodeKind::Database
        ));
        assert!(is_allowed(
            NodeKind::LoadBalancer,
            Relationship::RoutesTo,
            NodeKind::Service
        ));
        assert!(is_allowed(
            NodeKind::Worker,
            Relationship::ConsumesFrom,
            NodeKind::Queue
        ));
    }

    #[test]
    fn matrix_rejects_undocumented_triples() {
        assert!(!is_allowed(
            NodeKind::Database,
            Relationship::Calls,
            NodeKind::Service
        ));
        assert!(!is_allowed(
            NodeKind::Service,
            Relationship::RoutesTo,
            NodeKind::Service
        ));
        assert!(!is_allowed(
            NodeKind::Cache,
            Relationship::WritesTo,
            NodeKind::Queue
        ));
    }
}
