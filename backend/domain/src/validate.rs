//! Validation rules for the v0 System Graph contract.
//!
//! Dependency cycles are legitimate: nothing here rejects a cycle of `calls` edges. Only containment
//! (`parent_id`) cycles and missing parents are rejected.

use std::collections::{HashMap, HashSet};

use crate::error::{ErrorCode, GraphError, sort_errors};
use crate::graph::{
    Graph, MAX_EDGES, MAX_LABEL_BYTES, MAX_NESTING_DEPTH, MAX_NODES, SUPPORTED_MAJOR,
};
use crate::ids::validate_id;
use crate::kinds::is_allowed;
use crate::provenance::{MAX_REFERENCE_BYTES, SourceRef};

/// A graph that passed validation and may replace the current graph.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ValidGraph(Graph);

impl ValidGraph {
    /// Borrows the validated graph.
    pub fn graph(&self) -> &Graph {
        &self.0
    }

    /// Consumes the wrapper and returns the graph.
    pub fn into_graph(self) -> Graph {
        self.0
    }
}

/// Validates a parsed graph and returns every failure in deterministic order.
///
/// # Errors
///
/// Returns the collected [`GraphError`] list when any rule fails. An invalid document is never
/// partially accepted: no valid graph is produced at all.
pub fn validate(graph: Graph) -> Result<ValidGraph, Vec<GraphError>> {
    let mut errors = Vec::new();
    validate_version(&graph, &mut errors);
    validate_counts(&graph, &mut errors);
    validate_metadata(&graph, &mut errors);
    validate_nodes(&graph, &mut errors);
    validate_containment(&graph, &mut errors);
    validate_edges(&graph, &mut errors);
    sort_errors(&mut errors);
    if errors.is_empty() {
        Ok(ValidGraph(graph))
    } else {
        Err(errors)
    }
}

fn validate_version(graph: &Graph, errors: &mut Vec<GraphError>) {
    let parts: Vec<&str> = graph.schema_version.split('.').collect();
    // `parse` also reads a leading `+`, which the published pattern does not allow.
    let parsed = match parts.as_slice() {
        [major, minor, patch] if !graph.schema_version.contains('+') => Some((
            major.parse::<u32>(),
            minor.parse::<u32>(),
            patch.parse::<u32>(),
        )),
        _ => None,
    };
    match parsed {
        Some((Ok(major), Ok(_), Ok(_))) => {
            if major != SUPPORTED_MAJOR {
                errors.push(GraphError::new(
                    ErrorCode::UnknownMajorVersion,
                    "/schema_version",
                    format!(
                        "schema major version {major} is not supported; this build implements major \
                         {SUPPORTED_MAJOR}"
                    ),
                ));
            }
        }
        _ => errors.push(GraphError::new(
            ErrorCode::InvalidSchemaVersion,
            "/schema_version",
            "schema_version must be major.minor.patch with numeric components",
        )),
    }
}

fn validate_counts(graph: &Graph, errors: &mut Vec<GraphError>) {
    if graph.nodes.len() > MAX_NODES {
        errors.push(GraphError::new(
            ErrorCode::TooManyNodes,
            "/nodes",
            format!(
                "{} nodes exceeds the limit of {MAX_NODES}",
                graph.nodes.len()
            ),
        ));
    }
    if graph.edges.len() > MAX_EDGES {
        errors.push(GraphError::new(
            ErrorCode::TooManyEdges,
            "/edges",
            format!(
                "{} edges exceeds the limit of {MAX_EDGES}",
                graph.edges.len()
            ),
        ));
    }
}

fn validate_metadata(graph: &Graph, errors: &mut Vec<GraphError>) {
    if validate_id(graph.graph_id.as_str()).is_err() {
        errors.push(GraphError::with_id(
            ErrorCode::InvalidId,
            "/graph_id",
            "graph id must be 1-128 printable ASCII bytes without whitespace",
            graph.graph_id.as_str(),
        ));
    }
    if validate_id(graph.revision.as_str()).is_err() {
        errors.push(GraphError::new(
            ErrorCode::InvalidId,
            "/revision",
            "revision must be 1-128 printable ASCII bytes without whitespace",
        ));
    }
    for (index, source) in graph.provenance.sources.iter().enumerate() {
        validate_source_ref(source, &format!("/provenance/sources/{index}"), errors);
    }
}

fn validate_nodes(graph: &Graph, errors: &mut Vec<GraphError>) {
    let mut seen: HashMap<&str, usize> = HashMap::new();
    for (index, node) in graph.nodes.iter().enumerate() {
        let path = format!("/nodes/{index}");
        if validate_id(node.id.as_str()).is_err() {
            errors.push(GraphError::with_id(
                ErrorCode::InvalidId,
                format!("{path}/id"),
                "node id must be 1-128 printable ASCII bytes without whitespace",
                node.id.as_str(),
            ));
        }
        if let Some(previous) = seen.insert(node.id.as_str(), index) {
            errors.push(GraphError::with_id(
                ErrorCode::DuplicateId,
                format!("{path}/id"),
                format!("node id already appears at /nodes/{previous}"),
                node.id.as_str(),
            ));
        }
        if node.label.trim().is_empty() || node.label.len() > MAX_LABEL_BYTES {
            errors.push(GraphError::with_id(
                ErrorCode::InvalidLabel,
                format!("{path}/label"),
                format!("label must be non-empty and at most {MAX_LABEL_BYTES} bytes"),
                node.id.as_str(),
            ));
        }
        if let Some(parent) = &node.parent_id
            && validate_id(parent.as_str()).is_err()
        {
            errors.push(GraphError::with_id(
                ErrorCode::InvalidId,
                format!("{path}/parent_id"),
                "parent id must be 1-128 printable ASCII bytes without whitespace",
                parent.as_str(),
            ));
        }
        node.configuration.validate(node.kind, &path, errors);
        for (source_index, source) in node.source_refs.iter().enumerate() {
            validate_source_ref(
                source,
                &format!("{path}/source_refs/{source_index}"),
                errors,
            );
        }
    }
}

fn validate_containment(graph: &Graph, errors: &mut Vec<GraphError>) {
    let index_by_id: HashMap<&str, usize> = graph
        .nodes
        .iter()
        .enumerate()
        .map(|(index, node)| (node.id.as_str(), index))
        .collect();

    for (index, node) in graph.nodes.iter().enumerate() {
        let Some(parent) = &node.parent_id else {
            continue;
        };
        if !index_by_id.contains_key(parent.as_str()) {
            errors.push(GraphError::with_id(
                ErrorCode::MissingParent,
                format!("/nodes/{index}/parent_id"),
                "parent_id does not name a node in this graph",
                parent.as_str(),
            ));
        }
    }

    for (index, node) in graph.nodes.iter().enumerate() {
        let mut visited: HashSet<&str> = HashSet::new();
        let mut current = Some(node.id.as_str());
        let mut depth = 0_usize;
        while let Some(id) = current {
            if !visited.insert(id) {
                errors.push(GraphError::with_id(
                    ErrorCode::ContainmentCycle,
                    format!("/nodes/{index}/parent_id"),
                    "containment chain revisits a node",
                    node.id.as_str(),
                ));
                break;
            }
            depth += 1;
            if depth > MAX_NESTING_DEPTH {
                errors.push(GraphError::with_id(
                    ErrorCode::NestingTooDeep,
                    format!("/nodes/{index}/parent_id"),
                    format!("containment nesting exceeds {MAX_NESTING_DEPTH}"),
                    node.id.as_str(),
                ));
                break;
            }
            current = index_by_id
                .get(id)
                .and_then(|position| graph.nodes[*position].parent_id.as_ref())
                .map(|parent| parent.as_str());
        }
    }
}

fn validate_edges(graph: &Graph, errors: &mut Vec<GraphError>) {
    let kinds: HashMap<&str, crate::kinds::NodeKind> = graph
        .nodes
        .iter()
        .map(|node| (node.id.as_str(), node.kind))
        .collect();
    let mut seen: HashMap<&str, usize> = HashMap::new();

    for (index, edge) in graph.edges.iter().enumerate() {
        let path = format!("/edges/{index}");
        if validate_id(edge.id.as_str()).is_err() {
            errors.push(GraphError::with_id(
                ErrorCode::InvalidId,
                format!("{path}/id"),
                "edge id must be 1-128 printable ASCII bytes without whitespace",
                edge.id.as_str(),
            ));
        }
        if let Some(previous) = seen.insert(edge.id.as_str(), index) {
            errors.push(GraphError::with_id(
                ErrorCode::DuplicateId,
                format!("{path}/id"),
                format!("edge id already appears at /edges/{previous}"),
                edge.id.as_str(),
            ));
        }

        let source_kind = kinds.get(edge.source.as_str());
        let target_kind = kinds.get(edge.target.as_str());
        if source_kind.is_none() {
            errors.push(GraphError::with_id(
                ErrorCode::DanglingEdge,
                format!("{path}/source"),
                "edge source does not name a node in this graph",
                edge.source.as_str(),
            ));
        }
        if target_kind.is_none() {
            errors.push(GraphError::with_id(
                ErrorCode::DanglingEdge,
                format!("{path}/target"),
                "edge target does not name a node in this graph",
                edge.target.as_str(),
            ));
        }
        if let (Some(source_kind), Some(target_kind)) = (source_kind, target_kind)
            && !is_allowed(*source_kind, edge.relationship, *target_kind)
        {
            errors.push(GraphError::new(
                ErrorCode::InvalidRelationshipMatrix,
                format!("{path}/relationship"),
                format!(
                    "`{}` is not permitted from `{}` to `{}`",
                    edge.relationship.as_str(),
                    source_kind.as_str(),
                    target_kind.as_str()
                ),
            ));
        }
        edge.behavior.validate(&path, errors);
    }
}

fn validate_source_ref(source: &SourceRef, path: &str, errors: &mut Vec<GraphError>) {
    if source.reference.trim().is_empty() || source.reference.len() > MAX_REFERENCE_BYTES {
        errors.push(GraphError::new(
            ErrorCode::InvalidReference,
            format!("{path}/reference"),
            format!("reference must be non-empty and at most {MAX_REFERENCE_BYTES} bytes"),
        ));
    }
}
