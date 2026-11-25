//! Edge timeouts, bounded retries and the retry storm they cause on a slow dependency.
//!
//! The graph is `users -> api -> db`, with the `api -> db` edge timed. The database takes longer
//! than the timeout, so every call times out. Each test compares a run against the same graph
//! with different edge behaviour, so the assertions name what the timeout or retries changed.

use azmuth_hld_domain::{
    Edge, EdgeBehavior, EdgeId, Graph, GraphId, Node, NodeConfiguration, NodeId, NodeKind,
    Provenance, Relationship, SourceKind, SourceRef,
};
use azmuth_hld_simulation::{
    ArrivalProcess, NetworkEngine, RejectionReason, RunInputs, SimulationReport, StationMetrics,
    TraceKind, from_graph,
};

fn node(id: &str, kind: NodeKind) -> Node {
    Node {
        id: NodeId::new(id).expect("valid id"),
        kind,
        label: id.to_owned(),
        parent_id: None,
        technology: None,
        configuration: NodeConfiguration::default(),
        source_refs: Vec::new(),
    }
}

fn edge(
    id: &str,
    source: &str,
    target: &str,
    relationship: Relationship,
    behavior: EdgeBehavior,
) -> Edge {
    Edge {
        id: EdgeId::new(id).expect("valid id"),
        source: NodeId::new(source).expect("valid id"),
        target: NodeId::new(target).expect("valid id"),
        relationship,
        behavior,
    }
}

fn graph(db_edge: EdgeBehavior) -> Graph {
    Graph {
        schema_version: "0.1.0".to_owned(),
        graph_id: GraphId::new("graph-edge-timeouts").expect("valid id"),
        revision: "rev-0001".to_owned(),
        nodes: vec![
            node("users", NodeKind::External),
            node("api", NodeKind::Service),
            node("db", NodeKind::Database),
        ],
        edges: vec![
            edge(
                "e-users-api",
                "users",
                "api",
                Relationship::Calls,
                EdgeBehavior::default(),
            ),
            edge("e-api-db", "api", "db", Relationship::ReadsFrom, db_edge),
        ],
        provenance: Provenance {
            sources: vec![SourceRef {
                kind: SourceKind::Human,
                reference: "edge timeout test".to_owned(),
                title: None,
                accessed: None,
            }],
            note: None,
            recorded_at: None,
        },
    }
}

fn timed(timeout_ms: u32, retries: u16, backoff_ms: u32) -> EdgeBehavior {
    EdgeBehavior {
        timeout_ms: Some(timeout_ms),
        retries: Some(retries),
        backoff_ms: Some(backoff_ms),
        ..Default::default()
    }
}

/// The database takes 200 ms per call against a 50 ms timeout.
fn inputs(arrival_interval_ms: u64, duration_ms: u64) -> RunInputs {
    RunInputs {
        workloads: Vec::new(),
        id: "edge-timeouts".to_owned(),
        seed: 42,
        duration_ms,
        arrival_interval_ms,
        service_ms: vec![
            (NodeKind::Service, 5),
            (NodeKind::Database, 200),
            (NodeKind::External, 0),
        ],
        jitter_ms: 0,
        queue_capacity: Some(1_000),
        ingress: Vec::new(),
        bucket_ms: 1_000,
        max_hops: 64,
        max_events: 5_000_000,
        max_sim_time_ms: 86_400_000,
        max_trace_events: 100_000,
        arrival_process: ArrivalProcess::Even,
        slow_tail: None,
        autoscaling: Vec::new(),
    }
}

fn run(db_edge: EdgeBehavior, inputs: RunInputs) -> SimulationReport {
    NetworkEngine::new(from_graph(graph(db_edge), inputs).expect("the path maps"))
        .expect("engine builds")
        .run()
}

fn station<'a>(report: &'a SimulationReport, id: &str) -> &'a StationMetrics {
    report
        .stations
        .iter()
        .find(|station| station.station_id == id)
        .expect("station exists")
}

fn count(report: &SimulationReport, kind: TraceKind) -> usize {
    report
        .trace
        .iter()
        .filter(|event| event.kind == kind)
        .count()
}

fn timeout_failures(report: &SimulationReport) -> u64 {
    report
        .trace
        .iter()
        .filter(|event| {
            event.kind == TraceKind::Rejection
                && event.rejection_reason == Some(RejectionReason::CallTimeout)
        })
        .count() as u64
}

fn assert_accounted(report: &SimulationReport) {
    assert!(
        report.network.conservation_holds(),
        "arrivals = completed + rejected + in-system: {:?}",
        report.network
    );
    for station in &report.stations {
        assert_eq!(
            station.arrivals,
            station.completed + station.rejected + station.in_system + station.hop_limited,
            "{} accounts for every arrival",
            station.station_id
        );
    }
}

#[test]
fn a_call_slower_than_its_timeout_fails_the_journey_and_leaves_the_work_running() {
    // One request a second, so the database is never queued: each call takes 200 ms, and the
    // caller stops waiting at 50 ms.
    let report = run(timed(50, 0, 0), inputs(1_000, 10_000));
    let api = station(&report, "api");
    let db = station(&report, "db");

    assert!(report.network.ingress_arrivals >= 9);
    assert_eq!(report.network.completed, 0, "no call beat its timeout");
    assert_eq!(api.call_timeouts, report.network.rejected);
    assert_eq!(timeout_failures(&report), report.network.rejected);
    // The api finished its own work; the journey failed, not the station.
    assert_eq!(api.rejected, 0);
    assert_eq!(api.call_retries, 0);
    assert_eq!(count(&report, TraceKind::CallRetry), 0);

    let timeout = report
        .trace
        .iter()
        .find(|event| event.kind == TraceKind::CallTimeout)
        .expect("a timeout is traced");
    let route = report
        .trace
        .iter()
        .find(|event| event.kind == TraceKind::Route && event.call_timeout_due_ms.is_some())
        .expect("the timed call is traced");
    assert_eq!(
        timeout.time_ms,
        route.call_timeout_due_ms.unwrap(),
        "the caller gives up exactly at the due time"
    );
    assert_eq!(route.call_timeout_due_ms.unwrap(), route.time_ms + 50);

    // The database still did every call it accepted: abandoned work keeps the server busy and
    // ends without counting as a completed or failed journey.
    assert!(db.completed >= report.network.rejected - 1);
    assert!(count(&report, TraceKind::AbandonedEnd) as u64 >= report.network.rejected - 1);
    assert!(db.busy_ms >= 200 * (report.network.rejected - 1));
    assert_accounted(&report);

    // Without a timeout the same calls succeed.
    let untimed = run(EdgeBehavior::default(), inputs(1_000, 10_000));
    assert_eq!(untimed.network.rejected, 0);
    assert_eq!(count(&untimed, TraceKind::CallTimeout), 0);
    assert_eq!(count(&untimed, TraceKind::AbandonedEnd), 0);
}

#[test]
fn retries_are_bounded_by_the_edge_and_wait_for_the_backoff() {
    let report = run(timed(50, 2, 30), inputs(2_000, 10_000));
    let api = station(&report, "api");
    let journeys = report.network.rejected;

    assert!(journeys >= 4);
    assert_eq!(report.network.completed, 0);
    // Every journey makes the first call plus exactly two retries, then fails.
    assert_eq!(api.call_retries, 2 * journeys);
    assert_eq!(api.call_timeouts, 3 * journeys);
    assert_eq!(timeout_failures(&report), journeys);
    assert_eq!(count(&report, TraceKind::CallRetry) as u64, 2 * journeys);

    for retry in report
        .trace
        .iter()
        .filter(|event| event.kind == TraceKind::CallRetry)
    {
        let timeout = report
            .trace
            .iter()
            .rfind(|event| {
                event.kind == TraceKind::CallTimeout
                    && event.time_ms <= retry.time_ms
                    && event.retry_request == Some(retry.request)
            })
            .expect("each retry follows the timeout that scheduled it");
        assert_eq!(
            retry.time_ms,
            timeout.time_ms + 30,
            "the backoff passes first"
        );
        assert!(retry.call_attempt.unwrap() >= 2 && retry.call_attempt.unwrap() <= 3);
    }
    assert_accounted(&report);
}

#[test]
fn retries_amplify_load_on_a_slow_dependency() {
    // Calls arrive every 300 ms and the database needs 200 ms each: without retries it keeps up.
    // With three retries each journey sends up to four calls, and the abandoned ones keep running.
    let plain = run(timed(50, 0, 0), inputs(300, 20_000));
    let storm = run(timed(50, 3, 10), inputs(300, 20_000));
    let plain_db = station(&plain, "db");
    let storm_db = station(&storm, "db");

    assert_eq!(
        plain.network.ingress_arrivals,
        storm.network.ingress_arrivals
    );
    assert!(
        storm_db.arrivals >= 3 * plain_db.arrivals,
        "retries multiply calls to the database: {} vs {}",
        storm_db.arrivals,
        plain_db.arrivals
    );
    assert!(
        storm_db.in_system > plain_db.in_system,
        "the database falls behind: {} vs {} still waiting",
        storm_db.in_system,
        plain_db.in_system
    );
    assert!(storm_db.utilisation_permille > plain_db.utilisation_permille);
    assert!(count(&storm, TraceKind::AbandonedEnd) > 0);
    assert_accounted(&plain);
    assert_accounted(&storm);
}

#[test]
fn a_seeded_run_with_timeouts_replays_exactly() {
    let first = run(timed(50, 3, 10), inputs(300, 5_000));
    let second = run(timed(50, 3, 10), inputs(300, 5_000));
    assert_eq!(first.trace, second.trace);
    assert_eq!(first.stations, second.stations);
}

fn with_workload(workload: serde_json::Value) -> RunInputs {
    let mut inputs = inputs(1_000, 10_000);
    inputs.workloads = serde_json::from_value(serde_json::json!([workload])).expect("workload");
    inputs
}

#[test]
fn a_held_caller_keeps_its_worker_through_retries_and_releases_it_on_failure() {
    let inputs = with_workload(serde_json::json!({
        "id": "read", "path": ["users", "api", "db"], "arrival_interval_ms": 2_000,
        "duration_ms": 10_000, "synchronous_callers": ["api"]
    }));
    let report = run(timed(50, 1, 20), inputs);
    let workload = &report.workloads[0];
    let journeys = workload.rejected;

    assert!(journeys >= 4);
    assert_eq!(workload.completed, 0);
    assert_eq!(workload.call_timeouts, 2 * journeys);
    assert_eq!(workload.call_retries, journeys);
    assert_eq!(workload.rejection_counts.call_timeout, journeys);
    assert_eq!(
        count(&report, TraceKind::CallerWait),
        count(&report, TraceKind::CallerRelease),
        "every held worker is released"
    );
    // The worker is held from the first send until the last timeout: 50 + 20 + 50 ms.
    let wait = report
        .trace
        .iter()
        .find(|event| event.kind == TraceKind::CallerWait)
        .expect("the caller waits");
    let release = report
        .trace
        .iter()
        .find(|event| event.kind == TraceKind::CallerRelease && event.request >= wait.request)
        .expect("the caller is released");
    assert_eq!(release.time_ms - wait.time_ms, 120);
    assert_accounted(&report);
}

#[test]
fn timed_edges_refuse_the_combinations_the_engine_does_not_run() {
    let inputs = with_workload(serde_json::json!({
        "id": "read", "path": ["users", "api", "db"], "arrival_interval_ms": 2_000,
        "duration_ms": 10_000, "backpressure": ["db"]
    }));
    // The graph maps untimed; the edge timeout is then set on the derived model.
    let mut model = from_graph(graph(EdgeBehavior::default()), inputs).expect("the path maps");
    assert!(NetworkEngine::new(model.clone()).is_ok());
    for route in &mut model.routes {
        route.timeout_ms = Some(50);
    }
    let error = NetworkEngine::new(model).expect_err("refused");
    assert!(
        format!("{error:?}").contains("cannot be combined yet"),
        "{error:?}"
    );
}
