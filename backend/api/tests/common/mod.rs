//! Request helpers shared by the simulate and capacity route tests.
#![allow(dead_code)] // Each test file compiles its own copy and uses part of it.

use std::fs;
use std::path::PathBuf;

use axum::body::{Body, to_bytes};
use axum::http::{Request, StatusCode};
use azmuth_hld_api::router;
use serde_json::{Value, json};
use tower::ServiceExt;

pub fn fixture_path() -> PathBuf {
    PathBuf::from(env!("CARGO_MANIFEST_DIR"))
        .join("tests")
        .join("fixtures")
        .join("ui-002-example.json")
}

/// The real example document, read from the committed fixture.
pub fn example_graph() -> Value {
    let bytes = fs::read(fixture_path()).expect("the example fixture reads");
    serde_json::from_slice(&bytes).expect("the example fixture is JSON")
}

/// A graph document with the given nodes and edges and a minimal valid provenance block.
pub fn graph_with(nodes: Value, edges: Value) -> Value {
    json!({
        "schema_version": "0.1.0",
        "graph_id": "graph-test",
        "revision": "rev-0001",
        "nodes": nodes,
        "edges": edges,
        "provenance": {
            "sources": [{ "kind": "human", "reference": "API test" }]
        }
    })
}

/// Posts a body through the real router and returns the status and the raw response text.
pub async fn post_raw(
    path: &str,
    body: Vec<u8>,
    content_type: Option<&str>,
) -> (StatusCode, String) {
    let mut builder = Request::builder().method("POST").uri(path);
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

/// Posts a JSON body and parses the single response shape.
pub async fn post_json(path: &str, body: Vec<u8>) -> (StatusCode, Value) {
    let (status, text) = post_raw(path, body, Some("application/json")).await;
    let value: Value = serde_json::from_str(&text).expect("response is JSON");
    (status, value)
}
