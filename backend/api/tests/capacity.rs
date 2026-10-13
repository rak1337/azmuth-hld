//! End-to-end tests for `POST /graphs/capacity`.
//!
//! Every case goes through the real router, so the bytes a browser would send are the bytes these
//! tests send. The example document is the UI-002 web service topology, committed as a fixture and
//! submitted verbatim: first to the authoritative validator, then to the capacity boundary, so the
//! sweep is proven to be over a real, accepted document rather than a shape built only in a test.

use std::fs;
use std::path::PathBuf;

use axum::body::{Body, to_bytes};
use axum::http::{Request, StatusCode};
use azmuth_hld_api::{
    CAPACITY_PATH, CAPACITY_REPORT_VERSION, MAX_BUCKETS, MAX_CAPACITY_SWEEP_POINTS,
    MAX_RETAINED_TRACE_EVENTS, MAX_RUN_DURATION_MS, MAX_SCHEDULED_ARRIVALS,
    MAX_SWEEP_SCHEDULED_ARRIVALS, VALIDATE_PATH, router,
};
use azmuth_hld_domain::MAX_DOCUMENT_BYTES;
use serde_json::{Value, json};
use tower::ServiceExt;

/// Version of the simulation model under test.
const MODEL_VERSION: &str = "sim-0.3.0";
/// Domain contract the service was compiled against.
/// `schema_version` of the submitted fixture document, not the contract this build implements.
///
/// These were one constant until the contract moved to 0.2.0: the envelope assertion then failed,
/// because a 0.1.0 document is still accepted under major version 0 while the build reports the
/// contract it actually implements. Keeping them separate is what makes that distinction visible.
const SUBMITTED_SCHEMA_VERSION: &str = "0.1.0";

fn fixture_path() -> PathBuf {
    PathBuf::from(env!("CARGO_MANIFEST_DIR"))
        .join("tests")
        .join("fixtures")
        .join("ui-002-example.json")
}

/// The real example document, read from the committed fixture.
fn example_graph() -> Value {
    let bytes = fs::read(fixture_path()).expect("the example fixture reads");
    serde_json::from_slice(&bytes).expect("the example fixture is JSON")
}

/// A graph document with the given nodes and edges and a minimal valid provenance block.
fn graph_with(nodes: Value, edges: Value) -> Value {
    json!({
        "schema_version": "0.1.0",
        "graph_id": "graph-test",
        "revision": "rev-0001",
        "nodes": nodes,
        "edges": edges,
        "provenance": {
            "sources": [{ "kind": "human", "reference": "SIM-003 API test" }]
        }
    })
}

/// The run inputs the example is swept with: every field explicit and **no** arrival interval, which
/// the sweep supplies per point.
fn run_inputs() -> Value {
    json!({
        "id": "ui-002-capacity",
        "seed": 20_260_920,
        "duration_ms": 1_000,
        "service_ms": [
            ["service", 20],
            ["worker", 50],
            ["database", 30],
            ["cache", 2],
            ["queue", 5],
            ["load_balancer", 1],
            ["external", 0]
        ],
        "jitter_ms": 0,
        "queue_capacity": null,
        "ingress": [],
        "bucket_ms": 100,
        "max_hops": 64,
        "max_events": 5_000_000,
        "max_sim_time_ms": 86_400_000,
        "max_trace_events": 200_000
    })
}

/// A sweep of `count` points in requests per second.
fn sweep(start: u64, step: u64, count: usize) -> Value {
    json!({
        "kind": "range",
        "start": { "value": start, "unit": "per_second" },
        "step": { "value": step, "unit": "per_second" },
        "count": count
    })
}

/// The thresholds and budgets the sweep is judged against.
fn analysis(threshold_permille: u32) -> Value {
    json!({
        "utilisation_threshold_permille": threshold_permille,
        "latency_budget_ms": 5_000,
        "rejection_budget": 0,
        "tolerance_permille": 50
    })
}

/// Posts a body through the real router and returns the status and the raw response text.
async fn post_raw(path: &str, body: Vec<u8>, content_type: Option<&str>) -> (StatusCode, String) {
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
async fn post_json(path: &str, body: Vec<u8>) -> (StatusCode, Value) {
    let (status, text) = post_raw(path, body, Some("application/json")).await;
    let value: Value = serde_json::from_str(&text).expect("response is JSON");
    (status, value)
}

/// The capacity request body.
fn capacity_body(graph: &Value, run: &Value, sweep: &Value, analysis: &Value) -> Vec<u8> {
    serde_json::to_vec(&json!({
        "graph": graph,
        "run": run,
        "sweep": sweep,
        "analysis": analysis
    }))
    .expect("request serializes")
}

/// Sweeps one graph and returns the status and the parsed response.
async fn capacity(
    graph: &Value,
    run: &Value,
    sweep: &Value,
    analysis: &Value,
) -> (StatusCode, Value) {
    post_json(CAPACITY_PATH, capacity_body(graph, run, sweep, analysis)).await
}

/// Asserts the common fields every answered response must carry.
fn assert_envelope(response: &Value) {
    assert_eq!(response["report_version"], CAPACITY_REPORT_VERSION);
    assert_eq!(response["model_version"], MODEL_VERSION);
    assert_eq!(
        response["contract_version"],
        azmuth_hld_domain::CONTRACT_VERSION
    );
    assert_eq!(
        response["bounds"]["max_sweep_points"],
        MAX_CAPACITY_SWEEP_POINTS
    );
    assert_eq!(
        response["bounds"]["max_sweep_scheduled_arrivals"],
        MAX_SWEEP_SCHEDULED_ARRIVALS
    );
    assert!(
        response["not_modelled"]
            .as_array()
            .is_some_and(|items| !items.is_empty()),
        "every response must state what is not modelled"
    );
}

/// Asserts a typed refusal: the discriminator, and that no metrics came with it.
fn assert_refused(response: &Value, code: &str) {
    assert_envelope(response);
    assert_eq!(response["outcome"], "refused");
    assert_eq!(response["refusal"]["code"], code);
    assert!(
        response.get("result").is_none(),
        "a refusal must carry no result"
    );
    let text = serde_json::to_string(response).expect("response serializes");
    for forbidden in [
        "\"points\"",
        "\"saturation\"",
        "\"headroom\"",
        "\"guidance\"",
    ] {
        assert!(
            !text.contains(forbidden),
            "a refusal must carry no metrics, found {forbidden}"
        );
    }
}

#[test]
fn the_capacity_report_contract_version_is_stated() {
    assert_eq!(CAPACITY_REPORT_VERSION, "0.1.0");
}

#[tokio::test]
async fn the_example_document_validates_and_sweeps_end_to_end() {
    let graph = example_graph();

    // First prove the fixture is the real thing: the authoritative validator accepts it.
    let (status, validation) = post_json(
        VALIDATE_PATH,
        serde_json::to_vec(&graph).expect("graph serializes"),
    )
    .await;
    assert_eq!(status, StatusCode::OK);
    assert_eq!(validation["outcome"], "valid", "{validation}");

    let (status, response) =
        capacity(&graph, &run_inputs(), &sweep(10, 10, 10), &analysis(800)).await;
    assert_eq!(status, StatusCode::OK, "{response}");
    assert_envelope(&response);
    assert_eq!(response["outcome"], "completed");
    assert_eq!(response["contract_version_seen"], SUBMITTED_SCHEMA_VERSION);
    assert!(response.get("refusal").is_none());

    let result = &response["result"];
    // The seed, model version, load conversion, budgets and assumptions are echoed.
    assert_eq!(result["seed"], 20_260_920);
    assert_eq!(result["model_version"], MODEL_VERSION);
    assert_eq!(result["run"]["duration_ms"], 1_000);
    assert!(
        result["run"].get("arrival_interval_ms").is_none(),
        "the run must carry no arrival interval; every point supplies its own"
    );
    assert_eq!(result["analysis"]["utilisation_threshold_permille"], 800);
    assert_eq!(result["analysis"]["latency_budget_ms"], 5_000);
    assert_eq!(result["analysis"]["rejection_budget"], 0);
    assert_eq!(result["analysis"]["tolerance_permille"], 50);
    assert_eq!(result["summary"]["points"], 10);
    assert_eq!(
        result["summary"]["incomplete_points"]
            .as_array()
            .map(Vec::len),
        Some(0)
    );

    // One station per node, ordered by identifier, and the real ingress set.
    let stations = result["model"]["stations"].as_array().expect("stations");
    assert_eq!(stations.len(), 8);
    assert_eq!(
        stations
            .iter()
            .map(|station| station["station_id"].as_str().expect("id"))
            .collect::<Vec<_>>(),
        [
            "api", "cache", "cdn", "lb", "primary", "queue", "replica", "worker"
        ]
    );
    assert_eq!(
        result["model"]["ingress_ids"],
        json!(["cdn", "lb", "worker"])
    );

    // Each point echoes the conversion it used and the effective aggregate rate.
    let points = result["points"].as_array().expect("points");
    assert_eq!(points.len(), 10);
    assert_eq!(
        points[0]["load"],
        json!({ "value": 36_000, "unit": "per_hour" })
    );
    assert_eq!(
        result["sweep"],
        json!({
            "kind": "range",
            "start": { "value": 10, "unit": "per_second" },
            "step": { "value": 10, "unit": "per_second" },
            "count": 10
        }),
        "the declared sweep is echoed verbatim"
    );
    assert_eq!(points[0]["conversion"]["interval_ms"], 100);
    assert_eq!(points[0]["conversion"]["unit_ms"], 3_600_000);
    assert_eq!(points[0]["conversion"]["effective_per_hour"], 36_000);
    assert_eq!(points[0]["ingress_count"], 3);
    assert_eq!(points[0]["aggregate_effective_per_hour"], 108_000);
    assert!(
        points[0]["conversion"]["rounding"]
            .as_str()
            .is_some_and(|rule| rule.contains("ceiling")),
        "the conversion rule must reach the caller"
    );

    // Utilisation rises with load, conservation holds at every point, and the reported saturation is
    // the modelled knee beside the threshold that produced it.
    let mut previous = 0_u64;
    for point in points {
        let peaks = point["stations"]
            .as_array()
            .expect("stations")
            .iter()
            .filter_map(|station| station["utilisation_permille"].as_u64())
            .collect::<Vec<u64>>();
        let peak = peaks.iter().copied().max().unwrap_or(0);
        assert!(peak >= previous, "utilisation must not fall as load rises");
        previous = peak;

        let network = &point["network"];
        let arrivals = network["ingress_arrivals"]
            .as_u64()
            .expect("ingress arrivals");
        assert_eq!(
            arrivals,
            network["completed"].as_u64().expect("completed")
                + network["rejected"].as_u64().expect("rejected")
                + network["in_system"].as_u64().expect("in_system"),
            "conservation must hold at every swept load"
        );
        assert_eq!(point["conservation_holds"], true);
    }
    assert!(previous > 800, "the sweep must cross the threshold");

    let saturation = &result["saturation"];
    assert_eq!(saturation["status"], "reached");
    assert_eq!(saturation["threshold_permille"], 800);
    assert_eq!(saturation["binding_metric"], "utilisation_permille");
    assert!(
        saturation["definition"]
            .as_str()
            .is_some_and(|definition| definition.contains("modelled")),
        "a modelled knee must say so"
    );
    let crossing_index = saturation["point_index"].as_u64().expect("point index") as usize;
    let crossing = &points[crossing_index];
    let binding_station = saturation["binding_station"]
        .as_str()
        .expect("binding station");
    let crossing_station = crossing["stations"]
        .as_array()
        .expect("stations")
        .iter()
        .find(|station| station["station_id"] == binding_station)
        .expect("the binding station is in the crossing point");
    let observed = crossing_station["utilisation_permille"]
        .as_u64()
        .expect("utilisation");
    assert_eq!(saturation["observed_permille"], observed);
    assert!(observed > 800);

    // Headroom is the highest load inside the declared budgets. When every swept point qualifies the
    // result says the sweep is exhausted rather than presenting its top as a proven ceiling.
    let headroom = &result["headroom"];
    assert!(
        headroom["status"] == "found" || headroom["status"] == "sweep_exhausted",
        "{headroom}"
    );
    assert!(
        headroom["p95_ms"].as_u64().unwrap_or(u64::MAX)
            <= result["analysis"]["latency_budget_ms"]
                .as_u64()
                .expect("budget")
    );

    // Throughput saturation is where completed work stops rising, naming the peak station.
    let throughput = &result["throughput_saturation"];
    if throughput["status"] == "reached" {
        assert_eq!(throughput["binding_metric"], "completed");
        assert!(
            throughput["observed_completed"]
                .as_u64()
                .expect("completed")
                <= throughput["previous_completed"]
                    .as_u64()
                    .expect("previous completed")
        );
        assert!(
            throughput["definition"]
                .as_str()
                .is_some_and(|definition| definition.contains("modelled"))
        );
    } else {
        assert_eq!(throughput["status"], "not_reached");
    }

    // Guidance is derived, re-simulated and labelled a model projection.
    let guidance = &result["guidance"];
    assert_eq!(guidance["status"], "derived");
    assert!(
        guidance["definition"]
            .as_str()
            .is_some_and(|definition| definition.contains("model projection")),
        "guidance must be labelled a projection"
    );
    assert!(
        result["assumptions"]
            .as_array()
            .expect("assumptions")
            .iter()
            .any(|line| line
                .as_str()
                .is_some_and(|text| text.contains("per ingress stream"))),
        "the per-ingress rate assumption must reach the caller"
    );
    let candidates = guidance["candidates"].as_array().expect("candidates");
    assert!(!candidates.is_empty());
    for candidate in candidates {
        assert!(
            candidate["derivation"]
                .as_str()
                .is_some_and(|text| !text.is_empty()),
            "every candidate carries the arithmetic that produced it"
        );
        if let Some(projection) = candidate.get("projection") {
            assert!(
                projection["verdict"] == "matched" || projection["verdict"] == "did_not_match",
                "a projection states its verdict"
            );
            assert!(
                projection["explanation"]
                    .as_str()
                    .is_some_and(|text| !text.is_empty()),
                "a projection explains itself"
            );
            assert_eq!(projection["conservation_holds"], true);
        }
    }
    let recommended = guidance["recommended"].as_u64().expect("a recommendation");
    let recommended_candidate = &candidates[recommended as usize];
    let projection = &recommended_candidate["projection"];
    assert_eq!(
        projection["verdict"], "matched",
        "the recommended change must show its predicted improvement: {}",
        projection["explanation"]
    );
    assert!(projection["improved"].as_bool().unwrap_or(false));
    assert!(projection["clears_threshold"].as_bool().unwrap_or(false));
}

#[tokio::test]
async fn identical_capacity_requests_produce_identical_responses() {
    let body = capacity_body(
        &example_graph(),
        &run_inputs(),
        &sweep(10, 10, 5),
        &analysis(800),
    );

    let (first_status, first) =
        post_raw(CAPACITY_PATH, body.clone(), Some("application/json")).await;
    let (second_status, second) = post_raw(CAPACITY_PATH, body, Some("application/json")).await;

    assert_eq!(first_status, StatusCode::OK);
    assert_eq!(second_status, StatusCode::OK);
    assert_eq!(
        first, second,
        "the same graph, inputs, sweep and seed must replay byte for byte"
    );
}

#[tokio::test]
async fn a_non_json_content_type_is_refused() {
    let (status, text) = post_raw(
        CAPACITY_PATH,
        capacity_body(
            &example_graph(),
            &run_inputs(),
            &sweep(10, 10, 3),
            &analysis(800),
        ),
        Some("text/plain"),
    )
    .await;
    assert_eq!(status, StatusCode::UNSUPPORTED_MEDIA_TYPE);
    let response: Value = serde_json::from_str(&text).expect("response is JSON");
    assert_eq!(response["outcome"], "unparseable");
    assert_eq!(response["refusal"]["code"], "unparseable");
    assert!(response.get("result").is_none());
}

#[tokio::test]
async fn an_oversized_body_is_refused_before_it_is_read() {
    let (status, text) = post_raw(
        CAPACITY_PATH,
        vec![b' '; MAX_DOCUMENT_BYTES + 1],
        Some("application/json"),
    )
    .await;
    assert_eq!(status, StatusCode::PAYLOAD_TOO_LARGE);
    assert!(
        serde_json::from_str::<Value>(&text).is_err(),
        "an oversized body must be refused before it is interpreted"
    );
}

#[tokio::test]
async fn an_unreadable_body_is_unparseable_and_never_echoed() {
    let (status, text) = post_raw(
        CAPACITY_PATH,
        b"this is not a capacity request and must never come back".to_vec(),
        Some("application/json"),
    )
    .await;
    assert_eq!(status, StatusCode::OK);
    let response: Value = serde_json::from_str(&text).expect("response is JSON");
    assert_eq!(response["outcome"], "unparseable");
    assert!(response.get("result").is_none());
    assert!(!text.contains("must never come back"));
}

#[tokio::test]
async fn an_arrival_interval_in_the_run_is_unreadable_rather_than_ignored() {
    // Load is a rate on this route. A run that declares the arrival interval the sweep supplies is a
    // body that cannot be read, so no input is silently overridden.
    let mut run = run_inputs();
    run["arrival_interval_ms"] = json!(20);

    let (status, response) =
        capacity(&example_graph(), &run, &sweep(10, 10, 3), &analysis(800)).await;
    assert_eq!(status, StatusCode::OK);
    assert_eq!(response["outcome"], "unparseable");
    assert!(response.get("result").is_none());
}

#[tokio::test]
async fn every_reachable_refusal_is_typed_and_carries_no_metrics() {
    let example = example_graph();

    // A graph the authoritative validator rejects.
    let dangling = graph_with(
        json!([{ "id": "svc", "kind": "service", "label": "Svc", "configuration": {} }]),
        json!([{ "id": "e1", "source": "svc", "target": "missing", "relationship": "reads_from" }]),
    );
    let (_, response) = capacity(&dangling, &run_inputs(), &sweep(10, 10, 3), &analysis(800)).await;
    assert_refused(&response, "validator_rejected");

    // A sweep with no points.
    let (_, response) = capacity(
        &example,
        &run_inputs(),
        &json!({ "kind": "explicit", "loads": [] }),
        &analysis(800),
    )
    .await;
    assert_refused(&response, "sweep_empty");

    // A sweep that is not strictly increasing.
    let (_, response) = capacity(
        &example,
        &run_inputs(),
        &json!({
            "kind": "explicit",
            "loads": [
                { "value": 20, "unit": "per_second" },
                { "value": 10, "unit": "per_second" }
            ]
        }),
        &analysis(800),
    )
    .await;
    assert_refused(&response, "sweep_not_increasing");

    // A zero rate and a zero step are distinct refusals.
    let (_, response) = capacity(
        &example,
        &run_inputs(),
        &json!({ "kind": "explicit", "loads": [{ "value": 0, "unit": "per_second" }] }),
        &analysis(800),
    )
    .await;
    assert_refused(&response, "zero_rate");
    let (_, response) = capacity(
        &example,
        &run_inputs(),
        &json!({
            "kind": "range",
            "start": { "value": 10, "unit": "per_second" },
            "step": { "value": 0, "unit": "per_second" },
            "count": 3
        }),
        &analysis(800),
    )
    .await;
    assert_refused(&response, "zero_step");

    // Thresholds and budgets outside their declared bounds.
    let (_, response) = capacity(&example, &run_inputs(), &sweep(10, 10, 3), &analysis(0)).await;
    assert_refused(&response, "threshold_out_of_bounds");
    let (_, response) = capacity(
        &example,
        &run_inputs(),
        &sweep(10, 10, 3),
        &json!({
            "utilisation_threshold_permille": 800,
            "latency_budget_ms": null,
            "rejection_budget": null,
            "tolerance_permille": 50
        }),
    )
    .await;
    assert_refused(&response, "no_budget_declared");
}

#[tokio::test]
async fn each_transport_bound_is_refused_with_the_limit_named() {
    let example = example_graph();

    // Duration.
    let mut long = run_inputs();
    long["duration_ms"] = json!(MAX_RUN_DURATION_MS + 1);
    let (_, response) = capacity(&example, &long, &sweep(10, 10, 3), &analysis(800)).await;
    assert_refused(&response, "duration_over_limit");
    assert_eq!(response["refusal"]["cap"], "duration_ms");
    assert_eq!(response["refusal"]["limit"], MAX_RUN_DURATION_MS);
    assert_eq!(response["refusal"]["observed"], MAX_RUN_DURATION_MS + 1);

    // Retained trace events.
    let mut long_trace = run_inputs();
    long_trace["max_trace_events"] = json!(MAX_RETAINED_TRACE_EVENTS + 1);
    let (_, response) = capacity(&example, &long_trace, &sweep(10, 10, 3), &analysis(800)).await;
    assert_refused(&response, "trace_events_over_limit");
    assert_eq!(response["refusal"]["cap"], "retained_trace_events");

    // Bucket count: a one-millisecond bucket over a day.
    let mut buckets = run_inputs();
    buckets["duration_ms"] = json!(MAX_RUN_DURATION_MS);
    buckets["max_sim_time_ms"] = json!(MAX_RUN_DURATION_MS);
    buckets["bucket_ms"] = json!(1);
    let (_, response) = capacity(&example, &buckets, &sweep(10, 10, 3), &analysis(800)).await;
    assert_refused(&response, "buckets_over_limit");
    assert_eq!(response["refusal"]["cap"], "bucket_count");
    assert_eq!(response["refusal"]["limit"], MAX_BUCKETS);

    // Sweep length: one point past the declared cap.
    let (_, response) = capacity(
        &example,
        &run_inputs(),
        &sweep(1, 1, MAX_CAPACITY_SWEEP_POINTS + 1),
        &analysis(800),
    )
    .await;
    assert_refused(&response, "sweep_over_limit");
    assert_eq!(response["refusal"]["cap"], "sweep_points");
    assert_eq!(
        response["refusal"]["limit"],
        MAX_CAPACITY_SWEEP_POINTS as u64
    );
    assert_eq!(
        response["refusal"]["observed"],
        (MAX_CAPACITY_SWEEP_POINTS + 1) as u64
    );

    // Scheduled arrivals in a single point: 1000 requests per second over a million seconds.
    let mut dense = run_inputs();
    dense["duration_ms"] = json!(1_000_000);
    dense["max_sim_time_ms"] = json!(1_000_000);
    dense["bucket_ms"] = json!(1_000_000);
    let (_, response) = capacity(&example, &dense, &sweep(1_000, 1_000, 2), &analysis(800)).await;
    assert_refused(&response, "arrivals_over_limit");
    assert_eq!(response["refusal"]["cap"], "scheduled_arrivals");
    assert_eq!(response["refusal"]["limit"], MAX_SCHEDULED_ARRIVALS);

    // Scheduled arrivals across the whole sweep, each point inside the per-run cap.
    let mut many = run_inputs();
    many["duration_ms"] = json!(1_000_000);
    many["max_sim_time_ms"] = json!(1_000_000);
    many["bucket_ms"] = json!(1_000_000);
    let (_, response) = capacity(
        &example,
        &many,
        &sweep(100, 1, MAX_CAPACITY_SWEEP_POINTS),
        &analysis(800),
    )
    .await;
    assert_refused(&response, "sweep_arrivals_over_limit");
    assert_eq!(response["refusal"]["cap"], "sweep_scheduled_arrivals");
    assert_eq!(response["refusal"]["limit"], MAX_SWEEP_SCHEDULED_ARRIVALS);
}
