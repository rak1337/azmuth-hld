//! Engine throughput benches: events processed per second for real example graphs and a generated
//! thousand-station graph.
//!
//! Run with `cargo bench -p azmuth-hld-simulation --bench engine`. Each case derives its model once
//! and measures a full run from a fresh engine, so the figure includes queueing, routing, tracing and
//! report building — everything a browser run pays for.
#![allow(missing_docs)]

use azmuth_hld_simulation::{Network, NetworkEngine, from_graph};
use criterion::{BenchmarkId, Criterion, Throughput, criterion_group, criterion_main};
use serde_json::{Value, json};

fn run_inputs(id: &str, interval_ms: u64, duration_ms: u64) -> Value {
    json!({
        "id": id, "seed": 20260920, "duration_ms": duration_ms, "arrival_interval_ms": interval_ms,
        "service_ms": [["service", 2], ["worker", 5], ["database", 3], ["cache", 1], ["queue", 1],
                       ["load_balancer", 1], ["application_load_balancer", 1], ["external", 0], ["cdn", 1], ["dns", 1], ["api_gateway", 1]],
        "jitter_ms": 1, "queue_capacity": 200, "ingress": [], "bucket_ms": 100, "max_hops": 64,
        "max_events": 50_000_000, "max_sim_time_ms": 86_400_000, "max_trace_events": 200_000
    })
}

fn model(graph: Value, run: Value) -> Network {
    from_graph(
        serde_json::from_value(graph).expect("graph"),
        serde_json::from_value(run).expect("run inputs"),
    )
    .expect("model")
}

fn example(name: &str) -> Value {
    let path = format!("{}/../../shared/{name}", env!("CARGO_MANIFEST_DIR"));
    serde_json::from_str(&std::fs::read_to_string(path).expect("example")).expect("JSON")
}

/// One application load balancer fanning out to 100 chains of ten services: 1,002 stations.
fn thousand_stations() -> Value {
    let mut nodes = vec![
        json!({"id": "client", "kind": "web_client", "label": "client", "configuration": {}}),
        json!({"id": "lb", "kind": "application_load_balancer", "label": "lb", "configuration": {}}),
    ];
    let mut edges =
        vec![json!({"id": "entry", "source": "client", "target": "lb", "relationship": "calls"})];
    for chain in 0..100 {
        for depth in 0..10 {
            let id = format!("s{chain:03}-{depth}");
            nodes.push(json!({"id": id, "kind": "service", "label": id, "configuration": {}}));
            let source = if depth == 0 {
                "lb".to_owned()
            } else {
                format!("s{chain:03}-{}", depth - 1)
            };
            let relationship = if depth == 0 { "routes_to" } else { "calls" };
            edges.push(json!({"id": format!("e-{id}"), "source": source, "target": id, "relationship": relationship}));
        }
    }
    json!({"schema_version": "0.3.0", "graph_id": "thousand", "revision": "rev-1",
           "nodes": nodes, "edges": edges, "provenance": {"sources": []}})
}

fn cases() -> Vec<(String, Network)> {
    let web = example("../backend/api/tests/fixtures/ui-002-example.json");
    let video = example("examples/video-platform.json");
    let mut cases = Vec::new();
    for (label, interval) in [("50rps", 20), ("500rps", 2)] {
        cases.push((
            format!("web-service/{label}"),
            model(web.clone(), run_inputs("web", interval, 5_000)),
        ));
        cases.push((
            format!("video-platform/{label}"),
            model(video.clone(), run_inputs("video", interval, 5_000)),
        ));
    }
    cases.push((
        "thousand-stations/500rps".to_owned(),
        model(thousand_stations(), run_inputs("thousand", 2, 5_000)),
    ));
    cases
}

fn engine(criterion: &mut Criterion) {
    let mut group = criterion.benchmark_group("engine");
    group.sample_size(10);
    for (name, network) in cases() {
        let events = NetworkEngine::new(network.clone())
            .expect("engine")
            .finish()
            .events_processed;
        group.throughput(Throughput::Elements(events));
        group.bench_with_input(
            BenchmarkId::from_parameter(&name),
            &network,
            |bench, network| {
                bench.iter(|| {
                    NetworkEngine::new(network.clone())
                        .expect("engine")
                        .finish()
                });
            },
        );
    }
    group.finish();
}

criterion_group!(benches, engine);
criterion_main!(benches);
