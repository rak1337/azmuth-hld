//! Builders and lookups shared by the integration tests.
#![allow(dead_code)] // Each test file compiles its own copy and uses part of it.

use azmuth_hld_domain::{
    DatabaseEngine, Edge, EdgeBehavior, EvictionPolicy, Graph, GraphId, LoadBalancerAlgorithm,
    Node, NodeConfiguration, NodeId, NodeKind, Provenance, QueueOrdering, Relationship, SourceKind,
    SourceRef,
};
use azmuth_hld_simulation::{SimulationReport, StationMetrics};

pub fn id(value: &str) -> NodeId {
    NodeId::new(value).expect("test identifier is valid")
}

pub fn gid(value: &str) -> GraphId {
    GraphId::new(value).expect("test identifier is valid")
}

pub fn eid(value: &str) -> azmuth_hld_domain::EdgeId {
    azmuth_hld_domain::EdgeId::new(value).expect("test identifier is valid")
}

pub fn node(id_value: &str, kind: NodeKind, configuration: NodeConfiguration) -> Node {
    Node {
        id: id(id_value),
        kind,
        label: format!("{id_value} label"),
        parent_id: None,
        technology: None,
        configuration,
        source_refs: Vec::new(),
    }
}

pub fn edge(source: &str, relationship: Relationship, target: &str) -> Edge {
    Edge {
        // The relationship is part of the identifier so the example's two api->primary edges stay
        // distinct identifiers, which the contract requires and the mapping then deduplicates.
        id: eid(&format!("e-{source}-{}-{target}", relationship.as_str())),
        source: id(source),
        target: id(target),
        relationship,
        behavior: EdgeBehavior::default(),
    }
}

pub fn graph(nodes: Vec<Node>, edges: Vec<Edge>) -> Graph {
    Graph {
        schema_version: "0.1.0".to_owned(),
        graph_id: gid("graph-test"),
        revision: "rev-0001".to_owned(),
        nodes,
        edges,
        provenance: Provenance {
            sources: vec![SourceRef {
                kind: SourceKind::Human,
                reference: "simulation test".to_owned(),
                title: None,
                accessed: None,
            }],
            note: None,
            recorded_at: None,
        },
    }
}

/// The UI-002 web service topology: eight nodes, ten edges, every triple permitted by the matrix.
pub fn ui_002_example() -> Graph {
    let nodes = vec![
        node("cdn", NodeKind::External, Default::default()),
        node(
            "lb",
            NodeKind::LoadBalancer,
            NodeConfiguration {
                algorithm: Some(LoadBalancerAlgorithm::RoundRobin),
                ..Default::default()
            },
        ),
        node(
            "api",
            NodeKind::Service,
            NodeConfiguration {
                replicas: Some(3),
                ..Default::default()
            },
        ),
        node(
            "cache",
            NodeKind::Cache,
            NodeConfiguration {
                eviction: Some(EvictionPolicy::Lru),
                ..Default::default()
            },
        ),
        node(
            "primary",
            NodeKind::Database,
            NodeConfiguration {
                engine: Some(DatabaseEngine::Postgres),
                ..Default::default()
            },
        ),
        node(
            "replica",
            NodeKind::Database,
            NodeConfiguration {
                engine: Some(DatabaseEngine::Postgres),
                ..Default::default()
            },
        ),
        node(
            "queue",
            NodeKind::Queue,
            NodeConfiguration {
                ordering: Some(QueueOrdering::Fifo),
                ..Default::default()
            },
        ),
        node(
            "worker",
            NodeKind::Worker,
            NodeConfiguration {
                concurrency: Some(4),
                ..Default::default()
            },
        ),
    ];
    let edges = vec![
        edge("lb", Relationship::RoutesTo, "api"),
        edge("cdn", Relationship::Calls, "api"),
        edge("api", Relationship::ReadsFrom, "cache"),
        edge("api", Relationship::ReadsFrom, "primary"),
        edge("api", Relationship::WritesTo, "primary"),
        edge("api", Relationship::ReadsFrom, "replica"),
        edge("api", Relationship::PublishesTo, "queue"),
        edge("worker", Relationship::ConsumesFrom, "queue"),
        edge("worker", Relationship::WritesTo, "primary"),
        edge("worker", Relationship::ReadsFrom, "cache"),
    ];
    graph(nodes, edges)
}

/// The metrics of one station the run is known to include.
pub fn station<'a>(report: &'a SimulationReport, id: &str) -> &'a StationMetrics {
    report
        .stations
        .iter()
        .find(|station| station.station_id == id)
        .expect("station exists")
}
