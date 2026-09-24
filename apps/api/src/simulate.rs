//! `POST /graphs/simulate`: transport and composition for one simulation run.
//!
//! This module is transport and composition only (ADR-0003). It reads one JSON body, applies the
//! transport bounds this boundary declares, hands the graph and the explicit run inputs to
//! [`from_graph`], executes the derived model and returns what the engine reported. It derives no
//! model of its own: no station, route, ingress, service time or demand figure is computed here, so
//! the numbers a caller reads are the engine's and cannot drift from the domain's rules.
//!
//! Framing failures are separate from semantic ones, exactly as at `/graphs/validate`: a body over the
//! declared limit is refused with 413 before the handler can read it, and a non-JSON content type with
//! 415. Every answered request carries one response shape with an `outcome` discriminator. A refusal
//! never carries metrics; a completed run carries the echoed run inputs, the derived model, the
//! per-station and network metrics, the bounded trace, the declared bucket series, the truncation
//! report and the stop reason, beside the model version and the domain contract version.
//!
//! Transport bounds are refused, never clamped, and the cap that bound a request is named in the
//! response. Truncation is reported with kept and dropped counts by the engine; bucketing is always
//! declared by the echoed bucket width and count, so neither is silent.

use axum::Json;
use axum::body::Bytes;
use axum::extract::State;
use axum::http::{HeaderMap, StatusCode};
use axum::response::{IntoResponse, Response};
use azmuth_hld_domain::{Graph, MAX_DOCUMENT_BYTES};
use azmuth_hld_simulation::{
    MODEL_VERSION, ModelError, NOT_MODELLED, NetworkEngine, RunInputs, SimulationReport,
    domain_contract_version, from_graph,
};
use serde::{Deserialize, Serialize};

use crate::{ApiState, is_json_content_type, run_cpu};

/// Path of the simulation route.
pub const SIMULATE_PATH: &str = "/graphs/simulate";

/// Version of the simulation response contract.
///
/// It is separate from the graph `schema_version` and from the simulation model version: the report
/// shape, the document contract and the engine semantics version independently.
pub const SIMULATION_REPORT_VERSION: &str = "0.1.0";

/// Longest simulated window one request may declare: one day.
pub const MAX_RUN_DURATION_MS: u64 = 86_400_000;

/// Most request-arrivals one run may schedule, summed over every ingress.
pub const MAX_SCHEDULED_ARRIVALS: u64 = 1_000_000;

/// Most trace events one request may ask the engine to retain.
pub const MAX_RETAINED_TRACE_EVENTS: u64 = 1_000_000;

/// Most time buckets one run may declare.
pub const MAX_BUCKETS: u64 = 10_000;

/// One simulate request: the graph to simulate plus the explicit run inputs.
///
/// Nothing is defaulted silently: a field the caller omits is a body that cannot be read, not a value
/// the boundary invented. The run inputs are the domain's own type, so the wire form and the echoed
/// form cannot diverge.
#[derive(Debug, Clone, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct SimulateRequest {
    /// The System Graph document to simulate.
    pub graph: Graph,
    /// Demand, service times, budgets and determinism inputs.
    pub run: RunInputs,
}

/// What the boundary decided about a simulate request.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum SimulationOutcome {
    /// The model was derived, executed and reported.
    Completed,
    /// The request was read but the graph, the run inputs or a transport bound refuses it.
    Refused,
    /// The body could not be read as a simulate request, so nothing could be derived.
    Unparseable,
}

/// Stable discriminator for one typed refusal.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum RefusalCode {
    /// The authoritative validator rejected the document.
    ValidatorRejected,
    /// The document declares no nodes.
    NoNodes,
    /// In-degree zero derived no ingress and the run named none.
    NoIngress,
    /// A named ingress is not a node.
    UnknownIngress,
    /// A non-`external` ingress has no outgoing route.
    IngressWithoutRoute,
    /// The document has more nodes than the station bound allows.
    TooManyStations,
    /// A station has more distinct successors than the route bound allows.
    TooManyRoutes,
    /// An edge endpoint is not a node.
    UnresolvableRoute,
    /// A node declares zero servers.
    ZeroServers,
    /// A node declares more servers than the engine will size.
    TooManyServers,
    /// The run named more ingress nodes than the bound allows.
    TooMuchIngress,
    /// A run input is outside its declared domain bound.
    RunInputOutOfBounds,
    /// The declared duration exceeds [`MAX_RUN_DURATION_MS`].
    DurationOverLimit,
    /// The schedule exceeds [`MAX_SCHEDULED_ARRIVALS`].
    ArrivalsOverLimit,
    /// The retained-trace request exceeds [`MAX_RETAINED_TRACE_EVENTS`].
    TraceEventsOverLimit,
    /// The declared bucket count exceeds [`MAX_BUCKETS`].
    BucketsOverLimit,
    /// The derived model could not be executed by the engine.
    EngineRefused,
    /// The body could not be read as a simulate request.
    Unparseable,
    /// The declared sweep is empty.
    SweepEmpty,
    /// The sweep declares more points than the transport allows.
    SweepOverLimit,
    /// The whole sweep would schedule more arrivals than the transport allows.
    SweepArrivalsOverLimit,
    /// A declared load rate is zero.
    ZeroRate,
    /// A range's step is zero.
    ZeroStep,
    /// A declared load rate exceeds the supported bound.
    RateOutOfBounds,
    /// A sweep is not strictly increasing in offered load.
    SweepNotIncreasing,
    /// The utilisation threshold is outside `1..=1000` per-mille.
    ThresholdOutOfBounds,
    /// The projection tolerance is outside `0..=1000` per-mille.
    ToleranceOutOfBounds,
    /// Neither a latency budget nor a rejection budget was declared.
    NoBudgetDeclared,
}

/// One validator failure carried through a refusal: the stable code and the document path.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct ValidatorFailure {
    /// Stable validator error code.
    pub code: String,
    /// Document path the failure points at.
    pub path: String,
}

/// A typed refusal. It never carries metrics.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct Refusal {
    /// Stable discriminator.
    pub code: RefusalCode,
    /// Human-readable reason.
    pub message: String,
    /// Offending run input, when a run input is at fault.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub field: Option<String>,
    /// Name of the transport cap that applied, when one did.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub cap: Option<&'static str>,
    /// Value the cap allows.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub limit: Option<u64>,
    /// Value the request asked for.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub observed: Option<u64>,
    /// Validator failures, when the validator is what refused the document.
    #[serde(skip_serializing_if = "Vec::is_empty")]
    pub validator_errors: Vec<ValidatorFailure>,
}

impl Refusal {
    /// Builds a refusal with no cap and no validator detail.
    pub(crate) fn new(code: RefusalCode, message: impl Into<String>) -> Self {
        Self {
            code,
            message: message.into(),
            field: None,
            cap: None,
            limit: None,
            observed: None,
            validator_errors: Vec::new(),
        }
    }

    /// Builds a refusal that names the transport cap which applied.
    pub(crate) fn over_limit(
        code: RefusalCode,
        field: impl Into<String>,
        cap: &'static str,
        limit: u64,
        observed: u64,
    ) -> Self {
        let field = field.into();
        Self {
            code,
            message: format!("{field} exceeds the declared transport limit of {limit}"),
            field: Some(field),
            cap: Some(cap),
            limit: Some(limit),
            observed: Some(observed),
            validator_errors: Vec::new(),
        }
    }
}

/// The transport bounds this boundary declares, echoed so a caller can see them without reading code.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
pub struct TransportBounds {
    /// Largest accepted request body, in bytes.
    pub max_body_bytes: usize,
    /// Longest declared simulated window, in milliseconds.
    pub max_duration_ms: u64,
    /// Most scheduled request-arrivals, summed over every ingress.
    pub max_scheduled_arrivals: u64,
    /// Most trace events one request may ask the engine to retain.
    pub max_retained_trace_events: u64,
    /// Most declared time buckets.
    pub max_buckets: u64,
}

impl TransportBounds {
    /// The bounds as compiled.
    pub const fn declared() -> Self {
        Self {
            max_body_bytes: MAX_DOCUMENT_BYTES,
            max_duration_ms: MAX_RUN_DURATION_MS,
            max_scheduled_arrivals: MAX_SCHEDULED_ARRIVALS,
            max_retained_trace_events: MAX_RETAINED_TRACE_EVENTS,
            max_buckets: MAX_BUCKETS,
        }
    }
}

/// One transport cap that bound this request.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
pub struct AppliedCap {
    /// Name of the cap.
    pub cap: &'static str,
    /// Value the cap allows.
    pub limit: u64,
    /// Value the request or run produced.
    pub observed: u64,
}

/// The single response shape every answered simulate request carries.
#[derive(Debug, Clone, Serialize)]
pub struct SimulationResponse {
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
    pub bounds: TransportBounds,
    /// Every transport cap that actually bound this request.
    pub caps_applied: Vec<AppliedCap>,
    /// What was explicitly not modelled. Always stated, so no approximation is silent.
    pub not_modelled: Vec<&'static str>,
    /// The refusal, when the outcome is `refused` or `unparseable`.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub refusal: Option<Refusal>,
    /// The run report, when the outcome is `completed`. Absent on every refusal.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub result: Option<SimulationReport>,
}

impl SimulationResponse {
    /// Reports a refusal, which carries no metrics.
    fn refused(contract_version_seen: Option<String>, refusal: Refusal) -> Self {
        Self {
            report_version: SIMULATION_REPORT_VERSION,
            outcome: SimulationOutcome::Refused,
            model_version: MODEL_VERSION,
            contract_version: domain_contract_version(),
            contract_version_seen,
            bounds: TransportBounds::declared(),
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
            report_version: SIMULATION_REPORT_VERSION,
            outcome: SimulationOutcome::Unparseable,
            model_version: MODEL_VERSION,
            contract_version: domain_contract_version(),
            contract_version_seen: None,
            bounds: TransportBounds::declared(),
            caps_applied: Vec::new(),
            not_modelled: NOT_MODELLED.to_vec(),
            refusal: Some(refusal),
            result: None,
        }
    }

    /// Reports a completed run.
    fn completed(
        contract_version_seen: String,
        result: SimulationReport,
        caps_applied: Vec<AppliedCap>,
    ) -> Self {
        Self {
            report_version: SIMULATION_REPORT_VERSION,
            outcome: SimulationOutcome::Completed,
            model_version: MODEL_VERSION,
            contract_version: domain_contract_version(),
            contract_version_seen: Some(contract_version_seen),
            bounds: TransportBounds::declared(),
            caps_applied,
            not_modelled: NOT_MODELLED.to_vec(),
            refusal: None,
            result: Some(result),
        }
    }
}

/// Maps a domain mapping refusal onto its typed transport discriminator.
///
/// The match is exhaustive, so a new domain refusal cannot reach a caller without a stable code being
/// chosen for it here. The message is the domain's own, which names an identifier at most.
pub(crate) fn refusal_from_model_error(error: &ModelError) -> Refusal {
    match error {
        ModelError::ValidatorRejected { errors } => Refusal {
            code: RefusalCode::ValidatorRejected,
            message: format!(
                "the authoritative validator rejected the graph ({} failure(s))",
                errors.len()
            ),
            field: None,
            cap: None,
            limit: None,
            observed: None,
            validator_errors: errors
                .iter()
                .map(|(code, path)| ValidatorFailure {
                    code: code.clone(),
                    path: path.clone(),
                })
                .collect(),
        },
        ModelError::NoNodes => Refusal::new(RefusalCode::NoNodes, error.to_string()),
        ModelError::NoIngress => Refusal::new(RefusalCode::NoIngress, error.to_string()),
        ModelError::UnknownIngress { .. } => {
            Refusal::new(RefusalCode::UnknownIngress, error.to_string())
        }
        ModelError::IngressWithoutRoute { .. } => {
            Refusal::new(RefusalCode::IngressWithoutRoute, error.to_string())
        }
        ModelError::TooManyStations => {
            Refusal::new(RefusalCode::TooManyStations, error.to_string())
        }
        ModelError::TooManyRoutes { .. } => {
            Refusal::new(RefusalCode::TooManyRoutes, error.to_string())
        }
        ModelError::UnresolvableRoute { .. } => {
            Refusal::new(RefusalCode::UnresolvableRoute, error.to_string())
        }
        ModelError::ZeroServers { .. } => Refusal::new(RefusalCode::ZeroServers, error.to_string()),
        ModelError::TooManyServers { .. } => {
            Refusal::new(RefusalCode::TooManyServers, error.to_string())
        }
        ModelError::TooMuchIngress => Refusal::new(RefusalCode::TooMuchIngress, error.to_string()),
        ModelError::RunInputOutOfBounds { field, .. } => Refusal {
            code: RefusalCode::RunInputOutOfBounds,
            message: error.to_string(),
            field: Some((*field).to_owned()),
            cap: None,
            limit: None,
            observed: None,
            validator_errors: Vec::new(),
        },
    }
}

/// Answers one refusal with the single response shape.
fn refusal_response(contract_version_seen: Option<String>, refusal: Refusal) -> Response {
    let response = SimulationResponse::refused(contract_version_seen, refusal);
    tracing::info!(
        outcome = ?response.outcome,
        code = ?response.refusal.as_ref().map(|refusal| refusal.code),
        "refused a simulation run"
    );
    (StatusCode::OK, Json(response)).into_response()
}

/// Simulates one submitted System Graph with the submitted run inputs.
///
/// The handler composes: it reads the body, applies the transport bounds, asks the domain to derive
/// and execute the model, and echoes what the engine reported. It holds no state and cannot partially
/// apply anything.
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

    let request = match serde_json::from_slice::<SimulateRequest>(&body) {
        Ok(request) => request,
        // States only where reading stopped: a parse failure can occur anywhere in untrusted input, so
        // the body is never repeated.
        Err(error) => {
            let response = SimulationResponse::unparseable(format!(
                "body could not be read as a simulate request (line {}, column {})",
                error.line(),
                error.column()
            ));
            return (StatusCode::OK, Json(response)).into_response();
        }
    };

    // Bounds that the run inputs alone decide. They are refused before the model is derived so the
    // named cap is the caller's own input rather than a downstream consequence.
    if request.run.duration_ms > MAX_RUN_DURATION_MS {
        return refusal_response(
            Some(request.graph.schema_version.clone()),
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
            Some(request.graph.schema_version.clone()),
            Refusal::over_limit(
                RefusalCode::TraceEventsOverLimit,
                "max_trace_events",
                "retained_trace_events",
                MAX_RETAINED_TRACE_EVENTS,
                request.run.max_trace_events,
            ),
        );
    }
    // A zero width or a zero time budget is the domain's refusal, not a division here.
    if request.run.bucket_ms > 0 && request.run.max_sim_time_ms > 0 {
        let bucket_count = request
            .run
            .duration_ms
            .min(request.run.max_sim_time_ms)
            .div_ceil(request.run.bucket_ms);
        if bucket_count > MAX_BUCKETS {
            return refusal_response(
                Some(request.graph.schema_version.clone()),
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

    let contract_version_seen = request.graph.schema_version.clone();
    let declared_trace_cap = request.run.max_trace_events;
    let model = match from_graph(request.graph, request.run) {
        Ok(model) => model,
        Err(error) => {
            return refusal_response(
                Some(contract_version_seen),
                refusal_from_model_error(&error),
            );
        }
    };

    // The scheduled-arrival bound needs the derived ingress set, so it is the one cap that is applied
    // after the domain has derived the model rather than before.
    let scheduled = model.scheduled_arrivals();
    if scheduled > MAX_SCHEDULED_ARRIVALS {
        return refusal_response(
            Some(contract_version_seen),
            Refusal::over_limit(
                RefusalCode::ArrivalsOverLimit,
                "arrival_interval_ms",
                "scheduled_arrivals",
                MAX_SCHEDULED_ARRIVALS,
                scheduled,
            ),
        );
    }

    let mut engine = match NetworkEngine::new(model) {
        Ok(engine) => engine,
        Err(message) => {
            return refusal_response(
                Some(contract_version_seen),
                Refusal::new(RefusalCode::EngineRefused, message),
            );
        }
    };
    let report = engine.run();

    // Truncation is never silent: when the declared retention cap applied, it is named here as well as
    // reported with kept and dropped counts in `result.truncation`.
    let mut caps_applied = Vec::new();
    if report.truncation.truncated {
        caps_applied.push(AppliedCap {
            cap: "retained_trace_events",
            limit: declared_trace_cap,
            observed: report.truncation.total,
        });
    }

    let response = SimulationResponse::completed(contract_version_seen, report, caps_applied);
    tracing::info!(
        outcome = ?response.outcome,
        events = response
            .result
            .as_ref()
            .map_or(0, |result| result.events_processed),
        "simulated a graph"
    );
    (StatusCode::OK, Json(response)).into_response()
}

#[cfg(test)]
mod tests {
    use super::{RefusalCode, refusal_from_model_error};
    use azmuth_hld_simulation::ModelError;

    /// Every domain refusal has a stable transport discriminator. Three of them cannot be reached
    /// through the route — the validator refuses first, or the contract's own bounds make the state
    /// unrepresentable — so this mapping is asserted directly rather than only end to end.
    #[test]
    fn every_domain_refusal_maps_to_its_typed_code() {
        let cases: Vec<(ModelError, RefusalCode)> = vec![
            (
                ModelError::ValidatorRejected {
                    errors: vec![("DanglingEdge".to_owned(), "/edges/0/target".to_owned())],
                },
                RefusalCode::ValidatorRejected,
            ),
            (ModelError::NoNodes, RefusalCode::NoNodes),
            (ModelError::NoIngress, RefusalCode::NoIngress),
            (
                ModelError::UnknownIngress {
                    id: "ghost".to_owned(),
                },
                RefusalCode::UnknownIngress,
            ),
            (
                ModelError::IngressWithoutRoute {
                    id: "lonely".to_owned(),
                },
                RefusalCode::IngressWithoutRoute,
            ),
            (ModelError::TooManyStations, RefusalCode::TooManyStations),
            (
                ModelError::TooManyRoutes {
                    id: "hub".to_owned(),
                },
                RefusalCode::TooManyRoutes,
            ),
            (
                ModelError::UnresolvableRoute {
                    edge: "e-1".to_owned(),
                    endpoint: "missing".to_owned(),
                },
                RefusalCode::UnresolvableRoute,
            ),
            (
                ModelError::ZeroServers {
                    id: "zero".to_owned(),
                },
                RefusalCode::ZeroServers,
            ),
            (
                ModelError::TooManyServers {
                    id: "wide".to_owned(),
                    servers: 1_000_000,
                },
                RefusalCode::TooManyServers,
            ),
            (ModelError::TooMuchIngress, RefusalCode::TooMuchIngress),
            (
                ModelError::RunInputOutOfBounds {
                    field: "duration_ms",
                    reason: "must be at least 1",
                },
                RefusalCode::RunInputOutOfBounds,
            ),
        ];

        for (error, expected) in cases {
            let refusal = refusal_from_model_error(&error);
            assert_eq!(refusal.code, expected, "{error}");
            assert!(
                !refusal.message.is_empty(),
                "a refusal must explain itself: {error}"
            );
        }
    }
}
