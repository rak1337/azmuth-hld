//! Contract fixtures: validation outcomes, semantic round-trips and schema drift.
//!
//! Fixtures live in `shared/contracts/fixtures` so the Rust contract and the generated browser types
//! are exercised against exactly the same bytes. Invalid fixture names encode the expectation:
//! `parse__<name>.json` must fail deserialization, `validate__<code>.json` must fail validation with
//! that [`ErrorCode`].

use std::fs;
use std::path::PathBuf;

use azmuth_hld_domain::{ErrorCode, Graph, SCHEMA_VERSION, json_schema, validate};

fn contracts_dir() -> PathBuf {
    PathBuf::from(env!("CARGO_MANIFEST_DIR"))
        .join("..")
        .join("..")
        .join("shared")
        .join("contracts")
}

fn fixture_files(subdirectory: &str) -> Vec<PathBuf> {
    let directory = contracts_dir().join("fixtures").join(subdirectory);
    let mut paths: Vec<PathBuf> = fs::read_dir(&directory)
        .unwrap_or_else(|error| panic!("{} must be readable: {error}", directory.display()))
        .map(|entry| entry.expect("readable directory entry").path())
        .filter(|path| {
            path.extension()
                .is_some_and(|extension| extension == "json")
        })
        .collect();
    paths.sort();
    assert!(
        !paths.is_empty(),
        "no fixtures found in {}",
        directory.display()
    );
    paths
}

fn code_from_name(name: &str) -> ErrorCode {
    match name {
        "invalid_id" => ErrorCode::InvalidId,
        "invalid_schema_version" => ErrorCode::InvalidSchemaVersion,
        "unknown_major_version" => ErrorCode::UnknownMajorVersion,
        "duplicate_id" => ErrorCode::DuplicateId,
        "dangling_edge" => ErrorCode::DanglingEdge,
        "missing_parent" => ErrorCode::MissingParent,
        "containment_cycle" => ErrorCode::ContainmentCycle,
        "nesting_too_deep" => ErrorCode::NestingTooDeep,
        "too_many_nodes" => ErrorCode::TooManyNodes,
        "too_many_edges" => ErrorCode::TooManyEdges,
        "invalid_relationship_matrix" => ErrorCode::InvalidRelationshipMatrix,
        "config_kind_mismatch" => ErrorCode::ConfigKindMismatch,
        "invalid_unit_or_range" => ErrorCode::InvalidUnitOrRange,
        "invalid_label" => ErrorCode::InvalidLabel,
        "invalid_reference" => ErrorCode::InvalidReference,
        other => panic!("unmapped fixture code: {other}"),
    }
}

fn expected_order(errors: &[azmuth_hld_domain::GraphError]) -> Vec<azmuth_hld_domain::GraphError> {
    let mut sorted = errors.to_vec();
    sorted.sort_by(|left, right| {
        (left.path.as_str(), left.code, left.offending_id.as_deref()).cmp(&(
            right.path.as_str(),
            right.code,
            right.offending_id.as_deref(),
        ))
    });
    sorted.dedup();
    sorted
}

#[test]
fn valid_fixtures_validate_and_round_trip() {
    for path in fixture_files("valid") {
        let text = fs::read_to_string(&path).expect("fixture reads");
        let graph: Graph = serde_json::from_str(&text)
            .unwrap_or_else(|error| panic!("{} must parse: {error}", path.display()));
        let validated = validate(graph.clone())
            .unwrap_or_else(|errors| panic!("{} must validate: {errors:?}", path.display()));

        let encoded = serde_json::to_string(validated.graph()).expect("graph re-serializes");
        let decoded: Graph = serde_json::from_str(&encoded).expect("graph re-parses");
        assert_eq!(
            decoded,
            graph,
            "{} must round-trip with semantic equality",
            path.display()
        );

        assert!(
            validate(decoded).is_ok(),
            "{} must stay valid after a round-trip",
            path.display()
        );
    }
}

#[test]
fn invalid_fixtures_fail_for_the_documented_reason() {
    for path in fixture_files("invalid") {
        let name = path
            .file_stem()
            .and_then(|stem| stem.to_str())
            .expect("fixture name is UTF-8")
            .to_owned();
        let text = fs::read_to_string(&path).expect("fixture reads");

        if let Some(fixture) = name.strip_prefix("parse__") {
            assert!(
                serde_json::from_str::<Graph>(&text).is_err(),
                "{fixture} must fail deserialization"
            );
            continue;
        }

        let expected = name
            .strip_prefix("validate__")
            .unwrap_or_else(|| panic!("{name} must start with parse__ or validate__"));
        let expected_code = code_from_name(expected);

        let graph: Graph = serde_json::from_str(&text)
            .unwrap_or_else(|error| panic!("{name} must parse before validation: {error}"));
        let errors = validate(graph).expect_err("fixture must fail validation");

        assert!(
            errors.iter().any(|error| error.code == expected_code),
            "{name} must report {expected_code:?}, got {errors:?}"
        );
        assert_eq!(
            errors,
            expected_order(&errors),
            "{name} errors must be deterministic"
        );
    }
}

#[test]
fn committed_schema_matches_the_rust_source() {
    let path = contracts_dir()
        .join("schema")
        .join(format!("system-graph-{SCHEMA_VERSION}.schema.json"));
    let committed = fs::read_to_string(&path)
        .unwrap_or_else(|error| panic!("{} must exist: {error}", path.display()));
    let mut expected = serde_json::to_string_pretty(&json_schema()).expect("schema serializes");
    expected.push('\n');
    assert_eq!(
        committed, expected,
        "regenerate with: cargo run -p azmuth-hld-domain --example export_schema"
    );
}

#[test]
fn rejects_invalid_id_label_and_version_shapes() {
    let codes = |json: &str| -> Vec<ErrorCode> {
        let graph: Graph = serde_json::from_str(json).expect("case parses");
        validate(graph)
            .expect_err("case must fail validation")
            .into_iter()
            .map(|error| error.code)
            .collect()
    };
    let graph_json = |schema_version: &str, id: &str, label: &str| {
        format!(
            r#"{{"schema_version":"{schema_version}","graph_id":"graph-case","revision":"rev-1","nodes":[{{"id":"{id}","kind":"service","label":"{label}","configuration":{{}}}}],"edges":[],"provenance":{{}}}}"#
        )
    };

    assert!(codes(&graph_json("0.1.0", "bad id", "ok")).contains(&ErrorCode::InvalidId));
    assert!(codes(&graph_json("0.1.0", "ok-node", "   ")).contains(&ErrorCode::InvalidLabel));
    assert!(codes(&graph_json("0.1", "ok-node", "ok")).contains(&ErrorCode::InvalidSchemaVersion));
    assert!(codes(&graph_json("1.0.0", "ok-node", "ok")).contains(&ErrorCode::UnknownMajorVersion));
    assert!(
        validate(
            serde_json::from_str::<Graph>(&graph_json("0.1.0", "ok-node", "ok")).expect("parses")
        )
        .is_ok()
    );
}

#[test]
fn a_signed_version_number_is_not_a_version() {
    for version in ["0.+1.0", "+0.1.0", "0.1.+0"] {
        let mut document: serde_json::Value = serde_json::from_str(
            &fs::read_to_string(contracts_dir().join("fixtures/valid/minimal.json"))
                .expect("fixture reads"),
        )
        .expect("fixture parses");
        document["schema_version"] = version.into();
        let errors = validate(serde_json::from_value::<Graph>(document).expect("case parses"))
            .expect_err("a sign is not part of a version");
        assert!(
            errors
                .iter()
                .any(|error| error.code == ErrorCode::InvalidSchemaVersion),
            "{version}: {errors:?}"
        );
    }
}
