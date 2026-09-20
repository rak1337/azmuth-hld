//! Parity tests for the semantic validation boundary.
//!
//! Every committed fixture is sent across the real router, so the endpoint's verdict is compared with
//! the domain's own truth rather than with a second implementation of the rules. This is also the
//! cross-process evidence the Codex review asked for: the bytes a browser would send are the bytes
//! these tests send.

use std::fs;
use std::path::{Path, PathBuf};

use axum::body::{Body, to_bytes};
use axum::http::{Request, StatusCode};
use azmuth_hld_api::{VALIDATE_PATH, router};
use azmuth_hld_domain::{MAX_DOCUMENT_BYTES, REPORT_VERSION};
use serde_json::{Value, json};
use tower::ServiceExt;

/// The six fixtures the committed JSON Schema cannot reject, because they break referential rules.
const SEMANTIC_ONLY: [&str; 6] = [
    "validate__containment_cycle.json",
    "validate__dangling_edge.json",
    "validate__duplicate_id.json",
    "validate__invalid_relationship_matrix.json",
    "validate__missing_parent.json",
    "validate__nesting_too_deep.json",
];

fn fixtures_dir(kind: &str) -> PathBuf {
    PathBuf::from(env!("CARGO_MANIFEST_DIR"))
        .join("..")
        .join("..")
        .join("packages")
        .join("contracts")
        .join("fixtures")
        .join(kind)
}

fn fixture_files(kind: &str) -> Vec<PathBuf> {
    let directory = fixtures_dir(kind);
    let mut paths: Vec<PathBuf> = fs::read_dir(&directory)
        .unwrap_or_else(|error| panic!("{} must be readable: {error}", directory.display()))
        .map(|entry| entry.expect("readable directory entry").path())
        .filter(|path| {
            path.extension()
                .is_some_and(|extension| extension == "json")
        })
        .collect();
    paths.sort();
    assert!(!paths.is_empty(), "no fixtures in {}", directory.display());
    paths
}

fn fixture_name(path: &Path) -> String {
    path.file_name()
        .and_then(|name| name.to_str())
        .expect("fixture name is UTF-8")
        .to_owned()
}

/// Posts a body through the real router and returns the status and the raw response text.
///
/// Framing failures (413, 415) do not carry a report, so this is the only helper that can inspect them.
async fn post_raw(body: Vec<u8>, content_type: Option<&str>) -> (StatusCode, String) {
    let mut builder = Request::builder().method("POST").uri(VALIDATE_PATH);
    if let Some(content_type) = content_type {
        builder = builder.header("content-type", content_type);
    }
    let request = builder.body(Body::from(body)).expect("request builds");
    let response = router().oneshot(request).await.expect("router responds");
    let status = response.status();
    let bytes = to_bytes(response.into_body(), 8 * 1024 * 1024)
        .await
        .expect("body reads");
    let text = String::from_utf8(bytes.to_vec()).expect("body is UTF-8");
    (status, text)
}

/// Posts a body and parses the report that every answered request is expected to carry.
async fn post(body: Vec<u8>, content_type: Option<&str>) -> (StatusCode, String, Value) {
    let (status, text) = post_raw(body, content_type).await;
    let value: Value = serde_json::from_str(&text).expect("report is JSON");
    (status, text, value)
}

async fn post_fixture(path: &PathBuf) -> (StatusCode, String, Value) {
    let body = fs::read(path).expect("fixture reads");
    post(body, Some("application/json")).await
}

fn error_codes(report: &Value) -> Vec<String> {
    report["errors"]
        .as_array()
        .expect("errors array")
        .iter()
        .filter_map(|error| error["code"].as_str().map(str::to_owned))
        .collect()
}

#[test]
fn the_report_contract_version_is_stated() {
    assert_eq!(REPORT_VERSION, "0.1.0");
}

#[tokio::test]
async fn valid_fixtures_are_accepted() {
    for path in fixture_files("valid") {
        let (status, _text, report) = post_fixture(&path).await;
        assert_eq!(
            status,
            StatusCode::OK,
            "{} must be accepted",
            fixture_name(&path)
        );
        assert_eq!(report["outcome"], "valid", "{}", fixture_name(&path));
        assert_eq!(error_codes(&report), Vec::<String>::new());
        assert_eq!(report["report_version"], REPORT_VERSION);
        assert!(
            report["contract_version_seen"].is_string(),
            "{} must report the version it read",
            fixture_name(&path)
        );
    }
}

#[tokio::test]
async fn every_invalid_fixture_is_rejected_by_the_authoritative_rules() {
    for path in fixture_files("invalid") {
        let name = fixture_name(&path);
        let (status, _text, report) = post_fixture(&path).await;
        assert_eq!(
            status,
            StatusCode::OK,
            "{name} is a validation result, not a framing failure"
        );

        if name.starts_with("parse__") {
            assert_eq!(report["outcome"], "unparseable", "{name}");
            assert_eq!(error_codes(&report), vec!["MALFORMED_DOCUMENT"]);
            continue;
        }

        let expected = name
            .strip_prefix("validate__")
            .and_then(|rest| rest.strip_suffix(".json"))
            .unwrap_or_else(|| panic!("{name} must follow the fixture naming convention"))
            .to_uppercase();
        assert_eq!(report["outcome"], "invalid", "{name}");
        assert!(
            error_codes(&report).contains(&expected),
            "{name} must report {expected}, got {:?}",
            error_codes(&report)
        );
    }
}

#[tokio::test]
async fn the_six_schema_accepted_fixtures_are_rejected_here() {
    // The point of R07b: the committed JSON Schema accepts these, so only the Rust validator can
    // refuse them. If this test ever fails, the boundary is not closing the gap it exists for.
    for name in SEMANTIC_ONLY {
        let path = fixtures_dir("invalid").join(name);
        let (status, _text, report) = post_fixture(&path).await;

        assert_eq!(status, StatusCode::OK, "{name}");
        assert_eq!(
            report["outcome"], "invalid",
            "{name} must be rejected by the boundary"
        );
        assert!(!error_codes(&report).is_empty(), "{name} must explain why");
    }
}

#[tokio::test]
async fn an_oversized_body_is_refused_without_being_parsed() {
    let body = vec![b' '; MAX_DOCUMENT_BYTES + 1];
    let (status, text) = post_raw(body, Some("application/json")).await;

    // Framing failures are the only responses that carry no report: the body was never read.
    assert_eq!(status, StatusCode::PAYLOAD_TOO_LARGE);
    assert!(
        serde_json::from_str::<Value>(&text).is_err(),
        "an oversized body must be refused before it is interpreted"
    );
}

#[tokio::test]
async fn a_non_json_content_type_is_refused() {
    let (status, _text, report) = post(b"{}".to_vec(), Some("text/plain")).await;

    assert_eq!(status, StatusCode::UNSUPPORTED_MEDIA_TYPE);
    assert_eq!(report["outcome"], "unparseable");
    assert_eq!(error_codes(&report), vec!["MALFORMED_DOCUMENT"]);
}

#[tokio::test]
async fn an_unreadable_body_is_reported_without_echoing_it() {
    let body = b"this is not json and must never come back".to_vec();
    let (status, text, report) = post(body, Some("application/json")).await;

    assert_eq!(status, StatusCode::OK);
    assert_eq!(report["outcome"], "unparseable");
    assert!(
        !text.contains("must never come back"),
        "the response must not repeat the submitted body"
    );
}

#[tokio::test]
async fn errors_never_echo_field_values() {
    let minimal = fs::read(fixtures_dir("valid").join("minimal.json")).expect("fixture reads");
    let mut document: Value = serde_json::from_slice(&minimal).expect("fixture is JSON");
    let canary = "CANARY-VALUE-9f3a";
    document["nodes"][0]["label"] = json!(canary);
    // Break a referential rule so the boundary has something to report.
    document["edges"][0]["target"] = json!("db-missing");

    let body = serde_json::to_vec(&document).expect("document serializes");
    let (status, text, report) = post(body, Some("application/json")).await;

    assert_eq!(status, StatusCode::OK);
    assert_eq!(report["outcome"], "invalid");
    assert!(error_codes(&report).contains(&"DANGLING_EDGE".to_owned()));
    assert!(
        !text.contains(canary),
        "an error must name a rule, a path and at most an identifier — never a field value"
    );
}

#[tokio::test]
async fn identical_requests_produce_identical_reports() {
    let body = fs::read(fixtures_dir("invalid").join("validate__duplicate_id.json"))
        .expect("fixture reads");

    let (_, first, _) = post(body.clone(), Some("application/json")).await;
    let (_, second, _) = post(body, Some("application/json")).await;

    assert_eq!(
        first, second,
        "the boundary must be deterministic and stateless"
    );
}
