//! Drift tests for the artifacts generated from the Rust rules.
//!
//! The schema has its own drift test in `contract.rs`. These cover the two artifacts that exist so the
//! browser never re-implements a Rust rule by hand: the relationship matrix and the declared limits.

use std::fs;
use std::path::PathBuf;

use azmuth_hld_domain::{
    MAX_DOCUMENT_BYTES, MAX_EDGES, MAX_ID_BYTES, MAX_LABEL_BYTES, MAX_NESTING_DEPTH, MAX_NODES,
    MAX_REFERENCE_BYTES, MAX_SHARDS, NodeKind, Relationship, is_allowed,
};
use serde_json::Value;

fn artifact(name: &str) -> Value {
    let path = PathBuf::from(env!("CARGO_MANIFEST_DIR"))
        .join("..")
        .join("..")
        .join("shared")
        .join("contracts")
        .join("schema")
        .join(name);
    let text = fs::read_to_string(&path)
        .unwrap_or_else(|error| panic!("{} must exist: {error}", path.display()));
    serde_json::from_str(&text)
        .unwrap_or_else(|error| panic!("{} must be JSON: {error}", path.display()))
}

#[test]
fn committed_matrix_matches_the_rust_rule() {
    let committed = artifact("relationship-matrix.json");
    let triples = committed["triples"].as_array().expect("triples array");

    let mut expected: Vec<(String, String, String)> = Vec::new();
    for source in NodeKind::ALL {
        for relationship in Relationship::ALL {
            for target in NodeKind::ALL {
                if is_allowed(source, relationship, target) {
                    expected.push((
                        source.as_str().to_owned(),
                        relationship.as_str().to_owned(),
                        target.as_str().to_owned(),
                    ));
                }
            }
        }
    }

    let mut actual: Vec<(String, String, String)> = triples
        .iter()
        .map(|triple| {
            (
                triple["source"].as_str().expect("source").to_owned(),
                triple["relationship"]
                    .as_str()
                    .expect("relationship")
                    .to_owned(),
                triple["target"].as_str().expect("target").to_owned(),
            )
        })
        .collect();

    let mut sorted_expected = expected.clone();
    sorted_expected.sort();
    actual.sort();
    assert_eq!(
        actual, sorted_expected,
        "regenerate with: cargo run -p azmuth-hld-domain --example export_schema"
    );
    assert_eq!(
        triples.len(),
        expected.len(),
        "the committed matrix must contain every permitted triple exactly once"
    );
}

#[test]
fn committed_limits_match_the_rust_constants() {
    let committed = artifact("contract-limits.json");

    assert_eq!(committed["max_document_bytes"], MAX_DOCUMENT_BYTES);
    assert_eq!(committed["max_nodes"], MAX_NODES);
    assert_eq!(committed["max_edges"], MAX_EDGES);
    assert_eq!(committed["max_nesting_depth"], MAX_NESTING_DEPTH);
    assert_eq!(committed["max_id_bytes"], MAX_ID_BYTES);
    assert_eq!(committed["max_label_bytes"], MAX_LABEL_BYTES);
    assert_eq!(committed["max_reference_bytes"], MAX_REFERENCE_BYTES);
    assert_eq!(committed["max_shards"], MAX_SHARDS);
}

#[test]
fn committed_report_schema_matches_the_rust_source() {
    let committed = artifact("validation-report-0.1.0.schema.json");
    let expected = azmuth_hld_domain::validation_report_schema();

    assert_eq!(
        committed, expected,
        "regenerate with: cargo run -p azmuth-hld-domain --example export_schema"
    );
    assert_eq!(committed["title"], "ValidationReport");
    // The report contract carries its own version; it must not be tied to the document's.
    assert!(
        committed["properties"]["report_version"].is_object(),
        "the report must state its own contract version"
    );
    let outcomes = committed["$defs"]["ValidationOutcome"]["oneOf"]
        .as_array()
        .expect("the outcome enum must be generated");
    let variants: Vec<&str> = outcomes
        .iter()
        .filter_map(|variant| variant["const"].as_str())
        .collect();
    assert_eq!(variants, vec!["valid", "invalid", "unparseable"]);
}
