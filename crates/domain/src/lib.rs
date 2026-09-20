//! Azmuth HLD System Graph contract v0 (`schema_version` 0.1.0).
//!
//! This crate is the canonical semantic source for the System Graph (ADR-0003). It owns the graph
//! types, validation rules, serialization behaviour and the JSON Schema used to generate browser
//! types. It must stay free of framework, transport, storage and clock dependencies.
//!
//! Deliberately excluded from v0: simulation semantics, view state, persistence and migrations,
//! container node kinds, capacity/cost/runtime metadata, graph digests and the Engineering Knowledge
//! Graph. See `docs/01-architecture/SYSTEM_GRAPH.md`.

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
    DatabaseEngine, EdgeBehavior, EvictionPolicy, LoadBalancerAlgorithm, MAX_BACKOFF_MS,
    MAX_CONCURRENCY, MAX_REPLICAS, MAX_RETRIES, MAX_TIMEOUT_MS, NodeConfiguration, QueueOrdering,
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
pub const CONTRACT_VERSION: &str = SCHEMA_VERSION;

#[cfg(test)]
mod tests {
    use super::{CONTRACT_VERSION, SUPPORTED_MAJOR};

    #[test]
    fn contract_version_identifies_v0() {
        assert_eq!(CONTRACT_VERSION, "0.1.0");
        assert_eq!(SUPPORTED_MAJOR, 0);
    }
}
