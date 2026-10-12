//! Measures parsing and validation of a worst-case document inside the declared limits.
//!
//! Run with:
//! `cargo run --release -p azmuth-hld-domain --example measure_worst_case [edge-count]`
//!
//! This produces **one local measurement** to record alongside the task. It is not a budget, a target
//! or a promise, and nothing enforces a threshold from it.

use std::time::Instant;

use azmuth_hld_domain::{Graph, MAX_DOCUMENT_BYTES, MAX_EDGES, MAX_NODES, validate};
use serde_json::json;

/// A document with `edge_count` edges and the maximum node count.
///
/// Every node is a `service` and every edge is a `calls` between `service` nodes, which the relationship
/// matrix permits, so the document is valid and exercises the full validation pass rather than failing
/// early.
fn worst_case_document(edge_count: usize) -> serde_json::Value {
    let nodes: Vec<serde_json::Value> = (0..MAX_NODES)
        .map(|index| {
            json!({
                "id": format!("node-{index}"),
                "kind": "service",
                "label": format!("Service {index}"),
                "configuration": { "replicas": 1 },
            })
        })
        .collect();

    let edges: Vec<serde_json::Value> = (0..edge_count)
        .map(|index| {
            json!({
                "id": format!("edge-{index}"),
                "source": format!("node-{}", index % MAX_NODES),
                "target": format!("node-{}", (index * 7 + 1) % MAX_NODES),
                "relationship": "calls",
            })
        })
        .collect();

    json!({
        "schema_version": "0.1.0",
        "graph_id": "graph-worst-case",
        "revision": "rev-0001",
        "nodes": nodes,
        "edges": edges,
        "provenance": { "note": "Synthetic worst-case fixture at the declared limits." },
    })
}

fn main() -> Result<(), Box<dyn std::error::Error>> {
    let edge_count = std::env::args()
        .nth(1)
        .and_then(|argument| argument.parse::<usize>().ok())
        .unwrap_or(MAX_EDGES);

    let document = worst_case_document(edge_count);
    let bytes = serde_json::to_vec(&document)?;

    let started = Instant::now();
    let parsed: Graph = serde_json::from_slice(&bytes)?;
    let parse = started.elapsed();

    let started = Instant::now();
    let outcome = validate(parsed);
    let validated = started.elapsed();

    println!("nodes={MAX_NODES} edges={edge_count}");
    println!(
        "bytes={} (declared limit {MAX_DOCUMENT_BYTES})",
        bytes.len()
    );
    println!(
        "within_declared_document_limit={}",
        bytes.len() <= MAX_DOCUMENT_BYTES
    );
    println!("parse={parse:?}");
    println!("validate={validated:?}");
    println!(
        "outcome={}",
        if outcome.is_ok() { "valid" } else { "invalid" }
    );
    Ok(())
}
