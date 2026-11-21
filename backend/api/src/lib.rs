//! Azmuth HLD API: transport and composition root.
//!
//! Domain semantics stay in `azmuth-hld-domain` and simulation semantics stay in
//! `azmuth-hld-simulation`; this crate owns transport, bounds and composition only (ADR-0003), and
//! must not grow domain or model rules. Beyond the liveness endpoint it exposes three stateless routes:
//! `POST /graphs/validate`, which runs the authoritative validator so a browser never has to
//! approximate the contract with a schema-shaped substitute, `POST /graphs/simulate`, which derives
//! and executes a queueing network from a graph plus explicit run inputs and returns every number the
//! engine reported, and `POST /graphs/capacity`, which sweeps the same model across a declared range
//! of offered loads and returns the modelled saturation, headroom and re-simulated scaling guidance.

use std::sync::Arc;

use axum::body::Bytes;
use axum::extract::DefaultBodyLimit;
use axum::extract::State;
use axum::http::{HeaderMap, HeaderValue, StatusCode, header::CONTENT_TYPE, header::RETRY_AFTER};
use axum::response::{IntoResponse, Response};
use axum::routing::{get, post};
use axum::{Json, Router};
use azmuth_hld_domain::{Graph, MAX_DOCUMENT_BYTES, ValidationReport, validate};
use serde::Serialize;
use std::sync::atomic::{AtomicBool, Ordering};
use std::time::Duration;
use tokio::sync::Semaphore;

mod security;
pub use security::AccessPolicy;

mod capacity;
mod simulate;

pub use capacity::{
    CAPACITY_PATH, CAPACITY_REPORT_VERSION, CapacityBounds, CapacityRequest, CapacityResponse,
    MAX_CAPACITY_SWEEP_POINTS, MAX_SWEEP_SCHEDULED_ARRIVALS, capacity_graph,
};
pub use simulate::{
    AppliedCap, MAX_BUCKETS, MAX_RETAINED_TRACE_EVENTS, MAX_RUN_DURATION_MS,
    MAX_SCHEDULED_ARRIVALS, Refusal, RefusalCode, SIMULATE_PATH, SIMULATION_REPORT_VERSION,
    SimulateRequest, SimulationOutcome, SimulationResponse, TransportBounds, ValidatorFailure,
    simulate_graph,
};

/// Service identifier reported by the liveness endpoint.
pub const SERVICE_NAME: &str = "azmuth-hld-api";

/// Default bind address for local development.
pub const DEFAULT_ADDR: &str = "127.0.0.1:8080";

/// Environment variable that overrides [`DEFAULT_ADDR`].
pub const ENV_ADDR: &str = "AZMUTH_HLD_API_ADDR";

/// Path of the semantic validation route.
pub const VALIDATE_PATH: &str = "/graphs/validate";

/// CPU jobs run concurrently by one local API process.
pub const MAX_CONCURRENT_CPU_JOBS: usize = 2;

/// How long a CPU request waits for a free job before it is refused with 503. A short wait absorbs a
/// burst of requests (a page prefetching several runs) without letting a queue grow unbounded.
pub const ADMISSION_WAIT: Duration = Duration::from_secs(10);

/// Shared transport admission state; every CPU route uses the same budget.
#[derive(Clone)]
pub struct ApiState {
    cpu_jobs: Arc<Semaphore>,
    wait: Duration,
}

impl Default for ApiState {
    fn default() -> Self {
        Self {
            cpu_jobs: Arc::new(Semaphore::new(MAX_CONCURRENT_CPU_JOBS)),
            wait: ADMISSION_WAIT,
        }
    }
}

/// Raised when the HTTP future is dropped, so a worker whose caller went away can stop early.
struct Abandon(Arc<AtomicBool>);

impl Drop for Abandon {
    fn drop(&mut self) {
        self.0.store(true, Ordering::Relaxed);
    }
}

/// Executes admitted CPU work without occupying an async runtime worker. The work is told when its
/// caller has gone; work that can stop early (a simulation) then frees its job sooner.
async fn run_cpu<F>(state: ApiState, work: F) -> Response
where
    F: FnOnce(&AtomicBool) -> Response + Send + 'static,
{
    let permit = match tokio::time::timeout(state.wait, state.cpu_jobs.acquire_owned()).await {
        Ok(Ok(permit)) => permit,
        _ => {
            let mut response =
                (StatusCode::SERVICE_UNAVAILABLE, "CPU job budget is full").into_response();
            response
                .headers_mut()
                .insert(RETRY_AFTER, HeaderValue::from_static("1"));
            return response;
        }
    };
    let abandoned = Arc::new(AtomicBool::new(false));
    let _abandon = Abandon(abandoned.clone());
    match tokio::task::spawn_blocking(move || {
        // The worker owns the permit even if the HTTP future is cancelled.
        let _permit = permit;
        work(&abandoned)
    })
    .await
    {
        Ok(response) => response,
        Err(error) => {
            tracing::error!(%error, "CPU job failed");
            (StatusCode::INTERNAL_SERVER_ERROR, "CPU job failed").into_response()
        }
    }
}

/// Liveness response for the process boundary.
///
/// This is a bootstrap transport type, not part of the reviewed System Graph contract. It exists so
/// the browser shell can prove the boundary works.
#[derive(Debug, Clone, Serialize)]
pub struct HealthResponse {
    /// Liveness marker. It does not check dependencies and is not a readiness signal.
    pub status: &'static str,
    /// Service identifier.
    pub service: &'static str,
    /// Crate version of the running service.
    pub version: &'static str,
}

/// Liveness handler.
pub async fn health() -> Json<HealthResponse> {
    Json(HealthResponse {
        status: "ok",
        service: SERVICE_NAME,
        version: env!("CARGO_PKG_VERSION"),
    })
}

/// Reports whether the request declares a JSON body.
pub(crate) fn is_json_content_type(headers: &HeaderMap) -> bool {
    headers
        .get(CONTENT_TYPE)
        .and_then(|value| value.to_str().ok())
        .is_some_and(|value| {
            value
                .split(';')
                .next()
                .is_some_and(|kind| kind.trim().eq_ignore_ascii_case("application/json"))
        })
}

/// Validates one submitted System Graph document with the authoritative rules.
///
/// The declared body limit is applied by the router, so an oversized body is refused with 413 before
/// this handler can read it. Whenever the handler answers, it answers with a [`ValidationReport`]: a
/// body that cannot be read is a report with the `unparseable` outcome rather than a second error
/// shape, so a browser has exactly one response shape to handle. Only framing failures deviate in
/// status code — 413 for an oversized body and 415 for a non-JSON content type.
///
/// The route is stateless: it holds no document, writes nothing and cannot partially apply anything.
pub async fn validate_graph(
    State(state): State<ApiState>,
    headers: HeaderMap,
    body: Bytes,
) -> Response {
    if !is_json_content_type(&headers) {
        return validate_graph_sync(headers, body);
    }
    run_cpu(state, move |_| validate_graph_sync(headers, body)).await
}

fn validate_graph_sync(headers: HeaderMap, body: Bytes) -> Response {
    if !is_json_content_type(&headers) {
        let report = ValidationReport::unparseable("request content type must be application/json");
        return (StatusCode::UNSUPPORTED_MEDIA_TYPE, Json(report)).into_response();
    }

    let report = match serde_json::from_slice::<Graph>(&body) {
        Ok(graph) => {
            let contract_version_seen = graph.schema_version.clone();
            match validate(graph) {
                Ok(_) => ValidationReport::valid(contract_version_seen),
                Err(errors) => ValidationReport::invalid(contract_version_seen, errors),
            }
        }
        // States only where reading stopped: a parse failure can occur anywhere in untrusted input, so
        // the body is never repeated.
        Err(error) => ValidationReport::unparseable(format!(
            "document could not be read as a System Graph JSON document (line {}, column {})",
            error.line(),
            error.column()
        )),
    };

    // Counts and an outcome only. Document content never reaches the log.
    tracing::info!(
        outcome = ?report.outcome,
        errors = report.errors.len(),
        "validated a graph document"
    );

    (StatusCode::OK, Json(report)).into_response()
}

/// Builds the API router.
///
/// Four routes exist: liveness, stateless validation, stateless simulation and stateless capacity
/// analysis. No graph storage, mutation or persistence route exists, and none is planned here.
pub fn router() -> Router {
    router_with_state(ApiState::default())
}

/// Build a local router with graph-route access controls; health remains a liveness endpoint.
pub fn router_with_access(policy: AccessPolicy) -> Router {
    router_with_state(ApiState::default()).layer(axum::middleware::from_fn_with_state(
        policy,
        security::admit,
    ))
}

fn router_with_state(state: ApiState) -> Router {
    Router::new()
        .route("/health", get(health))
        .route(VALIDATE_PATH, post(validate_graph))
        .route(SIMULATE_PATH, post(simulate_graph))
        .route(CAPACITY_PATH, post(capacity_graph))
        .with_state(state)
        .layer(DefaultBodyLimit::max(MAX_DOCUMENT_BYTES))
        .layer(tower_http::trace::TraceLayer::new_for_http())
}

#[cfg(test)]
mod cpu_tests {
    use std::sync::{Arc, mpsc};

    use axum::body::Body;
    use axum::http::{Request, StatusCode, header::RETRY_AFTER};
    use axum::response::IntoResponse;
    use azmuth_hld_domain::MAX_DOCUMENT_BYTES;
    use std::sync::atomic::Ordering;
    use std::time::Duration;
    use tokio::sync::{Semaphore, oneshot};
    use tower::ServiceExt;

    use super::{
        ApiState, CAPACITY_PATH, SIMULATE_PATH, VALIDATE_PATH, router_with_state, run_cpu,
    };

    #[tokio::test]
    async fn all_cpu_routes_share_admission_and_health_stays_available() {
        let state = ApiState {
            cpu_jobs: Arc::new(Semaphore::new(1)),
            wait: Duration::ZERO,
        };
        let _held = state
            .cpu_jobs
            .clone()
            .try_acquire_owned()
            .expect("permit held");
        let router = router_with_state(state);

        for path in [VALIDATE_PATH, SIMULATE_PATH, CAPACITY_PATH] {
            let request = Request::builder()
                .method("POST")
                .uri(path)
                .header("content-type", "application/json")
                .body(Body::from("{}"))
                .expect("request builds");
            let response = router
                .clone()
                .oneshot(request)
                .await
                .expect("route responds");
            assert_eq!(response.status(), StatusCode::SERVICE_UNAVAILABLE, "{path}");
            assert_eq!(
                response.headers().get(RETRY_AFTER).expect("retry hint"),
                "1"
            );

            let wrong_type = Request::builder()
                .method("POST")
                .uri(path)
                .header("content-type", "text/plain")
                .body(Body::from("{}"))
                .expect("request builds");
            let response = router
                .clone()
                .oneshot(wrong_type)
                .await
                .expect("route responds");
            assert_eq!(
                response.status(),
                StatusCode::UNSUPPORTED_MEDIA_TYPE,
                "{path}"
            );

            let oversized = Request::builder()
                .method("POST")
                .uri(path)
                .header("content-type", "application/json")
                .body(Body::from(vec![b' '; MAX_DOCUMENT_BYTES + 1]))
                .expect("request builds");
            let response = router
                .clone()
                .oneshot(oversized)
                .await
                .expect("route responds");
            assert_eq!(response.status(), StatusCode::PAYLOAD_TOO_LARGE, "{path}");
        }

        let health = Request::builder()
            .uri("/health")
            .body(Body::empty())
            .expect("request builds");
        let response =
            tokio::time::timeout(std::time::Duration::from_secs(2), router.oneshot(health))
                .await
                .expect("health is responsive")
                .expect("health responds");
        assert_eq!(response.status(), StatusCode::OK);
    }

    #[tokio::test]
    async fn cancelled_caller_does_not_release_a_running_worker_permit() {
        let state = ApiState {
            cpu_jobs: Arc::new(Semaphore::new(1)),
            wait: Duration::ZERO,
        };
        let (started_tx, started_rx) = oneshot::channel();
        let (release_tx, release_rx) = mpsc::channel();
        let caller = tokio::spawn(run_cpu(state.clone(), move |_| {
            let _ = started_tx.send(());
            release_rx.recv().expect("worker is released");
            StatusCode::OK.into_response()
        }));
        started_rx.await.expect("worker started");
        caller.abort();
        let _ = caller.await;

        let response = run_cpu(state, |_| StatusCode::OK.into_response()).await;
        assert_eq!(response.status(), StatusCode::SERVICE_UNAVAILABLE);
        release_tx.send(()).expect("worker is released");
    }

    #[tokio::test]
    async fn a_request_waits_briefly_for_a_job_to_free() {
        let state = ApiState {
            cpu_jobs: Arc::new(Semaphore::new(1)),
            wait: Duration::from_secs(5),
        };
        let held = state
            .cpu_jobs
            .clone()
            .try_acquire_owned()
            .expect("permit held");
        let waiting = tokio::spawn(run_cpu(state, |_| StatusCode::OK.into_response()));
        tokio::time::sleep(Duration::from_millis(50)).await;
        drop(held);
        let response = waiting.await.expect("caller finishes");
        assert_eq!(response.status(), StatusCode::OK);
    }

    #[tokio::test]
    async fn work_learns_when_its_caller_has_gone() {
        let state = ApiState {
            cpu_jobs: Arc::new(Semaphore::new(1)),
            wait: Duration::ZERO,
        };
        let (started_tx, started_rx) = oneshot::channel();
        let (seen_tx, seen_rx) = mpsc::channel();
        let caller = tokio::spawn(run_cpu(state.clone(), move |abandoned| {
            let _ = started_tx.send(());
            while !abandoned.load(Ordering::Relaxed) {
                std::thread::yield_now();
            }
            let _ = seen_tx.send(());
            StatusCode::OK.into_response()
        }));
        started_rx.await.expect("worker started");
        caller.abort();
        let _ = caller.await;
        tokio::task::spawn_blocking(move || {
            seen_rx.recv_timeout(std::time::Duration::from_secs(5))
        })
        .await
        .expect("waits")
        .expect("worker saw its caller leave");
    }
}
