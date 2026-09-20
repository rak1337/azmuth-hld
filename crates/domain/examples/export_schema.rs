//! Writes the committed contract artifacts derived from the Rust rules.
//!
//! Regenerate with `cargo run -p azmuth-hld-domain --example export_schema`.
//!
//! Three artifacts are written, all derived from the Rust source rather than transcribed:
//!
//! - `system-graph-0.1.0.schema.json` — the JSON Schema (`schemars` plus derived constraint injection).
//! - `relationship-matrix.json` — the permitted source-kind/relationship/target-kind triples, built by
//!   calling `is_allowed` over every combination. Browsers must not re-implement this rule by hand.
//! - `contract-limits.json` — the declared collection, document and text limits.

use std::fs;
use std::path::{Path, PathBuf};

use azmuth_hld_domain::{
    MAX_DOCUMENT_BYTES, MAX_EDGES, MAX_ID_BYTES, MAX_LABEL_BYTES, MAX_NESTING_DEPTH, MAX_NODES,
    MAX_REFERENCE_BYTES, NodeKind, Relationship, SCHEMA_VERSION, is_allowed,
};
use serde_json::json;

fn main() -> Result<(), Box<dyn std::error::Error>> {
    let contracts = PathBuf::from(env!("CARGO_MANIFEST_DIR"))
        .join("..")
        .join("..")
        .join("packages")
        .join("contracts");

    write_json(
        &contracts
            .join("schema")
            .join("system-graph-0.1.0.schema.json"),
        &azmuth_hld_domain::json_schema(),
    )?;
    write_json(
        &contracts.join("schema").join("relationship-matrix.json"),
        &relationship_matrix(),
    )?;
    write_json(
        &contracts.join("schema").join("contract-limits.json"),
        &contract_limits(),
    )?;
    write_json(
        &contracts
            .join("schema")
            .join("validation-report-0.1.0.schema.json"),
        &azmuth_hld_domain::validation_report_schema(),
    )?;
    Ok(())
}

fn write_json(path: &Path, value: &serde_json::Value) -> Result<(), Box<dyn std::error::Error>> {
    if let Some(parent) = path.parent() {
        fs::create_dir_all(parent)?;
    }
    let mut encoded = serde_json::to_string_pretty(value)?;
    encoded.push('\n');
    fs::write(path, encoded)?;
    println!("wrote {}", path.display());
    Ok(())
}

/// Every permitted triple, produced by calling the validator's own rule function.
fn relationship_matrix() -> serde_json::Value {
    let mut triples = Vec::new();
    for source in NodeKind::ALL {
        for relationship in Relationship::ALL {
            for target in NodeKind::ALL {
                if is_allowed(source, relationship, target) {
                    triples.push(json!({
                        "source": source.as_str(),
                        "relationship": relationship.as_str(),
                        "target": target.as_str(),
                    }));
                }
            }
        }
    }
    json!({
        "schema_version": SCHEMA_VERSION,
        "generated_from": "crates/domain is_allowed",
        "triples": triples,
    })
}

/// The declared limits, taken from the Rust constants the validator enforces.
fn contract_limits() -> serde_json::Value {
    json!({
        "schema_version": SCHEMA_VERSION,
        "generated_from": "crates/domain constants",
        "max_document_bytes": MAX_DOCUMENT_BYTES,
        "max_nodes": MAX_NODES,
        "max_edges": MAX_EDGES,
        "max_nesting_depth": MAX_NESTING_DEPTH,
        "max_id_bytes": MAX_ID_BYTES,
        "max_label_bytes": MAX_LABEL_BYTES,
        "max_reference_bytes": MAX_REFERENCE_BYTES,
    })
}
