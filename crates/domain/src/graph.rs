//! System Graph document types and declared contract limits.

use schemars::JsonSchema;
use serde::{Deserialize, Serialize};

use crate::config::{EdgeBehavior, NodeConfiguration};
use crate::ids::{EdgeId, GraphId, NodeId};
use crate::kinds::{NodeKind, Relationship};
use crate::provenance::{Provenance, SourceRef};

/// Contract version emitted by this crate.
pub const SCHEMA_VERSION: &str = "0.3.0";
/// Major version this crate implements; any other major is rejected.
pub const SUPPORTED_MAJOR: u32 = 0;
/// Maximum nodes in one document.
pub const MAX_NODES: usize = 5_000;
/// Maximum edges in one document.
pub const MAX_EDGES: usize = 20_000;
/// Maximum containment nesting depth.
pub const MAX_NESTING_DEPTH: usize = 8;
/// Maximum document size in bytes; enforced where parsing happens, not in the domain.
pub const MAX_DOCUMENT_BYTES: usize = 2 * 1024 * 1024;
/// Maximum label length in bytes.
pub const MAX_LABEL_BYTES: usize = 256;

/// Versioned System Graph document.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct Graph {
    /// Contract version of this document, `major.minor.patch`.
    pub schema_version: String,
    /// Opaque graph identifier.
    pub graph_id: GraphId,
    /// Caller-supplied change marker. v0 publishes no digest.
    pub revision: String,
    /// Nodes in this graph.
    pub nodes: Vec<Node>,
    /// Edges in this graph.
    pub edges: Vec<Edge>,
    /// Provenance for the document as a whole.
    pub provenance: Provenance,
}

/// Reference to a technology catalog entry.
///
/// Catalog metadata is referenced, never copied into the graph.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct TechnologyRef {
    /// Stable catalog identifier.
    pub catalog_id: String,
    /// Catalog entry version.
    pub version: String,
}

/// A node in the System Graph.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct Node {
    /// Opaque node identifier, unique among nodes.
    pub id: NodeId,
    /// Node kind.
    pub kind: NodeKind,
    /// Display label. Never used as a key.
    pub label: String,
    /// Optional containing node. Generic containment only in v0.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub parent_id: Option<NodeId>,
    /// Optional technology catalog reference.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub technology: Option<TechnologyRef>,
    /// Kind-specific configuration.
    pub configuration: NodeConfiguration,
    /// Sources backing this node.
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub source_refs: Vec<SourceRef>,
}

/// An edge in the System Graph.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct Edge {
    /// Opaque edge identifier, unique among edges.
    pub id: EdgeId,
    /// Source node identifier.
    pub source: NodeId,
    /// Target node identifier.
    pub target: NodeId,
    /// Expressed relationship.
    pub relationship: Relationship,
    /// Declared behaviour with explicit units.
    #[serde(default, skip_serializing_if = "EdgeBehavior::is_empty")]
    pub behavior: EdgeBehavior,
}
