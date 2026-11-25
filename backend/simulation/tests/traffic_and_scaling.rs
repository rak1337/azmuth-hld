//! Random arrivals, the slow tail, high percentiles and autoscaling on a two-station path.
//!
//! Each behaviour is checked against the even, untailed, fixed-size run of the same graph, so the
//! assertions name what the new input changed rather than recording one run's numbers.

use azmuth_hld_domain::{
    Edge, EdgeBehavior, Graph, GraphId, Node, NodeConfiguration, NodeId, NodeKind, Provenance,
    Relationship, SourceKind, SourceRef,
};
use azmuth_hld_simulation::{
    ArrivalProcess, AutoscalePolicy, LatencyStats, NetworkEngine, RunInputs, SimulationReport,
    SlowTail, StationMetrics, from_graph,
};

fn node(id: &str, kind: NodeKind, replicas: Option<u32>) -> Node {
    Node {
        id: NodeId::new(id).expect("valid id"),
        kind,
        label: id.to_owned(),
        parent_id: None,
        technology: None,
        configuration: NodeConfiguration {
            replicas,
            ..Default::default()
        },
        source_refs: Vec::new(),
    }
}

fn path() -> Graph {
    path_with(1)
}

fn path_with(api_replicas: u32) -> Graph {
    Graph {
        schema_version: "0.1.0".to_owned(),
        graph_id: GraphId::new("graph-scaling").expect("valid id"),
        revision: "rev-0001".to_owned(),
        nodes: vec![
            node("users", NodeKind::External, None),
            node("api", NodeKind::Service, Some(api_replicas)),
            node("db", NodeKind::Database, None),
        ],
        edges: vec![
            Edge {
                id: azmuth_hld_domain::EdgeId::new("e-users-api").expect("valid id"),
                source: NodeId::new("users").expect("valid id"),
                target: NodeId::new("api").expect("valid id"),
                relationship: Relationship::Calls,
                behavior: EdgeBehavior::default(),
            },
            Edge {
                id: azmuth_hld_domain::EdgeId::new("e-api-db").expect("valid id"),
                source: NodeId::new("api").expect("valid id"),
                target: NodeId::new("db").expect("valid id"),
                relationship: Relationship::ReadsFrom,
                behavior: EdgeBehavior::default(),
            },
        ],
        provenance: Provenance {
            sources: vec![SourceRef {
                kind: SourceKind::Human,
                reference: "traffic and scaling test".to_owned(),
                title: None,
                accessed: None,
            }],
            note: None,
            recorded_at: None,
        },
    }
}

fn inputs(arrival_interval_ms: u64) -> RunInputs {
    RunInputs {
        workloads: Vec::new(),
        id: "traffic-and-scaling".to_owned(),
        seed: 42,
        duration_ms: 20_000,
        arrival_interval_ms,
        service_ms: vec![
            (NodeKind::Service, 20),
            (NodeKind::Database, 2),
            (NodeKind::External, 0),
        ],
        jitter_ms: 0,
        queue_capacity: Some(50),
        ingress: Vec::new(),
        bucket_ms: 1_000,
        max_hops: 64,
        max_events: 5_000_000,
        max_sim_time_ms: 86_400_000,
        max_trace_events: 1_000,
        arrival_process: ArrivalProcess::Even,
        slow_tail: None,
        autoscaling: Vec::new(),
    }
}

fn run(inputs: RunInputs) -> SimulationReport {
    NetworkEngine::new(from_graph(path(), inputs).expect("the path maps"))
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

fn percentiles(latency: &LatencyStats) -> (u64, u64, u64, u64) {
    match latency {
        LatencyStats::Available {
            median_ms,
            p99_ms,
            p999_ms,
            max_ms,
            ..
        } => (*median_ms, *p99_ms, *p999_ms, *max_ms),
        LatencyStats::Unavailable => panic!("latency should be available"),
    }
}

#[test]
fn random_arrivals_keep_the_mean_rate_replay_by_seed_and_queue_where_even_arrivals_do_not() {
    // 40ms apart against 20ms of service: even arrivals never wait at the api.
    let even = run(inputs(40));
    let random = run(RunInputs {
        arrival_process: ArrivalProcess::Random,
        ..inputs(40)
    });
    assert_eq!(even.network.ingress_arrivals, 500);
    let arrivals = random.network.ingress_arrivals;
    assert!(
        (440..=560).contains(&arrivals),
        "random arrivals keep the mean rate, got {arrivals}"
    );

    // Station latency is service time; waiting shows up end to end.
    let (even_median, even_p99, _, _) = percentiles(&even.network.end_to_end_latency);
    assert_eq!(
        even_median, even_p99,
        "even arrivals at half load never queue"
    );
    let (random_median, random_p99, _, _) = percentiles(&random.network.end_to_end_latency);
    assert_eq!(
        random_median, even_median,
        "most requests still find the api free"
    );
    assert!(
        random_p99 > even_p99 * 2,
        "bunched arrivals make some requests wait"
    );

    let again = run(RunInputs {
        arrival_process: ArrivalProcess::Random,
        ..inputs(40)
    });
    assert_eq!(again.network, random.network, "the same seed replays");
    let other = run(RunInputs {
        arrival_process: ArrivalProcess::Random,
        seed: 43,
        ..inputs(40)
    });
    assert_ne!(other.network.ingress_arrivals, arrivals, "seeds diverge");
}

#[test]
fn a_slow_tail_moves_the_p99_and_leaves_the_median() {
    // 500 requests 250ms apart: even a 10x slow request (200ms at the api, 20ms at the database)
    // never makes the next one wait.
    let long = || RunInputs {
        duration_ms: 125_000,
        ..inputs(250)
    };
    let plain = run(long());
    let tailed = run(RunInputs {
        slow_tail: Some(SlowTail {
            permille: 50,
            factor: 10,
        }),
        ..long()
    });
    let (plain_median, plain_p99, _, _) = percentiles(&station(&plain, "api").latency);
    let (tailed_median, tailed_p99, tailed_p999, _) = percentiles(&station(&tailed, "api").latency);
    assert_eq!(plain_median, 20);
    assert_eq!(plain_p99, 20);
    assert_eq!(tailed_median, 20, "most requests are untouched");
    assert_eq!(
        tailed_p99, 200,
        "about one in twenty requests takes ten times as long"
    );
    assert!(tailed_p999 >= tailed_p99);
}

#[test]
fn autoscaling_adds_instances_under_load_and_counts_their_capacity() {
    // 10ms apart against 20ms of service needs two instances; one alone overflows its queue.
    let fixed = run(inputs(10));
    let scaled = run(RunInputs {
        autoscaling: vec![AutoscalePolicy {
            node_id: "api".to_owned(),
            min_servers: 1,
            max_servers: 6,
            target_utilisation_permille: 600,
            interval_ms: 1_000,
            warmup_ms: 500,
        }],
        ..inputs(10)
    });

    let fixed_api = station(&fixed, "api");
    assert!(fixed_api.autoscaling.is_none());
    assert!(fixed_api.rejected > 0, "one instance cannot keep up");

    let api = station(&scaled, "api");
    let scaling = api.autoscaling.as_ref().expect("autoscaling evidence");
    assert_eq!(scaling.start_servers, 1);
    assert!(scaling.scale_ups >= 1);
    assert!(scaling.peak_servers >= 2 && scaling.peak_servers <= 6);
    assert!(scaling.mean_servers_milli > 1_000);
    assert!(
        api.capacity_ms > fixed_api.capacity_ms,
        "added instances add capacity"
    );
    assert!(
        api.rejected < fixed_api.rejected,
        "scaling out turns fewer requests away"
    );
    assert!(scaled.network.conservation_holds());
    for pair in scaling.timeline.windows(2) {
        assert!(
            pair[0].at_ms <= pair[1].at_ms,
            "the timeline is in time order"
        );
    }
}

#[test]
fn autoscaling_scales_back_in_when_the_load_drops_and_never_below_the_floor() {
    // Four instances for a load a tenth of one can carry: the policy retires idle ones.
    let policy = |min_servers: u32| AutoscalePolicy {
        node_id: "api".to_owned(),
        min_servers,
        max_servers: 8,
        target_utilisation_permille: 700,
        interval_ms: 1_000,
        warmup_ms: 0,
    };
    let scaled = |min_servers: u32| {
        let report = NetworkEngine::new(
            from_graph(
                path_with(4),
                RunInputs {
                    autoscaling: vec![policy(min_servers)],
                    ..inputs(200)
                },
            )
            .expect("the path maps"),
        )
        .expect("engine builds")
        .run();
        station(&report, "api")
            .autoscaling
            .clone()
            .expect("autoscaling evidence")
    };

    let shrink = scaled(1);
    assert_eq!(shrink.start_servers, 4);
    assert_eq!(shrink.scale_ups, 0);
    assert!(shrink.scale_downs >= 1);
    assert_eq!(shrink.final_servers, 1);

    let floored = scaled(3);
    assert_eq!(floored.final_servers, 3, "never below the floor");
}

#[test]
fn autoscaling_and_slow_tail_inputs_are_bounded() {
    let refused = |inputs: RunInputs| from_graph(path(), inputs).is_err();
    assert!(refused(RunInputs {
        slow_tail: Some(SlowTail {
            permille: 10,
            factor: 1,
        }),
        ..inputs(40)
    }));
    assert!(refused(RunInputs {
        slow_tail: Some(SlowTail {
            permille: 0,
            factor: 5,
        }),
        ..inputs(40)
    }));
    let policy = |node: &str, min: u32, max: u32| AutoscalePolicy {
        node_id: node.to_owned(),
        min_servers: min,
        max_servers: max,
        target_utilisation_permille: 700,
        interval_ms: 1_000,
        warmup_ms: 0,
    };
    assert!(refused(RunInputs {
        autoscaling: vec![policy("api", 3, 2)],
        ..inputs(40)
    }));
    assert!(
        refused(RunInputs {
            autoscaling: vec![policy("db", 1, 4)],
            ..inputs(40)
        }),
        "database lanes are shards, not instances"
    );
    assert!(
        refused(RunInputs {
            autoscaling: vec![policy("users", 1, 4)],
            ..inputs(40)
        }),
        "a pass-through has no instances"
    );
    assert!(refused(RunInputs {
        autoscaling: vec![policy("ghost", 1, 4)],
        ..inputs(40)
    }));
    assert!(!refused(RunInputs {
        autoscaling: vec![policy("api", 1, 4)],
        ..inputs(40)
    }));
}
