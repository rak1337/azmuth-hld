//! End-to-end tests for `POST /graphs/simulate`.
//!
//! Every case goes through the real router, so the bytes a browser would send are the bytes these
//! tests send. The example document is the UI-002 web service topology, committed as a fixture and
//! submitted verbatim: first to the authoritative validator, then to the simulation boundary, so the
//! run is proven to be over a real, accepted document rather than a shape built only in a test.

use std::fs;
use std::path::PathBuf;

use axum::body::{Body, to_bytes};
use axum::http::{Request, StatusCode};
use azmuth_hld_api::{
    MAX_BUCKETS, MAX_RETAINED_TRACE_EVENTS, MAX_RUN_DURATION_MS, SIMULATE_PATH,
    SIMULATION_REPORT_VERSION, VALIDATE_PATH, router,
};
use azmuth_hld_domain::MAX_DOCUMENT_BYTES;
use serde_json::{Value, json};
use tower::ServiceExt;

/// Version of the simulation response contract under test.
const MODEL_VERSION: &str = "sim-0.4.0";
/// Domain contract the service was compiled against.
/// `schema_version` of the submitted fixture document, not the contract this build implements.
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
            "sources": [{ "kind": "human", "reference": "SIM-002 API test" }]
        }
    })
}

/// The run inputs the example is simulated with: every field explicit, nothing defaulted silently.
fn run_inputs() -> Value {
    json!({
        "id": "ui-002-example",
        "seed": 20_260_920,
        "duration_ms": 1_000,
        "arrival_interval_ms": 20,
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

/// The simulate request body: the graph plus the explicit run inputs.
fn simulate_body(graph: &Value, run: &Value) -> Vec<u8> {
    serde_json::to_vec(&json!({ "graph": graph, "run": run })).expect("request serializes")
}

/// Simulates one graph and returns the status and the parsed response.
async fn simulate(graph: &Value, run: &Value) -> (StatusCode, Value) {
    post_json(SIMULATE_PATH, simulate_body(graph, run)).await
}

/// Asserts the common fields every answered response must carry.
fn assert_envelope(response: &Value) {
    assert_eq!(response["report_version"], SIMULATION_REPORT_VERSION);
    assert_eq!(response["model_version"], MODEL_VERSION);
    // Anchored to the domain constant so a contract bump cannot leave this assertion stale.
    assert_eq!(
        response["contract_version"],
        azmuth_hld_domain::CONTRACT_VERSION
    );
    assert!(
        response["not_modelled"]
            .as_array()
            .is_some_and(|items| !items.is_empty()),
        "every response must state what is not modelled"
    );
    assert!(response["bounds"]["max_body_bytes"].is_number());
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
    for forbidden in ["\"stations\"", "\"network\"", "\"trace\"", "\"series\""] {
        assert!(
            !text.contains(forbidden),
            "a refusal must carry no metrics, found {forbidden}"
        );
    }
}

#[test]
fn the_simulation_report_contract_version_is_stated() {
    assert_eq!(SIMULATION_REPORT_VERSION, "0.1.0");
}

#[tokio::test]
async fn the_example_document_validates_and_simulates_end_to_end() {
    let graph = example_graph();

    // First prove the fixture is the real thing: the authoritative validator accepts it.
    let (status, validation) = post_json(
        VALIDATE_PATH,
        serde_json::to_vec(&graph).expect("graph serializes"),
    )
    .await;
    assert_eq!(status, StatusCode::OK);
    assert_eq!(validation["outcome"], "valid", "{validation}");

    let (status, response) = simulate(&graph, &run_inputs()).await;
    assert_eq!(status, StatusCode::OK, "{response}");
    assert_envelope(&response);
    assert_eq!(response["outcome"], "completed");
    assert_eq!(response["contract_version_seen"], SUBMITTED_SCHEMA_VERSION);
    assert!(response.get("refusal").is_none());

    let result = &response["result"];
    // The seed, the covered window and the derived model are echoed beside the metrics.
    assert_eq!(result["model"]["run"]["seed"], 20_260_920);
    assert_eq!(result["model"]["model_version"], MODEL_VERSION);
    assert_eq!(result["covered_ms"], 1_000);
    assert_eq!(result["stop"], "duration_reached");
    assert!(
        result["model"]["assumptions"]
            .as_array()
            .is_some_and(|items| items.iter().any(|item| item
                .as_str()
                .is_some_and(|text| text.contains("split equally")))),
        "the equal-split assumption must reach the caller"
    );

    // One station per node, ordered by identifier, and the real ingress set.
    let stations = result["stations"].as_array().expect("stations array");
    assert_eq!(stations.len(), 8);
    let order: Vec<&str> = stations
        .iter()
        .map(|station| station["station_id"].as_str().expect("station id"))
        .collect();
    assert_eq!(
        order,
        [
            "api", "cache", "cdn", "lb", "primary", "queue", "replica", "worker"
        ]
    );
    let ingress: Vec<&str> = result["model"]["ingress"]
        .as_array()
        .expect("ingress array")
        .iter()
        .map(|index| order[index.as_u64().expect("index") as usize])
        .collect();
    assert_eq!(ingress, ["cdn", "lb"]);

    // Conservation holds network-wide, and the reported bottleneck metric is primary's.
    let network = &result["network"];
    let arrivals = network["ingress_arrivals"]
        .as_u64()
        .expect("ingress arrivals");
    let completed = network["completed"].as_u64().expect("completed");
    let rejected = network["rejected"].as_u64().expect("rejected");
    let in_system = network["in_system"].as_u64().expect("in_system");
    assert_eq!(arrivals, completed + rejected + in_system);
    let primary = stations
        .iter()
        .find(|station| station["station_id"] == "primary")
        .expect("primary station");
    assert_eq!(primary["utilisation_permille"], 955);
    let highest = stations
        .iter()
        .filter_map(|station| station["utilisation_permille"].as_u64())
        .max()
        .expect("at least one station has capacity");
    assert_eq!(highest, 955);

    // The trace and the declared buckets are present, and truncation is reported rather than implied.
    assert!(
        result["trace"]
            .as_array()
            .is_some_and(|trace| !trace.is_empty()),
        "a completed run carries a trace"
    );
    assert_eq!(result["truncation"]["truncated"], false);
    assert_eq!(result["truncation"]["dropped"], 0);
    assert_eq!(result["bucket_width_ms"], 100);
    assert_eq!(result["bucket_count"], 10);
    let series = result["series"].as_array().expect("series array");
    assert_eq!(series.len(), 8);
    for station_series in series {
        assert_eq!(station_series["buckets"].as_array().map(Vec::len), Some(10));
    }
}

#[tokio::test]
async fn identical_requests_produce_identical_responses() {
    let body = simulate_body(&example_graph(), &run_inputs());

    let (first_status, first) =
        post_raw(SIMULATE_PATH, body.clone(), Some("application/json")).await;
    let (second_status, second) = post_raw(SIMULATE_PATH, body, Some("application/json")).await;

    assert_eq!(first_status, StatusCode::OK);
    assert_eq!(second_status, StatusCode::OK);
    assert_eq!(
        first, second,
        "the same graph, inputs and seed must replay byte for byte"
    );
}

#[tokio::test]
async fn a_non_json_content_type_is_refused() {
    let (status, text) = post_raw(
        SIMULATE_PATH,
        simulate_body(&example_graph(), &run_inputs()),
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
        SIMULATE_PATH,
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
        SIMULATE_PATH,
        b"this is not a simulate request and must never come back".to_vec(),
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
async fn a_run_past_the_trace_cap_reports_truncation_and_still_conserves() {
    let mut run = run_inputs();
    run["max_trace_events"] = json!(50);

    let (status, response) = simulate(&example_graph(), &run).await;
    assert_eq!(status, StatusCode::OK, "{response}");
    assert_eq!(response["outcome"], "completed");
    assert_eq!(
        response["caps_applied"][0]["cap"], "retained_trace_events",
        "the applied cap must be named"
    );
    assert_eq!(response["caps_applied"][0]["limit"], 50);

    let result = &response["result"];
    let truncation = &result["truncation"];
    assert_eq!(truncation["truncated"], true);
    assert_eq!(truncation["kept"], 50);
    assert_eq!(
        truncation["dropped"].as_u64().expect("dropped"),
        truncation["total"].as_u64().expect("total") - 50
    );
    assert_eq!(result["trace"].as_array().map(Vec::len), Some(50));

    // Truncation never changes an aggregate, and bucketing stays declared.
    let network = &result["network"];
    assert_eq!(
        network["ingress_arrivals"]
            .as_u64()
            .expect("ingress arrivals"),
        network["completed"].as_u64().expect("completed")
            + network["rejected"].as_u64().expect("rejected")
            + network["in_system"].as_u64().expect("in_system")
    );
    assert_eq!(result["bucket_width_ms"], 100);
    assert_eq!(result["bucket_count"], 10);
}

#[tokio::test]
async fn every_reachable_refusal_is_typed_and_carries_no_metrics() {
    let example = example_graph();

    // A dangling edge: the validator refuses before any model is derived.
    let dangling = graph_with(
        json!([{ "id": "svc", "kind": "service", "label": "Svc", "configuration": {} }]),
        json!([{ "id": "e1", "source": "svc", "target": "missing", "relationship": "reads_from" }]),
    );
    let (status, response) = simulate(&dangling, &run_inputs()).await;
    assert_eq!(status, StatusCode::OK);
    assert_refused(&response, "validator_rejected");
    assert!(
        response["refusal"]["validator_errors"]
            .as_array()
            .is_some_and(|errors| !errors.is_empty()),
        "the validator's own failures must reach the caller"
    );

    // A document with no nodes.
    let (_, response) = simulate(&graph_with(json!([]), json!([])), &run_inputs()).await;
    assert_refused(&response, "no_nodes");

    // A dependency cycle: no in-degree-zero node, so no ingress can be derived.
    let cycle = graph_with(
        json!([
            { "id": "a", "kind": "service", "label": "A", "configuration": {} },
            { "id": "b", "kind": "service", "label": "B", "configuration": {} }
        ]),
        json!([
            { "id": "e-a-b", "source": "a", "target": "b", "relationship": "calls" },
            { "id": "e-b-a", "source": "b", "target": "a", "relationship": "calls" }
        ]),
    );
    let (_, response) = simulate(&cycle, &run_inputs()).await;
    assert_refused(&response, "no_ingress");

    // An ingress with no outgoing route can never complete a request.
    let lonely = graph_with(
        json!([{ "id": "lonely", "kind": "cache", "label": "Lonely", "configuration": { "eviction": "lru" } }]),
        json!([]),
    );
    let (_, response) = simulate(&lonely, &run_inputs()).await;
    assert_refused(&response, "ingress_without_route");

    // A named ingress that is not a node.
    let mut unknown = run_inputs();
    unknown["ingress"] = json!(["ghost"]);
    let (_, response) = simulate(&example, &unknown).await;
    assert_refused(&response, "unknown_ingress");

    // More explicit ingress nodes than the mapping accepts.
    let mut too_much_ingress = run_inputs();
    too_much_ingress["ingress"] =
        Value::Array((0..=64).map(|index| json!(format!("n{index}"))).collect());
    let (_, response) = simulate(&example, &too_much_ingress).await;
    assert_refused(&response, "too_much_ingress");

    // A worker that declares more concurrency than the engine will size.
    let wide = graph_with(
        json!([
            {
                "id": "wide",
                "kind": "worker",
                "label": "Wide",
                "configuration": { "concurrency": 1_000_000 }
            },
            { "id": "db", "kind": "database", "label": "Db", "configuration": {} }
        ]),
        json!([{ "id": "e-wide-db", "source": "wide", "target": "db", "relationship": "writes_to" }]),
    );
    let (_, response) = simulate(&wide, &run_inputs()).await;
    assert_refused(&response, "too_many_servers");

    // A station with more distinct successors than the route bound allows.
    let (_, response) = simulate(&too_many_routes_graph(), &run_inputs()).await;
    assert_refused(&response, "too_many_routes");

    // A run input outside its declared bound.
    let mut zero_duration = run_inputs();
    zero_duration["duration_ms"] = json!(0);
    let (_, response) = simulate(&example, &zero_duration).await;
    assert_refused(&response, "run_input_out_of_bounds");
    assert_eq!(response["refusal"]["field"], "duration_ms");
}

#[tokio::test]
async fn each_transport_bound_is_refused_with_the_limit_named() {
    let example = example_graph();

    // Duration.
    let mut long = run_inputs();
    long["duration_ms"] = json!(MAX_RUN_DURATION_MS + 1);
    let (_, response) = simulate(&example, &long).await;
    assert_refused(&response, "duration_over_limit");
    assert_eq!(response["refusal"]["cap"], "duration_ms");
    assert_eq!(response["refusal"]["limit"], MAX_RUN_DURATION_MS);
    assert_eq!(response["refusal"]["observed"], MAX_RUN_DURATION_MS + 1);
    assert_eq!(response["caps_applied"][0]["cap"], "duration_ms");

    // Retained trace events.
    let mut long_trace = run_inputs();
    long_trace["max_trace_events"] = json!(MAX_RETAINED_TRACE_EVENTS + 1);
    let (_, response) = simulate(&example, &long_trace).await;
    assert_refused(&response, "trace_events_over_limit");
    assert_eq!(response["refusal"]["cap"], "retained_trace_events");
    assert_eq!(response["refusal"]["limit"], MAX_RETAINED_TRACE_EVENTS);

    // Bucket count: a one-millisecond bucket over a day is more buckets than the boundary allows.
    let mut too_many_buckets = run_inputs();
    too_many_buckets["duration_ms"] = json!(MAX_RUN_DURATION_MS);
    too_many_buckets["max_sim_time_ms"] = json!(MAX_RUN_DURATION_MS);
    too_many_buckets["bucket_ms"] = json!(1);
    let (_, response) = simulate(&example, &too_many_buckets).await;
    assert_refused(&response, "buckets_over_limit");
    assert_eq!(response["refusal"]["cap"], "bucket_count");
    assert_eq!(response["refusal"]["limit"], MAX_BUCKETS);
    assert_eq!(
        response["refusal"]["observed"], MAX_RUN_DURATION_MS,
        "observed is the declared bucket count"
    );

    // Scheduled arrivals: two ingress streams at one-millisecond spacing over a day.
    let mut too_many_arrivals = run_inputs();
    too_many_arrivals["duration_ms"] = json!(MAX_RUN_DURATION_MS);
    too_many_arrivals["max_sim_time_ms"] = json!(MAX_RUN_DURATION_MS);
    too_many_arrivals["arrival_interval_ms"] = json!(1);
    too_many_arrivals["bucket_ms"] = json!(MAX_RUN_DURATION_MS);
    too_many_arrivals["max_events"] = json!(50_000_000_u64); // the engine's MAX_EVENTS
    let (_, response) = simulate(&example, &too_many_arrivals).await;
    assert_refused(&response, "arrivals_over_limit");
    assert_eq!(response["refusal"]["cap"], "scheduled_arrivals");
    assert_eq!(response["refusal"]["limit"], 1_000_000);
}

/// A graph whose single station has 1001 distinct successors, past the route bound.
fn too_many_routes_graph() -> Value {
    let mut nodes = vec![
        json!({ "id": "hub", "kind": "service", "label": "Hub", "configuration": { "replicas": 1 } }),
    ];
    let mut edges = Vec::new();
    for index in 0..=1_000 {
        let id = format!("c{index}");
        nodes.push(json!({
            "id": id,
            "kind": "cache",
            "label": id,
            "configuration": { "eviction": "lru" }
        }));
        edges.push(json!({
            "id": format!("e-hub-{index}"),
            "source": "hub",
            "target": id,
            "relationship": "reads_from"
        }));
    }
    graph_with(Value::Array(nodes), Value::Array(edges))
}
