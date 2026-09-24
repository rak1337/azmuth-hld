//! Azmuth HLD System Graph contract (`schema_version` 0.3.0).
//!
//! This crate is the canonical semantic source for the System Graph (ADR-0003). It owns the graph
//! types, validation rules, serialization behaviour and the JSON Schema used to generate browser
//! types. It must stay free of framework, transport, storage and clock dependencies.
//!
//! Deliberately excluded from the contract: simulation semantics, view state, persistence and
//! migrations, capacity/cost/runtime metadata, graph digests and the Engineering Knowledge Graph. See
//! `docs/01-architecture/SYSTEM_GRAPH.md` and `docs/10-project/decisions/ADR-0013-component-vocabulary.md`.

mod config;
mod error;
mod graph;
mod ids;
mod kinds;
mod numbers;
mod provenance;
mod report;
mod schema;
mod validate;

pub use config::{
    Accelerator, CONFIGURATION_KEYS, DatabaseEngine, DatabaseRole, DnsRecordType, EdgeBehavior,
    EvictionPolicy, IdentityProtocol, LoadBalancerAlgorithm, MAX_BACKOFF_MS, MAX_BATCH_SIZE,
    MAX_CONCURRENCY, MAX_DIMENSIONS, MAX_EPOCHS, MAX_MEMORY_MB, MAX_NODE_COUNT, MAX_PARTITIONS,
    MAX_REPLICAS, MAX_RETENTION_DAYS, MAX_RETRIES, MAX_SHARDS, MAX_TIMEOUT_MS,
    MAX_TOKENS_PER_SECOND_LIMIT, MAX_TTL_SECONDS, MIN_MEMORY_MB, NodeConfiguration, Orchestrator,
    OsFamily, QueueOrdering, Runtime, SearchEngine, StorageClass, VectorMetric, WafMode,
};
pub use error::{ErrorCode, GraphError, IdError};
pub use graph::{
    Edge, Graph, MAX_DOCUMENT_BYTES, MAX_EDGES, MAX_LABEL_BYTES, MAX_NESTING_DEPTH, MAX_NODES,
    Node, SCHEMA_VERSION, SUPPORTED_MAJOR, TechnologyRef,
};
pub use ids::{EdgeId, GraphId, MAX_ID_BYTES, NodeId};
pub use kinds::{NodeKind, Relationship, is_allowed};
pub use numbers::{JS_MAX_SAFE_INTEGER, JsSafeU64};
pub use provenance::{MAX_REFERENCE_BYTES, Provenance, SourceKind, SourceRef};
pub use report::{REPORT_VERSION, ValidationOutcome, ValidationReport};
pub use schema::{json_schema, validation_report_schema};
pub use validate::{ValidGraph, validate};

/// Semantic contract version implemented by this crate.
///
/// The same value as [`SCHEMA_VERSION`]: this build implements the 0.3.0 vocabulary, and reporting an
/// older version here would misstate the build. The simulation mapping (`sim-0.3.0`, SIM-002) was
/// written against the 0.1.0 *kind set* and mapping the 0.2.0 kinds is SIM-003; that is a fact about
/// the mapping, recorded in ADR-0013, not a different contract version.
pub const CONTRACT_VERSION: &str = SCHEMA_VERSION;

#[cfg(test)]
mod tests {
    use super::{CONTRACT_VERSION, SCHEMA_VERSION, SUPPORTED_MAJOR};

    #[test]
    fn contract_versions_are_explicit() {
        assert_eq!(SCHEMA_VERSION, "0.3.0");
        // Anchored to the constant, not to a literal, so the next bump cannot leave this stale.
        assert_eq!(CONTRACT_VERSION, SCHEMA_VERSION);
        assert_eq!(SUPPORTED_MAJOR, 0);
    }
}
