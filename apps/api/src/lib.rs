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

use axum::body::Bytes;
use axum::extract::DefaultBodyLimit;
use axum::http::{HeaderMap, StatusCode, header::CONTENT_TYPE};
use axum::response::{IntoResponse, Response};
use axum::routing::{get, post};
use axum::{Json, Router};
use azmuth_hld_domain::{Graph, MAX_DOCUMENT_BYTES, ValidationReport, validate};
use serde::Serialize;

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
pub async fn validate_graph(headers: HeaderMap, body: Bytes) -> Response {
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
    Router::new()
        .route("/health", get(health))
        .route(VALIDATE_PATH, post(validate_graph))
        .route(SIMULATE_PATH, post(simulate_graph))
        .route(CAPACITY_PATH, post(capacity_graph))
        .layer(DefaultBodyLimit::max(MAX_DOCUMENT_BYTES))
        .layer(tower_http::trace::TraceLayer::new_for_http())
}
