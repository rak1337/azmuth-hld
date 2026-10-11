//! Access denial, configuration and shared request-budget regression tests.
use axum::{
    body::Body,
    http::{Request, StatusCode},
};
use azmuth_hld_api::{AccessPolicy, router_with_access};
use tower::ServiceExt;

const TOKEN: &str = "abcdefghijklmnopqrstuvwxyz0123456789";

#[tokio::test]
async fn credentials_are_required_before_all_graph_handlers() {
    let app = router_with_access(AccessPolicy::new(Some(TOKEN.to_owned()), 10).unwrap());
    for path in ["/graphs/validate", "/graphs/simulate", "/graphs/capacity"] {
        for credential in [None, Some("Bearer wrong"), Some("Basic irrelevant")] {
            let mut request = Request::builder().method("POST").uri(path);
            if let Some(value) = credential {
                request = request.header("Authorization", value);
            }
            let response = app
                .clone()
                .oneshot(request.body(Body::empty()).unwrap())
                .await
                .unwrap();
            assert_eq!(response.status(), StatusCode::UNAUTHORIZED);
            assert_eq!(response.headers()["www-authenticate"], "Bearer");
        }
    }
    let response = app
        .oneshot(
            Request::builder()
                .uri("/health")
                .body(Body::empty())
                .unwrap(),
        )
        .await
        .unwrap();
    assert_eq!(response.status(), StatusCode::OK);
}

#[tokio::test]
async fn budget_is_shared_between_routes_and_health_does_not_consume_it() {
    let app = router_with_access(AccessPolicy::new(Some(TOKEN.to_owned()), 1).unwrap());
    let health = app
        .clone()
        .oneshot(
            Request::builder()
                .uri("/health")
                .body(Body::empty())
                .unwrap(),
        )
        .await
        .unwrap();
    assert_eq!(health.status(), StatusCode::OK);
    let first = app
        .clone()
        .oneshot(
            Request::builder()
                .method("POST")
                .uri("/graphs/validate")
                .header("Authorization", format!("Bearer {TOKEN}"))
                .body(Body::empty())
                .unwrap(),
        )
        .await
        .unwrap();
    assert_eq!(first.status(), StatusCode::UNSUPPORTED_MEDIA_TYPE);
    let second = app
        .oneshot(
            Request::builder()
                .method("POST")
                .uri("/graphs/simulate")
                .header("Authorization", format!("Bearer {TOKEN}"))
                .body(Body::empty())
                .unwrap(),
        )
        .await
        .unwrap();
    assert_eq!(second.status(), StatusCode::TOO_MANY_REQUESTS);
    assert_eq!(second.headers()["retry-after"], "60");
}

#[test]
fn invalid_configuration_is_rejected() {
    assert!(AccessPolicy::new(Some(String::new()), 60).is_err());
    assert!(AccessPolicy::new(Some(" ".repeat(32)), 60).is_err());
    assert!(AccessPolicy::new(None, 0).is_err());
    assert!(AccessPolicy::new(None, 10_001).is_err());
}

#[tokio::test]
async fn duplicate_credentials_are_denied_without_consuming_budget() {
    let app = router_with_access(AccessPolicy::new(Some(TOKEN.to_owned()), 1).unwrap());
    let response = app
        .clone()
        .oneshot(
            Request::builder()
                .method("POST")
                .uri("/graphs/validate")
                .header("Authorization", format!("Bearer {TOKEN}"))
                .header("Authorization", format!("Bearer {TOKEN}"))
                .body(Body::empty())
                .unwrap(),
        )
        .await
        .unwrap();
    assert_eq!(response.status(), StatusCode::UNAUTHORIZED);
    let response = app
        .oneshot(
            Request::builder()
                .method("POST")
                .uri("/graphs/validate")
                .header("Authorization", format!("Bearer {TOKEN}"))
                .body(Body::empty())
                .unwrap(),
        )
        .await
        .unwrap();
    assert_eq!(response.status(), StatusCode::UNSUPPORTED_MEDIA_TYPE);
}

#[tokio::test]
async fn concurrent_requests_cannot_exceed_shared_budget() {
    let app = router_with_access(AccessPolicy::new(None, 7).unwrap());
    let mut tasks = tokio::task::JoinSet::new();
    for _ in 0..40 {
        let app = app.clone();
        tasks.spawn(async move {
            app.oneshot(
                Request::builder()
                    .method("POST")
                    .uri("/graphs/validate")
                    .body(Body::empty())
                    .unwrap(),
            )
            .await
            .unwrap()
            .status()
        });
    }
    let mut admitted = 0;
    let mut limited = 0;
    while let Some(result) = tasks.join_next().await {
        match result.unwrap() {
            StatusCode::UNSUPPORTED_MEDIA_TYPE => admitted += 1,
            StatusCode::TOO_MANY_REQUESTS => limited += 1,
            status => panic!("unexpected status: {status}"),
        }
    }
    assert_eq!((admitted, limited), (7, 33));
}
