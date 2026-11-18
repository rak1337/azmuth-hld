//! The CI check runs the committed example and judges targets the way the browser review does.

use azmuth_hld_engine::check;
use serde_json::{Value, json};

fn example_graph() -> Value {
    let path = concat!(
        env!("CARGO_MANIFEST_DIR"),
        "/../api/tests/fixtures/ui-002-example.json"
    );
    serde_json::from_slice(&std::fs::read(path).expect("fixture reads")).expect("fixture is JSON")
}

fn check_file(targets: Value) -> Vec<u8> {
    let run = json!({
        "id": "ci-check", "seed": 7, "duration_ms": 1_000, "arrival_interval_ms": 20,
        "service_ms": [["service", 20], ["worker", 50], ["database", 30], ["cache", 2], ["queue", 5], ["load_balancer", 1], ["external", 0]],
        "jitter_ms": 0, "queue_capacity": null, "ingress": [], "bucket_ms": 100, "max_hops": 64,
        "max_events": 5_000_000, "max_sim_time_ms": 86_400_000, "max_trace_events": 1_000
    });
    serde_json::to_vec(&json!({ "azmuth_check": 1, "name": "example", "request": { "graph": example_graph(), "run": run }, "targets": targets }))
        .expect("serializes")
}

#[test]
fn generous_targets_pass_and_impossible_ones_fail() {
    let pass = check::run(&check_file(
        json!({ "p99_ms": 1_000_000, "max_error_permille": 1000 }),
    ))
    .expect("runs");
    assert_eq!(pass.rows.len(), 2);
    assert!(pass.passed(), "{:?}", pass.rows);

    let fail = check::run(&check_file(
        json!({ "p99_ms": 0.001, "min_throughput_per_s": 1_000_000 }),
    ))
    .expect("runs");
    assert!(!fail.passed());
    assert!(
        fail.rows.iter().all(|row| row.pass == Some(false)),
        "{:?}",
        fail.rows
    );
}

#[test]
fn a_file_without_targets_or_a_refused_request_is_an_error() {
    assert!(check::run(&check_file(json!({}))).is_err());
    assert!(
        check::run(b"{\"azmuth_check\":1,\"request\":{},\"targets\":{\"p99_ms\":5}}")
            .unwrap_err()
            .contains("refused")
    );
    assert!(check::run(b"not json").is_err());
}
