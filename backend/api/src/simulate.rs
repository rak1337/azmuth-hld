use crate::{ApiState, is_json_content_type, run_cpu};
use axum::{
    Json,
    body::Bytes,
    extract::State,
    http::{HeaderMap, StatusCode},
    response::{IntoResponse, Response},
};
pub use azmuth_hld_engine::simulate::*;

/// Executes the stateless engine behind the HTTP transport.
pub async fn simulate_graph(
    State(state): State<ApiState>,
    headers: HeaderMap,
    body: Bytes,
) -> Response {
    if !is_json_content_type(&headers) {
        return simulate_graph_sync(headers, body);
    }
    run_cpu(state, move || simulate_graph_sync(headers, body)).await
}

fn simulate_graph_sync(headers: HeaderMap, body: Bytes) -> Response {
    if !is_json_content_type(&headers) {
        let response =
            SimulationResponse::unparseable("request content type must be application/json");
        return (StatusCode::UNSUPPORTED_MEDIA_TYPE, Json(response)).into_response();
    }
    (
        StatusCode::OK,
        Json(azmuth_hld_engine::simulate::execute(&body)),
    )
        .into_response()
}
