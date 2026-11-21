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
        "id": "ci-check", "seed": 7, "duration_ms": 10_000, "arrival_interval_ms": 20,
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
    // The two stated targets, and whether the design kept up.
    assert_eq!(pass.rows.len(), 3);
    assert!(pass.passed(), "{:?}", pass.rows);

    let fail = check::run(&check_file(
        json!({ "p99_ms": 0.001, "min_throughput_per_s": 1_000_000 }),
    ))
    .expect("runs");
    assert!(!fail.passed());
    assert!(
        fail.rows
            .iter()
            .filter(|row| row.label != "keeps up")
            .all(|row| row.pass == Some(false)),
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

fn report(arrivals: u64, rejected: u64, completed: u64, in_system: u64, p99: u64) -> Value {
    json!({
        "model": { "run": { "duration_ms": 10_000 } },
        "network": {
            "ingress_arrivals": arrivals, "rejected": rejected, "completed": completed, "in_system": in_system,
            "end_to_end_latency": { "status": "available", "count": completed, "p99_ms": p99 }
        }
    })
}

fn row<'a>(rows: &'a [check::Row], label: &str) -> &'a check::Row {
    rows.iter()
        .find(|row| row.label == label)
        .expect("row is present")
}

#[test]
fn one_turned_away_in_three_thousand_misses_a_zero_target() {
    let targets = check::Targets {
        max_error_permille: Some(0.0),
        ..check::Targets::default()
    };
    let rows = check::judge(&report(3_000, 1, 2_999, 0, 50), &targets);
    let turned = row(&rows, "turned away");
    assert_eq!(turned.pass, Some(false), "{turned:?}");
    assert!(turned.actual.starts_with("0.033%"), "{turned:?}");
    let tenth = check::Targets {
        max_error_permille: Some(0.1),
        ..check::Targets::default()
    };
    assert_eq!(
        row(
            &check::judge(&report(3_000, 1, 2_999, 0, 50), &tenth),
            "turned away"
        )
        .pass,
        Some(false)
    );
}

#[test]
fn a_p99_from_too_few_requests_is_not_judged() {
    let targets = check::Targets {
        p99_ms: Some(1_000.0),
        ..check::Targets::default()
    };
    let few = check::judge(&report(50, 0, 50, 0, 40), &targets);
    assert_eq!(row(&few, "p99 latency").pass, None, "{few:?}");
    let enough = check::judge(&report(500, 0, 500, 0, 40), &targets);
    assert_eq!(row(&enough, "p99 latency").pass, Some(true), "{enough:?}");
}

#[test]
fn a_growing_queue_fails_even_when_every_finished_request_was_fast() {
    let targets = check::Targets {
        p99_ms: Some(1_000.0),
        ..check::Targets::default()
    };
    // 500 completed in 10 s at a p99 of 40 ms keep about 2 in flight; 4 500 still waiting is a backlog.
    let rows = check::judge(&report(5_000, 0, 500, 4_500, 40), &targets);
    assert_eq!(row(&rows, "p99 latency").pass, Some(true));
    assert_eq!(row(&rows, "keeps up").pass, Some(false), "{rows:?}");
    assert_eq!(
        row(
            &check::judge(&report(5_000, 0, 4_998, 2, 40), &targets),
            "keeps up"
        )
        .pass,
        Some(true)
    );
}

#[test]
fn a_run_the_engine_cut_short_is_not_judged() {
    let targets = check::Targets {
        p99_ms: Some(1_000.0),
        max_error_permille: None,
        min_throughput_per_s: None,
    };
    let mut cut = report(3_000, 0, 3_000, 0, 40);
    cut["stop"] = json!("event_budget_exhausted");
    cut["covered_ms"] = json!(3_100);
    let rows = check::judge(&cut, &targets);
    let end = row(&rows, "ran to the end");
    assert_eq!(end.pass, None);
    assert!(end.actual.contains("3.1 s of 10.0 s"), "{}", end.actual);

    cut["stop"] = json!("duration_reached");
    cut["covered_ms"] = json!(10_000);
    let whole = check::judge(&cut, &targets);
    assert!(whole.iter().all(|row| row.label != "ran to the end"));
}
