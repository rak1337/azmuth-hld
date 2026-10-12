//! `POST /graphs/capacity`: transport and composition for one load sweep and capacity analysis.
//!
//! This module is transport and composition only (ADR-0003). It reads one JSON body, applies the
//! transport bounds this boundary declares, hands the graph, the run inputs, the sweep and the
//! thresholds to [`analyse`], and returns what the analysis reported. It computes no metric, derives no
//! model of its own and advises nothing the analysis did not re-simulate.
//!
//! The route is bounded exactly as `/graphs/simulate` is — body, duration, scheduled arrivals,
//! retained trace events and bucket count — plus a tighter cap on sweep length and a cap on the total
//! arrivals a whole sweep may schedule, so one request cannot demand unbounded work. Every cap is
//! refused, never clamped, and the cap that bound a request is named with its limit and observed
//! value.
//!
//! Framing failures are separate from semantic ones, exactly as at the other two routes: a body over
//! the declared limit is refused with 413 before the handler can read it, and a non-JSON content type
//! with 415. Every answered request carries one response shape with an `outcome` discriminator. A
//! refusal never carries metrics.

use axum::Json;
use axum::body::Bytes;
use axum::extract::State;
use axum::http::{HeaderMap, StatusCode};
use axum::response::{IntoResponse, Response};
use azmuth_hld_domain::{Graph, MAX_DOCUMENT_BYTES};
use azmuth_hld_simulation::{
    AnalysisInputs, CapacityError, CapacityReport, CapacityRunInputs, LoadSweep, MAX_SWEEP_POINTS,
    MODEL_VERSION, NOT_MODELLED, analyse, domain_contract_version, from_graph, scheduled_arrivals,
};
use serde::{Deserialize, Serialize};

use crate::simulate::{
    AppliedCap, MAX_BUCKETS, MAX_RETAINED_TRACE_EVENTS, MAX_RUN_DURATION_MS,
    MAX_SCHEDULED_ARRIVALS, Refusal, RefusalCode, SimulationOutcome, refusal_from_model_error,
};
use crate::{ApiState, is_json_content_type, run_cpu};

/// Path of the capacity route.
pub const CAPACITY_PATH: &str = "/graphs/capacity";

/// Version of the capacity response contract.
///
/// It is separate from the graph `schema_version`, the simulation model version and the simulate
/// report version: the analysis shape and the engine semantics version independently.
pub const CAPACITY_REPORT_VERSION: &str = "0.1.0";

/// Most points one sweep may declare, mirroring the analysis's own structural bound.
pub const MAX_CAPACITY_SWEEP_POINTS: usize = MAX_SWEEP_POINTS;

/// Most request-arrivals one whole sweep may schedule, summed over every point and every ingress.
///
/// The per-run cap is [`MAX_SCHEDULED_ARRIVALS`]; this is the bound that keeps a full sweep from
/// multiplying it by the sweep length.
pub const MAX_SWEEP_SCHEDULED_ARRIVALS: u64 = 4_000_000;

/// One capacity request: the graph, the run inputs, the sweep and the analysis thresholds.
///
/// Nothing is defaulted silently: `run` deliberately carries no arrival interval, because the sweep
/// supplies one per point. A body that declares `arrival_interval_ms` is a body that cannot be read,
/// so there is no input the caller sends that the analysis ignores.
#[derive(Debug, Clone, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct CapacityRequest {
    /// The System Graph document to sweep.
    pub graph: Graph,
    /// Demand, service times, budgets and determinism inputs, without an arrival interval.
    pub run: CapacityRunInputs,
    /// The loads to sweep.
    pub sweep: LoadSweep,
    /// The thresholds and budgets the sweep is judged against.
    pub analysis: AnalysisInputs,
}

/// The transport bounds this boundary declares, echoed so a caller can see them without reading code.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
pub struct CapacityBounds {
    /// Largest accepted request body, in bytes.
    pub max_body_bytes: usize,
    /// Longest declared simulated window, in milliseconds.
    pub max_duration_ms: u64,
    /// Most scheduled request-arrivals per point, summed over every ingress.
    pub max_scheduled_arrivals: u64,
    /// Most scheduled request-arrivals across a whole sweep, summed over every point.
    pub max_sweep_scheduled_arrivals: u64,
    /// Most trace events one request may ask the engine to retain.
    pub max_retained_trace_events: u64,
    /// Most declared time buckets.
    pub max_buckets: u64,
    /// Most points one sweep may declare.
    pub max_sweep_points: usize,
}

impl CapacityBounds {
    /// The bounds as compiled.
    pub const fn declared() -> Self {
        Self {
            max_body_bytes: MAX_DOCUMENT_BYTES,
            max_duration_ms: MAX_RUN_DURATION_MS,
            max_scheduled_arrivals: MAX_SCHEDULED_ARRIVALS,
            max_sweep_scheduled_arrivals: MAX_SWEEP_SCHEDULED_ARRIVALS,
            max_retained_trace_events: MAX_RETAINED_TRACE_EVENTS,
            max_buckets: MAX_BUCKETS,
            max_sweep_points: MAX_CAPACITY_SWEEP_POINTS,
        }
    }
}

/// The single response shape every answered capacity request carries.
#[derive(Debug, Clone, Serialize)]
pub struct CapacityResponse {
    /// Version of this response contract.
    pub report_version: &'static str,
    /// What the boundary decided.
    pub outcome: SimulationOutcome,
    /// Simulation model version that produced the result.
    pub model_version: &'static str,
    /// Domain contract version this service was compiled against.
    pub contract_version: &'static str,
    /// `schema_version` read from the submitted graph, or `None` when it could not be read.
    pub contract_version_seen: Option<String>,
    /// The transport bounds in force.
    pub bounds: CapacityBounds,
    /// Every transport cap that actually bound this request.
    pub caps_applied: Vec<AppliedCap>,
    /// What was explicitly not modelled. Always stated, so no approximation is silent.
    pub not_modelled: Vec<&'static str>,
    /// The refusal, when the outcome is `refused` or `unparseable`.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub refusal: Option<Refusal>,
    /// The capacity report, when the outcome is `completed`. Absent on every refusal.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub result: Option<CapacityReport>,
}

impl CapacityResponse {
    /// Reports a refusal, which carries no metrics.
    fn refused(contract_version_seen: Option<String>, refusal: Refusal) -> Self {
        Self {
            report_version: CAPACITY_REPORT_VERSION,
            outcome: SimulationOutcome::Refused,
            model_version: MODEL_VERSION,
            contract_version: domain_contract_version(),
            contract_version_seen,
            bounds: CapacityBounds::declared(),
            caps_applied: refusal.cap.map_or_else(Vec::new, |cap| {
                vec![AppliedCap {
                    cap,
                    limit: refusal.limit.unwrap_or(0),
                    observed: refusal.observed.unwrap_or(0),
                }]
            }),
            not_modelled: NOT_MODELLED.to_vec(),
            refusal: Some(refusal),
            result: None,
        }
    }

    /// Reports a body that could not be read.
    fn unparseable(message: impl Into<String>) -> Self {
        let refusal = Refusal::new(RefusalCode::Unparseable, message);
        Self {
            report_version: CAPACITY_REPORT_VERSION,
            outcome: SimulationOutcome::Unparseable,
            model_version: MODEL_VERSION,
            contract_version: domain_contract_version(),
            contract_version_seen: None,
            bounds: CapacityBounds::declared(),
            caps_applied: Vec::new(),
            not_modelled: NOT_MODELLED.to_vec(),
            refusal: Some(refusal),
            result: None,
        }
    }

    /// Reports a completed analysis.
    fn completed(contract_version_seen: String, result: CapacityReport) -> Self {
        Self {
            report_version: CAPACITY_REPORT_VERSION,
            outcome: SimulationOutcome::Completed,
            model_version: MODEL_VERSION,
            contract_version: domain_contract_version(),
            contract_version_seen: Some(contract_version_seen),
            bounds: CapacityBounds::declared(),
            caps_applied: Vec::new(),
            not_modelled: NOT_MODELLED.to_vec(),
            refusal: None,
            result: Some(result),
        }
    }
}

/// Maps a capacity refusal onto its typed transport discriminator.
///
/// The match is exhaustive, so a new analysis refusal cannot reach a caller without a stable code
/// being chosen for it here.
fn refusal_from_capacity_error(error: &CapacityError) -> Refusal {
    match error {
        CapacityError::Model(error) => refusal_from_model_error(error),
        CapacityError::EmptySweep => Refusal::new(RefusalCode::SweepEmpty, error.to_string()),
        CapacityError::TooManyPoints { points, limit } => Refusal::over_limit(
            RefusalCode::SweepOverLimit,
            "sweep",
            "sweep_points",
            *limit as u64,
            *points as u64,
        ),
        CapacityError::ZeroRate { .. } => Refusal::new(RefusalCode::ZeroRate, error.to_string()),
        CapacityError::ZeroStep => Refusal::new(RefusalCode::ZeroStep, error.to_string()),
        CapacityError::RateOutOfBounds { .. } => {
            Refusal::new(RefusalCode::RateOutOfBounds, error.to_string())
        }
        CapacityError::SweepNotIncreasing { .. } => {
            Refusal::new(RefusalCode::SweepNotIncreasing, error.to_string())
        }
        CapacityError::ThresholdOutOfBounds { .. } => {
            Refusal::new(RefusalCode::ThresholdOutOfBounds, error.to_string())
        }
        CapacityError::ToleranceOutOfBounds { .. } => {
            Refusal::new(RefusalCode::ToleranceOutOfBounds, error.to_string())
        }
        CapacityError::NoBudgetDeclared => {
            Refusal::new(RefusalCode::NoBudgetDeclared, error.to_string())
        }
        CapacityError::EngineRefused { .. } => {
            Refusal::new(RefusalCode::EngineRefused, error.to_string())
        }
    }
}

/// Answers one refusal with the single response shape.
fn refusal_response(contract_version_seen: Option<String>, refusal: Refusal) -> Response {
    let response = CapacityResponse::refused(contract_version_seen, refusal);
    tracing::info!(
        outcome = ?response.outcome,
        code = ?response.refusal.as_ref().map(|refusal| refusal.code),
        "refused a capacity sweep"
    );
    (StatusCode::OK, Json(response)).into_response()
}

/// Sweeps one submitted System Graph across the submitted loads and analyses the result.
///
/// The handler composes: it reads the body, applies the transport bounds, expands the sweep, derives
/// the model once so the work the sweep demands can be bounded, and then hands everything to the
/// analysis. It holds no state and cannot partially apply anything.
pub async fn capacity_graph(
    State(state): State<ApiState>,
    headers: HeaderMap,
    body: Bytes,
) -> Response {
    if !is_json_content_type(&headers) {
        return capacity_graph_sync(headers, body);
    }
    run_cpu(state, move || capacity_graph_sync(headers, body)).await
}

fn capacity_graph_sync(headers: HeaderMap, body: Bytes) -> Response {
    if !is_json_content_type(&headers) {
        let response =
            CapacityResponse::unparseable("request content type must be application/json");
        return (StatusCode::UNSUPPORTED_MEDIA_TYPE, Json(response)).into_response();
    }

    let request = match serde_json::from_slice::<CapacityRequest>(&body) {
        Ok(request) => request,
        Err(error) => {
            let response = CapacityResponse::unparseable(format!(
                "body could not be read as a capacity request (line {}, column {})",
                error.line(),
                error.column()
            ));
            return (StatusCode::OK, Json(response)).into_response();
        }
    };
    let contract_version_seen = request.graph.schema_version.clone();

    // Bounds the run inputs alone decide, refused before any model is derived.
    if request.run.duration_ms > MAX_RUN_DURATION_MS {
        return refusal_response(
            Some(contract_version_seen),
            Refusal::over_limit(
                RefusalCode::DurationOverLimit,
                "duration_ms",
                "duration_ms",
                MAX_RUN_DURATION_MS,
                request.run.duration_ms,
            ),
        );
    }
    if request.run.max_trace_events > MAX_RETAINED_TRACE_EVENTS {
        return refusal_response(
            Some(contract_version_seen),
            Refusal::over_limit(
                RefusalCode::TraceEventsOverLimit,
                "max_trace_events",
                "retained_trace_events",
                MAX_RETAINED_TRACE_EVENTS,
                request.run.max_trace_events,
            ),
        );
    }
    if request.run.bucket_ms > 0 && request.run.max_sim_time_ms > 0 {
        let bucket_count = request
            .run
            .duration_ms
            .min(request.run.max_sim_time_ms)
            .div_ceil(request.run.bucket_ms);
        if bucket_count > MAX_BUCKETS {
            return refusal_response(
                Some(contract_version_seen),
                Refusal::over_limit(
                    RefusalCode::BucketsOverLimit,
                    "bucket_ms",
                    "bucket_count",
                    MAX_BUCKETS,
                    bucket_count,
                ),
            );
        }
    }

    // The sweep's own structural bounds and the analysis thresholds, refused before any run.
    let points = match request.sweep.expand() {
        Ok(points) => points,
        Err(error) => {
            return refusal_response(
                Some(contract_version_seen),
                refusal_from_capacity_error(&error),
            );
        }
    };
    if let Err(error) = request.analysis.validate() {
        return refusal_response(
            Some(contract_version_seen),
            refusal_from_capacity_error(&error),
        );
    }
    let Some(first) = points.first() else {
        return refusal_response(
            Some(contract_version_seen),
            Refusal::new(RefusalCode::SweepEmpty, "the sweep declares no points"),
        );
    };

    // Derive the model once so the work the sweep demands can be bounded before it runs. The analysis
    // derives and validates its own model independently; this one exists only for the bound.
    let model = match from_graph(
        request.graph.clone(),
        request
            .run
            .clone()
            .into_run_inputs(first.conversion().interval_ms),
    ) {
        Ok(model) => model,
        Err(error) => {
            return refusal_response(
                Some(contract_version_seen),
                refusal_from_model_error(&error),
            );
        }
    };

    let ingress_count = model.ingress.len() as u64;
    let mut total: u128 = 0;
    let mut largest_point: u64 = 0;
    for point in &points {
        let scheduled = scheduled_arrivals(
            request.run.duration_ms,
            point.conversion().interval_ms,
            ingress_count,
        );
        largest_point = largest_point.max(scheduled);
        total = total.saturating_add(u128::from(scheduled));
    }
    if largest_point > MAX_SCHEDULED_ARRIVALS {
        return refusal_response(
            Some(contract_version_seen),
            Refusal::over_limit(
                RefusalCode::ArrivalsOverLimit,
                "sweep",
                "scheduled_arrivals",
                MAX_SCHEDULED_ARRIVALS,
                largest_point,
            ),
        );
    }
    if total > u128::from(MAX_SWEEP_SCHEDULED_ARRIVALS) {
        return refusal_response(
            Some(contract_version_seen),
            Refusal::over_limit(
                RefusalCode::SweepArrivalsOverLimit,
                "sweep",
                "sweep_scheduled_arrivals",
                MAX_SWEEP_SCHEDULED_ARRIVALS,
                u64::try_from(total).unwrap_or(u64::MAX),
            ),
        );
    }

    let report = match analyse(request.graph, request.run, request.sweep, request.analysis) {
        Ok(report) => report,
        Err(error) => {
            return refusal_response(
                Some(contract_version_seen),
                refusal_from_capacity_error(&error),
            );
        }
    };

    let response = CapacityResponse::completed(contract_version_seen, report);
    tracing::info!(
        outcome = ?response.outcome,
        points = response.result.as_ref().map_or(0, |result| result.summary.points),
        "swept a graph"
    );
    (StatusCode::OK, Json(response)).into_response()
}

#[cfg(test)]
mod tests {
    use azmuth_hld_simulation::CapacityError;

    /// Every analysis refusal has a stable transport discriminator.
    #[test]
    fn every_capacity_refusal_maps_to_its_typed_code() {
        use crate::simulate::RefusalCode;
        let cases = [
            (CapacityError::EmptySweep, RefusalCode::SweepEmpty),
            (
                CapacityError::TooManyPoints {
                    points: 65,
                    limit: 64,
                },
                RefusalCode::SweepOverLimit,
            ),
            (CapacityError::ZeroRate { index: 0 }, RefusalCode::ZeroRate),
            (CapacityError::ZeroStep, RefusalCode::ZeroStep),
            (
                CapacityError::RateOutOfBounds {
                    index: 0,
                    value: u64::MAX,
                },
                RefusalCode::RateOutOfBounds,
            ),
            (
                CapacityError::SweepNotIncreasing { index: 1 },
                RefusalCode::SweepNotIncreasing,
            ),
            (
                CapacityError::ThresholdOutOfBounds {
                    threshold_permille: 0,
                },
                RefusalCode::ThresholdOutOfBounds,
            ),
            (
                CapacityError::ToleranceOutOfBounds {
                    tolerance_permille: 1_001,
                },
                RefusalCode::ToleranceOutOfBounds,
            ),
            (
                CapacityError::NoBudgetDeclared,
                RefusalCode::NoBudgetDeclared,
            ),
            (
                CapacityError::EngineRefused {
                    message: "no".to_owned(),
                },
                RefusalCode::EngineRefused,
            ),
        ];
        for (error, expected) in cases {
            let refusal = super::refusal_from_capacity_error(&error);
            assert_eq!(refusal.code, expected, "{error}");
            assert!(!refusal.message.is_empty(), "{error}");
        }
    }
}
