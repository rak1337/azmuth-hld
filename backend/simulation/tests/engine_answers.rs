//! Runs and capacity answers that used to stop early, blame the wrong input or recommend nothing.

use azmuth_hld_domain::Graph;
use azmuth_hld_simulation::{
    AnalysisInputs, CapacityError, CapacityReport, Guidance, Headroom, LoadRate, LoadSweep,
    LoadUnit, ModelError, Network, NetworkEngine, StopReason, ThroughputSaturation, analyse,
    from_graph,
};
use serde_json::{Value, json};

/// A service in front of one database, joined by the given `(source, relationship, target)` wires.
fn document(edges: &[(&str, &str, &str)]) -> Graph {
    let node = |id: &str, kind: &str| json!({"id":id,"kind":kind,"label":id,"configuration":{}});
    let edges: Vec<Value> = edges
        .iter()
        .enumerate()
        .map(|(index, (source, relationship, target))| {
            json!({"id":format!("e{index}"),"source":source,"target":target,"relationship":relationship})
        })
        .collect();
    serde_json::from_value(json!({
        "schema_version":"0.3.0", "graph_id":"engine-answers", "revision":"rev-1",
        "nodes":[node("api","service"), node("primary","database"), node("replica","database")],
        "edges":edges, "provenance":{}
    }))
    .expect("the document reads")
}

fn chain() -> Graph {
    document(&[
        ("api", "reads_from", "primary"),
        ("primary", "replicates_to", "replica"),
    ])
}

/// Run inputs over one second, without an arrival interval, with `extra` keys set on top.
fn run_json(extra: Value) -> Value {
    let mut run = json!({
        "id":"engine-answers", "seed":7, "duration_ms":1_000, "jitter_ms":0, "queue_capacity":null,
        "service_ms":[["service",1],["database",30]], "ingress":["api"], "bucket_ms":100,
        "max_hops":64, "max_events":5_000_000, "max_sim_time_ms":86_400_000, "max_trace_events":10_000
    });
    for (key, value) in extra.as_object().expect("an object") {
        run[key] = value.clone();
    }
    run
}

fn model(graph: Graph, mut extra: Value) -> Result<Network, ModelError> {
    extra["arrival_interval_ms"] = json!(20);
    from_graph(
        graph,
        serde_json::from_value(run_json(extra)).expect("the inputs read"),
    )
}

fn sweep(loads: &[(u64, LoadUnit)], threshold: u32, latency_budget_ms: u64) -> CapacityReport {
    analyse(
        chain(),
        serde_json::from_value(run_json(json!({}))).expect("the inputs read"),
        LoadSweep::Explicit {
            loads: loads
                .iter()
                .map(|(value, unit)| LoadRate::new(*value, *unit))
                .collect(),
        },
        AnalysisInputs {
            utilisation_threshold_permille: threshold,
            latency_budget_ms: Some(latency_budget_ms),
            rejection_budget: Some(0),
            tolerance_permille: 50,
        },
    )
    .expect("the sweep runs")
}

#[test]
fn a_quiet_start_does_not_end_the_run_before_its_traffic() {
    // The autoscaler checks every 10ms from the start, and a check leaves no trace event.
    let engine = || {
        let network = model(
            chain(),
            json!({
                "autoscaling":[{"node_id":"api","min_servers":1,"max_servers":2,
                    "target_utilisation_permille":500,"interval_ms":10,"warmup_ms":0}],
                "workloads":[{"id":"late","path":["api","primary"],"arrival_interval_ms":20,"duration_ms":1_000,
                    "traffic_windows":[{"start_ms":0,"end_ms":500,"arrival_interval_ms":0}]}]
            }),
        )
        .expect("the model derives");
        NetworkEngine::new(network).expect("the engine builds")
    };
    let report = engine().finish();
    assert_eq!(report.stop, Some(StopReason::DurationReached));
    assert_eq!(report.network.ingress_arrivals, 25);
    assert_eq!(engine().run(), report);
}

#[test]
fn a_refused_workload_says_what_is_wrong_with_it() {
    let error = model(
        chain(),
        json!({"workloads":[{"id":"read","path":["api","primary"],"arrival_interval_ms":20,"duration_ms":1_000,
            "circuit_breakers":[{"node_id":"primary","failure_threshold":0,"cooldown_ms":10}]}]}),
    )
    .expect_err("a circuit needs a threshold");
    assert!(error.to_string().contains("threshold"), "{error}");
}

#[test]
fn a_physical_read_quorum_accepts_its_read_wires_in_any_order() {
    let derive = |edges: &[(&str, &str, &str)]| {
        let edges: Vec<_> = edges
            .iter()
            .copied()
            .chain([
                ("api", "reads_from", "replica"),
                ("primary", "replicates_to", "replica"),
            ])
            .collect();
        model(
            document(&edges),
            json!({"workloads":[{"id":"read","path":["api","primary"],"operation":"read",
                "arrival_interval_ms":100,"duration_ms":1,
                "replication":[{"primary":"primary","replica":"replica","lag_ms":0}],
                "physical_read_quorum":{"targets":["primary","replica"],"required_replies":2,"response_payload_bytes":0}}]}),
        )
    };
    let read = ("api", "reads_from", "primary");
    let write = ("api", "writes_to", "primary");
    derive(&[read, write]).expect("the read wire first");
    derive(&[write, read]).expect("the write wire first");
    derive(&[write]).expect_err("no read wire to the primary");
}

#[test]
fn a_kind_given_two_service_times_is_refused() {
    let error = model(
        chain(),
        json!({"service_ms":[["service",1],["service",500]]}),
    )
    .expect_err("one time per kind");
    assert!(error.to_string().contains("service_ms"), "{error}");
}

#[test]
fn headroom_counts_the_complete_points_it_considered_when_none_qualified() {
    let report = sweep(
        &[(5, LoadUnit::PerSecond), (10, LoadUnit::PerSecond)],
        800,
        0,
    );
    let Headroom::NoneQualified {
        qualifying_points, ..
    } = report.headroom
    else {
        panic!("no load answers in 0ms: {:?}", report.headroom);
    };
    assert_eq!(qualifying_points, 2);
}

#[test]
fn loads_that_send_the_same_requests_do_not_saturate_the_network() {
    // One and two an hour both send one request in a second.
    let report = sweep(
        &[(1, LoadUnit::PerHour), (2, LoadUnit::PerHour)],
        800,
        1_000,
    );
    assert!(
        matches!(
            report.throughput_saturation,
            ThroughputSaturation::NotReached { .. }
        ),
        "{:?}",
        report.throughput_saturation
    );
}

#[test]
fn a_range_sweep_holds_every_point_to_the_rate_bound() {
    let range = LoadSweep::Range {
        start: LoadRate::new(1, LoadUnit::PerSecond),
        step: LoadRate::new(u64::MAX, LoadUnit::PerSecond),
        count: 3,
    };
    assert!(matches!(
        range.expand(),
        Err(CapacityError::RateOutOfBounds { index: 1, .. })
    ));
}

#[test]
fn guidance_recommends_a_change_and_not_the_lack_of_one() {
    // At a threshold of 1 per mille no whole service time clears the database.
    let report = sweep(
        &[(5, LoadUnit::PerSecond), (10, LoadUnit::PerSecond)],
        1,
        1_000,
    );
    let Guidance::Derived {
        candidates,
        recommended,
        recommended_reason,
        binding_station,
        ..
    } = report.guidance
    else {
        panic!("the database saturates: {:?}", report.guidance);
    };
    assert_eq!(binding_station, "primary");
    let chosen = &candidates[recommended.expect("a projected change")];
    assert_eq!(chosen.change, "add_servers");
    assert!(chosen.projection.is_some());
    assert!(recommended_reason.contains("no positive service time"));
}
