//! VisuLog API: transport and composition root.
//!
//! BOOT-001 provides only the process boundary and a liveness endpoint. Graph routes, persistence
//! and business logic are owned by later reviewed tasks. Domain semantics stay in `visulog-domain`;
//! this crate must not grow domain rules (ADR-0003).

use axum::{Json, Router, routing::get};
use serde::Serialize;

/// Service identifier reported by the liveness endpoint.
pub const SERVICE_NAME: &str = "visulog-api";

/// Default bind address for local development.
pub const DEFAULT_ADDR: &str = "127.0.0.1:8080";

/// Environment variable that overrides [`DEFAULT_ADDR`].
pub const ENV_ADDR: &str = "VISULOG_API_ADDR";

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

/// Builds the API router.
///
/// No graph, simulation or persistence route exists yet.
pub fn router() -> Router {
    Router::new()
        .route("/health", get(health))
        .layer(tower_http::trace::TraceLayer::new_for_http())
}
