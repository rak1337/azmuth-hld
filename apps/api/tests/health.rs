//! Integration tests for the BOOT-001 process boundary.

use axum::body::{Body, to_bytes};
use axum::http::{Request, StatusCode};
use azmuth_hld_api::{SERVICE_NAME, router};
use tower::ServiceExt;

#[tokio::test]
async fn health_returns_typed_json() {
    let response = router()
        .oneshot(
            Request::builder()
                .uri("/health")
                .body(Body::empty())
                .expect("request builds"),
        )
        .await
        .expect("router responds");

    assert_eq!(response.status(), StatusCode::OK);
    assert_eq!(
        response
            .headers()
            .get("content-type")
            .and_then(|value| value.to_str().ok()),
        Some("application/json")
    );

    let bytes = to_bytes(response.into_body(), 64 * 1024)
        .await
        .expect("body reads");
    let body: serde_json::Value = serde_json::from_slice(&bytes).expect("body is JSON");

    assert_eq!(body["status"], "ok");
    assert_eq!(body["service"], SERVICE_NAME);
    assert_eq!(body["version"], env!("CARGO_PKG_VERSION"));
}

#[tokio::test]
async fn unknown_route_is_not_found() {
    let response = router()
        .oneshot(
            Request::builder()
                .uri("/graph")
                .body(Body::empty())
                .expect("request builds"),
        )
        .await
        .expect("router responds");

    assert_eq!(response.status(), StatusCode::NOT_FOUND);
}
