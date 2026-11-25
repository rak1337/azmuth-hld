//! Tests for the multi-station path: graph mapping, routing, conservation, the bounded trace, the
//! declared buckets, conservation under truncation and every typed refusal.
//!
//! Expected values are hand-computed from the derived model and the run inputs, not recorded from a
//! previous run. The UI-002 example topology is reconstructed here from the packet's table and edge
//! list, so these tests exercise the same document shape the workbench submits.

use std::collections::BTreeMap;

use azmuth_hld_domain::{
    DatabaseEngine, Edge, EdgeBehavior, EvictionPolicy, Graph, GraphId, LoadBalancerAlgorithm,
    Node, NodeId, NodeKind, Provenance, QueueOrdering, Relationship, SourceKind, SourceRef,
};
use azmuth_hld_simulation::{
    LatencyStats, ModelError, Network, NetworkEngine, RunInputs, SimulationReport, StationRole,
    TraceKind, from_graph,
};

fn id(value: &str) -> NodeId {
    NodeId::new(value).expect("test identifier is valid")
}

fn gid(value: &str) -> GraphId {
    GraphId::new(value).expect("test identifier is valid")
}

fn eid(value: &str) -> azmuth_hld_domain::EdgeId {
    azmuth_hld_domain::EdgeId::new(value).expect("test identifier is valid")
}

fn node(
    id_value: &str,
    kind: NodeKind,
    configuration: azmuth_hld_domain::NodeConfiguration,
) -> Node {
    Node {
        id: id(id_value),
        kind,
        label: format!("{id_value} label"),
        parent_id: None,
        technology: None,
        configuration,
        source_refs: Vec::new(),
    }
}

fn edge(source: &str, relationship: Relationship, target: &str) -> Edge {
    Edge {
        // The relationship is part of the identifier so the example's two api->primary edges stay
        // distinct identifiers, which the contract requires and the mapping then deduplicates.
        id: eid(&format!("e-{source}-{}-{target}", relationship.as_str())),
        source: id(source),
        target: id(target),
        relationship,
        behavior: EdgeBehavior::default(),
    }
}

fn graph(nodes: Vec<Node>, edges: Vec<Edge>) -> Graph {
    Graph {
        schema_version: "0.1.0".to_owned(),
        graph_id: gid("graph-test"),
        revision: "rev-0001".to_owned(),
        nodes,
        edges,
        provenance: Provenance {
            sources: vec![SourceRef {
                kind: SourceKind::Human,
                reference: "SIM-002 test".to_owned(),
                title: None,
                accessed: None,
            }],
            note: None,
            recorded_at: None,
        },
    }
}

/// The UI-002 web service topology: eight nodes, ten edges, every triple permitted by the matrix.
fn ui_002_example() -> Graph {
    let nodes = vec![
        node("cdn", NodeKind::External, Default::default()),
        node(
            "lb",
            NodeKind::LoadBalancer,
            azmuth_hld_domain::NodeConfiguration {
                algorithm: Some(LoadBalancerAlgorithm::RoundRobin),
                ..Default::default()
            },
        ),
        node(
            "api",
            NodeKind::Service,
            azmuth_hld_domain::NodeConfiguration {
                replicas: Some(3),
                ..Default::default()
            },
        ),
        node(
            "cache",
            NodeKind::Cache,
            azmuth_hld_domain::NodeConfiguration {
                eviction: Some(EvictionPolicy::Lru),
                ..Default::default()
            },
        ),
        node(
            "primary",
            NodeKind::Database,
            azmuth_hld_domain::NodeConfiguration {
                engine: Some(DatabaseEngine::Postgres),
                ..Default::default()
            },
        ),
        node(
            "replica",
            NodeKind::Database,
            azmuth_hld_domain::NodeConfiguration {
                engine: Some(DatabaseEngine::Postgres),
                ..Default::default()
            },
        ),
        node(
            "queue",
            NodeKind::Queue,
            azmuth_hld_domain::NodeConfiguration {
                ordering: Some(QueueOrdering::Fifo),
                ..Default::default()
            },
        ),
        node(
            "worker",
            NodeKind::Worker,
            azmuth_hld_domain::NodeConfiguration {
                concurrency: Some(4),
                ..Default::default()
            },
        ),
    ];
    let edges = vec![
        edge("lb", Relationship::RoutesTo, "api"),
        edge("cdn", Relationship::Calls, "api"),
        edge("api", Relationship::ReadsFrom, "cache"),
        edge("api", Relationship::ReadsFrom, "primary"),
        edge("api", Relationship::WritesTo, "primary"),
        edge("api", Relationship::ReadsFrom, "replica"),
        edge("api", Relationship::PublishesTo, "queue"),
        edge("worker", Relationship::ConsumesFrom, "queue"),
        edge("worker", Relationship::WritesTo, "primary"),
        edge("worker", Relationship::ReadsFrom, "cache"),
    ];
    graph(nodes, edges)
}

fn run_inputs() -> RunInputs {
    RunInputs {
        workloads: Vec::new(),
        id: "sim-002-test".to_owned(),
        seed: 20_260_920,
        duration_ms: 1_000,
        arrival_interval_ms: 20,
        service_ms: vec![
            (NodeKind::Service, 20),
            (NodeKind::Worker, 50),
            (NodeKind::Database, 30),
            (NodeKind::Cache, 2),
            (NodeKind::Queue, 5),
            (NodeKind::LoadBalancer, 1),
            (NodeKind::External, 0),
        ],
        jitter_ms: 0,
        queue_capacity: None,
        ingress: Vec::new(),
        bucket_ms: 100,
        max_hops: 64,
        max_events: 5_000_000,
        max_sim_time_ms: 86_400_000,
        max_trace_events: 2_000_000,
        arrival_process: azmuth_hld_simulation::ArrivalProcess::Even,
        slow_tail: None,
        autoscaling: Vec::new(),
    }
}

fn example_network(inputs: RunInputs) -> Network {
    from_graph(ui_002_example(), inputs).expect("the example topology maps")
}

fn example_report(inputs: RunInputs) -> SimulationReport {
    NetworkEngine::new(example_network(inputs))
        .expect("engine builds")
        .run()
}

#[test]
fn the_example_topology_maps_to_one_station_per_node() {
    let network = example_network(run_inputs());

    assert_eq!(network.stations.len(), 8, "one station per graph node");
    // Station order is node-identifier order, not document order.
    let order: Vec<&str> = network
        .stations
        .iter()
        .map(|station| station.id.as_str())
        .collect();
    assert_eq!(
        order,
        vec![
            "api", "cache", "cdn", "lb", "primary", "queue", "replica", "worker"
        ]
    );
    // Servers come from the document: replicas for a service, concurrency for a worker, one otherwise.
    let servers: BTreeMap<&str, u32> = network
        .stations
        .iter()
        .map(|station| (station.id.as_str(), station.servers))
        .collect();
    assert_eq!(servers["api"], 3);
    assert_eq!(servers["worker"], 4);
    assert_eq!(servers["primary"], 1);
    assert_eq!(servers["cdn"], 1);

    // The worker receives messages from the queue; only cdn/lb create demand.
    let ingress: Vec<&str> = network
        .ingress
        .iter()
        .map(|index| network.stations[*index].id.as_str())
        .collect();
    assert_eq!(ingress, vec!["cdn", "lb"]);
    assert!(network.ingress_derived);

    // external is pass-through: no service time, and its role says so.
    let cdn = &network.stations[network.index_of("cdn").expect("cdn exists")];
    assert_eq!(cdn.role, StationRole::PassThrough);
    assert_eq!(cdn.service_ms, 0);
    assert!(cdn.is_pass_through());

    // api has four distinct successors (cache, primary, replica, queue); the duplicated
    // api->primary pairing is one route, not two.
    let api = &network.stations[network.index_of("api").expect("api exists")];
    assert_eq!(api.route_count(), 4);
    assert_eq!(api.deduplicated_edges, 1);
    assert_eq!(network.deduplicated_edges, 1);
    assert_eq!(network.routes.len(), 9, "ten edges minus one duplicate");

    // Every assumption the response must carry is present.
    assert!(
        network
            .assumptions
            .iter()
            .any(|assumption| assumption.contains("split equally"))
    );
    assert!(
        network
            .assumptions
            .iter()
            .any(|assumption| assumption.contains("unbounded"))
    );
    network.audited().expect("the derived model audits clean");
}

#[test]
fn conservation_holds_on_the_example_topology() {
    let report = example_report(run_inputs());

    assert!(report.network.conservation_holds(), "{:?}", report.network);
    assert_eq!(
        report.network.ingress_arrivals,
        report.network.completed + report.network.rejected + report.network.in_system
    );
    assert_eq!(
        report.network.in_system,
        report
            .stations
            .iter()
            .map(|station| station.in_system)
            .sum::<u64>()
    );
    assert_eq!(report.network.in_system, 8);
    assert!(report.network.arrivals > report.network.ingress_arrivals);
    assert!(report.is_final());
    assert_eq!(report.covered_ms, 1_000);
    // Per-station conservation, for every station.
    for station in &report.stations {
        assert_eq!(
            station.arrivals,
            station.completed + station.rejected + station.in_system,
            "station {} breaks conservation",
            station.station_id
        );
    }
    // 50 ticks at each of two demand sources; worker demand comes from queue delivery.
    assert_eq!(report.network.ingress_arrivals, 100);
    assert!(report.network.completed > 0);
    assert_eq!(report.network.truncated_journeys, 0);
}

#[test]
fn the_shared_primary_database_is_the_reported_bottleneck() {
    let report = example_report(run_inputs());
    let bottleneck = report
        .network
        .bottleneck(&report.stations)
        .expect("at least one station has capacity");

    // The assertion is the reported metric, not the conclusion.
    assert_eq!(bottleneck.station_id, "primary");
    let primary = bottleneck
        .utilisation_permille
        .expect("primary has capacity");
    let others: Vec<(&str, Option<u32>)> = report
        .stations
        .iter()
        .filter(|station| station.station_id != "primary")
        .map(|station| (station.station_id.as_str(), station.utilisation_permille))
        .collect();
    assert!(
        others
            .iter()
            .all(|(_, utilisation)| utilisation.unwrap_or(0) < primary),
        "primary={primary}, others={others:?}"
    );
    assert!(primary > 0, "the run must actually load primary");
    // Two ingress streams generate 100 requests. Queue deliveries feed the worker
    // instead of generating a third independent stream. The primary serves at
    // 21–51, 61–91, 101–131, then continuously from 135 to the 1000ms cutoff.
    assert_eq!(
        primary,
        3 * 30 + (1000 - 135),
        "hand-computed primary utilisation"
    );
}

#[test]
fn a_fan_out_station_reaches_every_distinct_successor_and_a_terminal_station_completes() {
    let report = example_report(run_inputs());
    let api = report
        .stations
        .iter()
        .find(|station| station.station_id == "api")
        .expect("api station");
    let successors = ["cache", "primary", "queue", "replica"];
    for successor in successors {
        let station = report
            .stations
            .iter()
            .find(|station| station.station_id == successor)
            .expect("successor station");
        assert!(
            station.arrivals > 0,
            "fan-out must reach {successor} (arrivals={})",
            station.arrivals
        );
    }
    // Every station in the example is reachable from the ingress set.
    for station in &report.stations {
        assert!(
            station.arrivals > 0,
            "station {} never received traffic",
            station.station_id
        );
    }
    // A request that reaches a station with no successors ends its journey there. The terminal set of
    // the example is cache, primary and replica. Queue forwards to its consumer.
    let terminal = ["cache", "primary", "replica"];
    let completions: u64 = report
        .stations
        .iter()
        .filter(|station| terminal.contains(&station.station_id.as_str()))
        .map(|station| station.completed)
        .sum();
    assert!(completions > 0);
    assert_eq!(report.network.completed, completions);

    // api recorded a route; a terminal station recorded a journey end.
    assert!(
        report
            .trace
            .iter()
            .any(|event| event.station_id == "api" && event.kind == TraceKind::Route)
    );
    assert!(
        report
            .trace
            .iter()
            .any(|event| event.station_id == "primary" && event.kind == TraceKind::JourneyEnd)
    );
    let _ = api;
}

#[test]
fn equal_split_reaches_every_successor_of_a_pure_fan_out() {
    // One service with three distinct terminal caches: the service's completions must split 3 ways.
    let nodes = vec![
        node(
            "fan",
            NodeKind::Service,
            azmuth_hld_domain::NodeConfiguration {
                replicas: Some(1),
                ..Default::default()
            },
        ),
        node(
            "a",
            NodeKind::Cache,
            azmuth_hld_domain::NodeConfiguration {
                eviction: Some(EvictionPolicy::Lru),
                ..Default::default()
            },
        ),
        node(
            "b",
            NodeKind::Cache,
            azmuth_hld_domain::NodeConfiguration {
                eviction: Some(EvictionPolicy::Lru),
                ..Default::default()
            },
        ),
        node(
            "c",
            NodeKind::Cache,
            azmuth_hld_domain::NodeConfiguration {
                eviction: Some(EvictionPolicy::Lru),
                ..Default::default()
            },
        ),
    ];
    let edges = vec![
        edge("fan", Relationship::ReadsFrom, "a"),
        edge("fan", Relationship::ReadsFrom, "b"),
        edge("fan", Relationship::ReadsFrom, "c"),
    ];
    let mut inputs = run_inputs();
    inputs.ingress = vec!["fan".to_owned()];
    inputs.arrival_interval_ms = 10;
    // 100 arrivals over one second. A 5ms service on the one server (200/s) keeps up with the 10ms
    // inter-arrival time, so all 100 of them complete at fan and the 100 completions split three
    // ways: 34, 33, 33.
    inputs.service_ms = vec![(NodeKind::Service, 5), (NodeKind::Cache, 2)];
    let network = from_graph(graph(nodes, edges), inputs).expect("fan-out maps");
    let mut engine = NetworkEngine::new(network).expect("engine builds");
    let report = engine.run();

    assert!(report.network.conservation_holds());
    let arrivals: Vec<(&str, u64)> = report
        .stations
        .iter()
        .filter(|station| ["a", "b", "c"].contains(&station.station_id.as_str()))
        .map(|station| (station.station_id.as_str(), station.arrivals))
        .collect();
    assert_eq!(arrivals.len(), 3);
    for (id, count) in &arrivals {
        assert!(*count > 0, "successor {id} received no traffic");
        // 100 completions split equally: 34, 33, 33 by construction.
        assert!(
            (33..=34).contains(count),
            "successor {id} received {count}, not an equal share of 100"
        );
    }
    // Every fan completion routed, and each cache is terminal.
    let fan = report
        .stations
        .iter()
        .find(|station| station.station_id == "fan")
        .expect("fan station");
    assert_eq!(fan.completed, 100);
    assert_eq!(report.network.completed, 100);
    assert_eq!(
        report
            .trace
            .iter()
            .filter(|event| event.kind == TraceKind::Route)
            .count() as u64,
        fan.completed
    );
}

#[test]
fn a_duplicated_edge_pair_is_counted_once_and_reported_as_deduplicated() {
    let nodes = vec![
        node("svc", NodeKind::Service, Default::default()),
        node("db", NodeKind::Database, Default::default()),
    ];
    let edges = vec![
        edge("svc", Relationship::ReadsFrom, "db"),
        Edge {
            id: eid("e-svc-db-write"),
            source: id("svc"),
            target: id("db"),
            relationship: Relationship::WritesTo,
            behavior: EdgeBehavior::default(),
        },
    ];
    let network = from_graph(graph(nodes, edges), run_inputs()).expect("duplicate pair maps");
    let svc = &network.stations[network.index_of("svc").expect("svc exists")];
    assert_eq!(svc.route_count(), 1, "the pair is one route");
    assert_eq!(svc.deduplicated_edges, 1);
    assert_eq!(network.routes.len(), 1);
    assert!(
        network
            .assumptions
            .iter()
            .any(|assumption| assumption.contains("1 edge pairing(s) were deduplicated"))
    );
    // The retained trace shows exactly one route kind and the database sees every request once.
    let report = NetworkEngine::new(network).expect("engine builds").run();
    assert!(report.network.conservation_holds());
    let db = report
        .stations
        .iter()
        .find(|station| station.station_id == "db")
        .expect("db station");
    let svc = report
        .stations
        .iter()
        .find(|station| station.station_id == "svc")
        .expect("svc station");
    assert_eq!(
        db.arrivals, svc.completed,
        "a duplicated pair must not double the downstream load"
    );
}

#[test]
fn a_pass_through_external_station_has_no_capacity_and_never_queues() {
    let report = example_report(run_inputs());
    let cdn = report
        .stations
        .iter()
        .find(|station| station.station_id == "cdn")
        .expect("cdn station");
    assert!(cdn.pass_through);
    assert_eq!(cdn.capacity_ms, 0);
    assert_eq!(cdn.busy_ms, 0);
    assert_eq!(cdn.utilisation_permille, None);
    assert_eq!(cdn.rejected, 0);
    // Its requests complete in zero simulated time and immediately route on.
    assert_eq!(cdn.completed, cdn.arrivals);
    let cdn_events: Vec<&azmuth_hld_simulation::TraceEvent> = report
        .trace
        .iter()
        .filter(|event| event.station_id == "cdn")
        .collect();
    assert!(
        cdn_events
            .iter()
            .any(|event| event.kind == TraceKind::Route)
    );
    for event in cdn_events {
        assert_eq!(event.queue_depth, 0, "a pass-through station never queues");
    }
}

#[test]
fn the_trace_reconstructs_queue_depth_and_busy_servers_for_every_station() {
    let report = example_report(run_inputs());
    assert!(
        !report.truncation.truncated,
        "this fixture must retain every event so the walk covers the whole run"
    );

    for (index, station) in report.stations.iter().enumerate() {
        let events: Vec<&azmuth_hld_simulation::TraceEvent> = report
            .trace
            .iter()
            .filter(|event| event.station == index)
            .collect();

        // Walk the events and rebuild queue depth and busy count from the events alone.
        let mut queue = 0_u64;
        let mut busy = 0_u32;
        let mut completions = 0_u64;
        let mut arrivals = 0_u64;
        let mut rejections = 0_u64;
        let mut busy_ms = 0_u64;
        let mut open: BTreeMap<u64, u64> = BTreeMap::new();
        for event in &events {
            match event.kind {
                TraceKind::Arrival => arrivals += 1,
                TraceKind::Enqueue => queue += 1,
                TraceKind::ServiceStart => {
                    queue = queue.saturating_sub(1);
                    busy += 1;
                    open.insert(event.request, event.time_ms);
                }
                TraceKind::ServiceEnd => {
                    completions += 1;
                    busy = busy.saturating_sub(1);
                    if let Some(started) = open.remove(&event.request) {
                        let end = event.time_ms.min(report.covered_ms);
                        busy_ms += end.saturating_sub(started);
                    }
                }
                TraceKind::Rejection | TraceKind::Retry => {
                    if event.counts_as_station_rejection != Some(false) {
                        rejections += 1;
                    }
                    queue = event.queue_depth;
                    busy = event.busy_servers;
                    if let Some(started) = open.remove(&event.request) {
                        busy_ms += event.time_ms.min(report.covered_ms).saturating_sub(started);
                    }
                }
                TraceKind::Route
                | TraceKind::JourneyEnd
                | TraceKind::AsyncHandoff
                | TraceKind::AdmissionWait
                | TraceKind::ConsumerAckWait
                | TraceKind::ConsumerAck
                | TraceKind::ConsumerRedelivery
                | TraceKind::ConsumerRedeliveryReady => {}
                TraceKind::ReadQuorumStart
                | TraceKind::ReadQuerySend
                | TraceKind::ReadQueryReceived
                | TraceKind::ReadQueryRejected
                | TraceKind::ReadReplySend
                | TraceKind::ReadReplyReceived
                | TraceKind::ReadQuorumComplete => panic!("undeclared physical read quorum"),
                TraceKind::CallTimeout | TraceKind::CallRetry | TraceKind::AbandonedEnd => {
                    panic!("undeclared edge timeout")
                }
                TraceKind::ConsumerLeaseStart
                | TraceKind::ConsumerLeaseExpired
                | TraceKind::ConsumerDeliveryRejected
                | TraceKind::ConsumerAckIgnored => panic!("undeclared consumer visibility lease"),
                TraceKind::WriteAckWait
                | TraceKind::WriteAck
                | TraceKind::CallerWait
                | TraceKind::CallerRelease => {
                    panic!("undeclared synchronous caller")
                }
            }
            assert_eq!(
                event.queue_depth, queue,
                "{} queue depth at sequence {} disagrees with the events",
                station.station_id, event.sequence
            );
            assert_eq!(
                event.busy_servers, busy,
                "{} busy servers at sequence {} disagrees with the events",
                station.station_id, event.sequence
            );
            assert!(
                busy <= station.servers.max(1),
                "{} reports {busy} busy servers but owns {}",
                station.station_id,
                station.servers
            );
        }
        // Any service still open at the observation boundary is clipped to it.
        for started in open.values() {
            busy_ms += report.covered_ms.saturating_sub(*started);
        }

        assert_eq!(
            arrivals, station.arrivals,
            "{} arrivals",
            station.station_id
        );
        assert_eq!(
            completions, station.completed,
            "{} completions",
            station.station_id
        );
        assert_eq!(
            rejections, station.rejected,
            "{} rejections",
            station.station_id
        );
        assert_eq!(
            busy_ms, station.busy_ms,
            "{} busy time reconstructed from the trace",
            station.station_id
        );
    }
}

#[test]
fn completions_carry_station_and_end_to_end_latency() {
    let report = example_report(run_inputs());
    let samples: Vec<u64> = report
        .trace
        .iter()
        .filter(|event| event.kind == TraceKind::ServiceEnd)
        .filter_map(|event| event.station_latency_ms)
        .collect();
    assert!(!samples.is_empty());
    // No jitter is declared, so every api completion takes exactly the declared 20ms.
    let api_samples: Vec<u64> = report
        .trace
        .iter()
        .filter(|event| event.kind == TraceKind::ServiceEnd && event.station_id == "api")
        .filter_map(|event| event.station_latency_ms)
        .collect();
    assert!(api_samples.iter().all(|sample| *sample == 20));

    // End-to-end latency is recorded for completions and journey ends, and is never below the sum of
    // the station latencies it contains (it can only be larger, never smaller).
    let journey_ends: Vec<u64> = report
        .trace
        .iter()
        .filter(|event| event.kind == TraceKind::JourneyEnd)
        .filter_map(|event| event.end_to_end_latency_ms)
        .collect();
    assert_eq!(journey_ends.len() as u64, report.network.completed);
    assert_eq!(
        report.network.end_to_end_latency.count(),
        report.network.completed
    );

    // The per-station aggregate is the sample set the completions carry.
    for station in &report.stations {
        match &station.latency {
            LatencyStats::Unavailable => assert_eq!(station.completed, 0),
            LatencyStats::Available { count, .. } => {
                assert_eq!(*count, station.completed, "{}", station.station_id)
            }
        }
    }
}

#[test]
fn buckets_are_declared_and_sum_to_the_aggregate_metrics() {
    let report = example_report(run_inputs());

    assert_eq!(report.bucket_width_ms, 100);
    assert_eq!(report.bucket_count, 10);
    assert_eq!(report.series.len(), report.stations.len());
    for series in &report.series {
        assert_eq!(series.buckets.len() as u64, report.bucket_count);
        let station = report
            .stations
            .iter()
            .find(|station| station.station == series.station)
            .expect("series has a station");
        let arrivals: u64 = series.buckets.iter().map(|bucket| bucket.arrivals).sum();
        let completions: u64 = series.buckets.iter().map(|bucket| bucket.completions).sum();
        let rejections: u64 = series.buckets.iter().map(|bucket| bucket.rejections).sum();
        let busy: u64 = series.buckets.iter().map(|bucket| bucket.busy_ms).sum();
        assert_eq!(arrivals, station.arrivals, "{}", station.station_id);
        assert_eq!(completions, station.completed, "{}", station.station_id);
        assert_eq!(rejections, station.rejected, "{}", station.station_id);
        assert_eq!(busy, station.busy_ms, "{}", station.station_id);
        for (index, bucket) in series.buckets.iter().enumerate() {
            assert_eq!(bucket.index, index as u64);
            assert_eq!(bucket.start_ms, index as u64 * 100);
            assert_eq!(bucket.end_ms, (index as u64 + 1) * 100);
            let expected_capacity_ms = if station.pass_through {
                // A pass-through station owns no server, so it has no capacity in any bucket.
                0
            } else {
                station.servers as u64 * 100
            };
            assert_eq!(bucket.capacity_ms, expected_capacity_ms);
            if bucket.capacity_ms == 0 {
                assert_eq!(bucket.utilisation_permille, None);
            } else {
                assert_eq!(
                    bucket.utilisation_permille,
                    Some((bucket.busy_ms * 1_000 / bucket.capacity_ms) as u32)
                );
            }
        }
    }
}

#[test]
fn truncation_reports_kept_and_dropped_counts_and_preserves_metrics() {
    let mut inputs = run_inputs();
    inputs.max_trace_events = 50;
    let report = example_report(inputs);

    assert!(report.truncation.truncated, "a cap of 50 must truncate");
    assert_eq!(report.truncation.kept, 50);
    assert_eq!(
        report.truncation.dropped,
        report.truncation.total - report.truncation.kept
    );
    assert!(report.truncation.dropped > 0);
    assert_eq!(report.trace.len(), 50);
    assert_eq!(
        report.truncation.first_retained_sequence,
        report.trace.first().map(|event| event.sequence)
    );
    assert_eq!(
        report.truncation.last_retained_sequence,
        report.trace.last().map(|event| event.sequence)
    );
    // One processed event can emit several typed trace events (an arrival also enqueues or is
    // rejected; a completion also routes or ends a journey), so the trace total is at least the
    // number of processed events, and is exactly what was kept plus what was dropped.
    assert!(report.truncation.total >= report.events_processed);
    assert_eq!(
        report.truncation.total,
        report.truncation.kept + report.truncation.dropped
    );

    // Aggregates are unaffected by the truncation, and conservation still holds.
    let untruncated = example_report(run_inputs());
    assert_eq!(report.network.arrivals, untruncated.network.arrivals);
    assert_eq!(report.network.completed, untruncated.network.completed);
    assert_eq!(report.network.rejected, untruncated.network.rejected);
    assert_eq!(report.stations, untruncated.stations);
    assert_eq!(report.series, untruncated.series);
    assert!(report.network.conservation_holds());
    // The retained window is contiguous: sequence numbers rise by one.
    for pair in report.trace.windows(2) {
        assert_eq!(pair[1].sequence, pair[0].sequence + 1);
    }
}

#[test]
fn the_same_inputs_replay_the_same_report_and_seeds_diverge() {
    let first = example_report(run_inputs());
    let second = example_report(run_inputs());
    assert_eq!(first, second, "the same seed must replay byte for byte");
    assert_eq!(first.trace, second.trace, "and the same trace");

    let mut with_jitter = run_inputs();
    with_jitter.jitter_ms = 5;
    let jittered_first = example_report(with_jitter.clone());
    let jittered_second = example_report(with_jitter.clone());
    assert_eq!(jittered_first, jittered_second);

    let mut other_seed = with_jitter;
    other_seed.seed = 20_260_921;
    let third = example_report(other_seed);
    assert_ne!(
        jittered_first.trace, third.trace,
        "a different seed must produce a different trace when jitter is declared"
    );
}

#[test]
fn a_snapshot_resumes_to_the_same_report() {
    let uninterrupted = example_report(run_inputs());

    let mut engine = NetworkEngine::new(example_network(run_inputs())).expect("engine builds");
    for _ in 0..25 {
        assert!(engine.step().is_some());
    }
    let snapshot = engine.snapshot();
    let stepped = engine.run();

    let mut restored = snapshot.restore();
    let resumed = restored.run();
    assert_eq!(stepped, uninterrupted);
    assert_eq!(resumed, uninterrupted);
}

/// One out-of-bounds case: the run input it should name and how to make it invalid.
type OutOfBoundsCase = (&'static str, Box<dyn Fn(&mut RunInputs)>);

#[test]
fn run_inputs_out_of_bounds_are_refused_by_field() {
    let cases: Vec<OutOfBoundsCase> = vec![
        (
            "id",
            Box::new(|run: &mut RunInputs| run.id = " ".to_owned()),
        ),
        (
            "duration_ms",
            Box::new(|run: &mut RunInputs| run.duration_ms = 0),
        ),
        (
            "arrival_interval_ms",
            Box::new(|run: &mut RunInputs| run.arrival_interval_ms = 0),
        ),
        (
            "jitter_ms",
            Box::new(|run: &mut RunInputs| run.jitter_ms = u64::MAX),
        ),
        (
            "bucket_ms",
            Box::new(|run: &mut RunInputs| run.bucket_ms = 0),
        ),
        ("max_hops", Box::new(|run: &mut RunInputs| run.max_hops = 0)),
        (
            "max_hops",
            Box::new(|run: &mut RunInputs| run.max_hops = azmuth_hld_simulation::MAX_HOPS + 1),
        ),
        (
            "max_events",
            Box::new(|run: &mut RunInputs| run.max_events = 0),
        ),
        (
            "max_events",
            Box::new(|run: &mut RunInputs| run.max_events = azmuth_hld_simulation::MAX_EVENTS + 1),
        ),
        (
            "max_sim_time_ms",
            Box::new(|run: &mut RunInputs| run.max_sim_time_ms = 0),
        ),
        (
            "max_trace_events",
            Box::new(|run: &mut RunInputs| run.max_trace_events = 0),
        ),
        (
            "queue_capacity",
            Box::new(|run: &mut RunInputs| run.queue_capacity = Some(0)),
        ),
    ];
    for (field, mutate) in cases {
        let mut inputs = run_inputs();
        mutate(&mut inputs);
        match from_graph(ui_002_example(), inputs) {
            Err(ModelError::RunInputOutOfBounds {
                field: reported, ..
            }) => {
                assert_eq!(reported, field)
            }
            other => panic!("expected {field} to be out of bounds, got {other:?}"),
        }
    }

    let mut inputs = run_inputs();
    inputs.ingress = (0..=azmuth_hld_simulation::MAX_INGRESS)
        .map(|index| format!("n{index}"))
        .collect();
    assert_eq!(
        from_graph(ui_002_example(), inputs),
        Err(ModelError::TooMuchIngress)
    );
}

#[test]
fn an_unmappable_graph_is_refused_with_a_typed_error() {
    // No nodes.
    assert_eq!(
        from_graph(graph(Vec::new(), Vec::new()), run_inputs()),
        Err(ModelError::NoNodes)
    );

    // A dependency cycle: every node has an incoming edge, so in-degree zero derives no ingress.
    // Service->Service Calls is inside the relationship matrix, so the validator accepts the document
    // and the refusal is the mapping's, which is what this case is about.
    let nodes = vec![
        node("a", NodeKind::Service, Default::default()),
        node("b", NodeKind::Service, Default::default()),
    ];
    let edges = vec![
        edge("a", Relationship::Calls, "b"),
        Edge {
            id: eid("e-b-a"),
            source: id("b"),
            target: id("a"),
            relationship: Relationship::Calls,
            behavior: EdgeBehavior::default(),
        },
    ];
    assert_eq!(
        from_graph(graph(nodes, edges), run_inputs()),
        Err(ModelError::NoIngress)
    );

    // An ingress with no outgoing route cannot complete a request.
    let nodes = vec![node("lonely", NodeKind::Cache, Default::default())];
    assert_eq!(
        from_graph(graph(nodes, Vec::new()), run_inputs()),
        Err(ModelError::IngressWithoutRoute {
            id: "lonely".to_owned()
        })
    );

    // A named ingress that is not a node.
    let mut inputs = run_inputs();
    inputs.ingress = vec!["ghost".to_owned()];
    assert_eq!(
        from_graph(ui_002_example(), inputs),
        Err(ModelError::UnknownIngress {
            id: "ghost".to_owned()
        })
    );

    // A worker may declare up to 1_000_000 of concurrency, more than the engine will size. No
    // relationship in the matrix can target a worker, so the worker is an ingress with a route of its
    // own; the document is valid and the refusal is the mapping's.
    let nodes = vec![
        node(
            "wide",
            NodeKind::Worker,
            azmuth_hld_domain::NodeConfiguration {
                concurrency: Some(1_000_000),
                ..Default::default()
            },
        ),
        node("db", NodeKind::Database, Default::default()),
    ];
    let edges = vec![edge("wide", Relationship::WritesTo, "db")];
    match from_graph(graph(nodes, edges), run_inputs()) {
        Err(ModelError::TooManyServers { id, servers }) => {
            assert_eq!(id, "wide");
            assert_eq!(servers, 1_000_000);
        }
        other => panic!("expected TooManyServers, got {other:?}"),
    }
}

#[test]
fn derived_ingress_skips_sources_that_cannot_route_a_request() {
    // A stand-alone database (nothing calls it in this sketch) has in-degree zero but nowhere to
    // send a request. Traffic starts at the service that can route; the database is not refused.
    let nodes = vec![
        node("svc", NodeKind::Service, Default::default()),
        node("cache", NodeKind::Cache, Default::default()),
        node("archive", NodeKind::Database, Default::default()),
    ];
    let edges = vec![edge("svc", Relationship::ReadsFrom, "cache")];
    let model = from_graph(graph(nodes, edges), run_inputs()).expect("the run maps");
    assert!(model.ingress_derived);
    let ids: Vec<&str> = model
        .ingress
        .iter()
        .map(|index| model.stations[*index].id.as_str())
        .collect();
    assert_eq!(ids, vec!["svc"]);

    // Naming the unroutable node as ingress is still refused.
    let nodes = vec![
        node("svc", NodeKind::Service, Default::default()),
        node("cache", NodeKind::Cache, Default::default()),
        node("archive", NodeKind::Database, Default::default()),
    ];
    let mut inputs = run_inputs();
    inputs.ingress = vec!["archive".to_owned()];
    assert_eq!(
        from_graph(
            graph(nodes, vec![edge("svc", Relationship::ReadsFrom, "cache")]),
            inputs
        ),
        Err(ModelError::IngressWithoutRoute {
            id: "archive".to_owned()
        })
    );
}

#[test]
fn a_graph_the_validator_rejects_is_refused_before_it_can_be_run() {
    // A dangling edge: the validator's DANGLING_EDGE, carried through as the validator's verdict.
    let nodes = vec![node("svc", NodeKind::Service, Default::default())];
    let edges = vec![edge("svc", Relationship::ReadsFrom, "missing")];
    match from_graph(graph(nodes, edges), run_inputs()) {
        Err(ModelError::ValidatorRejected { errors }) => {
            assert!(!errors.is_empty());
            assert!(
                errors
                    .iter()
                    .any(|(code, path)| code == "DanglingEdge" && path.contains("/target")),
                "{errors:?}"
            );
        }
        other => panic!("expected ValidatorRejected, got {other:?}"),
    }
}

#[test]
fn a_queue_bound_rejects_overload_and_still_conserves() {
    let nodes = vec![
        node("svc", NodeKind::Service, Default::default()),
        node("db", NodeKind::Database, Default::default()),
    ];
    let edges = vec![edge("svc", Relationship::ReadsFrom, "db")];
    let mut inputs = run_inputs();
    inputs.ingress = vec!["svc".to_owned()];
    inputs.arrival_interval_ms = 10;
    inputs.service_ms = vec![(NodeKind::Service, 200), (NodeKind::Database, 5)];
    inputs.queue_capacity = Some(1);
    let network = from_graph(graph(nodes, edges), inputs).expect("bounded queue maps");
    let report = NetworkEngine::new(network).expect("engine builds").run();

    assert!(report.network.conservation_holds());
    let svc = report
        .stations
        .iter()
        .find(|station| station.station_id == "svc")
        .expect("svc station");
    assert!(
        svc.rejected > 0,
        "a capacity-1 queue must reject under overload"
    );
    assert_eq!(svc.arrivals, svc.completed + svc.rejected + svc.in_system);
    assert!(
        report
            .trace
            .iter()
            .any(|event| event.kind == TraceKind::Rejection)
    );
    // The bucket series carries the rejections too.
    let series = report
        .series
        .iter()
        .find(|series| series.station_id == "svc")
        .expect("svc series");
    let rejected: u64 = series.buckets.iter().map(|bucket| bucket.rejections).sum();
    assert_eq!(rejected, svc.rejected);
}

#[test]
fn an_event_budget_stops_early_and_still_conserves() {
    let mut inputs = run_inputs();
    inputs.max_events = 40;
    let mut engine = NetworkEngine::new(example_network(inputs)).expect("engine builds");
    let report = engine.run();

    assert_eq!(
        report.stop,
        Some(azmuth_hld_simulation::StopReason::EventBudgetExhausted)
    );
    assert_eq!(report.events_processed, 40);
    assert_eq!(report.covered_ms, engine.now().millis());
    assert!(report.network.conservation_holds(), "{:?}", report.network);
    // The trace cap is two million, far above what 40 processed events emit, so nothing was dropped.
    assert!(!report.truncation.truncated);
    assert_eq!(report.trace.len() as u64, report.truncation.total);
}

#[test]
fn a_cyclic_route_ends_at_the_declared_hop_bound_rather_than_running_forever() {
    // a -> b -> a is a legal contract graph (dependency cycles are permitted) and would route
    // forever. The hop bound ends each journey and reports it.
    let nodes = vec![
        node(
            "a",
            NodeKind::Service,
            azmuth_hld_domain::NodeConfiguration {
                replicas: Some(1),
                ..Default::default()
            },
        ),
        node(
            "b",
            NodeKind::Service,
            azmuth_hld_domain::NodeConfiguration {
                replicas: Some(1),
                ..Default::default()
            },
        ),
    ];
    let edges = vec![
        Edge {
            id: eid("e-a-b"),
            source: id("a"),
            target: id("b"),
            relationship: Relationship::Calls,
            behavior: EdgeBehavior::default(),
        },
        Edge {
            id: eid("e-b-a"),
            source: id("b"),
            target: id("a"),
            relationship: Relationship::Calls,
            behavior: EdgeBehavior::default(),
        },
    ];
    let mut inputs = run_inputs();
    inputs.ingress = vec!["a".to_owned()];
    inputs.max_hops = 4;
    inputs.duration_ms = 100;
    inputs.arrival_interval_ms = 100;
    inputs.bucket_ms = 100;
    let network = from_graph(graph(nodes, edges), inputs).expect("cycle maps");
    let report = NetworkEngine::new(network).expect("engine builds").run();

    assert!(report.network.truncated_journeys > 0);
    assert!(report.network.conservation_holds(), "{:?}", report.network);
    assert_eq!(report.network.completed, report.network.truncated_journeys);
}

#[test]
fn routed_arrivals_report_their_parent_even_beside_same_time_ingress() {
    let mut inputs = run_inputs();
    inputs.ingress = vec!["cdn".to_owned(), "api".to_owned()];
    inputs.duration_ms = 40;
    let report = example_report(inputs);
    let simultaneous: Vec<_> = report
        .trace
        .iter()
        .filter(|event| {
            event.kind == TraceKind::Arrival && event.station_id == "api" && event.time_ms == 0
        })
        .collect();
    assert_eq!(simultaneous.len(), 2);
    assert_eq!(
        simultaneous
            .iter()
            .filter(|event| event.parent_request.is_none())
            .count(),
        1
    );
    assert_eq!(
        simultaneous
            .iter()
            .filter(|event| event.parent_request.is_some())
            .count(),
        1
    );
    for arrival in report
        .trace
        .iter()
        .filter(|event| event.kind == TraceKind::Arrival)
    {
        if let Some(parent) = arrival.parent_request {
            assert!(parent < arrival.request);
            let route = report
                .trace
                .iter()
                .find(|event| event.kind == TraceKind::Route && event.request == parent)
                .expect("parent route is retained");
            assert_eq!(route.time_ms, arrival.time_ms);
        }
    }
}

#[test]
fn simultaneous_arrivals_and_completions_never_double_book_a_worker() {
    let nodes = vec![
        node("svc", NodeKind::Service, Default::default()),
        node("db", NodeKind::Database, Default::default()),
    ];
    let mut inputs = run_inputs();
    inputs.ingress = vec!["svc".to_owned()];
    inputs.arrival_interval_ms = 10;
    inputs.service_ms = vec![(NodeKind::Service, 20), (NodeKind::Database, 1)];
    let network = from_graph(
        graph(nodes, vec![edge("svc", Relationship::ReadsFrom, "db")]),
        inputs,
    )
    .expect("model builds");
    let report = NetworkEngine::new(network).expect("engine builds").run();
    assert!(report.network.conservation_holds());
    assert!(report.trace.iter().all(|event| event.busy_servers <= 1));
    let svc = report
        .stations
        .iter()
        .find(|station| station.station_id == "svc")
        .unwrap();
    assert_eq!(svc.completed, 50);
    assert_eq!(svc.busy_ms, 1_000);
    assert_eq!(svc.utilisation_permille, Some(1_000));
}

#[test]
fn immediate_service_never_reports_a_waiting_line() {
    let nodes = vec![
        node("svc", NodeKind::Service, Default::default()),
        node("db", NodeKind::Database, Default::default()),
    ];
    let mut inputs = run_inputs();
    inputs.ingress = vec!["svc".to_owned()];
    inputs.arrival_interval_ms = 100;
    inputs.service_ms = vec![(NodeKind::Service, 10), (NodeKind::Database, 5)];
    let report = NetworkEngine::new(
        from_graph(
            graph(nodes, vec![edge("svc", Relationship::ReadsFrom, "db")]),
            inputs,
        )
        .unwrap(),
    )
    .unwrap()
    .run();
    assert!(
        !report
            .trace
            .iter()
            .any(|event| event.kind == TraceKind::Enqueue)
    );
    assert!(
        report
            .series
            .iter()
            .flat_map(|series| &series.buckets)
            .all(|bucket| bucket.max_queue_depth == 0 && bucket.mean_queue_depth == 0)
    );
}

#[test]
fn queue_integrals_include_unchanging_backlog_and_repeated_reports() {
    let nodes = vec![
        node("a", NodeKind::External, Default::default()),
        node("b", NodeKind::External, Default::default()),
        node("svc", NodeKind::Service, Default::default()),
        node("db", NodeKind::Database, Default::default()),
    ];
    let mut inputs = run_inputs();
    inputs.duration_ms = 200;
    inputs.arrival_interval_ms = 1_000;
    inputs.bucket_ms = 50;
    inputs.service_ms = vec![(NodeKind::Service, 1_000)];
    let edges = vec![
        edge("a", Relationship::Calls, "svc"),
        edge("b", Relationship::Calls, "svc"),
        edge("svc", Relationship::ReadsFrom, "db"),
    ];
    let mut engine = NetworkEngine::new(from_graph(graph(nodes, edges), inputs).unwrap()).unwrap();
    let report = engine.run();
    let series = report
        .series
        .iter()
        .find(|series| series.station_id == "svc")
        .unwrap();
    assert_eq!(series.buckets.len(), 4);
    assert!(
        series
            .buckets
            .iter()
            .all(|bucket| bucket.mean_queue_depth == 1 && bucket.max_queue_depth == 1)
    );
    assert_eq!(report, engine.report());
    assert_eq!(report, engine.snapshot().restore().report());
    assert!(report.network.conservation_holds());
}

#[test]
fn bucket_queue_means_match_the_time_integral_of_reported_depth() {
    let report = example_report(run_inputs());
    for series in &report.series {
        let events: Vec<_> = report
            .trace
            .iter()
            .filter(|event| event.station_id == series.station_id)
            .collect();
        for bucket in &series.buckets {
            let mut cursor = bucket.start_ms;
            let mut depth = 0;
            let mut area = 0;
            for event in &events {
                if event.time_ms <= bucket.start_ms {
                    depth = event.queue_depth;
                    continue;
                }
                if event.time_ms > bucket.end_ms {
                    break;
                }
                area += (event.time_ms - cursor) * depth;
                cursor = event.time_ms;
                depth = event.queue_depth;
            }
            area += (bucket.end_ms - cursor) * depth;
            let span = bucket.end_ms - bucket.start_ms;
            assert_eq!(
                bucket.mean_queue_depth,
                if span == 0 { 0 } else { area / span },
                "{} bucket {}",
                series.station_id,
                bucket.index
            );
        }
    }
}

#[test]
fn concurrent_workloads_share_workers_and_keep_their_declared_paths() {
    use azmuth_hld_simulation::Workload;
    let nodes = vec![
        node("a", NodeKind::External, Default::default()),
        node("b", NodeKind::External, Default::default()),
        node("svc", NodeKind::Service, Default::default()),
        node("db", NodeKind::Database, Default::default()),
        node("cache", NodeKind::Cache, Default::default()),
    ];
    let edges = vec![
        edge("a", Relationship::Calls, "svc"),
        edge("b", Relationship::Calls, "svc"),
        edge("svc", Relationship::ReadsFrom, "db"),
        edge("svc", Relationship::ReadsFrom, "cache"),
    ];
    let mut inputs = run_inputs();
    inputs.duration_ms = 100;
    inputs.service_ms = vec![
        (NodeKind::Service, 20),
        (NodeKind::Database, 1),
        (NodeKind::Cache, 1),
    ];
    inputs.workloads = vec![
        Workload {
            async_handoff: None,
            consumer_ack_delay_ms: None,
            consumer_ack_timeout_ms: None,
            physical_read_quorum: None,
            broker_restarts: Vec::new(),
            consumer_visibility_ms: None,
            consumer_redelivery: None,
            backpressure: Vec::new(),
            write_ack_copies: None,
            read_quorum_copies: None,
            synchronous_callers: vec![],
            circuit_breakers: vec![],
            failover: vec![],
            retry: None,
            deadline_ms: None,
            sharded: false,
            read_consistency: Default::default(),
            replication: vec![],
            partition_key_space: None,
            partition_hot_key_permille: None,
            partition_key: None,
            operation: Default::default(),
            queue_timeout_ms: None,
            outages: Vec::new(),
            link_delays: Vec::new(),
            cache_rules: Vec::new(),
            traffic_windows: Vec::new(),
            id: "read".into(),
            path: vec!["a".into(), "svc".into(), "cache".into()],
            arrival_interval_ms: 100,
            duration_ms: 100,
        },
        Workload {
            async_handoff: None,
            consumer_ack_delay_ms: None,
            consumer_ack_timeout_ms: None,
            physical_read_quorum: None,
            broker_restarts: Vec::new(),
            consumer_visibility_ms: None,
            consumer_redelivery: None,
            backpressure: Vec::new(),
            write_ack_copies: None,
            read_quorum_copies: None,
            synchronous_callers: vec![],
            circuit_breakers: vec![],
            failover: vec![],
            retry: None,
            deadline_ms: None,
            sharded: false,
            read_consistency: Default::default(),
            replication: vec![],
            partition_key_space: None,
            partition_hot_key_permille: None,
            partition_key: None,
            operation: Default::default(),
            queue_timeout_ms: None,
            outages: Vec::new(),
            link_delays: Vec::new(),
            cache_rules: Vec::new(),
            traffic_windows: Vec::new(),
            id: "write".into(),
            path: vec!["b".into(), "svc".into(), "db".into()],
            arrival_interval_ms: 100,
            duration_ms: 100,
        },
    ];
    let model = from_graph(graph(nodes.clone(), edges.clone()), inputs.clone()).unwrap();
    assert_eq!(model.scheduled_arrivals(), 2);
    let report = NetworkEngine::new(model).unwrap().run();
    assert_eq!(report.network.completed, 2);
    assert!(report.network.conservation_holds());
    assert!(
        report
            .trace
            .iter()
            .any(|event| event.kind == TraceKind::Enqueue && event.station_id == "svc")
    );
    let ends: Vec<_> = report
        .trace
        .iter()
        .filter(|event| event.kind == TraceKind::JourneyEnd)
        .collect();
    assert_eq!(ends[0].workload_id.as_deref(), Some("read"));
    assert_eq!(ends[0].station_id, "cache");
    assert_eq!(ends[0].end_to_end_latency_ms, Some(21));
    assert_eq!(ends[1].workload_id.as_deref(), Some("write"));
    assert_eq!(ends[1].station_id, "db");
    assert_eq!(ends[1].end_to_end_latency_ms, Some(41));
    assert_eq!(report.workloads[0].completed, 1);
    assert_eq!(report.workloads[1].completed, 1);
    assert_eq!(
        report
            .workloads
            .iter()
            .map(|workload| workload.ingress_arrivals)
            .sum::<u64>(),
        report.network.ingress_arrivals
    );
    let mut clipped = report.model.clone();
    clipped.run.max_trace_events = 1;
    let clipped_report = NetworkEngine::new(clipped).unwrap().run();
    assert!(clipped_report.truncation.truncated);
    assert_eq!(clipped_report.workloads, report.workloads);
    let mut overloaded = report.model.clone();
    overloaded.run.queue_capacity = Some(1);
    for workload in &mut overloaded.run.workloads {
        workload.arrival_interval_ms = 1;
    }
    let overloaded_report = NetworkEngine::new(overloaded).unwrap().run();
    assert!(
        overloaded_report
            .workloads
            .iter()
            .all(|workload| workload.rejected > 0)
    );
    for workload in &overloaded_report.workloads {
        assert_eq!(
            workload.ingress_arrivals,
            workload.completed + workload.rejected + workload.in_system
        );
    }
    assert_eq!(
        overloaded_report
            .workloads
            .iter()
            .map(|workload| workload.rejected)
            .sum::<u64>(),
        overloaded_report.network.rejected
    );
    // Ending a declared path completes the journey even if that station has other routes.
    inputs.workloads[0].path.pop();
    let shorter = NetworkEngine::new(from_graph(graph(nodes, edges), inputs).unwrap())
        .unwrap()
        .run();
    assert!(
        shorter
            .trace
            .iter()
            .any(|event| event.kind == TraceKind::JourneyEnd
                && event.station_id == "svc"
                && event.workload_id.as_deref() == Some("read"))
    );
}

#[test]
fn invalid_workload_paths_and_timing_are_refused_before_scheduling() {
    use azmuth_hld_simulation::Workload;
    for (path, interval) in [
        (vec!["api", "missing"], 10),
        (vec!["cache", "api"], 10),
        (vec!["api", "primary"], 0),
    ] {
        let mut inputs = run_inputs();
        inputs.workloads = vec![Workload {
            async_handoff: None,
            consumer_ack_delay_ms: None,
            consumer_ack_timeout_ms: None,
            physical_read_quorum: None,
            broker_restarts: Vec::new(),
            consumer_visibility_ms: None,
            consumer_redelivery: None,
            backpressure: Vec::new(),
            write_ack_copies: None,
            read_quorum_copies: None,
            synchronous_callers: vec![],
            circuit_breakers: vec![],
            failover: vec![],
            retry: None,
            deadline_ms: None,
            sharded: false,
            read_consistency: Default::default(),
            replication: vec![],
            partition_key_space: None,
            partition_hot_key_permille: None,
            partition_key: None,
            operation: Default::default(),
            queue_timeout_ms: None,
            outages: Vec::new(),
            link_delays: Vec::new(),
            cache_rules: Vec::new(),
            traffic_windows: Vec::new(),
            id: "invalid".into(),
            path: path.into_iter().map(String::from).collect(),
            arrival_interval_ms: interval,
            duration_ms: 100,
        }];
        assert!(from_graph(ui_002_example(), inputs).is_err());
    }
}

#[test]
fn a_burst_changes_offered_traffic_and_builds_a_real_shared_queue() {
    use azmuth_hld_simulation::{TrafficWindow, Workload};
    let nodes = vec![
        node("source", NodeKind::External, Default::default()),
        node("svc", NodeKind::Service, Default::default()),
    ];
    let edges = vec![edge("source", Relationship::Calls, "svc")];
    let mut inputs = run_inputs();
    inputs.duration_ms = 100;
    inputs.workloads = vec![Workload {
        async_handoff: None,
        consumer_ack_delay_ms: None,
        consumer_ack_timeout_ms: None,
        physical_read_quorum: None,
        broker_restarts: Vec::new(),
        consumer_visibility_ms: None,
        consumer_redelivery: None,
        backpressure: Vec::new(),
        write_ack_copies: None,
        read_quorum_copies: None,
        synchronous_callers: vec![],
        circuit_breakers: vec![],
        failover: vec![],
        retry: None,
        deadline_ms: None,
        sharded: false,
        read_consistency: Default::default(),
        replication: vec![],
        partition_key_space: None,
        partition_hot_key_permille: None,
        partition_key: None,
        operation: Default::default(),
        queue_timeout_ms: None,
        outages: Vec::new(),
        link_delays: Vec::new(),
        cache_rules: Vec::new(),
        id: "spike".into(),
        path: vec!["source".into(), "svc".into()],
        arrival_interval_ms: 20,
        duration_ms: 100,
        traffic_windows: vec![TrafficWindow {
            start_ms: 30,
            end_ms: 60,
            arrival_interval_ms: 5,
        }],
    }];
    let model = from_graph(graph(nodes.clone(), edges.clone()), inputs.clone()).unwrap();
    assert_eq!(model.scheduled_arrivals(), 10);
    let report = NetworkEngine::new(model).unwrap().run();
    let times: Vec<_> = report
        .trace
        .iter()
        .filter(|event| event.kind == TraceKind::Arrival && event.station_id == "source")
        .map(|event| event.time_ms)
        .collect();
    assert_eq!(times, [0, 20, 30, 35, 40, 45, 50, 55, 60, 80]);
    assert_eq!(report.workloads[0].ingress_arrivals, 10);
    assert_eq!(report.workloads[0].completed, 5);
    assert_eq!(report.workloads[0].in_system, 5);
    assert!(report.network.conservation_holds());
    inputs.workloads[0].traffic_windows.clear();
    let steady = NetworkEngine::new(from_graph(graph(nodes, edges), inputs).unwrap())
        .unwrap()
        .run();
    let peak = |report: &SimulationReport| {
        report
            .series
            .iter()
            .flat_map(|series| &series.buckets)
            .map(|bucket| bucket.max_queue_depth)
            .max()
            .unwrap()
    };
    assert!(peak(&report) > peak(&steady));
}

#[test]
fn malformed_traffic_windows_are_refused_before_any_arrivals_are_allocated() {
    use azmuth_hld_simulation::{TrafficWindow, Workload};
    for windows in [
        vec![TrafficWindow {
            start_ms: 20,
            end_ms: 10,
            arrival_interval_ms: 1,
        }],
        vec![TrafficWindow {
            start_ms: 0,
            end_ms: 101,
            arrival_interval_ms: 1,
        }],
        vec![
            TrafficWindow {
                start_ms: 20,
                end_ms: 40,
                arrival_interval_ms: 1,
            },
            TrafficWindow {
                start_ms: 30,
                end_ms: 50,
                arrival_interval_ms: 1,
            },
        ],
    ] {
        let mut inputs = run_inputs();
        inputs.workloads = vec![Workload {
            async_handoff: None,
            consumer_ack_delay_ms: None,
            consumer_ack_timeout_ms: None,
            physical_read_quorum: None,
            broker_restarts: Vec::new(),
            consumer_visibility_ms: None,
            consumer_redelivery: None,
            backpressure: Vec::new(),
            write_ack_copies: None,
            read_quorum_copies: None,
            synchronous_callers: vec![],
            circuit_breakers: vec![],
            failover: vec![],
            retry: None,
            deadline_ms: None,
            sharded: false,
            read_consistency: Default::default(),
            replication: vec![],
            partition_key_space: None,
            partition_hot_key_permille: None,
            partition_key: None,
            operation: Default::default(),
            queue_timeout_ms: None,
            outages: Vec::new(),
            link_delays: Vec::new(),
            cache_rules: Vec::new(),
            id: "invalid".into(),
            path: vec!["api".into(), "primary".into()],
            arrival_interval_ms: 20,
            duration_ms: 100,
            traffic_windows: windows,
        }];
        assert!(from_graph(ui_002_example(), inputs).is_err());
    }
}

#[test]
fn a_quiet_window_sends_nothing() {
    use azmuth_hld_simulation::{TrafficWindow, Workload};
    let mut inputs = run_inputs();
    inputs.workloads = vec![Workload {
        async_handoff: None,
        consumer_ack_delay_ms: None,
        consumer_ack_timeout_ms: None,
        physical_read_quorum: None,
        broker_restarts: Vec::new(),
        consumer_visibility_ms: None,
        consumer_redelivery: None,
        backpressure: Vec::new(),
        write_ack_copies: None,
        read_quorum_copies: None,
        synchronous_callers: vec![],
        circuit_breakers: vec![],
        failover: vec![],
        retry: None,
        deadline_ms: None,
        sharded: false,
        read_consistency: Default::default(),
        replication: vec![],
        partition_key_space: None,
        partition_hot_key_permille: None,
        partition_key: None,
        operation: Default::default(),
        queue_timeout_ms: None,
        outages: Vec::new(),
        link_delays: Vec::new(),
        cache_rules: Vec::new(),
        id: "late".into(),
        path: vec!["api".into(), "primary".into()],
        arrival_interval_ms: 20,
        duration_ms: 100,
        traffic_windows: vec![TrafficWindow {
            start_ms: 0,
            end_ms: 40,
            arrival_interval_ms: 0,
        }],
    }];
    // Quiet for the first 40 ms, then one every 20 ms: at 40, 60 and 80, and nothing at 0.
    assert_eq!(inputs.workloads[0].scheduled_arrivals(), 3);
    let network = from_graph(ui_002_example(), inputs).expect("a quiet window is valid");
    let report = NetworkEngine::new(network).expect("engine builds").run();
    assert_eq!(report.workloads[0].ingress_arrivals, 3);
}

#[test]
fn cdn_hits_finish_locally_and_misses_reach_the_wired_origin() {
    use azmuth_hld_simulation::{CacheOutcome, CacheRule, Workload};
    let nodes = vec![
        node("cdn", NodeKind::Cdn, Default::default()),
        node("api", NodeKind::Service, Default::default()),
        node("db", NodeKind::Database, Default::default()),
    ];
    let edges = vec![
        edge("cdn", Relationship::ServesFrom, "api"),
        edge("api", Relationship::ReadsFrom, "db"),
    ];
    for probability in [0, 1000, 500] {
        let mut document = graph(nodes.clone(), edges.clone());
        document.schema_version = "0.3.0".into();
        let mut inputs = run_inputs();
        inputs.service_ms = vec![
            (NodeKind::Cdn, 2),
            (NodeKind::Service, 3),
            (NodeKind::Database, 1),
        ];
        inputs.workloads = vec![Workload {
            async_handoff: None,
            consumer_ack_delay_ms: None,
            consumer_ack_timeout_ms: None,
            physical_read_quorum: None,
            broker_restarts: Vec::new(),
            consumer_visibility_ms: None,
            consumer_redelivery: None,
            backpressure: Vec::new(),
            write_ack_copies: None,
            read_quorum_copies: None,
            synchronous_callers: vec![],
            circuit_breakers: vec![],
            failover: vec![],
            retry: None,
            deadline_ms: None,
            sharded: false,
            read_consistency: Default::default(),
            replication: vec![],
            partition_key_space: None,
            partition_hot_key_permille: None,
            partition_key: None,
            operation: Default::default(),
            queue_timeout_ms: None,
            outages: Vec::new(),
            link_delays: Vec::new(),
            cache_rules: vec![CacheRule {
                capacity_entries: None,
                ttl_ms: None,
                write_policy: Default::default(),
                hit_return_to: None,
                node_id: "cdn".into(),
                hit_permille: probability,
            }],
            traffic_windows: vec![],
            id: "read".into(),
            path: vec!["cdn".into(), "api".into(), "db".into()],
            arrival_interval_ms: 20,
            duration_ms: 1000,
        }];
        let mut invalid = inputs.clone();
        invalid.workloads[0].cache_rules[0].hit_permille = 1001;
        assert!(from_graph(document.clone(), invalid).is_err());
        let mut invalid = inputs.clone();
        invalid.workloads[0].cache_rules[0].node_id = "api".into();
        assert!(from_graph(document.clone(), invalid).is_err());
        let model = from_graph(document, inputs).unwrap();
        let report = NetworkEngine::new(model.clone()).unwrap().run();
        assert_eq!(report, NetworkEngine::new(model).unwrap().run());
        let hits = report
            .trace
            .iter()
            .filter(|event| {
                event.station_id == "cdn"
                    && event.kind == TraceKind::ServiceEnd
                    && event.cache_outcome == Some(CacheOutcome::Hit)
            })
            .count() as u64;
        let misses = report
            .trace
            .iter()
            .filter(|event| {
                event.station_id == "cdn"
                    && event.kind == TraceKind::ServiceEnd
                    && event.cache_outcome == Some(CacheOutcome::Miss)
            })
            .count() as u64;
        assert_eq!(hits + misses, 50);
        assert_eq!(
            report
                .stations
                .iter()
                .find(|station| station.station_id == "api")
                .unwrap()
                .arrivals,
            misses
        );
        assert_eq!(report.network.completed, 50);
        assert!(report.network.conservation_holds());
        if probability == 1000 {
            assert_eq!(hits, 50);
        }
        if probability == 0 {
            assert_eq!(misses, 50);
        }
        if probability == 500 {
            assert!(hits > 0 && misses > 0);
        }
        for event in report
            .trace
            .iter()
            .filter(|event| event.kind == TraceKind::JourneyEnd && event.station_id == "cdn")
        {
            assert_eq!(event.end_to_end_latency_ms, Some(2));
        }
    }
}

#[test]
fn link_delay_changes_journey_latency_without_occupying_workers() {
    use azmuth_hld_simulation::{LinkDelay, Workload};
    let nodes = vec![
        node("source", NodeKind::External, Default::default()),
        node("svc", NodeKind::Service, Default::default()),
    ];
    let edges = vec![edge("source", Relationship::Calls, "svc")];
    let mut inputs = run_inputs();
    inputs.duration_ms = 100;
    inputs.service_ms = vec![(NodeKind::Service, 10)];
    inputs.workloads = vec![Workload {
        async_handoff: None,
        consumer_ack_delay_ms: None,
        consumer_ack_timeout_ms: None,
        physical_read_quorum: None,
        broker_restarts: Vec::new(),
        consumer_visibility_ms: None,
        consumer_redelivery: None,
        backpressure: Vec::new(),
        write_ack_copies: None,
        read_quorum_copies: None,
        synchronous_callers: vec![],
        circuit_breakers: vec![],
        failover: vec![],
        retry: None,
        deadline_ms: None,
        sharded: false,
        read_consistency: Default::default(),
        replication: vec![],
        partition_key_space: None,
        partition_hot_key_permille: None,
        partition_key: None,
        operation: Default::default(),
        queue_timeout_ms: None,
        outages: Vec::new(),
        id: "remote".into(),
        path: vec!["source".into(), "svc".into()],
        arrival_interval_ms: 100,
        duration_ms: 100,
        cache_rules: vec![],
        traffic_windows: vec![],
        link_delays: vec![LinkDelay {
            payload_bytes: 0,
            bandwidth_bytes_per_sec: None,
            cross_region_ms: 0,
            from: "source".into(),
            to: "svc".into(),
            latency_ms: 20,
        }],
    }];
    let model = from_graph(graph(nodes, edges), inputs).unwrap();
    let report = NetworkEngine::new(model.clone()).unwrap().run();
    let route = report
        .trace
        .iter()
        .find(|event| event.kind == TraceKind::Route)
        .unwrap();
    assert_eq!(route.time_ms, 0);
    assert_eq!(route.route_to.as_deref(), Some("svc"));
    assert_eq!(route.arrival_due_ms, Some(20));
    let end = report
        .trace
        .iter()
        .find(|event| event.kind == TraceKind::JourneyEnd)
        .unwrap();
    assert_eq!(end.end_to_end_latency_ms, Some(30));
    assert_eq!(report.network.busy_ms, 10);
    let mut short = model;
    short.run.max_sim_time_ms = 5;
    let in_flight = NetworkEngine::new(short).unwrap().run();
    assert_eq!(in_flight.network.in_system, 1);
    assert_eq!(in_flight.network.completed, 0);
    assert_eq!(in_flight.network.busy_ms, 0);
    assert!(in_flight.network.conservation_holds());
    assert!(
        !in_flight
            .trace
            .iter()
            .any(|event| event.station_id == "svc")
    );
}

#[test]
fn concurrent_workloads_share_wire_bandwidth_and_add_regional_propagation() {
    use azmuth_hld_simulation::{LinkDelay, Workload};
    let nodes = vec![
        node("source", NodeKind::External, Default::default()),
        node("svc", NodeKind::Service, Default::default()),
    ];
    let edges = vec![edge("source", Relationship::Calls, "svc")];
    let mut inputs = run_inputs();
    inputs.duration_ms = 100;
    inputs.service_ms = vec![(NodeKind::Service, 1)];
    let workload = |name: &str| Workload {
        async_handoff: None,
        consumer_ack_delay_ms: None,
        consumer_ack_timeout_ms: None,
        physical_read_quorum: None,
        broker_restarts: Vec::new(),
        consumer_visibility_ms: None,
        consumer_redelivery: None,
        backpressure: Vec::new(),
        write_ack_copies: None,
        read_quorum_copies: None,
        synchronous_callers: vec![],
        circuit_breakers: vec![],
        failover: vec![],
        retry: None,
        deadline_ms: None,
        sharded: false,
        read_consistency: Default::default(),
        replication: vec![],
        partition_key_space: None,
        partition_hot_key_permille: None,
        partition_key: None,
        operation: Default::default(),
        queue_timeout_ms: None,
        outages: Vec::new(),
        id: name.into(),
        path: vec!["source".into(), "svc".into()],
        arrival_interval_ms: 100,
        duration_ms: 100,
        cache_rules: vec![],
        traffic_windows: vec![],
        link_delays: vec![LinkDelay {
            from: "source".into(),
            to: "svc".into(),
            latency_ms: 5,
            cross_region_ms: 10,
            payload_bytes: 1000,
            bandwidth_bytes_per_sec: Some(100_000),
        }],
    };
    inputs.workloads = vec![workload("read"), workload("write")];
    let model = from_graph(graph(nodes, edges), inputs).unwrap();
    let report = NetworkEngine::new(model.clone()).unwrap().run();
    let routes: Vec<_> = report
        .trace
        .iter()
        .filter(|event| event.kind == TraceKind::Route)
        .collect();
    assert_eq!(
        routes
            .iter()
            .map(|event| event.transmission_start_ms)
            .collect::<Vec<_>>(),
        [Some(0), Some(10)]
    );
    assert_eq!(
        routes
            .iter()
            .map(|event| event.transmission_end_ms)
            .collect::<Vec<_>>(),
        [Some(10), Some(20)]
    );
    assert_eq!(
        routes
            .iter()
            .map(|event| event.arrival_due_ms)
            .collect::<Vec<_>>(),
        [Some(25), Some(35)]
    );
    assert_eq!(report.network.completed, 2);
    assert_eq!(report.network.busy_ms, 2);
    assert_eq!(report.links[0].busy_ms, 20);
    assert_eq!(report.links[0].completed_payload_bytes, 2000);
    assert_eq!(report.links[0].deliveries, 2);
    assert_eq!(report.links[0].utilisation_permille, Some(200));
    let mut clipped = model.clone();
    clipped.run.max_trace_events = 1;
    let clipped_report = NetworkEngine::new(clipped).unwrap().run();
    assert!(clipped_report.truncation.truncated);
    assert_eq!(clipped_report.links, report.links);

    assert!(report.network.conservation_holds());
    let mut boundary = model.clone();
    boundary.run.max_events = 1;
    for workload in &mut boundary.run.workloads {
        workload.link_delays[0].payload_bytes = 0;
        workload.link_delays[0].bandwidth_bytes_per_sec = None;
        workload.link_delays[0].latency_ms = 0;
        workload.link_delays[0].cross_region_ms = 0;
    }
    let boundary_report = NetworkEngine::new(boundary).unwrap().run();
    assert_eq!(boundary_report.links[0].arrival_pending, 1);
    assert_eq!(boundary_report.links[0].deliveries, 0);
    assert_eq!(boundary_report.network.in_system, 1);
    let mut engine = NetworkEngine::new(model.clone()).unwrap();
    for _ in 0..2 {
        engine.step();
    }
    assert_eq!(engine.snapshot().restore().run(), engine.run());
    let mut invalid = model;
    invalid.run.workloads[1].link_delays[0].bandwidth_bytes_per_sec = Some(50_000);
    assert!(invalid.audited().is_err());
    invalid.run.workloads[1].link_delays[0].bandwidth_bytes_per_sec = Some(0);
    assert!(invalid.audited().is_err());
}

#[test]
fn outages_reject_arrivals_pause_queues_and_resume_without_new_traffic() {
    use azmuth_hld_simulation::{DependencyOutage, RejectionReason, Workload};
    let nodes = vec![
        node("source", NodeKind::External, Default::default()),
        node("svc", NodeKind::Service, Default::default()),
    ];
    let edges = vec![edge("source", Relationship::Calls, "svc")];
    let mut inputs = run_inputs();
    inputs.duration_ms = 100;
    inputs.service_ms = vec![(NodeKind::Service, 20)];
    inputs.workloads = vec![Workload {
        async_handoff: None,
        consumer_ack_delay_ms: None,
        consumer_ack_timeout_ms: None,
        physical_read_quorum: None,
        broker_restarts: Vec::new(),
        consumer_visibility_ms: None,
        consumer_redelivery: None,
        backpressure: Vec::new(),
        write_ack_copies: None,
        read_quorum_copies: None,
        synchronous_callers: vec![],
        circuit_breakers: vec![],
        failover: vec![],
        retry: None,
        deadline_ms: None,
        sharded: false,
        read_consistency: Default::default(),
        replication: vec![],
        partition_key_space: None,
        partition_hot_key_permille: None,
        partition_key: None,
        operation: Default::default(),
        queue_timeout_ms: None,
        id: "failure".into(),
        path: vec!["source".into(), "svc".into()],
        arrival_interval_ms: 10,
        duration_ms: 100,
        cache_rules: vec![],
        traffic_windows: vec![],
        link_delays: vec![],
        outages: vec![DependencyOutage {
            node_id: "svc".into(),
            start_ms: 15,
            end_ms: 45,
        }],
    }];
    let model = from_graph(graph(nodes, edges), inputs).unwrap();
    let report = NetworkEngine::new(model.clone()).unwrap().run();
    let failures: Vec<_> = report
        .trace
        .iter()
        .filter(|event| event.kind == TraceKind::Rejection)
        .collect();
    assert_eq!(
        failures
            .iter()
            .map(|event| event.time_ms)
            .collect::<Vec<_>>(),
        [20, 30, 40]
    );
    assert!(
        failures
            .iter()
            .all(|event| event.rejection_reason == Some(RejectionReason::Unavailable))
    );
    assert!(report.trace.iter().any(|event| event.station_id == "svc"
        && event.kind == TraceKind::ServiceStart
        && event.time_ms == 45));
    assert!(
        !report
            .trace
            .iter()
            .any(|event| event.kind == TraceKind::ServiceStart
                && event.time_ms >= 15
                && event.time_ms < 45)
    );
    assert!(
        report
            .trace
            .iter()
            .any(|event| event.kind == TraceKind::ServiceEnd && event.time_ms == 20)
    );
    assert_eq!(report.network.completed, 3);
    assert_eq!(report.network.rejected, 3);
    assert_eq!(report.network.in_system, 4);
    assert_eq!(report.network.busy_ms, 75);
    assert!(report.network.conservation_holds());
    let mut shared = model.clone();
    let mut peer = shared.run.workloads[0].clone();
    peer.id = "peer".into();
    peer.outages.clear();
    shared.run.workloads.push(peer);
    let shared_report = NetworkEngine::new(shared).unwrap().run();
    assert_eq!(shared_report.workloads[1].rejected, 3);
    assert_eq!(shared_report.network.rejected, 6);
    assert!(shared_report.network.conservation_holds());
    let mut no_more_arrivals = model;
    no_more_arrivals.run.workloads[0].duration_ms = 15;
    let resumed = NetworkEngine::new(no_more_arrivals).unwrap().run();
    assert_eq!(resumed.network.completed, 2);
    assert_eq!(resumed.network.in_system, 0);
}

#[test]
fn a_link_beyond_the_scheduler_range_stops_instead_of_arriving_early() {
    use azmuth_hld_simulation::{
        LinkDelay, MAX_SCHEDULABLE_MS, StopReason, TrafficWindow, Workload,
    };
    let nodes = vec![
        node("source", NodeKind::External, Default::default()),
        node("svc", NodeKind::Service, Default::default()),
    ];
    let edges = vec![edge("source", Relationship::Calls, "svc")];
    let mut inputs = run_inputs();
    inputs.duration_ms = MAX_SCHEDULABLE_MS;
    inputs.max_sim_time_ms = MAX_SCHEDULABLE_MS;
    inputs.bucket_ms = MAX_SCHEDULABLE_MS;
    inputs.service_ms = vec![(NodeKind::Service, 1)];
    inputs.workloads = vec![Workload {
        async_handoff: None,
        consumer_ack_delay_ms: None,
        consumer_ack_timeout_ms: None,
        physical_read_quorum: None,
        broker_restarts: Vec::new(),
        consumer_visibility_ms: None,
        consumer_redelivery: None,
        backpressure: Vec::new(),
        write_ack_copies: None,
        read_quorum_copies: None,
        synchronous_callers: vec![],
        circuit_breakers: vec![],
        failover: vec![],
        retry: None,
        deadline_ms: None,
        sharded: false,
        read_consistency: Default::default(),
        replication: vec![],
        partition_key_space: None,
        partition_hot_key_permille: None,
        partition_key: None,
        operation: Default::default(),
        queue_timeout_ms: None,
        id: "bound".into(),
        path: vec!["source".into(), "svc".into()],
        arrival_interval_ms: MAX_SCHEDULABLE_MS,
        duration_ms: MAX_SCHEDULABLE_MS,
        cache_rules: vec![],
        outages: vec![],
        traffic_windows: vec![TrafficWindow {
            start_ms: MAX_SCHEDULABLE_MS - 1,
            end_ms: MAX_SCHEDULABLE_MS,
            arrival_interval_ms: 1,
        }],
        link_delays: vec![LinkDelay {
            from: "source".into(),
            to: "svc".into(),
            latency_ms: 86_400_000,
            cross_region_ms: 0,
            payload_bytes: 0,
            bandwidth_bytes_per_sec: None,
        }],
    }];
    let report = NetworkEngine::new(from_graph(graph(nodes, edges), inputs).unwrap())
        .unwrap()
        .run();
    assert_eq!(report.stop, Some(StopReason::Bounded));
    assert_eq!(report.network.completed, 1);
    assert_eq!(report.network.in_system, 1);
    assert!(report.network.conservation_holds());
    assert!(
        !report
            .trace
            .iter()
            .any(|event| event.kind == TraceKind::Arrival
                && event.station_id == "svc"
                && event.time_ms > 86_400_000)
    );
}

#[test]
fn service_beyond_scheduler_range_never_completes_early() {
    use azmuth_hld_simulation::{MAX_SCHEDULABLE_MS, StopReason, TrafficWindow, Workload};
    let nodes = vec![
        node("svc", NodeKind::Service, Default::default()),
        node("db", NodeKind::Service, Default::default()),
    ];
    let edges = vec![edge("svc", Relationship::Calls, "db")];
    let mut inputs = run_inputs();
    inputs.duration_ms = MAX_SCHEDULABLE_MS;
    inputs.max_sim_time_ms = MAX_SCHEDULABLE_MS;
    inputs.bucket_ms = MAX_SCHEDULABLE_MS;
    inputs.service_ms = vec![(NodeKind::Service, 10)];
    inputs.workloads = vec![Workload {
        async_handoff: None,
        consumer_ack_delay_ms: None,
        consumer_ack_timeout_ms: None,
        physical_read_quorum: None,
        broker_restarts: Vec::new(),
        consumer_visibility_ms: None,
        consumer_redelivery: None,
        backpressure: Vec::new(),
        write_ack_copies: None,
        read_quorum_copies: None,
        synchronous_callers: vec![],
        circuit_breakers: vec![],
        failover: vec![],
        retry: None,
        deadline_ms: None,
        sharded: false,
        read_consistency: Default::default(),
        replication: vec![],
        partition_key_space: None,
        partition_hot_key_permille: None,
        partition_key: None,
        operation: Default::default(),
        queue_timeout_ms: None,
        id: "bound-service".into(),
        path: vec!["svc".into(), "db".into()],
        arrival_interval_ms: MAX_SCHEDULABLE_MS,
        duration_ms: MAX_SCHEDULABLE_MS,
        cache_rules: vec![],
        outages: vec![],
        link_delays: vec![],
        traffic_windows: vec![TrafficWindow {
            start_ms: MAX_SCHEDULABLE_MS - 1,
            end_ms: MAX_SCHEDULABLE_MS,
            arrival_interval_ms: 1,
        }],
    }];
    let report = NetworkEngine::new(from_graph(graph(nodes, edges), inputs).unwrap())
        .unwrap()
        .run();
    assert_eq!(report.stop, Some(StopReason::Bounded));
    assert_eq!(report.network.completed, 1);
    assert_eq!(report.network.in_system, 1);
    assert!(report.network.conservation_holds());
    assert!(!report.trace.iter().any(|event| event.time_ms > 20
        && matches!(
            event.kind,
            TraceKind::ServiceEnd | TraceKind::Route | TraceKind::JourneyEnd
        )));
}

#[test]
fn queue_timeouts_reject_only_requests_still_waiting() {
    use azmuth_hld_simulation::{RejectionReason, Workload};
    let nodes = vec![
        node("svc", NodeKind::Service, Default::default()),
        node("db", NodeKind::Service, Default::default()),
    ];
    let edges = vec![edge("svc", Relationship::Calls, "db")];
    let mut inputs = run_inputs();
    inputs.duration_ms = 100;
    inputs.service_ms = vec![(NodeKind::Service, 20)];
    inputs.workloads = vec![Workload {
        async_handoff: None,
        consumer_ack_delay_ms: None,
        consumer_ack_timeout_ms: None,
        physical_read_quorum: None,
        broker_restarts: Vec::new(),
        consumer_visibility_ms: None,
        consumer_redelivery: None,
        backpressure: Vec::new(),
        write_ack_copies: None,
        read_quorum_copies: None,
        synchronous_callers: vec![],
        circuit_breakers: vec![],
        failover: vec![],
        retry: None,
        deadline_ms: None,
        sharded: false,
        read_consistency: Default::default(),
        replication: vec![],
        partition_key_space: None,
        partition_hot_key_permille: None,
        partition_key: None,
        operation: Default::default(),
        queue_timeout_ms: Some(5),
        id: "waiting".into(),
        path: vec!["svc".into(), "db".into()],
        arrival_interval_ms: 10,
        duration_ms: 40,
        cache_rules: vec![],
        outages: vec![],
        link_delays: vec![],
        traffic_windows: vec![],
    }];
    let model = from_graph(graph(nodes, edges), inputs).unwrap();
    let report = NetworkEngine::new(model.clone()).unwrap().run();
    let expired: Vec<_> = report
        .trace
        .iter()
        .filter(|event| event.rejection_reason == Some(RejectionReason::QueueTimeout))
        .collect();
    assert_eq!(
        expired
            .iter()
            .map(|event| event.time_ms)
            .collect::<Vec<_>>(),
        vec![15, 35]
    );
    assert_eq!(report.network.completed, 2);
    assert_eq!(report.network.rejected, 2);
    assert_eq!(report.network.in_system, 0);
    assert!(report.network.conservation_holds());
    for event in expired {
        assert!(
            !report
                .trace
                .iter()
                .any(|later| later.request == event.request
                    && matches!(later.kind, TraceKind::ServiceStart | TraceKind::JourneyEnd))
        );
    }
    assert_eq!(report.workloads[0].rejection_counts.queue_timeout, 2);
    assert_eq!(
        report
            .stations
            .iter()
            .map(|station| station.rejection_counts.queue_timeout)
            .sum::<u64>(),
        2
    );

    assert_eq!(report.workloads[0].rejection_counts.queue_full, 0);
    let mut truncated = model.clone();
    truncated.run.max_trace_events = 1;
    let truncated = NetworkEngine::new(truncated).unwrap().run();
    assert!(truncated.truncation.truncated);
    assert_eq!(truncated.workloads, report.workloads);
    let mut patient = model;
    patient.run.workloads[0].queue_timeout_ms = Some(80);
    let patient = NetworkEngine::new(patient).unwrap().run();
    assert_eq!(patient.network.rejected, 0);
    assert_eq!(patient.network.completed, 4);
    assert!(patient.network.conservation_holds());
}

#[test]
fn application_cache_hits_return_on_declared_wire_and_misses_visit_origin() {
    use azmuth_hld_simulation::{CacheOutcome, CacheRule, LinkDelay, Workload};
    let nodes = vec![
        node("api", NodeKind::Service, Default::default()),
        node("cache", NodeKind::Cache, Default::default()),
        node("origin", NodeKind::Service, Default::default()),
        node("response", NodeKind::Service, Default::default()),
    ];
    let edges = vec![
        edge("api", Relationship::ReadsFrom, "cache"),
        edge("cache", Relationship::Calls, "origin"),
        edge("origin", Relationship::Calls, "response"),
        edge("cache", Relationship::Calls, "response"),
    ];
    let mut inputs = run_inputs();
    inputs.duration_ms = 100;
    inputs.service_ms = vec![(NodeKind::Service, 1), (NodeKind::Cache, 1)];
    inputs.workloads = vec![Workload {
        async_handoff: None,
        consumer_ack_delay_ms: None,
        consumer_ack_timeout_ms: None,
        physical_read_quorum: None,
        broker_restarts: Vec::new(),
        consumer_visibility_ms: None,
        consumer_redelivery: None,
        backpressure: Vec::new(),
        write_ack_copies: None,
        read_quorum_copies: None,
        synchronous_callers: vec![],
        circuit_breakers: vec![],
        failover: vec![],
        retry: None,
        deadline_ms: None,
        sharded: false,
        read_consistency: Default::default(),
        replication: vec![],
        partition_key_space: None,
        partition_hot_key_permille: None,
        partition_key: None,
        operation: Default::default(),
        queue_timeout_ms: None,
        id: "read".into(),
        path: vec![
            "api".into(),
            "cache".into(),
            "origin".into(),
            "response".into(),
        ],
        arrival_interval_ms: 20,
        duration_ms: 40,
        traffic_windows: vec![],
        outages: vec![],
        link_delays: vec![LinkDelay {
            from: "cache".into(),
            to: "response".into(),
            latency_ms: 10,
            cross_region_ms: 0,
            payload_bytes: 1000,
            bandwidth_bytes_per_sec: Some(100000),
        }],
        cache_rules: vec![CacheRule {
            capacity_entries: None,
            ttl_ms: None,
            write_policy: Default::default(),
            node_id: "cache".into(),
            hit_permille: 1000,
            hit_return_to: Some("response".into()),
        }],
    }];
    let model = from_graph(graph(nodes, edges), inputs).unwrap();
    let hits = NetworkEngine::new(model.clone()).unwrap().run();
    assert_eq!(
        hits.stations
            .iter()
            .find(|station| station.station_id == "origin")
            .unwrap()
            .arrivals,
        0
    );
    assert_eq!(
        hits.stations
            .iter()
            .find(|station| station.station_id == "response")
            .unwrap()
            .arrivals,
        2
    );
    assert_eq!(
        hits.links
            .iter()
            .find(|link| link.from == "cache" && link.to == "response")
            .unwrap()
            .deliveries,
        2
    );
    assert!(
        hits.trace
            .iter()
            .filter(|event| event.station_id == "response" && event.kind == TraceKind::Arrival)
            .all(|event| event.time_ms >= 22)
    );
    assert_eq!(hits.network.completed, 2);
    assert!(hits.network.conservation_holds());
    assert!(hits.trace.iter().any(|event| event.station_id == "cache"
        && event.cache_outcome == Some(CacheOutcome::Hit)
        && event.route_to.as_deref() == Some("response")));
    let mut writes = model.clone();
    writes.run.workloads[0].operation = azmuth_hld_simulation::RequestOperation::Write;
    let writes = NetworkEngine::new(writes).unwrap().run();
    assert_eq!(
        writes
            .stations
            .iter()
            .find(|station| station.station_id == "origin")
            .unwrap()
            .arrivals,
        2
    );
    assert!(
        writes
            .trace
            .iter()
            .any(|event| event.cache_outcome == Some(CacheOutcome::Bypass))
    );
    assert!(
        !writes
            .trace
            .iter()
            .any(|event| event.cache_outcome == Some(CacheOutcome::Hit))
    );
    assert_eq!(writes.network.completed, 2);
    assert!(writes.network.conservation_holds());
    let mut misses = model.clone();
    misses.run.workloads[0].cache_rules[0].hit_permille = 0;
    let misses = NetworkEngine::new(misses).unwrap().run();
    assert_eq!(
        misses
            .stations
            .iter()
            .find(|station| station.station_id == "origin")
            .unwrap()
            .arrivals,
        2
    );
    assert_eq!(misses.network.completed, 2);
    assert!(misses.network.conservation_holds());
    let mut invalid = model;
    invalid.run.workloads[0].cache_rules[0].hit_return_to = Some("api".into());
    assert!(NetworkEngine::new(invalid).is_err());
}

#[test]
fn hot_partition_cannot_borrow_idle_shard_capacity() {
    use azmuth_hld_simulation::Workload;
    let nodes = vec![
        node("source", NodeKind::External, Default::default()),
        node(
            "db",
            NodeKind::Database,
            azmuth_hld_domain::NodeConfiguration {
                shards: Some(2),
                ..Default::default()
            },
        ),
    ];
    let edges = vec![edge("source", Relationship::ReadsFrom, "db")];
    // External cannot read storage directly; use a service ingress with zero service.
    let mut nodes = nodes;
    nodes[0].kind = NodeKind::Service;
    let mut inputs = run_inputs();
    inputs.duration_ms = 30;
    inputs.service_ms = vec![(NodeKind::Service, 0), (NodeKind::Database, 20)];
    let base = Workload {
        async_handoff: None,
        consumer_ack_delay_ms: None,
        consumer_ack_timeout_ms: None,
        physical_read_quorum: None,
        broker_restarts: Vec::new(),
        consumer_visibility_ms: None,
        consumer_redelivery: None,
        backpressure: Vec::new(),
        write_ack_copies: None,
        read_quorum_copies: None,
        synchronous_callers: vec![],
        circuit_breakers: vec![],
        failover: vec![],
        retry: None,
        deadline_ms: None,
        sharded: false,
        read_consistency: Default::default(),
        replication: vec![],
        partition_key_space: None,
        partition_hot_key_permille: None,
        partition_key: Some("a".into()),
        operation: Default::default(),
        queue_timeout_ms: None,
        id: "hot".into(),
        path: vec!["source".into(), "db".into()],
        arrival_interval_ms: 5,
        duration_ms: 10,
        traffic_windows: vec![],
        cache_rules: vec![],
        outages: vec![],
        link_delays: vec![],
    };
    inputs.workloads = vec![base.clone()];
    let model = from_graph(graph(nodes, edges), inputs).unwrap();
    for outage in [false, true] {
        let mut observed = model.clone();
        observed.run.max_sim_time_ms = 15;
        if outage {
            observed.run.workloads[0]
                .outages
                .push(azmuth_hld_simulation::DependencyOutage {
                    node_id: "db".into(),
                    start_ms: 10,
                    end_ms: 20,
                });
        }
        let observed = NetworkEngine::new(observed).unwrap().run();
        assert_eq!(
            observed
                .shards
                .iter()
                .map(|lane| lane.keyed_waiting)
                .sum::<u64>(),
            1
        );
        assert_eq!(
            observed
                .shards
                .iter()
                .map(|lane| lane.capacity_waiting)
                .sum::<u64>(),
            if outage { 0 } else { 1 }
        );
    }
    let mut pooled = model.clone();
    pooled.run.workloads[0].partition_key = None;
    pooled.run.workloads[0].sharded = true;
    let pooled = NetworkEngine::new(pooled).unwrap().run();
    assert_eq!(pooled.network.completed, 2);
    assert_eq!(pooled.network.in_system, 0);
    assert_eq!(pooled.shards.len(), 2);
    let mut distributed = model.clone();
    distributed.run.duration_ms = 200;
    distributed.run.workloads[0].duration_ms = 100;
    distributed.run.workloads[0].partition_key = None;
    distributed.run.workloads[0].partition_key_space = Some(64);
    let first = NetworkEngine::new(distributed.clone()).unwrap().run();
    let second = NetworkEngine::new(distributed.clone()).unwrap().run();
    assert_eq!(first.shards, second.shards);
    assert_eq!(first.network.ingress_arrivals, 20);
    assert!(first.shards.iter().all(|lane| lane.busy_ms > 0));
    assert!(first.network.conservation_holds());
    let mut fixed_key = model.clone();
    fixed_key.run.duration_ms = 200;
    fixed_key.run.workloads[0].duration_ms = 100;
    let fixed_key = NetworkEngine::new(fixed_key).unwrap().run();
    assert_eq!(fixed_key.covered_ms, first.covered_ms);
    assert_eq!(
        fixed_key.network.ingress_arrivals,
        first.network.ingress_arrivals
    );
    assert!(first.network.completed > fixed_key.network.completed);
    assert!(first.network.in_system < fixed_key.network.in_system);
    assert_eq!(first.network.rejected, fixed_key.network.rejected);
    // A distribution trial cannot be interpreted as splitting the original single hot key.
    assert_eq!(
        fixed_key
            .shards
            .iter()
            .filter(|lane| lane.busy_ms > 0)
            .count(),
        1
    );
    let mut skewed = distributed.clone();
    skewed.run.workloads[0].partition_hot_key_permille = Some(1000);
    let skewed = NetworkEngine::new(skewed).unwrap().run();
    assert!(skewed.network.conservation_holds());
    assert_eq!(
        skewed.network.ingress_arrivals,
        first.network.ingress_arrivals
    );
    assert_eq!(
        skewed.shards.iter().filter(|lane| lane.busy_ms > 0).count(),
        1
    );
    assert!(skewed.network.completed < first.network.completed);
    assert!(skewed.network.in_system > first.network.in_system);
    distributed.run.workloads[0].partition_key = Some("conflict".into());
    assert!(NetworkEngine::new(distributed).is_err());
    let hot = NetworkEngine::new(model.clone()).unwrap().run();
    assert!(
        hot.model
            .assumptions
            .iter()
            .any(|assumption| assumption.contains("waiting capacity is shared"))
    );
    assert_eq!(hot.shards.len(), 2);
    assert_eq!(hot.shards.iter().map(|lane| lane.busy_ms).sum::<u64>(), 30);
    assert_eq!(
        hot.shards
            .iter()
            .filter(|lane| lane.utilisation_permille == Some(0))
            .count(),
        1
    );
    let mut partial = model.clone();
    partial.run.max_trace_events = 1;
    assert_eq!(
        NetworkEngine::new(partial).unwrap().run().shards,
        hot.shards
    );
    assert_eq!(hot.network.completed, 1);
    assert_eq!(hot.network.in_system, 1);
    let mut balanced = model;
    let mut peer = base;
    peer.id = "other partition".into();
    peer.partition_key = Some("b".into());
    balanced.run.workloads.push(peer);
    let mut limited = balanced.clone();
    limited.run.queue_capacity = Some(1);
    let limited = NetworkEngine::new(limited).unwrap().run();
    assert_eq!(limited.network.rejected, 1);
    assert!(limited.network.conservation_holds());
    let balanced = NetworkEngine::new(balanced).unwrap().run();
    assert_eq!(balanced.network.completed, 2);
    assert_eq!(balanced.network.in_system, 2);
    assert!(balanced.network.conservation_holds());
    assert_eq!(
        balanced
            .stations
            .iter()
            .find(|station| station.station_id == "db")
            .unwrap()
            .servers,
        2
    );
}

#[test]
fn replica_reads_observe_commits_after_the_declared_visibility_lag() {
    use azmuth_hld_simulation::{ReplicationRule, RequestOperation, Workload};
    let nodes = vec![
        node("api", NodeKind::Service, Default::default()),
        node("primary", NodeKind::Database, Default::default()),
        node("replica", NodeKind::Database, Default::default()),
    ];
    let edges = vec![
        edge("api", Relationship::WritesTo, "primary"),
        edge("api", Relationship::ReadsFrom, "replica"),
        edge("primary", Relationship::ReplicatesTo, "replica"),
    ];
    let mut inputs = run_inputs();
    inputs.duration_ms = 25;
    inputs.service_ms = vec![(NodeKind::Service, 0), (NodeKind::Database, 1)];
    let write = Workload {
        async_handoff: None,
        consumer_ack_delay_ms: None,
        consumer_ack_timeout_ms: None,
        physical_read_quorum: None,
        broker_restarts: Vec::new(),
        consumer_visibility_ms: None,
        consumer_redelivery: None,
        backpressure: Vec::new(),
        write_ack_copies: None,
        read_quorum_copies: None,
        synchronous_callers: vec![],
        circuit_breakers: vec![],
        failover: vec![],
        retry: None,
        deadline_ms: None,
        sharded: false,
        read_consistency: Default::default(),
        replication: vec![ReplicationRule {
            primary: "primary".into(),
            replica: "replica".into(),
            lag_ms: 10,
        }],
        partition_key_space: None,
        partition_hot_key_permille: None,
        partition_key: None,
        operation: RequestOperation::Write,
        queue_timeout_ms: None,
        id: "write".into(),
        path: vec!["api".into(), "primary".into()],
        arrival_interval_ms: 100,
        duration_ms: 1,
        cache_rules: vec![],
        link_delays: vec![],
        outages: vec![],
        traffic_windows: vec![],
    };
    let mut read = write.clone();
    read.id = "read".into();
    read.operation = RequestOperation::Read;
    read.path = vec!["api".into(), "replica".into()];
    read.arrival_interval_ms = 5;
    read.duration_ms = 20;
    read.replication.clear();
    inputs.workloads = vec![write, read];
    let model = from_graph(graph(nodes, edges), inputs).unwrap();
    let report = NetworkEngine::new(model.clone()).unwrap().run();
    let metric = &report.replication[0];
    assert_eq!(
        (
            metric.primary_version,
            metric.replica_version,
            metric.applied_updates
        ),
        (1, 1, 1)
    );
    assert_eq!((metric.reads, metric.stale_reads), (4, 2));
    assert!(report.network.conservation_holds());
    // A controlled lag trial changes only visibility delay, not traffic or service.
    let mut shorter_lag = model.clone();
    shorter_lag.run.workloads[0].replication[0].lag_ms = 5;
    let shorter_lag = NetworkEngine::new(shorter_lag).unwrap().run();
    assert_eq!(shorter_lag.replication[0].reads, 4);
    assert_eq!(shorter_lag.replication[0].stale_reads, 1);
    assert_eq!(shorter_lag.network.completed, report.network.completed);
    assert_eq!(shorter_lag.network.rejected, report.network.rejected);
    assert_eq!(shorter_lag.covered_ms, report.covered_ms);
    let mut partial = model.clone();
    partial.run.max_trace_events = 1;
    assert_eq!(
        NetworkEngine::new(partial).unwrap().run().replication,
        report.replication
    );
    let mut fresh = model.clone();
    fresh.run.workloads[1].read_consistency =
        azmuth_hld_simulation::ReadConsistency::PrimaryAtArrival;
    let fresh_report = NetworkEngine::new(fresh.clone()).unwrap().run();
    assert_eq!(fresh_report.replication[0].reads, 4);
    assert_eq!(fresh_report.replication[0].stale_reads, 1);
    assert!(
        fresh_report
            .trace
            .iter()
            .any(|event| event.kind == TraceKind::Enqueue
                && event.required_replica_version == Some(1))
    );
    assert_eq!(
        fresh_report
            .stations
            .iter()
            .find(|station| station.station_id == "replica")
            .unwrap()
            .busy_ms,
        4
    );
    assert!(fresh_report.network.conservation_holds());
    fresh.run.workloads[1].queue_timeout_ms = Some(3);
    let timed = NetworkEngine::new(fresh).unwrap().run();
    assert_eq!(timed.network.rejected, 1);
    assert_eq!(timed.workloads[1].rejection_counts.queue_timeout, 1);
    assert!(timed.network.conservation_holds());
    let mut outage = model.clone();
    outage.run.workloads[1].outages = vec![azmuth_hld_simulation::DependencyOutage {
        node_id: "replica".into(),
        start_ms: 0,
        end_ms: 20,
    }];
    let outage = NetworkEngine::new(outage).unwrap().run();
    assert_eq!(outage.replication[0].replica_version, 1);
    assert_eq!(outage.replication[0].applied_updates, 1);
    assert_eq!(outage.replication[0].reads, 0);
    // Recovery retries must read the version that became visible while the replica was offline.
    // A journey deadline during backoff must prevent the later retry from creating a read.
    for deadline in [None, Some(14)] {
        let mut recovered = model.clone();
        let read = &mut recovered.run.workloads[1];
        read.duration_ms = 1;
        read.arrival_interval_ms = 100;
        read.retry = Some(azmuth_hld_simulation::RetryPolicy {
            max_retries: 3,
            backoff_ms: 5,
        });
        read.deadline_ms = deadline;
        read.read_consistency = azmuth_hld_simulation::ReadConsistency::PrimaryAtArrival;
        read.outages = vec![azmuth_hld_simulation::DependencyOutage {
            node_id: "replica".into(),
            start_ms: 0,
            end_ms: 12,
        }];
        let recovered = NetworkEngine::new(recovered).unwrap().run();
        assert!(recovered.network.conservation_holds());
        assert_eq!(recovered.workloads[1].retries_scheduled, 3);
        assert_eq!(recovered.replication[0].replica_version, 1);
        assert_eq!(recovered.replication[0].applied_updates, 1);
        assert_eq!(recovered.replication[0].stale_reads, 0);
        if deadline.is_none() {
            assert_eq!(recovered.replication[0].reads, 1);
            assert_eq!(recovered.workloads[1].completed, 1);
            assert_eq!(recovered.workloads[1].rejected, 0);
        } else {
            assert_eq!(recovered.replication[0].reads, 0);
            assert_eq!(recovered.workloads[1].completed, 0);
            assert_eq!(recovered.workloads[1].rejection_counts.deadline, 1);
        }
    }
    let mut lagged = model;
    lagged.run.workloads[0].replication[0].lag_ms = 100;
    let lagged = NetworkEngine::new(lagged).unwrap().run();
    assert_eq!(lagged.replication[0].replica_version, 0);
    assert_eq!(lagged.replication[0].stale_reads, 4);
}

#[test]
fn journey_deadline_cancels_service_without_ending_a_reused_worker() {
    use azmuth_hld_simulation::{RejectionReason, Workload};
    let nodes = vec![
        node("source", NodeKind::Service, Default::default()),
        node("db", NodeKind::Service, Default::default()),
    ];
    let edges = vec![edge("source", Relationship::Calls, "db")];
    let mut inputs = run_inputs();
    inputs.duration_ms = 100;
    inputs.service_ms = vec![(NodeKind::Service, 20)];
    let short = Workload {
        async_handoff: None,
        consumer_ack_delay_ms: None,
        consumer_ack_timeout_ms: None,
        physical_read_quorum: None,
        broker_restarts: Vec::new(),
        consumer_visibility_ms: None,
        consumer_redelivery: None,
        backpressure: Vec::new(),
        write_ack_copies: None,
        read_quorum_copies: None,
        synchronous_callers: vec![],
        circuit_breakers: vec![],
        failover: vec![],
        retry: None,
        deadline_ms: Some(3),
        sharded: false,
        read_consistency: Default::default(),
        replication: vec![],
        partition_key_space: None,
        partition_hot_key_permille: None,
        partition_key: None,
        operation: Default::default(),
        queue_timeout_ms: None,
        id: "short".into(),
        path: vec!["source".into(), "db".into()],
        arrival_interval_ms: 100,
        duration_ms: 1,
        traffic_windows: vec![],
        cache_rules: vec![],
        outages: vec![],
        link_delays: vec![],
    };
    let mut peer = short.clone();
    peer.id = "peer".into();
    peer.deadline_ms = None;
    inputs.workloads = vec![short, peer];
    let report = NetworkEngine::new(from_graph(graph(nodes, edges), inputs).unwrap())
        .unwrap()
        .run();
    assert_eq!(
        (
            report.network.completed,
            report.network.rejected,
            report.network.in_system
        ),
        (1, 1, 0)
    );
    assert!(report.network.conservation_holds());
    assert_eq!(
        report
            .stations
            .iter()
            .find(|station| station.station_id == "source")
            .unwrap()
            .busy_ms,
        23
    );
    assert!(report.trace.iter().any(
        |event| event.time_ms == 3 && event.rejection_reason == Some(RejectionReason::Deadline)
    ));
    assert!(report.trace.iter().any(|event| event.time_ms == 23
        && event.station_id == "source"
        && event.kind == TraceKind::ServiceEnd));
    assert_eq!(report.workloads[0].rejection_counts.deadline, 1);
    assert_eq!(
        report
            .stations
            .iter()
            .map(|station| station.rejection_counts.deadline)
            .sum::<u64>(),
        1,
        "only the cancelled component visit receives the deadline count"
    );
}

#[test]
fn transit_deadline_never_admits_a_late_packet_as_a_new_station_visit() {
    use azmuth_hld_simulation::{LinkDelay, Workload};
    let nodes = vec![
        node("source", NodeKind::External, Default::default()),
        node("svc", NodeKind::Service, Default::default()),
    ];
    let edges = vec![edge("source", Relationship::Calls, "svc")];
    let mut inputs = run_inputs();
    inputs.duration_ms = 100;
    inputs.workloads = vec![Workload {
        async_handoff: None,
        consumer_ack_delay_ms: None,
        consumer_ack_timeout_ms: None,
        physical_read_quorum: None,
        broker_restarts: Vec::new(),
        consumer_visibility_ms: None,
        consumer_redelivery: None,
        backpressure: Vec::new(),
        write_ack_copies: None,
        read_quorum_copies: None,
        synchronous_callers: vec![],
        circuit_breakers: vec![],
        failover: vec![],
        retry: None,
        deadline_ms: Some(5),
        sharded: false,
        read_consistency: Default::default(),
        replication: vec![],
        partition_key_space: None,
        partition_hot_key_permille: None,
        partition_key: None,
        operation: Default::default(),
        queue_timeout_ms: None,
        id: "transit".into(),
        path: vec!["source".into(), "svc".into()],
        arrival_interval_ms: 100,
        duration_ms: 1,
        traffic_windows: vec![],
        cache_rules: vec![],
        outages: vec![],
        link_delays: vec![LinkDelay {
            from: "source".into(),
            to: "svc".into(),
            latency_ms: 30,
            cross_region_ms: 0,
            payload_bytes: 0,
            bandwidth_bytes_per_sec: None,
        }],
    }];
    let report = NetworkEngine::new(from_graph(graph(nodes, edges), inputs).unwrap())
        .unwrap()
        .run();
    assert_eq!(
        (
            report.network.completed,
            report.network.rejected,
            report.network.in_system
        ),
        (0, 1, 0)
    );
    assert!(report.network.conservation_holds());
    assert!(report.stations.iter().all(|station| station.rejected == 0));
    assert!(
        report
            .stations
            .iter()
            .all(|station| station.rejection_counts.deadline == 0),
        "a transit deadline must not be blamed on a completed component visit"
    );

    assert_eq!(
        report
            .stations
            .iter()
            .find(|station| station.station_id == "svc")
            .unwrap()
            .arrivals,
        0
    );
    assert!(
        report
            .trace
            .iter()
            .any(|event| event.time_ms == 5 && event.counts_as_station_rejection == Some(false))
    );
}

#[test]
fn read_retries_share_a_journey_budget_and_original_deadline() {
    use azmuth_hld_simulation::{DependencyOutage, RetryPolicy, Workload};
    let nodes = vec![
        node("api", NodeKind::Service, Default::default()),
        node("svc", NodeKind::Service, Default::default()),
    ];
    let edges = vec![edge("api", Relationship::Calls, "svc")];
    let mut inputs = run_inputs();
    inputs.duration_ms = 40;
    inputs.service_ms = vec![(NodeKind::Service, 1)];
    inputs.workloads = vec![Workload {
        async_handoff: None,
        consumer_ack_delay_ms: None,
        consumer_ack_timeout_ms: None,
        physical_read_quorum: None,
        broker_restarts: Vec::new(),
        consumer_visibility_ms: None,
        consumer_redelivery: None,
        backpressure: Vec::new(),
        write_ack_copies: None,
        read_quorum_copies: None,
        synchronous_callers: vec![],
        circuit_breakers: vec![],
        failover: vec![],
        retry: Some(RetryPolicy {
            max_retries: 2,
            backoff_ms: 5,
        }),
        deadline_ms: None,
        sharded: false,
        read_consistency: Default::default(),
        replication: vec![],
        partition_key_space: None,
        partition_hot_key_permille: None,
        partition_key: None,
        operation: Default::default(),
        queue_timeout_ms: None,
        id: "read-retry".into(),
        path: vec!["api".into(), "svc".into()],
        arrival_interval_ms: 100,
        duration_ms: 1,
        traffic_windows: vec![],
        cache_rules: vec![],
        outages: vec![DependencyOutage {
            node_id: "svc".into(),
            start_ms: 0,
            end_ms: 10,
        }],
        link_delays: vec![],
    }];
    let model = from_graph(graph(nodes, edges), inputs).unwrap();
    let report = NetworkEngine::new(model.clone()).unwrap().run();
    assert_eq!(
        (
            report.network.ingress_arrivals,
            report.network.completed,
            report.network.rejected
        ),
        (1, 1, 0)
    );
    assert_eq!(report.workloads[0].retries_scheduled, 2);
    let dependency = report
        .stations
        .iter()
        .find(|station| station.station_id == "svc")
        .unwrap();
    assert_eq!(dependency.rejection_counts.unavailable, 2);
    assert_eq!(dependency.retries_scheduled, 2);
    assert_eq!(
        report.workloads[0].rejection_counts.unavailable, 0,
        "recovered attempts are not terminal failures"
    );
    let mut capped = model.clone();
    capped.run.max_trace_events = 1;
    assert_eq!(
        NetworkEngine::new(capped).unwrap().run().stations,
        report.stations,
        "station failure evidence must survive trace truncation"
    );

    assert_eq!(
        report
            .stations
            .iter()
            .find(|station| station.station_id == "svc")
            .unwrap()
            .rejected,
        2
    );
    assert_eq!(
        report
            .trace
            .iter()
            .filter(|event| event.kind == TraceKind::Retry)
            .map(|event| event.time_ms)
            .collect::<Vec<_>>(),
        vec![1, 6]
    );
    assert!(report.network.conservation_holds());
    let mut sparse = model.clone();
    sparse.run.max_trace_events = 1;
    assert_eq!(
        NetworkEngine::new(sparse).unwrap().run().workloads,
        report.workloads
    );
    let mut multiple = model.clone();
    multiple.run.workloads[0].outages.push(DependencyOutage {
        node_id: "api".into(),
        start_ms: 0,
        end_ms: 2,
    });
    assert_eq!(
        NetworkEngine::new(multiple.clone())
            .unwrap()
            .run()
            .network
            .completed,
        1
    );
    multiple.run.workloads[0]
        .retry
        .as_mut()
        .unwrap()
        .max_retries = 1;
    let exhausted = NetworkEngine::new(multiple).unwrap().run();
    assert_eq!(exhausted.network.rejected, 1);
    assert_eq!(exhausted.workloads[0].retries_scheduled, 1);
    let mut write = model.clone();
    write.run.workloads[0].operation = azmuth_hld_simulation::RequestOperation::Write;
    assert!(NetworkEngine::new(write).is_err());
    let mut limited = model.clone();
    limited.run.workloads[0].retry.as_mut().unwrap().max_retries = 1;
    let limited = NetworkEngine::new(limited).unwrap().run();
    assert_eq!(limited.network.rejected, 1);
    assert_eq!(limited.workloads[0].retries_scheduled, 1);
    let mut expired = model;
    expired.run.workloads[0].deadline_ms = Some(8);
    let expired = NetworkEngine::new(expired).unwrap().run();
    assert_eq!(
        (expired.network.completed, expired.network.rejected),
        (0, 1)
    );
    assert_eq!(expired.workloads[0].rejection_counts.deadline, 1);
    assert_eq!(
        expired
            .stations
            .iter()
            .find(|station| station.station_id == "svc")
            .unwrap()
            .arrivals,
        2
    );
    assert!(expired.network.conservation_holds());
}

#[test]
fn failover_uses_real_backup_wires_and_shares_backup_capacity() {
    use azmuth_hld_simulation::{DependencyOutage, FailoverRule, Workload};
    let nodes = vec![
        node("caller", NodeKind::Service, Default::default()),
        node("primary", NodeKind::Service, Default::default()),
        node("backup", NodeKind::Service, Default::default()),
        node("response", NodeKind::Service, Default::default()),
    ];
    let edges = vec![
        edge("caller", Relationship::Calls, "primary"),
        edge("caller", Relationship::Calls, "backup"),
        edge("primary", Relationship::Calls, "response"),
        edge("backup", Relationship::Calls, "response"),
    ];
    let mut inputs = run_inputs();
    inputs.duration_ms = 50;
    inputs.service_ms = vec![(NodeKind::Service, 1)];
    inputs.workloads = vec![Workload {
        async_handoff: None,
        consumer_ack_delay_ms: None,
        consumer_ack_timeout_ms: None,
        physical_read_quorum: None,
        broker_restarts: Vec::new(),
        consumer_visibility_ms: None,
        consumer_redelivery: None,
        backpressure: Vec::new(),
        write_ack_copies: None,
        read_quorum_copies: None,
        synchronous_callers: vec![],
        circuit_breakers: vec![],
        failover: vec![FailoverRule {
            primary: "primary".into(),
            backup: "backup".into(),
        }],
        retry: None,
        deadline_ms: None,
        sharded: false,
        read_consistency: Default::default(),
        replication: vec![],
        partition_key_space: None,
        partition_hot_key_permille: None,
        partition_key: None,
        operation: Default::default(),
        queue_timeout_ms: None,
        id: "failover".into(),
        path: vec!["caller".into(), "primary".into(), "response".into()],
        arrival_interval_ms: 10,
        duration_ms: 20,
        traffic_windows: vec![],
        cache_rules: vec![],
        outages: vec![DependencyOutage {
            node_id: "primary".into(),
            start_ms: 0,
            end_ms: 10,
        }],
        link_delays: vec![],
    }];
    let model = from_graph(graph(nodes, edges), inputs).unwrap();
    let report = NetworkEngine::new(model.clone()).unwrap().run();
    assert_eq!((report.network.completed, report.network.rejected), (2, 0));
    assert_eq!(report.workloads[0].failovers, 1);
    assert!(
        report
            .trace
            .iter()
            .any(|event| event.kind == TraceKind::Route
                && event.failover_from.as_deref() == Some("primary")
                && event.route_to.as_deref() == Some("backup"))
    );
    assert_eq!(
        report
            .stations
            .iter()
            .find(|station| station.station_id == "backup")
            .unwrap()
            .arrivals,
        1
    );
    assert!(report.network.conservation_holds());
    let mut sparse = model.clone();
    sparse.run.max_trace_events = 1;
    assert_eq!(
        NetworkEngine::new(sparse).unwrap().run().workloads,
        report.workloads
    );
    let mut shared = model.clone();
    let mut peer = shared.run.workloads[0].clone();
    peer.id = "direct-backup".into();
    peer.path = vec!["caller".into(), "backup".into(), "response".into()];
    peer.failover.clear();
    peer.outages.clear();
    shared.run.workloads.push(peer);
    let shared = NetworkEngine::new(shared).unwrap().run();
    assert_eq!(shared.network.completed, 4);
    assert_eq!(
        shared
            .stations
            .iter()
            .find(|station| station.station_id == "backup")
            .unwrap()
            .busy_ms,
        3
    );
    let mut offline = model.clone();
    offline.run.workloads[0].outages.push(DependencyOutage {
        node_id: "backup".into(),
        start_ms: 0,
        end_ms: 20,
    });
    let offline = NetworkEngine::new(offline).unwrap().run();
    assert_eq!(offline.workloads[0].failovers, 0);
    assert_eq!(offline.network.rejected, 1);
    let mut unwired = model;
    let caller = unwired.index_of("caller").unwrap();
    let backup = unwired.index_of("backup").unwrap();
    unwired.stations[caller]
        .successors
        .retain(|&index| index != backup);
    assert!(NetworkEngine::new(unwired).is_err());
}

#[test]
fn caller_circuit_skips_calls_then_admits_a_single_recovery_probe() {
    use azmuth_hld_simulation::{CircuitBreakerRule, CircuitPhase, DependencyOutage, Workload};
    let nodes = vec![
        node("caller", NodeKind::Service, Default::default()),
        node("dependency", NodeKind::Service, Default::default()),
    ];
    let edges = vec![edge("caller", Relationship::Calls, "dependency")];
    let mut inputs = run_inputs();
    inputs.duration_ms = 40;
    inputs.service_ms = vec![(NodeKind::Service, 1)];
    inputs.workloads = vec![Workload {
        async_handoff: None,
        consumer_ack_delay_ms: None,
        consumer_ack_timeout_ms: None,
        physical_read_quorum: None,
        broker_restarts: Vec::new(),
        consumer_visibility_ms: None,
        consumer_redelivery: None,
        backpressure: Vec::new(),
        write_ack_copies: None,
        read_quorum_copies: None,
        synchronous_callers: vec![],
        circuit_breakers: vec![CircuitBreakerRule {
            node_id: "dependency".into(),
            failure_threshold: 2,
            cooldown_ms: 10,
        }],
        failover: vec![],
        retry: None,
        deadline_ms: None,
        sharded: false,
        read_consistency: Default::default(),
        replication: vec![],
        partition_key_space: None,
        partition_hot_key_permille: None,
        partition_key: None,
        operation: Default::default(),
        queue_timeout_ms: None,
        id: "guarded".into(),
        path: vec!["caller".into(), "dependency".into()],
        arrival_interval_ms: 2,
        duration_ms: 20,
        traffic_windows: vec![],
        cache_rules: vec![],
        outages: vec![DependencyOutage {
            node_id: "dependency".into(),
            start_ms: 0,
            end_ms: 10,
        }],
        link_delays: vec![],
    }];
    let model = from_graph(graph(nodes, edges), inputs).unwrap();
    let report = NetworkEngine::new(model.clone()).unwrap().run();
    assert_eq!((report.network.completed, report.network.rejected), (4, 6));
    assert!(report.network.conservation_holds());
    assert_eq!(
        (
            report.circuits[0].blocked_calls,
            report.circuits[0].probe_calls
        ),
        (4, 1)
    );
    assert_eq!(report.circuits[0].phase, CircuitPhase::Closed);
    assert_eq!(report.workloads[0].rejection_counts.circuit_open, 4);
    assert!(
        report
            .stations
            .iter()
            .all(|station| station.rejection_counts.circuit_open == 0),
        "skipped wires do not reject a completed caller visit or create a dependency arrival"
    );
    assert_eq!(
        report
            .stations
            .iter()
            .find(|station| station.station_id == "caller")
            .unwrap()
            .rejected,
        0
    );
    assert_eq!(
        report
            .stations
            .iter()
            .find(|station| station.station_id == "dependency")
            .unwrap()
            .arrivals,
        6
    );
    assert_eq!(
        report
            .trace
            .iter()
            .filter(|event| event.kind == TraceKind::Route && event.circuit_probe == Some(true))
            .count(),
        1
    );
    let mut probe_inputs = model.run.clone();
    probe_inputs.duration_ms = 80;
    probe_inputs.service_ms = vec![(NodeKind::Service, 20)];
    probe_inputs.workloads[0].circuit_breakers[0].failure_threshold = 1;
    probe_inputs.workloads[0].circuit_breakers[0].cooldown_ms = 5;
    probe_inputs.workloads[0].arrival_interval_ms = 10;
    probe_inputs.workloads[0].duration_ms = 11;
    probe_inputs.workloads[0].deadline_ms = Some(5);
    probe_inputs.workloads[0].outages[0].end_ms = 6;
    let mut long = probe_inputs.workloads[0].clone();
    long.id = "long".into();
    long.arrival_interval_ms = 20;
    long.duration_ms = 21;
    long.deadline_ms = Some(50);
    probe_inputs.workloads.push(long);
    let probe_model = from_graph(
        graph(
            vec![
                node("caller", NodeKind::External, Default::default()),
                node("dependency", NodeKind::Service, Default::default()),
            ],
            vec![edge("caller", Relationship::Calls, "dependency")],
        ),
        probe_inputs,
    )
    .unwrap();
    let recovered = NetworkEngine::new(probe_model).unwrap().run();
    assert_eq!(
        (recovered.network.completed, recovered.network.rejected),
        (1, 3)
    );
    assert_eq!(recovered.circuits[0].probe_calls, 2);
    assert!(!recovered.circuits[0].probe_in_flight);
    assert_eq!(recovered.circuits[0].phase, CircuitPhase::Closed);
    assert_eq!(
        recovered
            .stations
            .iter()
            .find(|station| station.station_id == "dependency")
            .unwrap()
            .busy_ms,
        25
    );
    let mut pending = model.clone();
    pending.run.workloads[0].circuit_breakers[0].failure_threshold = 1;
    pending.run.workloads[0].circuit_breakers[0].cooldown_ms = 5;
    pending.run.workloads[0].retry = Some(azmuth_hld_simulation::RetryPolicy {
        max_retries: 1,
        backoff_ms: 10,
    });
    pending.run.workloads[0].duration_ms = 1;
    pending.run.workloads[0].deadline_ms = Some(8);
    let pending = NetworkEngine::new(pending).unwrap().run();
    assert_eq!(pending.circuits[0].probe_calls, 0);
    assert!(!pending.circuits[0].probe_in_flight);
    let mut partial = model;
    partial.run.max_trace_events = 1;
    assert_eq!(
        NetworkEngine::new(partial).unwrap().run().circuits,
        report.circuits
    );
}

#[test]
fn subscription_delivers_published_messages_to_workers_without_synthetic_worker_demand() {
    let document = graph(
        vec![
            node("producer", NodeKind::Service, Default::default()),
            node("jobs", NodeKind::Queue, Default::default()),
            node("worker", NodeKind::Worker, Default::default()),
        ],
        vec![
            edge("producer", Relationship::PublishesTo, "jobs"),
            edge("worker", Relationship::ConsumesFrom, "jobs"),
        ],
    );
    let mut inputs = run_inputs();
    inputs.duration_ms = 40;
    inputs.arrival_interval_ms = 10;
    inputs.service_ms = vec![
        (NodeKind::Service, 1),
        (NodeKind::Queue, 2),
        (NodeKind::Worker, 10),
    ];
    inputs.workloads = serde_json::from_value(serde_json::json!([{
        "id":"jobs","path":["producer","jobs","worker"],"arrival_interval_ms":10,"duration_ms":21
    }]))
    .unwrap();
    let model = from_graph(document.clone(), inputs.clone()).expect("queue delivery path is valid");
    assert_eq!(
        model
            .ingress
            .iter()
            .map(|&i| model.stations[i].id.as_str())
            .collect::<Vec<_>>(),
        ["producer"]
    );
    let report = NetworkEngine::new(model).unwrap().run();
    assert_eq!(report.network.ingress_arrivals, 3);
    assert_eq!(report.network.completed, 3);
    assert_eq!(report.network.rejected, 0);
    assert_eq!(report.network.in_system, 0);
    let completions = report
        .trace
        .iter()
        .filter(|event| event.kind == TraceKind::JourneyEnd)
        .map(|event| (event.station_id.as_str(), event.time_ms))
        .collect::<Vec<_>>();
    // Each job takes 1ms to publish, 2ms at the queue, then 10ms at the worker.
    assert_eq!(
        completions,
        [("worker", 13), ("worker", 23), ("worker", 33)]
    );
    assert!(
        report
            .trace
            .iter()
            .filter(|event| event.kind == TraceKind::Route && event.station_id == "jobs")
            .all(|event| event.route_to.as_deref() == Some("worker"))
    );
    assert!(
        !report
            .trace
            .iter()
            .any(|event| event.kind == TraceKind::Arrival
                && event.station_id == "worker"
                && event.parent_request.is_none())
    );
    inputs.workloads.clear();
    let derived = from_graph(document, inputs).unwrap();
    assert_eq!(
        derived
            .ingress
            .iter()
            .map(|&i| derived.stations[i].id.as_str())
            .collect::<Vec<_>>(),
        ["producer"]
    );
}

#[test]
fn infrastructure_wires_do_not_forward_application_requests_or_create_replica_demand() {
    let document = graph(
        vec![
            node("api", NodeKind::Service, Default::default()),
            node("primary", NodeKind::Database, Default::default()),
            node("replica", NodeKind::Database, Default::default()),
            node("host", NodeKind::VirtualMachine, Default::default()),
        ],
        vec![
            edge("api", Relationship::WritesTo, "primary"),
            edge("primary", Relationship::ReplicatesTo, "replica"),
            edge("primary", Relationship::ShardsTo, "host"),
        ],
    );
    let mut inputs = run_inputs();
    inputs.duration_ms = 40;
    inputs.service_ms = vec![(NodeKind::Service, 1), (NodeKind::Database, 2)];
    inputs.workloads=serde_json::from_value(serde_json::json!([{
        "id":"writes","operation":"write","path":["api","primary"],"arrival_interval_ms":10,"duration_ms":21,
        "replication":[{"primary":"primary","replica":"replica","lag_ms":5}]
    }])).unwrap();
    let model = from_graph(document.clone(), inputs.clone()).unwrap();
    assert!(
        model.stations[model.index_of("primary").unwrap()]
            .successors
            .is_empty()
    );
    let report = NetworkEngine::new(model).unwrap().run();
    assert_eq!(report.network.ingress_arrivals, 3);
    assert_eq!(report.network.completed, 3);
    assert_eq!(report.network.in_system, 0);
    assert_eq!(
        report
            .trace
            .iter()
            .filter(|event| event.kind == TraceKind::JourneyEnd)
            .map(|event| (event.station_id.as_str(), event.time_ms))
            .collect::<Vec<_>>(),
        [("primary", 3), ("primary", 13), ("primary", 23)]
    );
    for passive in ["replica", "host"] {
        assert_eq!(
            report
                .stations
                .iter()
                .find(|station| station.station_id == passive)
                .unwrap()
                .arrivals,
            0
        );
        assert!(!report.trace.iter().any(|event| event.station_id == passive));
    }
    assert_eq!(report.replication[0].primary_version, 3);
    assert_eq!(report.replication[0].replica_version, 3);
    assert_eq!(report.replication[0].applied_updates, 3);
    // Request paths cannot use background replication/placement edges as application hops.
    let mut invalid = inputs.clone();
    invalid.workloads[0].path.push("replica".into());
    assert!(from_graph(document.clone(), invalid).is_err());
    // A generic connection cannot stand in for the declared replication protocol.
    let mut invalid = document.clone();
    invalid.edges[1].relationship = Relationship::Calls;
    assert!(from_graph(invalid, inputs.clone()).is_err());
    inputs.workloads.clear();
    let default = from_graph(document, inputs).unwrap();
    assert_eq!(
        default
            .ingress
            .iter()
            .map(|&i| default.stations[i].id.as_str())
            .collect::<Vec<_>>(),
        ["api"]
    );
    let default = NetworkEngine::new(default).unwrap().run();
    assert!(default.replication.is_empty());
    assert!(
        default
            .stations
            .iter()
            .filter(|station| ["replica", "host"].contains(&station.station_id.as_str()))
            .all(|station| station.arrivals == 0)
    );
}

#[test]
fn combined_failure_controls_preserve_journeys_workers_and_attempt_accounting() {
    use std::collections::BTreeSet;
    let document = graph(
        vec![
            node("source", NodeKind::External, Default::default()),
            node("primary", NodeKind::Service, Default::default()),
            node("backup", NodeKind::Service, Default::default()),
            node("db", NodeKind::Database, Default::default()),
        ],
        vec![
            edge("source", Relationship::Calls, "primary"),
            edge("source", Relationship::Calls, "backup"),
            edge("primary", Relationship::ReadsFrom, "db"),
            edge("backup", Relationship::ReadsFrom, "db"),
        ],
    );
    for capacity in [None, Some(1), Some(3)] {
        for deadline in [None, Some(4), Some(20)] {
            for retries in [false, true] {
                for circuits in [false, true] {
                    for failover in [false, true] {
                        for outages in [false, true] {
                            let label = format!(
                                "capacity={capacity:?},deadline={deadline:?},retries={retries},circuits={circuits},failover={failover},outages={outages}"
                            );
                            let mut inputs = run_inputs();
                            inputs.duration_ms = 100;
                            inputs.queue_capacity = capacity;
                            inputs.jitter_ms = 2;
                            inputs.service_ms = vec![
                                (NodeKind::Service, 3),
                                (NodeKind::Database, 7),
                                (NodeKind::External, 0),
                            ];
                            let mut workloads = Vec::new();
                            for (id, interval, duration) in [("reads", 3, 35), ("peer", 4, 41)] {
                                workloads.push(serde_json::json!({
                    "id":id,"path":["source","primary","db"],"arrival_interval_ms":interval,"duration_ms":duration,
                    "deadline_ms":deadline,"queue_timeout_ms":5,
                    "retry":if retries { serde_json::json!({"max_retries":2,"backoff_ms":2}) } else { serde_json::Value::Null },
                    "failover":if failover { serde_json::json!([{"primary":"primary","backup":"backup"}]) } else { serde_json::json!([]) },
                    "circuit_breakers":if circuits { serde_json::json!([{"node_id":"primary","failure_threshold":2,"cooldown_ms":8}]) } else { serde_json::json!([]) },
                    "outages":if outages { serde_json::json!([{"node_id":"primary","start_ms":10,"end_ms":25}]) } else { serde_json::json!([]) },
                    "link_delays":[{"from":"primary","to":"db","latency_ms":3,"bandwidth_bytes_per_sec":120,"payload_bytes":1}]
                }));
                            }
                            inputs.workloads =
                                serde_json::from_value(serde_json::Value::Array(workloads))
                                    .unwrap();
                            let model = from_graph(document.clone(), inputs)
                                .unwrap_or_else(|error| panic!("{label}: {error}"));
                            let report = NetworkEngine::new(model.clone()).unwrap().run();
                            assert!(!report.truncation.truncated, "{label}");
                            let mut roots = BTreeMap::new();
                            let mut active_roots = BTreeSet::new();
                            let mut active_visits = vec![BTreeSet::new(); report.stations.len()];
                            let mut queued = vec![BTreeSet::new(); report.stations.len()];
                            let mut serving = vec![BTreeSet::new(); report.stations.len()];
                            for event in &report.trace {
                                let root = if let Some(parent) = event.parent_request {
                                    *roots.get(&parent).unwrap_or_else(|| {
                                        panic!("{label}: missing parent {parent}")
                                    })
                                } else {
                                    event.request
                                };
                                roots.insert(event.request, root);
                                let station = event.station;
                                match event.kind {
                                    TraceKind::Arrival => {
                                        assert!(
                                            active_visits[station].insert(event.request),
                                            "{label}: duplicate station arrival"
                                        );
                                        if event.parent_request.is_none() {
                                            assert!(
                                                active_roots.insert(root),
                                                "{label}: duplicate ingress"
                                            );
                                        }
                                    }
                                    TraceKind::Enqueue => {
                                        assert!(
                                            queued[station].insert(event.request),
                                            "{label}: duplicate enqueue"
                                        );
                                    }
                                    TraceKind::ServiceStart => {
                                        assert!(
                                            active_visits[station].contains(&event.request),
                                            "{label}: worker serves an absent visit"
                                        );
                                        queued[station].remove(&event.request);
                                        assert!(
                                            serving[station].insert(event.request),
                                            "{label}: visit already owns a worker"
                                        );
                                    }
                                    TraceKind::ServiceEnd => {
                                        assert!(
                                            active_visits[station].remove(&event.request),
                                            "{label}: completion without active visit"
                                        );
                                        if !report.stations[station].pass_through {
                                            assert!(
                                                serving[station].remove(&event.request),
                                                "{label}: completion without worker ownership"
                                            );
                                        }
                                    }
                                    TraceKind::Retry | TraceKind::Rejection => {
                                        if event.counts_as_station_rejection != Some(false) {
                                            assert!(
                                                active_visits[station].remove(&event.request),
                                                "{label}: failure without an active visit"
                                            );
                                            queued[station].remove(&event.request);
                                            serving[station].remove(&event.request);
                                        }
                                        if event.kind == TraceKind::Rejection {
                                            assert!(
                                                active_roots.remove(&root),
                                                "{label}: duplicate terminal failure"
                                            );
                                        }
                                    }
                                    TraceKind::JourneyEnd => {
                                        assert!(
                                            active_roots.remove(&root),
                                            "{label}: duplicate journey completion"
                                        );
                                    }
                                    TraceKind::Route
                                    | TraceKind::AsyncHandoff
                                    | TraceKind::AdmissionWait
                                    | TraceKind::ConsumerAckWait
                                    | TraceKind::ConsumerAck
                                    | TraceKind::ConsumerRedelivery
                                    | TraceKind::ConsumerRedeliveryReady => {}
                                    TraceKind::ReadQuorumStart
                                    | TraceKind::ReadQuerySend
                                    | TraceKind::ReadQueryReceived
                                    | TraceKind::ReadQueryRejected
                                    | TraceKind::ReadReplySend
                                    | TraceKind::ReadReplyReceived
                                    | TraceKind::ReadQuorumComplete => {
                                        panic!("undeclared physical read quorum")
                                    }
                                    TraceKind::CallTimeout
                                    | TraceKind::CallRetry
                                    | TraceKind::AbandonedEnd => {
                                        panic!("{label}: undeclared edge timeout")
                                    }
                                    TraceKind::ConsumerLeaseStart
                                    | TraceKind::ConsumerLeaseExpired
                                    | TraceKind::ConsumerDeliveryRejected
                                    | TraceKind::ConsumerAckIgnored => {
                                        panic!("undeclared consumer visibility lease")
                                    }
                                    TraceKind::WriteAckWait
                                    | TraceKind::WriteAck
                                    | TraceKind::CallerWait
                                    | TraceKind::CallerRelease => {
                                        panic!("undeclared synchronous caller")
                                    }
                                }
                                assert_eq!(
                                    event.queue_depth,
                                    queued[station].len() as u64,
                                    "{label}: queue snapshot at {}",
                                    event.sequence
                                );
                                assert_eq!(
                                    event.busy_servers,
                                    serving[station].len() as u32,
                                    "{label}: worker snapshot at {}",
                                    event.sequence
                                );
                                assert!(
                                    serving[station].len()
                                        <= report.stations[station].servers as usize,
                                    "{label}: overbooked workers"
                                );
                            }
                            assert_eq!(
                                active_roots.len() as u64,
                                report.network.in_system,
                                "{label}: independent logical inventory"
                            );
                            for (i, station) in report.stations.iter().enumerate() {
                                assert_eq!(
                                    active_visits[i].len() as u64,
                                    station.in_system,
                                    "{label}: independent component inventory"
                                );
                                let causes = &station.rejection_counts;
                                assert_eq!(
                                    causes.queue_full
                                        + causes.queue_timeout
                                        + causes.unavailable
                                        + causes.deadline
                                        + causes.circuit_open,
                                    station.rejected,
                                    "{label}: failed attempts"
                                );
                                assert!(
                                    station.busy_ms <= station.capacity_ms,
                                    "{label}: occupied time exceeds capacity"
                                );
                            }
                            let mut capped = model;
                            capped.run.max_trace_events = 1;
                            let capped = NetworkEngine::new(capped).unwrap().run();
                            assert_eq!(
                                capped.network, report.network,
                                "{label}: trace retention affects journey totals"
                            );
                            assert_eq!(
                                capped.stations, report.stations,
                                "{label}: trace retention affects component evidence"
                            );
                        }
                    }
                }
            }
        }
    }
}

#[test]
fn cache_outage_recovery_preserves_hit_routing_and_shared_retry_budget() {
    use azmuth_hld_simulation::CacheOutcome;
    let document = graph(
        vec![
            node("source", NodeKind::Service, Default::default()),
            node("cache", NodeKind::Cache, Default::default()),
            node("origin", NodeKind::Service, Default::default()),
            node("response", NodeKind::Service, Default::default()),
        ],
        vec![
            edge("source", Relationship::ReadsFrom, "cache"),
            edge("cache", Relationship::Calls, "origin"),
            edge("origin", Relationship::Calls, "response"),
            edge("cache", Relationship::Calls, "response"),
        ],
    );
    for hit in [0, 1000] {
        let mut inputs = run_inputs();
        inputs.duration_ms = 40;
        inputs.service_ms = vec![(NodeKind::Cache, 1), (NodeKind::Service, 1)];
        inputs.workloads = serde_json::from_value(serde_json::json!([{
            "id":"read", "path":["source","cache","origin","response"],
            "arrival_interval_ms":100,"duration_ms":1,
            "retry":{"max_retries":2,"backoff_ms":3},
            "outages":[
                {"node_id":"cache","start_ms":0,"end_ms":5},
                {"node_id":"origin","start_ms":0,"end_ms":30}
            ],
            "cache_rules":[{"node_id":"cache","hit_permille":hit,"hit_return_to":"response"}]
        }]))
        .unwrap();
        let model = from_graph(document.clone(), inputs).unwrap();
        let report = NetworkEngine::new(model.clone()).unwrap().run();
        let station = |id: &str| {
            report
                .stations
                .iter()
                .find(|station| station.station_id == id)
                .unwrap()
        };
        assert_eq!(report.network.ingress_arrivals, 1);
        assert_eq!(report.network.in_system, 0);
        assert!(report.network.conservation_holds());
        // Two failed cache admissions at 1 and 4 ms; recovery at 5 permits the retry at 7.
        assert_eq!(station("cache").rejection_counts.unavailable, 2);
        assert_eq!(report.workloads[0].retries_scheduled, 2);
        assert_eq!(station("cache").completed, 1);
        let outcomes: Vec<_> = report
            .trace
            .iter()
            .filter(|event| event.station_id == "cache" && event.kind == TraceKind::ServiceEnd)
            .map(|event| event.cache_outcome)
            .collect();
        assert_eq!(
            outcomes,
            vec![Some(if hit == 1000 {
                CacheOutcome::Hit
            } else {
                CacheOutcome::Miss
            })]
        );
        if hit == 1000 {
            assert_eq!((report.network.completed, report.network.rejected), (1, 0));
            assert_eq!(station("origin").arrivals, 0);
            assert_eq!(station("response").completed, 1);
        } else {
            // The miss reaches the unavailable origin, but cannot get a fresh retry budget.
            assert_eq!((report.network.completed, report.network.rejected), (0, 1));
            assert_eq!(station("origin").rejection_counts.unavailable, 1);
            assert_eq!(station("response").arrivals, 0);
        }
        let mut partial = model;
        partial.run.max_trace_events = 1;
        let partial = NetworkEngine::new(partial).unwrap().run();
        assert_eq!(partial.network, report.network);
        assert_eq!(partial.stations, report.stations);
        assert_eq!(partial.workloads, report.workloads);
    }
}

#[test]
fn synchronous_callers_hold_workers_until_dependency_completion_or_terminal_failure() {
    let document = graph(
        vec![
            node("api", NodeKind::Service, Default::default()),
            node("db", NodeKind::Database, Default::default()),
        ],
        vec![edge("api", Relationship::ReadsFrom, "db")],
    );
    for (deadline, outage) in [(None, false), (Some(4), false), (None, true)] {
        let mut inputs = run_inputs();
        inputs.duration_ms = 30;
        inputs.service_ms = vec![(NodeKind::Service, 1), (NodeKind::Database, 10)];
        inputs.workloads=serde_json::from_value(serde_json::json!([{
            "id":"sync","path":["api","db"],"arrival_interval_ms":2,"duration_ms":4,
            "synchronous_callers":["api"],"deadline_ms":deadline,
            "outages":if outage { serde_json::json!([{"node_id":"db","start_ms":0,"end_ms":20}]) } else { serde_json::json!([]) }
        }])).unwrap();
        let model = from_graph(document.clone(), inputs).unwrap();
        let report = NetworkEngine::new(model.clone()).unwrap().run();
        assert!(report.network.conservation_holds());
        assert_eq!(report.network.in_system, 0);
        let api = report
            .stations
            .iter()
            .find(|station| station.station_id == "api")
            .unwrap();
        let waits: Vec<_> = report
            .trace
            .iter()
            .filter(|event| event.kind == TraceKind::CallerWait)
            .collect();
        let releases: Vec<_> = report
            .trace
            .iter()
            .filter(|event| event.kind == TraceKind::CallerRelease)
            .collect();
        assert_eq!(waits.len(), 2);
        assert_eq!(releases.len(), 2);
        assert!(waits.iter().all(|event| event.busy_servers == 1));
        assert!(releases.iter().all(|event| event.busy_servers == 0));
        if deadline.is_none() && !outage {
            assert_eq!(report.network.completed, 2);
            assert_eq!(api.busy_ms, 22);
            assert_eq!(
                waits.iter().map(|event| event.time_ms).collect::<Vec<_>>(),
                vec![1, 12]
            );
            assert_eq!(
                releases
                    .iter()
                    .map(|event| event.time_ms)
                    .collect::<Vec<_>>(),
                vec![11, 22]
            );
        } else if outage {
            assert_eq!(report.network.rejected, 2);
            assert_eq!(api.busy_ms, 2);
        } else {
            assert_eq!(report.network.rejected, 2);
            assert_eq!(api.busy_ms, 6);
        }
        let mut partial = model;
        partial.run.max_trace_events = 1;
        let partial = NetworkEngine::new(partial).unwrap().run();
        assert_eq!(partial.network, report.network);
        assert_eq!(partial.stations, report.stations);
    }
}

#[test]
fn nested_callers_stay_reserved_through_dependency_retry_backoff() {
    let document = graph(
        vec![
            node("api", NodeKind::Service, Default::default()),
            node("worker", NodeKind::Service, Default::default()),
            node("db", NodeKind::Database, Default::default()),
        ],
        vec![
            edge("api", Relationship::Calls, "worker"),
            edge("worker", Relationship::ReadsFrom, "db"),
        ],
    );
    let mut inputs = run_inputs();
    inputs.duration_ms = 30;
    inputs.service_ms = vec![
        (NodeKind::Service, 1),
        (NodeKind::Worker, 1),
        (NodeKind::Database, 5),
    ];
    inputs.workloads = serde_json::from_value(serde_json::json!([{
        "id":"nested","path":["api","worker","db"],"arrival_interval_ms":100,"duration_ms":1,
        "synchronous_callers":["api","worker"],"retry":{"max_retries":1,"backoff_ms":5},
        "outages":[{"node_id":"db","start_ms":0,"end_ms":4}]
    }]))
    .unwrap();
    let model = from_graph(document.clone(), inputs).unwrap();
    let report = NetworkEngine::new(model.clone()).unwrap().run();
    assert_eq!(report.network.completed, 1);
    assert_eq!(report.network.rejected, 0);
    assert_eq!(report.workloads[0].retries_scheduled, 1);
    let api = report
        .stations
        .iter()
        .find(|station| station.station_id == "api")
        .unwrap();
    let worker = report
        .stations
        .iter()
        .find(|station| station.station_id == "worker")
        .unwrap();
    assert_eq!((api.busy_ms, worker.busy_ms), (12, 11));
    let released: Vec<_> = report
        .trace
        .iter()
        .filter(|event| event.kind == TraceKind::CallerRelease)
        .collect();
    assert_eq!(released.len(), 2);
    assert!(
        released
            .iter()
            .all(|event| event.time_ms == 12 && event.busy_servers == 0)
    );
    assert!(report.network.conservation_holds());
    for invalid in [vec!["db"], vec!["api", "api"], vec!["missing"]] {
        let mut invalid_model = model.clone();
        invalid_model.run.workloads[0].synchronous_callers =
            invalid.iter().map(|id| id.to_string()).collect();
        assert!(NetworkEngine::new(invalid_model).is_err());
    }
}

#[test]
fn failover_replacement_inherits_the_declared_caller_reservation() {
    let document = graph(
        vec![
            node("source", NodeKind::Service, Default::default()),
            node("primary", NodeKind::Service, Default::default()),
            node("backup", NodeKind::Service, Default::default()),
            node("db", NodeKind::Database, Default::default()),
        ],
        vec![
            edge("source", Relationship::Calls, "primary"),
            edge("source", Relationship::Calls, "backup"),
            edge("primary", Relationship::ReadsFrom, "db"),
            edge("backup", Relationship::ReadsFrom, "db"),
        ],
    );
    let mut inputs = run_inputs();
    inputs.duration_ms = 30;
    inputs.service_ms = vec![(NodeKind::Service, 1), (NodeKind::Database, 10)];
    inputs.workloads = serde_json::from_value(serde_json::json!([{
        "id":"fallback","path":["source","primary","db"],"arrival_interval_ms":100,"duration_ms":1,
        "synchronous_callers":["primary"],"failover":[{"primary":"primary","backup":"backup"}],
        "outages":[{"node_id":"primary","start_ms":0,"end_ms":20}]
    }]))
    .unwrap();
    let report = NetworkEngine::new(from_graph(document, inputs).unwrap())
        .unwrap()
        .run();
    assert_eq!(report.network.completed, 1);
    let backup = report
        .stations
        .iter()
        .find(|station| station.station_id == "backup")
        .unwrap();
    assert_eq!(backup.busy_ms, 11);
    assert!(report.trace.iter().any(|event| event.station_id == "backup"
        && event.kind == TraceKind::CallerWait
        && event.time_ms == 2));
    assert!(report.trace.iter().any(|event| event.station_id == "backup"
        && event.kind == TraceKind::CallerRelease
        && event.time_ms == 12));
}

#[test]
fn returning_response_resumes_its_retained_caller_without_queueing_behind_itself() {
    let document = graph(
        vec![
            node("api", NodeKind::Service, Default::default()),
            node("db", NodeKind::Cache, Default::default()),
        ],
        vec![
            edge("api", Relationship::ReadsFrom, "db"),
            edge("db", Relationship::Calls, "api"),
        ],
    );
    for (deadline, outage) in [
        (None, false),
        (Some(7), false),
        (Some(9), false),
        (Some(10), false),
        (None, true),
    ] {
        let mut inputs = run_inputs();
        inputs.duration_ms = 30;
        inputs.service_ms = vec![(NodeKind::Service, 1), (NodeKind::Cache, 5)];
        inputs.workloads=serde_json::from_value(serde_json::json!([{
            "id":"response","path":["api","db","api"],"arrival_interval_ms":100,"duration_ms":1,
            "synchronous_callers":["api"],"deadline_ms":deadline,
            "link_delays":[{"from":"db","to":"api","latency_ms":3}],
            "outages":if outage { serde_json::json!([{"node_id":"api","start_ms":2,"end_ms":15}]) } else { serde_json::json!([]) }
        }])).unwrap();
        let model = from_graph(document.clone(), inputs).unwrap();
        let report = NetworkEngine::new(model.clone()).unwrap().run();
        assert!(report.network.conservation_holds());
        let api = report
            .stations
            .iter()
            .find(|station| station.station_id == "api")
            .unwrap();
        if deadline.is_none() {
            assert_eq!((report.network.completed, report.network.rejected), (1, 0));
            assert_eq!(api.busy_ms, 10);
            assert_eq!(api.arrivals, 2);
            assert_eq!(api.completed, 2);
            assert!(
                report
                    .trace
                    .iter()
                    .any(|event| event.kind == TraceKind::CallerRelease && event.time_ms == 9)
            );
            assert!(
                report
                    .trace
                    .iter()
                    .any(|event| event.kind == TraceKind::ServiceStart
                        && event.station_id == "api"
                        && event.time_ms == 9)
            );
            assert!(
                !report
                    .trace
                    .iter()
                    .any(|event| event.kind == TraceKind::Enqueue)
            );
        } else if let Some(deadline) = deadline {
            assert_eq!((report.network.completed, report.network.rejected), (0, 1));
            assert_eq!(api.busy_ms, deadline);
            assert_eq!(api.arrivals, if deadline > 9 { 2 } else { 1 });
            assert!(
                report
                    .trace
                    .iter()
                    .any(|event| event.kind == TraceKind::CallerRelease
                        && event.time_ms == deadline.min(9))
            );
        }
        if deadline.is_none() && !outage {
            let mut peers = model.clone();
            peers.run.workloads[0].arrival_interval_ms = 2;
            peers.run.workloads[0].duration_ms = 4;
            let peers = NetworkEngine::new(peers).unwrap().run();
            assert_eq!(peers.network.completed, 2);
            let starts: Vec<_> = peers
                .trace
                .iter()
                .filter(|event| event.station_id == "api" && event.kind == TraceKind::ServiceStart)
                .map(|event| event.time_ms)
                .collect();
            assert_eq!(starts, vec![0, 9, 10, 19]);
            assert_eq!(
                peers
                    .stations
                    .iter()
                    .find(|station| station.station_id == "api")
                    .unwrap()
                    .busy_ms,
                20
            );
        }
        let mut partial = model;
        partial.run.max_trace_events = 1;
        let partial = NetworkEngine::new(partial).unwrap().run();
        assert_eq!(partial.network, report.network);
        assert_eq!(partial.stations, report.stations);
    }
}

#[test]
fn replica_freshness_barriers_and_staleness_are_scoped_to_the_actual_key() {
    let document = graph(
        vec![
            node("api", NodeKind::Service, Default::default()),
            node("primary", NodeKind::Database, Default::default()),
            node("replica", NodeKind::Database, Default::default()),
        ],
        vec![
            edge("api", Relationship::WritesTo, "primary"),
            edge("api", Relationship::ReadsFrom, "replica"),
            edge("primary", Relationship::ReplicatesTo, "replica"),
        ],
    );
    let mut inputs = run_inputs();
    inputs.duration_ms = 25;
    inputs.service_ms = vec![(NodeKind::Service, 0), (NodeKind::Database, 1)];
    inputs.workloads=serde_json::from_value(serde_json::json!([
        {"id":"write-A","path":["api","primary"],"partition_key":"A","operation":"write","arrival_interval_ms":100,"duration_ms":1,"replication":[{"primary":"primary","replica":"replica","lag_ms":10}]},
        {"id":"read-A","path":["api","replica"],"partition_key":"A","read_consistency":"primary_at_arrival","arrival_interval_ms":5,"duration_ms":20},
        {"id":"read-B","path":["api","replica"],"partition_key":"B","read_consistency":"primary_at_arrival","arrival_interval_ms":5,"duration_ms":20}
    ])).unwrap();
    let model = from_graph(document.clone(), inputs).unwrap();
    let report = NetworkEngine::new(model.clone()).unwrap().run();
    assert!(report.network.conservation_holds());
    let metric = &report.replication[0];
    assert_eq!(metric.keys_total, Some(2));
    let a = metric
        .keys
        .iter()
        .find(|item| item.key.as_deref() == Some("A"))
        .unwrap();
    let b = metric
        .keys
        .iter()
        .find(|item| item.key.as_deref() == Some("B"))
        .unwrap();
    assert_eq!(
        (a.primary_version, a.replica_version, a.reads, a.stale_reads),
        (1, 1, 4, 1)
    );
    assert_eq!(
        (b.primary_version, b.replica_version, b.reads, b.stale_reads),
        (0, 0, 4, 0)
    );
    assert_eq!(metric.stale_reads, 1);
    let b_arrivals: Vec<_> = report
        .trace
        .iter()
        .filter(|event| {
            event.station_id == "replica"
                && event.kind == TraceKind::Arrival
                && event.workload_id.as_deref() == Some("read-B")
        })
        .collect();
    assert_eq!(b_arrivals.len(), 4);
    assert!(
        b_arrivals
            .iter()
            .all(|event| event.storage_key.as_deref() == Some("B")
                && event.required_replica_version == Some(0))
    );
    assert!(
        report
            .trace
            .iter()
            .any(|event| event.storage_key.as_deref() == Some("A")
                && event.kind == TraceKind::Enqueue
                && event.required_replica_version == Some(1))
    );
    // Physical shard layouts may differ; logical key visibility must not be lane-indexed.
    let mut sharded = document.clone();
    for node in &mut sharded.nodes {
        if node.id.to_string() == "primary" {
            node.configuration.shards = Some(2);
        }
        if node.id.to_string() == "replica" {
            node.configuration.shards = Some(3);
        }
    }
    let sharded = NetworkEngine::new(from_graph(sharded, model.run.clone()).unwrap())
        .unwrap()
        .run();
    assert_eq!(sharded.shards.len(), 5);
    assert_eq!(sharded.replication[0].reads, 8);
    assert_eq!(
        sharded.replication[0]
            .keys
            .iter()
            .find(|item| item.key.as_deref() == Some("B"))
            .unwrap()
            .stale_reads,
        0
    );
    assert!(sharded.network.conservation_holds());
    let mut early = model.clone();
    early.run.duration_ms = 6;
    early.run.workloads[1].duration_ms = 6;
    early.run.workloads[2].duration_ms = 6;
    let early = NetworkEngine::new(early).unwrap().run();
    assert!(
        early
            .shards
            .iter()
            .map(|lane| lane.keyed_waiting)
            .sum::<u64>()
            > 0
    );
    assert_eq!(
        early
            .shards
            .iter()
            .map(|lane| lane.capacity_waiting)
            .sum::<u64>(),
        0
    );
    let mut offline = model.clone();
    offline.run.duration_ms = 40;
    offline.run.workloads[1].duration_ms = 25;
    offline.run.workloads[2].duration_ms = 25;
    offline.run.workloads[1].outages = vec![azmuth_hld_simulation::DependencyOutage {
        node_id: "replica".into(),
        start_ms: 0,
        end_ms: 20,
    }];
    let offline = NetworkEngine::new(offline).unwrap().run();
    assert_eq!(offline.replication[0].applied_updates, 1);
    assert_eq!(offline.replication[0].reads, 2);
    assert_eq!(offline.replication[0].stale_reads, 0);
    assert!(offline.replication[0].keys.iter().all(|key| key.reads == 1));
    assert!(offline.network.conservation_holds());
    let mut paused = model.clone();
    paused.run.duration_ms = 6;
    paused.run.workloads[1].duration_ms = 6;
    paused.run.workloads[2].duration_ms = 6;
    paused.run.workloads[1].outages = vec![azmuth_hld_simulation::DependencyOutage {
        node_id: "replica".into(),
        start_ms: 4,
        end_ms: 6,
    }];
    let paused = NetworkEngine::new(paused).unwrap().run();
    assert_eq!(
        paused
            .shards
            .iter()
            .map(|lane| lane.capacity_waiting)
            .sum::<u64>(),
        0
    );
    let mut partial = model.clone();
    partial.run.max_trace_events = 1;
    let partial = NetworkEngine::new(partial).unwrap().run();
    assert_eq!(partial.replication, report.replication);
    assert_eq!(partial.network, report.network);
    // Report evidence is bounded without dropping aggregate visibility/read accounting.
    let mut many = model;
    let write = many.run.workloads[0].clone();
    many.run.workloads = (0..25)
        .map(|index| {
            let mut workload = write.clone();
            workload.id = format!("write-{index}");
            workload.partition_key = Some(format!("key-{index:02}"));
            workload
        })
        .collect();
    many.run.duration_ms = 100;
    let many = NetworkEngine::new(many).unwrap().run();
    assert_eq!(many.replication[0].keys_total, Some(25));
    assert_eq!(many.replication[0].keys.len(), 20);
    assert_eq!(many.replication[0].primary_version, 25);
    assert_eq!(many.replication[0].applied_updates, 25);
}

#[test]
fn write_copy_acknowledgements_wait_for_actual_visibility_and_expire_without_rollback() {
    let document = graph(
        vec![
            node("api", NodeKind::Service, Default::default()),
            node("primary", NodeKind::Database, Default::default()),
            node("fast", NodeKind::Database, Default::default()),
            node("slow", NodeKind::Database, Default::default()),
        ],
        vec![
            edge("api", Relationship::WritesTo, "primary"),
            edge("primary", Relationship::ReplicatesTo, "fast"),
            edge("primary", Relationship::ReplicatesTo, "slow"),
        ],
    );
    for required in [1, 2, 3] {
        for deadline in [None, Some(6), Some(8), Some(11)] {
            for outage in [false, true] {
                let mut inputs = run_inputs();
                inputs.duration_ms = 30;
                inputs.service_ms = vec![(NodeKind::Service, 0), (NodeKind::Database, 1)];
                inputs.workloads=serde_json::from_value(serde_json::json!([{
                    "id":"write","path":["api","primary"],"operation":"write","partition_key":"A","arrival_interval_ms":100,"duration_ms":1,
                    "synchronous_callers":["api"],"write_ack_copies":required,"deadline_ms":deadline,
                    "replication":[{"primary":"primary","replica":"fast","lag_ms":5},{"primary":"primary","replica":"slow","lag_ms":10}],
                    "outages":if outage { serde_json::json!([{"node_id":"fast","start_ms":0,"end_ms":15}]) } else { serde_json::json!([]) }
                }])).unwrap();
                let model = from_graph(document.clone(), inputs).unwrap();
                let report = NetworkEngine::new(model.clone()).unwrap().run();
                let due = match required {
                    1 => 1,
                    2 => {
                        if outage {
                            11
                        } else {
                            6
                        }
                    }
                    _ => {
                        if outage {
                            15
                        } else {
                            11
                        }
                    }
                };
                let expired = deadline.is_some_and(|deadline| deadline <= due);
                assert!(report.network.conservation_holds());
                assert_eq!(report.network.in_system, 0);
                assert_eq!(report.workloads[0].write_acks_pending, 0);
                assert_eq!(
                    report.workloads[0].write_acks_satisfied,
                    if expired { 0 } else { 1 }
                );
                assert_eq!(
                    report.workloads[0].write_acks_expired,
                    if expired { 1 } else { 0 }
                );
                assert_eq!(report.network.completed, if expired { 0 } else { 1 });
                assert_eq!(report.network.rejected, if expired { 1 } else { 0 });
                let acknowledgements: Vec<_> = report
                    .trace
                    .iter()
                    .filter(|event| event.kind == TraceKind::WriteAck)
                    .collect();
                assert_eq!(acknowledgements.len(), if expired { 0 } else { 1 });
                if !expired {
                    assert_eq!(acknowledgements[0].time_ms, due);
                    assert_eq!(acknowledgements[0].visible_write_copies, Some(required));
                    assert!(
                        matches!(report.network.end_to_end_latency, LatencyStats::Available { p95_ms, .. } if p95_ms == due)
                    );
                }
                assert_eq!(
                    report
                        .stations
                        .iter()
                        .find(|station| station.station_id == "primary")
                        .unwrap()
                        .busy_ms,
                    1
                );
                assert_eq!(
                    report
                        .stations
                        .iter()
                        .find(|station| station.station_id == "api")
                        .unwrap()
                        .busy_ms,
                    if expired { deadline.unwrap() } else { due }
                );
                assert!(
                    report
                        .replication
                        .iter()
                        .all(|metric| metric.primary_version == 1 && metric.replica_version == 1)
                );
                let mut partial = model;
                partial.run.max_trace_events = 1;
                let partial = NetworkEngine::new(partial).unwrap().run();
                assert_eq!(partial.workloads, report.workloads);
                assert_eq!(partial.replication, report.replication);
            }
        }
    }
}

#[test]
fn independent_ack_thresholds_for_one_key_do_not_block_each_other() {
    let document = graph(
        vec![
            node("api", NodeKind::Service, Default::default()),
            node("primary", NodeKind::Database, Default::default()),
            node("fast", NodeKind::Database, Default::default()),
            node("slow", NodeKind::Database, Default::default()),
        ],
        vec![
            edge("api", Relationship::WritesTo, "primary"),
            edge("primary", Relationship::ReplicatesTo, "fast"),
            edge("primary", Relationship::ReplicatesTo, "slow"),
        ],
    );
    let mut inputs = run_inputs();
    inputs.duration_ms = 30;
    inputs.service_ms = vec![(NodeKind::Service, 0), (NodeKind::Database, 1)];
    inputs.workloads=serde_json::from_value(serde_json::json!([
        {"id":"all","path":["api","primary"],"operation":"write","partition_key":"A","arrival_interval_ms":100,"duration_ms":1,"write_ack_copies":3,"replication":[{"primary":"primary","replica":"fast","lag_ms":5},{"primary":"primary","replica":"slow","lag_ms":10}]},
        {"id":"two","path":["api","primary"],"operation":"write","partition_key":"A","arrival_interval_ms":100,"duration_ms":1,"write_ack_copies":2}
    ])).unwrap();
    let model = from_graph(document, inputs).unwrap();
    let report = NetworkEngine::new(model.clone()).unwrap().run();
    let times: Vec<_> = report
        .trace
        .iter()
        .filter(|event| event.kind == TraceKind::WriteAck)
        .map(|event| (event.workload_id.as_deref().unwrap(), event.time_ms))
        .collect();
    assert_eq!(times, vec![("two", 7), ("all", 11)]);
    assert_eq!(report.network.completed, 2);
    assert!(
        report
            .workloads
            .iter()
            .all(|workload| workload.write_acks_pending == 0 && workload.write_acks_satisfied == 1)
    );
    for invalid in [0, 4] {
        let mut invalid_model = model.clone();
        invalid_model.run.workloads[0].write_ack_copies = Some(invalid);
        assert!(NetworkEngine::new(invalid_model).is_err());
    }
    let mut invalid = model;
    invalid.run.workloads[0].operation = azmuth_hld_simulation::RequestOperation::Read;
    assert!(NetworkEngine::new(invalid).is_err());
}

#[test]
fn acknowledgement_deadlines_preserve_commit_boundaries_and_reused_workers() {
    use std::collections::BTreeSet;
    let document = graph(
        vec![
            node("api", NodeKind::Service, Default::default()),
            node("primary", NodeKind::Database, Default::default()),
            node("fast", NodeKind::Database, Default::default()),
            node("slow", NodeKind::Database, Default::default()),
        ],
        vec![
            edge("api", Relationship::WritesTo, "primary"),
            edge("primary", Relationship::ReplicatesTo, "fast"),
            edge("primary", Relationship::ReplicatesTo, "slow"),
        ],
    );
    for interval in [1, 2, 5] {
        for reserve in [false, true] {
            for deadline in [None, Some(1), Some(3), Some(8)] {
                for capacity in [None, Some(1)] {
                    for copies in [2, 3] {
                        for outage in [false, true] {
                            let label = format!(
                                "interval={interval},reserve={reserve},deadline={deadline:?},capacity={capacity:?},copies={copies},outage={outage}"
                            );
                            let mut inputs = run_inputs();
                            inputs.duration_ms = 50;
                            inputs.queue_capacity = capacity;
                            inputs.service_ms =
                                vec![(NodeKind::Service, 0), (NodeKind::Database, 2)];
                            inputs.workloads=serde_json::from_value(serde_json::json!([{
                                "id":"writes","path":["api","primary"],"operation":"write","partition_key":"A","arrival_interval_ms":interval,"duration_ms":20,
                                "write_ack_copies":copies,"deadline_ms":deadline,"synchronous_callers":if reserve {vec!["api"]}else{vec![]},
                                "replication":[{"primary":"primary","replica":"fast","lag_ms":5},{"primary":"primary","replica":"slow","lag_ms":10}],
                                "outages":if outage {serde_json::json!([{"node_id":"fast","start_ms":4,"end_ms":25}])}else{serde_json::json!([])}
                            }])).unwrap();
                            let model = from_graph(document.clone(), inputs).unwrap();
                            let report = NetworkEngine::new(model.clone()).unwrap().run();
                            assert!(!report.truncation.truncated, "{label}");
                            let mut roots = BTreeMap::new();
                            let mut live = BTreeSet::new();
                            let mut owners: Vec<BTreeSet<u64>> =
                                vec![BTreeSet::new(); report.stations.len()];
                            let mut commits = 0;
                            let mut expired = 0;
                            for event in &report.trace {
                                let root = event
                                    .parent_request
                                    .map_or(event.request, |parent| *roots.get(&parent).unwrap());
                                roots.insert(event.request, root);
                                match event.kind {
                                    TraceKind::Arrival if event.parent_request.is_none() => {
                                        assert!(live.insert(root), "{label}");
                                    }
                                    TraceKind::ServiceStart => {
                                        assert!(
                                            owners[event.station].insert(event.request),
                                            "{label}"
                                        );
                                    }
                                    TraceKind::ServiceEnd => {
                                        if event.station_id == "primary" {
                                            commits += 1;
                                        }
                                        if !(reserve && event.station_id == "api") {
                                            assert!(
                                                owners[event.station].remove(&event.request),
                                                "{label}"
                                            );
                                        }
                                    }
                                    TraceKind::CallerWait => assert!(
                                        owners[event.station].contains(&event.request),
                                        "{label}"
                                    ),
                                    TraceKind::CallerRelease => assert!(
                                        owners[event.station].remove(&event.request),
                                        "{label}"
                                    ),
                                    TraceKind::Rejection => {
                                        assert!(live.remove(&root), "{label}");
                                        owners[event.station].remove(&event.request);
                                        if event.required_write_copies.is_some() {
                                            expired += 1;
                                            assert_eq!(
                                                event.counts_as_station_rejection,
                                                Some(false),
                                                "a committed write must not become a failed processing visit: {label}"
                                            );
                                        }
                                    }
                                    TraceKind::JourneyEnd => assert!(live.remove(&root), "{label}"),
                                    _ => {}
                                }
                                assert_eq!(
                                    event.busy_servers,
                                    owners[event.station].len() as u32,
                                    "worker ownership at sequence {}: {label}",
                                    event.sequence
                                );
                                assert!(
                                    event.busy_servers <= report.stations[event.station].servers,
                                    "{label}"
                                );
                            }
                            assert_eq!(live.len() as u64, report.network.in_system, "{label}");
                            let totals = &report.workloads[0];
                            assert_eq!(
                                totals.write_acks_satisfied
                                    + totals.write_acks_pending
                                    + totals.write_acks_expired,
                                commits,
                                "{label}"
                            );
                            assert_eq!(totals.write_acks_expired, expired, "{label}");
                            assert_eq!(totals.write_acks_satisfied, totals.completed, "{label}");
                            assert!(report.network.conservation_holds(), "{label}");
                            assert!(
                                report
                                    .stations
                                    .iter()
                                    .all(|station| station.busy_ms <= station.capacity_ms),
                                "{label}"
                            );
                            if deadline == Some(1) {
                                assert_eq!(
                                    commits, 0,
                                    "deadline before processing completion cannot commit: {label}"
                                );
                                assert!(
                                    report
                                        .replication
                                        .iter()
                                        .all(|replica| replica.primary_version == 0
                                            && replica.applied_updates == 0),
                                    "{label}"
                                );
                            }
                            let mut partial = model;
                            partial.run.max_trace_events = 2;
                            let partial = NetworkEngine::new(partial).unwrap().run();
                            assert_eq!(partial.network, report.network, "{label}");
                            assert_eq!(partial.workloads, report.workloads, "{label}");
                            assert_eq!(partial.stations, report.stations, "{label}");
                            assert_eq!(partial.replication, report.replication, "{label}");
                        }
                    }
                }
            }
        }
    }
}

#[test]
fn asynchronous_acceptance_releases_producer_without_hiding_background_failures() {
    let document = graph(
        vec![
            node("api", NodeKind::Service, Default::default()),
            node("queue", NodeKind::Queue, Default::default()),
            node("worker", NodeKind::Worker, Default::default()),
        ],
        vec![
            edge("api", Relationship::PublishesTo, "queue"),
            edge("worker", Relationship::ConsumesFrom, "queue"),
        ],
    );
    for deadline in [None, Some(1), Some(3)] {
        for trace_limit in [2, 1000] {
            let mut inputs = run_inputs();
            inputs.duration_ms = 30;
            inputs.max_trace_events = trace_limit;
            inputs.service_ms = vec![
                (NodeKind::Service, 1),
                (NodeKind::Queue, 1),
                (NodeKind::Worker, 10),
            ];
            inputs.workloads = serde_json::from_value(serde_json::json!([{
                "id":"jobs", "path":["api","queue","worker"],
                "arrival_interval_ms":3, "duration_ms":6,
                "synchronous_callers":["api"], "async_handoff":"queue",
                "deadline_ms":deadline
            }]))
            .unwrap();
            let report = NetworkEngine::new(from_graph(document.clone(), inputs).unwrap())
                .unwrap()
                .run();
            assert!(report.network.conservation_holds());
            let metrics = report.workloads[0].async_handoff.as_ref().unwrap();
            let accepted = if deadline == Some(1) { 0 } else { 2 };
            assert_eq!(metrics.accepted, accepted);
            assert_eq!(metrics.completed, if deadline.is_none() { 2 } else { 0 });
            assert_eq!(metrics.rejected, if deadline == Some(3) { 2 } else { 0 });
            assert_eq!(metrics.in_system, 0);
            assert_eq!(
                report.network.completed,
                if deadline.is_none() { 2 } else { 0 }
            );
            if trace_limit == 1000 {
                assert_eq!(
                    report
                        .trace
                        .iter()
                        .filter(|event| event.kind == TraceKind::AsyncHandoff)
                        .count() as u64,
                    accepted
                );
            }
        }
    }
}

#[test]
fn async_outages_distinguish_failed_admission_from_failed_accepted_jobs() {
    let document = graph(
        vec![
            node("api", NodeKind::Service, Default::default()),
            node("queue", NodeKind::Queue, Default::default()),
            node("worker", NodeKind::Worker, Default::default()),
        ],
        vec![
            edge("api", Relationship::PublishesTo, "queue"),
            edge("worker", Relationship::ConsumesFrom, "queue"),
        ],
    );
    for unavailable in ["queue", "worker"] {
        let mut inputs = run_inputs();
        inputs.duration_ms = 30;
        inputs.service_ms = vec![
            (NodeKind::Service, 1),
            (NodeKind::Queue, 1),
            (NodeKind::Worker, 10),
        ];
        inputs.workloads = serde_json::from_value(serde_json::json!([{
            "id":"jobs", "path":["api","queue","worker"], "async_handoff":"queue",
            "synchronous_callers":["api"], "arrival_interval_ms":3, "duration_ms":6,
            "outages":[{"node_id":unavailable,"start_ms":0,"end_ms":15}]
        }]))
        .unwrap();
        let model = from_graph(document.clone(), inputs).unwrap();
        let report = NetworkEngine::new(model.clone()).unwrap().run();
        let metrics = report.workloads[0].async_handoff.as_ref().unwrap();
        let accepted = if unavailable == "worker" { 2 } else { 0 };
        assert_eq!(
            (
                metrics.accepted,
                metrics.completed,
                metrics.rejected,
                metrics.in_system
            ),
            (accepted, 0, accepted, 0)
        );
        assert_eq!(report.network.rejected, 2);
        assert!(report.network.conservation_holds());
        assert!(
            report
                .stations
                .iter()
                .all(|station| station.busy_ms <= station.capacity_ms)
        );
        let mut stepping = NetworkEngine::new(model.clone()).unwrap();
        let mut saw_pending = false;
        while stepping.step().is_some() {
            let current = stepping.report();
            let jobs = current.workloads[0].async_handoff.as_ref().unwrap();
            assert_eq!(
                jobs.accepted,
                jobs.completed + jobs.rejected + jobs.in_system
            );
            assert_eq!(
                jobs.accepted,
                stepping
                    .trace()
                    .iter()
                    .filter(|event| event.kind == TraceKind::AsyncHandoff)
                    .count() as u64
            );
            if jobs.in_system > 0 && !saw_pending {
                saw_pending = true;
                let restored = stepping.snapshot().restore().run();
                assert_eq!(restored.network, report.network);
                assert_eq!(restored.workloads, report.workloads);
                assert_eq!(restored.stations, report.stations);
            }
        }
        assert_eq!(saw_pending, unavailable == "worker");
        let mut partial = model;
        partial.run.max_trace_events = 2;
        let partial = NetworkEngine::new(partial).unwrap().run();
        assert_eq!(partial.workloads, report.workloads);
        assert_eq!(partial.network, report.network);
        assert_eq!(partial.stations, report.stations);
    }
}

#[test]
fn logical_read_quorum_waits_for_same_key_visibility_and_available_copies() {
    let document = graph(
        vec![
            node("api", NodeKind::Service, Default::default()),
            node("primary", NodeKind::Database, Default::default()),
            node("fast", NodeKind::Database, Default::default()),
            node("slow", NodeKind::Database, Default::default()),
        ],
        vec![
            edge("api", Relationship::WritesTo, "primary"),
            edge("api", Relationship::ReadsFrom, "fast"),
            edge("primary", Relationship::ReplicatesTo, "fast"),
            edge("primary", Relationship::ReplicatesTo, "slow"),
        ],
    );
    for copies in [1, 2, 3] {
        for outage in [false, true] {
            let mut inputs = run_inputs();
            inputs.duration_ms = 30;
            inputs.service_ms = vec![(NodeKind::Service, 0), (NodeKind::Database, 1)];
            inputs.workloads=serde_json::from_value(serde_json::json!([
                {"id":"write","path":["api","primary"],"operation":"write","partition_key":"A","arrival_interval_ms":100,"duration_ms":1,"replication":[{"primary":"primary","replica":"fast","lag_ms":5},{"primary":"primary","replica":"slow","lag_ms":10}],"outages":if outage {serde_json::json!([{"node_id":"slow","start_ms":0,"end_ms":15}])} else {serde_json::json!([])}},
                {"id":"read","path":["api","fast"],"operation":"read","partition_key":"A","read_quorum_copies":copies,"arrival_interval_ms":100,"duration_ms":1,"link_delays":[{"from":"api","to":"fast","latency_ms":2}]}
            ])).unwrap();
            let model = from_graph(document.clone(), inputs).unwrap();
            let report = NetworkEngine::new(model.clone()).unwrap().run();
            let start = report
                .trace
                .iter()
                .find(|event| {
                    event.workload_id.as_deref() == Some("read")
                        && event.station_id == "fast"
                        && event.kind == TraceKind::ServiceStart
                })
                .unwrap();
            assert_eq!(
                start.time_ms,
                if copies < 3 {
                    6
                } else if outage {
                    15
                } else {
                    11
                }
            );
            assert_eq!(start.required_replica_version, Some(1));
            assert_eq!(start.required_read_copies, Some(copies));
            assert_eq!(
                start.visible_read_copies,
                Some(if copies < 3 { 2 } else { 3 })
            );
            let arrival = report
                .trace
                .iter()
                .find(|event| {
                    event.workload_id.as_deref() == Some("read")
                        && event.station_id == "fast"
                        && event.kind == TraceKind::Arrival
                })
                .unwrap();
            assert_eq!(arrival.visible_read_copies, Some(1));

            assert_eq!(report.network.completed, 2);
            assert!(report.network.conservation_holds());
            let mut partial = model.clone();
            partial.run.max_trace_events = 2;
            assert_eq!(
                NetworkEngine::new(partial).unwrap().run().workloads,
                report.workloads
            );
            let mut expired = model.clone();
            expired.run.workloads[1].deadline_ms = Some(3);
            let expired = NetworkEngine::new(expired).unwrap().run();
            assert_eq!(expired.network.completed, 1);
            assert_eq!(expired.network.rejected, 1);
            assert_eq!(expired.workloads[1].rejection_counts.deadline, 1);
            assert!(
                !expired
                    .trace
                    .iter()
                    .any(|event| event.workload_id.as_deref() == Some("read")
                        && event.kind == TraceKind::ServiceStart
                        && event.station_id == "fast")
            );
            for invalid in [0, 4] {
                let mut invalid_model = model.clone();
                invalid_model.run.workloads[1].read_quorum_copies = Some(invalid);
                assert!(NetworkEngine::new(invalid_model).is_err());
            }
        }
    }
}

#[test]
fn stop_and_wait_backpressure_preserves_queue_limit_and_holds_sender_until_admission() {
    let document = graph(
        vec![
            node("api", NodeKind::Service, Default::default()),
            node("db", NodeKind::Database, Default::default()),
        ],
        vec![edge("api", Relationship::ReadsFrom, "db")],
    );
    for enabled in [false, true] {
        let mut inputs = run_inputs();
        inputs.duration_ms = 40;
        inputs.queue_capacity = Some(1);
        inputs.service_ms = vec![(NodeKind::Service, 1), (NodeKind::Database, 10)];
        inputs.workloads=serde_json::from_value(serde_json::json!([{"id":"read","path":["api","db"],"arrival_interval_ms":3,"duration_ms":9,"backpressure":if enabled {serde_json::json!(["db"])} else {serde_json::json!([])}}])).unwrap();
        let model = from_graph(document.clone(), inputs).unwrap();
        let report = NetworkEngine::new(model.clone()).unwrap().run();
        assert!(report.network.conservation_holds());
        assert_eq!(report.network.completed, if enabled { 3 } else { 2 });
        assert_eq!(report.network.rejected, if enabled { 0 } else { 1 });
        assert!(report.trace.iter().all(|event| event.queue_depth <= 1));
        let api = report
            .stations
            .iter()
            .find(|station| station.station_id == "api")
            .unwrap();
        assert_eq!(api.busy_ms, if enabled { 7 } else { 3 });
        let blocked: Vec<_> = report
            .trace
            .iter()
            .filter(|event| event.kind == TraceKind::AdmissionWait)
            .collect();
        assert_eq!(blocked.len(), usize::from(enabled));
        if enabled {
            assert_eq!(blocked[0].time_ms, 7);
            assert_eq!(blocked[0].queue_depth, 1);
            assert!(
                report
                    .trace
                    .iter()
                    .any(|event| event.kind == TraceKind::CallerRelease && event.time_ms == 11)
            );
        }
        let mut partial = model;
        partial.run.max_trace_events = 2;
        let partial = NetworkEngine::new(partial).unwrap().run();
        assert_eq!(partial.workloads, report.workloads);
        assert_eq!(partial.stations, report.stations);
    }
}

#[test]
fn admission_backpressure_keeps_timeout_wire_and_snapshot_accounting_bounded() {
    let document = graph(
        vec![
            node("api", NodeKind::Service, Default::default()),
            node("db", NodeKind::Database, Default::default()),
        ],
        vec![edge("api", Relationship::ReadsFrom, "db")],
    );
    for wire in [0, 2, 5] {
        for timeout in [None, Some(2), Some(5)] {
            for deadline in [None, Some(4), Some(15)] {
                for synchronous in [false, true] {
                    let mut inputs = run_inputs();
                    inputs.duration_ms = 40;
                    inputs.queue_capacity = Some(1);
                    inputs.service_ms = vec![(NodeKind::Service, 1), (NodeKind::Database, 10)];
                    inputs.workloads=serde_json::from_value(serde_json::json!([{"id":"read","path":["api","db"],"arrival_interval_ms":3,"duration_ms":15,"backpressure":["db"],"deadline_ms":deadline,"queue_timeout_ms":timeout,"synchronous_callers":if synchronous {serde_json::json!(["api"])} else {serde_json::json!([])},"link_delays":[{"from":"api","to":"db","latency_ms":wire}]}])).unwrap();
                    let model = from_graph(document.clone(), inputs).unwrap();
                    let report = NetworkEngine::new(model.clone()).unwrap().run();
                    assert!(report.network.conservation_holds());
                    assert!(
                        report
                            .trace
                            .iter()
                            .all(|event| event.queue_depth <= 1 && event.busy_servers <= 1)
                    );
                    assert!(
                        report
                            .stations
                            .iter()
                            .all(|station| station.busy_ms <= station.capacity_ms)
                    );
                    let mut stepping = NetworkEngine::new(model.clone()).unwrap();
                    while stepping.step().is_some() {
                        let partial = stepping.report();
                        if partial
                            .stations
                            .iter()
                            .any(|station| station.admission_waiting.unwrap_or(0) > 0)
                        {
                            let restored = stepping.snapshot().restore().run();
                            assert_eq!(restored.network, report.network);
                            assert_eq!(restored.stations, report.stations);
                            assert_eq!(restored.workloads, report.workloads);
                            break;
                        }
                    }
                    let mut capped = model;
                    capped.run.max_trace_events = 2;
                    let capped = NetworkEngine::new(capped).unwrap().run();
                    assert_eq!(capped.network, report.network);
                    assert_eq!(capped.stations, report.stations);
                }
            }
        }
    }
}

#[test]
fn admission_to_pass_through_releases_sender_before_later_processing() {
    let document = graph(
        vec![
            node("api", NodeKind::Service, Default::default()),
            node("edge", NodeKind::External, Default::default()),
            node("sink", NodeKind::Service, Default::default()),
        ],
        vec![
            edge("api", Relationship::Calls, "edge"),
            edge("edge", Relationship::Calls, "sink"),
        ],
    );
    let mut inputs = run_inputs();
    inputs.duration_ms = 10;
    inputs.service_ms = vec![(NodeKind::Service, 1)];
    inputs.workloads=serde_json::from_value(serde_json::json!([{"id":"read","path":["api","edge","sink"],"arrival_interval_ms":100,"duration_ms":1,"backpressure":["edge"],"link_delays":[{"from":"api","to":"edge","latency_ms":2}]}])).unwrap();
    let report = NetworkEngine::new(from_graph(document, inputs).unwrap())
        .unwrap()
        .run();
    assert_eq!(report.network.completed, 1);
    assert_eq!(
        report
            .stations
            .iter()
            .find(|station| station.station_id == "api")
            .unwrap()
            .busy_ms,
        3
    );
    assert!(
        report
            .trace
            .iter()
            .any(|event| event.kind == TraceKind::CallerRelease
                && event.station_id == "api"
                && event.time_ms == 3)
    );
}

#[test]
fn admission_release_preserves_an_independent_outer_synchronous_caller() {
    let document = graph(
        vec![
            node("outer", NodeKind::Service, Default::default()),
            node("middle", NodeKind::Service, Default::default()),
            node("writer", NodeKind::Service, Default::default()),
            node("db", NodeKind::Database, Default::default()),
        ],
        vec![
            edge("outer", Relationship::Calls, "middle"),
            edge("middle", Relationship::ReadsFrom, "db"),
            edge("writer", Relationship::ReadsFrom, "db"),
        ],
    );
    let mut inputs = run_inputs();
    inputs.duration_ms = 40;
    inputs.queue_capacity = Some(1);
    inputs.service_ms = vec![(NodeKind::Service, 1), (NodeKind::Database, 10)];
    inputs.workloads=serde_json::from_value(serde_json::json!([
        {"id":"busy","path":["writer","db"],"arrival_interval_ms":1,"duration_ms":2},
        {"id":"nested","path":["outer","middle","db"],"synchronous_callers":["outer"],"backpressure":["db"],"link_delays":[{"from":"middle","to":"db","latency_ms":1}],"arrival_interval_ms":100,"duration_ms":1}
    ])).unwrap();
    let model = from_graph(document, inputs).unwrap();
    let report = NetworkEngine::new(model.clone()).unwrap().run();
    assert_eq!(report.network.completed, 3);
    assert_eq!(report.network.rejected, 0);
    for (station, busy, release) in [("middle", 10, 11), ("outer", 31, 31)] {
        assert_eq!(
            report
                .stations
                .iter()
                .find(|item| item.station_id == station)
                .unwrap()
                .busy_ms,
            busy
        );
        let releases: Vec<_> = report
            .trace
            .iter()
            .filter(|event| event.station_id == station && event.kind == TraceKind::CallerRelease)
            .map(|event| event.time_ms)
            .collect();
        assert_eq!(releases, vec![release]);
    }
    assert!(
        report
            .trace
            .iter()
            .all(|event| event.queue_depth <= 1 && event.busy_servers <= 1)
    );
    let mut stepping = NetworkEngine::new(model).unwrap();
    while stepping.step().is_some() {
        if stepping.now().millis() == 11 {
            let restored = stepping.snapshot().restore().run();
            assert_eq!(restored.stations, report.stations);
            assert_eq!(restored.workloads, report.workloads);
        }
    }
}

#[test]
fn consumer_acknowledgement_does_not_occupy_or_cancel_another_jobs_worker() {
    let document = graph(
        vec![
            node("api", NodeKind::Service, Default::default()),
            node("queue", NodeKind::Queue, Default::default()),
            node("worker", NodeKind::Worker, Default::default()),
        ],
        vec![
            edge("api", Relationship::PublishesTo, "queue"),
            edge("worker", Relationship::ConsumesFrom, "queue"),
        ],
    );
    for (delay, deadline, outage, acknowledged, expired, busy) in [
        (5, None, false, 2, 0, 20),
        (5, Some(14), false, 0, 1, 15),
        (5, Some(20), false, 1, 1, 20),
        (5, None, true, 2, 0, 20),
        (5, Some(20), true, 0, 2, 20),
        (0, None, false, 2, 0, 20),
    ] {
        let mut inputs = run_inputs();
        inputs.duration_ms = 40;
        inputs.service_ms = vec![
            (NodeKind::Service, 1),
            (NodeKind::Queue, 1),
            (NodeKind::Worker, 10),
        ];
        inputs.workloads=serde_json::from_value(serde_json::json!([{"id":"jobs","path":["api","queue","worker"],"async_handoff":"queue","consumer_ack_delay_ms":delay,"deadline_ms":deadline,"arrival_interval_ms":3,"duration_ms":6,"outages":if outage {serde_json::json!([{"node_id":"queue","start_ms":13,"end_ms":25}])} else {serde_json::json!([])}}])).unwrap();
        let model = from_graph(document.clone(), inputs).unwrap();
        let report = NetworkEngine::new(model.clone()).unwrap().run();
        let jobs = report.workloads[0].async_handoff.as_ref().unwrap();
        let ack = jobs.consumer_ack.as_ref().unwrap();
        assert_eq!(
            (ack.pending, ack.acknowledged, ack.expired),
            (0, acknowledged, expired)
        );
        assert_eq!(jobs.accepted, 2);
        assert_eq!(jobs.completed, acknowledged);
        assert_eq!(jobs.rejected, 2 - acknowledged);
        assert_eq!(
            report
                .stations
                .iter()
                .find(|station| station.station_id == "worker")
                .unwrap()
                .busy_ms,
            busy
        );
        assert!(report.network.conservation_holds());
        assert_eq!(
            report
                .trace
                .iter()
                .filter(|event| event.kind == TraceKind::ConsumerAck)
                .count() as u64,
            acknowledged
        );
        let mut capped = model.clone();
        capped.run.max_trace_events = 2;
        let capped = NetworkEngine::new(capped).unwrap().run();
        assert_eq!(capped.workloads, report.workloads);
        assert_eq!(capped.stations, report.stations);
        let mut stepping = NetworkEngine::new(model).unwrap();
        while stepping.step().is_some() {
            if stepping.report().workloads[0]
                .async_handoff
                .as_ref()
                .unwrap()
                .consumer_ack
                .as_ref()
                .unwrap()
                .pending
                > 0
            {
                let restored = stepping.snapshot().restore().run();
                assert_eq!(restored.workloads, report.workloads);
                assert_eq!(restored.stations, report.stations);
                break;
            }
        }
    }
}

#[test]
fn consumer_ack_budget_is_independent_of_workflow_deadline_and_reused_workers() {
    let document = graph(
        vec![
            node("api", NodeKind::Service, Default::default()),
            node("queue", NodeKind::Queue, Default::default()),
            node("worker", NodeKind::Worker, Default::default()),
        ],
        vec![
            edge("api", Relationship::PublishesTo, "queue"),
            edge("worker", Relationship::ConsumesFrom, "queue"),
        ],
    );
    for (delay, timeout, deadline, outage, acknowledged, timed_out, expired, busy) in [
        (5, 3, None, false, 0, 2, 0, 20),
        (5, 5, None, false, 2, 0, 0, 20),
        (5, 3, Some(14), false, 0, 0, 1, 15),
        (1, 3, None, true, 1, 1, 0, 20),
    ] {
        let mut inputs = run_inputs();
        inputs.duration_ms = 40;
        inputs.service_ms = vec![
            (NodeKind::Service, 1),
            (NodeKind::Queue, 1),
            (NodeKind::Worker, 10),
        ];
        inputs.workloads=serde_json::from_value(serde_json::json!([{"id":"jobs","path":["api","queue","worker"],"async_handoff":"queue","consumer_ack_delay_ms":delay,"consumer_ack_timeout_ms":timeout,"deadline_ms":deadline,"arrival_interval_ms":3,"duration_ms":6,"outages":if outage {serde_json::json!([{"node_id":"queue","start_ms":13,"end_ms":24}])} else {serde_json::json!([])}}])).unwrap();
        let model = from_graph(document.clone(), inputs).unwrap();
        let report = NetworkEngine::new(model.clone()).unwrap().run();
        let jobs = report.workloads[0].async_handoff.as_ref().unwrap();
        let ack = jobs.consumer_ack.as_ref().unwrap();
        assert_eq!(
            (ack.pending, ack.acknowledged, ack.timed_out, ack.expired),
            (0, acknowledged, timed_out, expired)
        );
        assert_eq!(
            report.workloads[0].rejection_counts.consumer_ack_timeout,
            timed_out
        );
        assert_eq!(report.network.completed, acknowledged);
        assert_eq!(
            report
                .stations
                .iter()
                .find(|station| station.station_id == "worker")
                .unwrap()
                .busy_ms,
            busy
        );
        assert!(report.network.conservation_holds());
        assert!(
            report
                .trace
                .iter()
                .filter(|event| event.rejection_reason
                    == Some(azmuth_hld_simulation::RejectionReason::ConsumerAckTimeout))
                .all(|event| event.counts_as_station_rejection == Some(false))
        );
        for invalid in [0, 86_400_001] {
            let mut invalid_model = model.clone();
            invalid_model.run.workloads[0].consumer_ack_timeout_ms = Some(invalid);
            assert!(NetworkEngine::new(invalid_model).is_err());
        }
        let mut without_policy = model.clone();
        without_policy.run.workloads[0].consumer_ack_delay_ms = None;
        assert!(NetworkEngine::new(without_policy).is_err());
        let mut capped = model;
        capped.run.max_trace_events = 2;
        let capped = NetworkEngine::new(capped).unwrap().run();
        assert_eq!(capped.workloads, report.workloads);
        assert_eq!(capped.stations, report.stations);
    }
}

#[test]
fn consumer_redelivery_uses_the_existing_broker_wire_and_ignores_stale_acknowledgements() {
    let document = graph(
        vec![
            node("api", NodeKind::Service, Default::default()),
            node("queue", NodeKind::Queue, Default::default()),
            node("worker", NodeKind::Worker, Default::default()),
        ],
        vec![
            edge("api", Relationship::PublishesTo, "queue"),
            edge("worker", Relationship::ConsumesFrom, "queue"),
        ],
    );
    for (
        outage,
        deadline,
        delay,
        timeout,
        max_redeliveries,
        wire,
        completed,
        rejected,
        redeliveries,
        timed_out,
        busy,
        end,
    ) in [
        (true, None, 1, 3, 2, 0, 1, 0, 1, 1, 20, 35),
        (true, None, 1, 3, 2, 2, 1, 0, 1, 1, 20, 37),
        (false, None, 5, 3, 2, 0, 0, 1, 2, 3, 30, 45),
        (true, Some(20), 1, 3, 2, 0, 0, 1, 1, 1, 10, 20),
    ] {
        let mut inputs = run_inputs();
        inputs.duration_ms = 60;
        inputs.service_ms = vec![
            (NodeKind::Service, 1),
            (NodeKind::Queue, 1),
            (NodeKind::Worker, 10),
        ];
        inputs.workloads=serde_json::from_value(serde_json::json!([{"id":"jobs","path":["api","queue","worker"],"async_handoff":"queue","consumer_ack_delay_ms":delay,"consumer_ack_timeout_ms":timeout,"consumer_redelivery":{"max_redeliveries":max_redeliveries,"backoff_ms":2},"deadline_ms":deadline,"arrival_interval_ms":100,"duration_ms":1,"link_delays":[{"from":"queue","to":"worker","latency_ms":wire}],"outages":if outage {serde_json::json!([{"node_id":"queue","start_ms":13,"end_ms":24}])} else {serde_json::json!([])}}])).unwrap();
        let model = from_graph(document.clone(), inputs).unwrap();
        let report = NetworkEngine::new(model.clone()).unwrap().run();
        assert_eq!(report.network.ingress_arrivals, 1);
        assert_eq!(report.network.completed, completed);
        assert_eq!(report.network.rejected, rejected);
        assert!(report.network.conservation_holds());
        let jobs = report.workloads[0].async_handoff.as_ref().unwrap();
        let ack = jobs.consumer_ack.as_ref().unwrap();
        assert_eq!(
            (
                ack.pending,
                ack.acknowledged,
                ack.redeliveries,
                ack.timed_out
            ),
            (0, completed, redeliveries, timed_out)
        );
        assert_eq!(jobs.accepted, 1);
        let queue = report
            .stations
            .iter()
            .find(|station| station.station_id == "queue")
            .unwrap();
        assert_eq!((queue.arrivals, queue.completed, queue.rejected), (1, 1, 0));
        assert_eq!(
            report
                .stations
                .iter()
                .find(|station| station.station_id == "worker")
                .unwrap()
                .busy_ms,
            busy
        );
        let terminal = report
            .trace
            .iter()
            .find(|event| matches!(event.kind, TraceKind::JourneyEnd | TraceKind::Rejection))
            .unwrap();
        assert_eq!(terminal.time_ms, end);
        assert!(
            !report
                .trace
                .iter()
                .any(|event| event.kind == TraceKind::Route && event.station_id == "worker")
        );
        assert_eq!(
            report
                .trace
                .iter()
                .filter(|event| event.kind == TraceKind::ConsumerRedelivery)
                .count() as u64,
            redeliveries
        );
        let mut capped = model.clone();
        capped.run.max_trace_events = 2;
        let capped = NetworkEngine::new(capped).unwrap().run();
        assert_eq!(capped.workloads, report.workloads);
        assert_eq!(capped.stations, report.stations);
        let mut stepping = NetworkEngine::new(model).unwrap();
        while stepping.step().is_some() {
            if stepping
                .trace()
                .back()
                .is_some_and(|event| event.kind == TraceKind::ConsumerRedelivery)
            {
                let restored = stepping.snapshot().restore().run();
                assert_eq!(restored.workloads, report.workloads);
                assert_eq!(restored.stations, report.stations);
                break;
            }
        }
    }
}

#[test]
fn guarded_reads_preserve_the_replication_group_through_primary_and_replica_failover() {
    let document = graph(
        vec![
            node("writer", NodeKind::Service, Default::default()),
            node("api", NodeKind::Service, Default::default()),
            node("primary", NodeKind::Database, Default::default()),
            node("main", NodeKind::Database, Default::default()),
            node("fast", NodeKind::Database, Default::default()),
            node("outsider", NodeKind::Database, Default::default()),
        ],
        vec![
            edge("writer", Relationship::WritesTo, "primary"),
            edge("api", Relationship::ReadsFrom, "main"),
            edge("api", Relationship::ReadsFrom, "fast"),
            edge("api", Relationship::ReadsFrom, "primary"),
            edge("api", Relationship::ReadsFrom, "outsider"),
            edge("primary", Relationship::ReplicatesTo, "main"),
            edge("primary", Relationship::ReplicatesTo, "fast"),
        ],
    );
    for choice in ["fast", "primary", "direct"] {
        for copies in [2, 3] {
            let target = if choice == "direct" {
                "primary"
            } else {
                "main"
            };
            let selected = if choice == "direct" {
                "primary"
            } else {
                choice
            };
            let failover = if choice == "direct" {
                serde_json::json!([])
            } else {
                serde_json::json!([{"primary":"main","backup":choice}])
            };
            let mut links = vec![serde_json::json!({"from":"api","to":target,"latency_ms":2})];
            if selected != target {
                links.push(serde_json::json!({"from":"api","to":selected,"latency_ms":2}));
            }
            let mut inputs = run_inputs();
            inputs.duration_ms = 30;
            inputs.service_ms = vec![(NodeKind::Service, 0), (NodeKind::Database, 1)];
            inputs.workloads=serde_json::from_value(serde_json::json!([
                {"id":"write","path":["writer","primary"],"operation":"write","partition_key":"A","arrival_interval_ms":100,"duration_ms":1,"replication":[{"primary":"primary","replica":"main","lag_ms":10},{"primary":"primary","replica":"fast","lag_ms":5}],"outages":[{"node_id":"main","start_ms":0,"end_ms":15}]},
                {"id":"read","path":["api",target],"operation":"read","partition_key":"A","read_consistency":"primary_at_arrival","read_quorum_copies":copies,"arrival_interval_ms":100,"duration_ms":1,"failover":failover,"link_delays":links}
            ])).unwrap();
            let model = from_graph(document.clone(), inputs).unwrap();
            let report = NetworkEngine::new(model.clone()).unwrap().run();
            let start = report
                .trace
                .iter()
                .find(|event| {
                    event.kind == TraceKind::ServiceStart
                        && event.station_id == selected
                        && event.workload_id.as_deref() == Some("read")
                })
                .unwrap();
            assert_eq!(start.time_ms, if copies == 2 { 6 } else { 15 });
            assert_eq!(start.required_replica_version, Some(1));
            assert_eq!(start.required_read_copies, Some(copies));
            assert_eq!(start.visible_read_copies, Some(copies));
            assert_eq!(report.network.completed, 2);
            assert!(report.network.conservation_holds());
            if choice != "direct" {
                let mut invalid = model.clone();
                invalid.run.workloads[1].failover[0].backup = "outsider".into();
                invalid.run.workloads[1].link_delays.clear();
                assert!(
                    NetworkEngine::new(invalid)
                        .err()
                        .unwrap()
                        .contains("same declared primary-plus-replica group")
                );
            }
            let mut capped = model;
            capped.run.max_trace_events = 2;
            assert_eq!(
                NetworkEngine::new(capped).unwrap().run().workloads,
                report.workloads
            );
        }
    }
}

#[test]
fn hop_limit_counts_only_actual_closures_not_scheduled_arrivals() {
    let document = graph(
        vec![
            node("api", NodeKind::Service, Default::default()),
            node("sink", NodeKind::Service, Default::default()),
        ],
        vec![edge("api", Relationship::Calls, "sink")],
    );
    for (events, completed, active, limited) in [(2, 0, 1, 0), (100, 1, 0, 1)] {
        let mut inputs = run_inputs();
        inputs.duration_ms = 20;
        inputs.max_hops = 1;
        inputs.max_events = events;
        inputs.arrival_interval_ms = 100;
        inputs.ingress = vec!["api".into()];
        inputs.service_ms = vec![(NodeKind::Service, 1)];
        let model = from_graph(document.clone(), inputs).unwrap();
        let report = NetworkEngine::new(model.clone()).unwrap().run();
        assert_eq!(
            (
                report.network.completed,
                report.network.in_system,
                report.network.truncated_journeys
            ),
            (completed, active, limited)
        );
        assert!(report.network.conservation_holds());
        assert!(report.stations.iter().all(|station| station.arrivals
            == station.completed + station.rejected + station.hop_limited + station.in_system));
        assert_eq!(
            report
                .stations
                .iter()
                .map(|station| station.hop_limited)
                .sum::<u64>(),
            limited
        );
        if limited > 0 {
            assert!(report.stations.iter().all(|station| station.in_system == 0));
        }
        assert_eq!(
            report
                .trace
                .iter()
                .filter(|event| event.hop_limited == Some(true))
                .count() as u64,
            limited
        );
        let mut stepping = NetworkEngine::new(model.clone()).unwrap();
        stepping.step();
        stepping.step();
        assert_eq!(stepping.report().network.truncated_journeys, 0);
        stepping.cancel();
        assert_eq!(stepping.run().network.truncated_journeys, 0);
        let mut capped = model;
        capped.run.max_trace_events = 2;
        assert_eq!(
            NetworkEngine::new(capped).unwrap().run().network,
            report.network
        );
    }
}

#[test]
fn mixed_async_and_read_copy_waits_keep_deadlines_and_outage_recovery_independent() {
    let document = graph(
        vec![
            node("api", NodeKind::Service, Default::default()),
            node("primary", NodeKind::Database, Default::default()),
            node("replica", NodeKind::Database, Default::default()),
            node("queue", NodeKind::Queue, Default::default()),
            node("worker", NodeKind::Worker, Default::default()),
        ],
        vec![
            edge("api", Relationship::WritesTo, "primary"),
            edge("api", Relationship::ReadsFrom, "replica"),
            edge("primary", Relationship::ReplicatesTo, "replica"),
            edge("api", Relationship::PublishesTo, "queue"),
            edge("worker", Relationship::ConsumesFrom, "queue"),
        ],
    );
    for expire_read in [false, true] {
        for expire_job in [false, true] {
            let mut inputs = run_inputs();
            inputs.duration_ms = 30;
            inputs.service_ms = vec![
                (NodeKind::Service, 0),
                (NodeKind::Database, 1),
                (NodeKind::Queue, 1),
                (NodeKind::Worker, 2),
            ];
            inputs.workloads = serde_json::from_value(serde_json::json!([
                {"id":"write","path":["api","primary"],"operation":"write","partition_key":"A","arrival_interval_ms":100,"duration_ms":1,"replication":[{"primary":"primary","replica":"replica","lag_ms":5}],"outages":[{"node_id":"replica","start_ms":4,"end_ms":15}]},
                {"id":"read","path":["api","replica"],"operation":"read","partition_key":"A","read_quorum_copies":2,"arrival_interval_ms":100,"duration_ms":1,"deadline_ms":if expire_read {Some(4)} else {None},"link_delays":[{"from":"api","to":"replica","latency_ms":2}]},
                {"id":"jobs","path":["api","queue","worker"],"async_handoff":"queue","consumer_ack_delay_ms":5,"arrival_interval_ms":100,"duration_ms":1,"deadline_ms":if expire_job {Some(5)} else {None},"outages":[{"node_id":"queue","start_ms":4,"end_ms":12}]}
            ])).unwrap();
            let model = from_graph(document.clone(), inputs).unwrap();
            let report = NetworkEngine::new(model.clone()).unwrap().run();
            assert!(report.network.conservation_holds());
            assert_eq!(report.network.ingress_arrivals, 3);
            assert_eq!(report.network.in_system, 0);
            for (id, expires) in [("read", expire_read), ("jobs", expire_job)] {
                let workload = report.workloads.iter().find(|item| item.id == id).unwrap();
                assert_eq!(workload.completed, u64::from(!expires));
                assert_eq!(workload.rejected, u64::from(expires));
                assert_eq!(workload.rejection_counts.deadline, u64::from(expires));
            }
            let job = report
                .workloads
                .iter()
                .find(|item| item.id == "jobs")
                .unwrap()
                .async_handoff
                .as_ref()
                .unwrap();
            assert_eq!(job.accepted, 1);
            let ack = job.consumer_ack.as_ref().unwrap();
            assert_eq!(ack.pending, 0);
            assert_eq!(ack.acknowledged, u64::from(!expire_job));
            assert_eq!(ack.expired, u64::from(expire_job));
            let end_times: Vec<_> = report
                .trace
                .iter()
                .filter(|event| event.kind == TraceKind::JourneyEnd)
                .map(|event| (event.workload_id.as_deref().unwrap(), event.time_ms))
                .collect();
            assert!(end_times.contains(&("write", 1)));
            assert_eq!(end_times.contains(&("jobs", 12)), !expire_job);
            assert_eq!(end_times.contains(&("read", 16)), !expire_read);
            let mut clipped = model;
            clipped.run.max_trace_events = 2;
            let clipped = NetworkEngine::new(clipped).unwrap().run();
            assert_eq!(clipped.network, report.network);
            assert_eq!(clipped.workloads, report.workloads);
            assert_eq!(clipped.stations, report.stations);
        }
    }
}

#[test]
fn hot_key_share_is_seeded_bounded_and_stable_through_database_service() {
    let document = graph(
        vec![
            node("api", NodeKind::Service, Default::default()),
            node("db", NodeKind::Database, Default::default()),
        ],
        vec![edge("api", Relationship::ReadsFrom, "db")],
    );
    for share in [None, Some(0), Some(800), Some(1000)] {
        let mut inputs = run_inputs();
        inputs.duration_ms = 1000;
        inputs.max_trace_events = 30000;
        inputs.service_ms = vec![(NodeKind::Service, 0), (NodeKind::Database, 0)];
        inputs.workloads = serde_json::from_value(serde_json::json!([{
            "id":"keys","path":["api","db"],"partition_key_space":16,
            "partition_hot_key_permille":share,"arrival_interval_ms":1,"duration_ms":1000
        }]))
        .unwrap();
        let model = from_graph(document.clone(), inputs).unwrap();
        let report = NetworkEngine::new(model.clone()).unwrap().run();
        let keys = |kind: TraceKind| {
            report
                .trace
                .iter()
                .filter(|event| event.station_id == "db" && event.kind == kind)
                .map(|event| (event.time_ms, event.storage_key.clone().unwrap()))
                .collect::<Vec<_>>()
        };
        let first = keys(TraceKind::Arrival);
        assert_eq!(first.len(), 1000);
        assert_eq!(first, keys(TraceKind::ServiceStart));
        let hot = first.iter().filter(|(_, key)| key == "key-0").count();
        match share {
            Some(0) => assert_eq!(hot, 0),
            Some(1000) => assert_eq!(hot, 1000),
            Some(800) => assert!((700..900).contains(&hot)),
            None => assert!((20..110).contains(&hot)),
            _ => unreachable!(),
        }
        assert_eq!(
            report.trace,
            NetworkEngine::new(model.clone()).unwrap().run().trace
        );
        assert!(report.network.conservation_holds());
        for (size, bad_share) in [(None, 800), (Some(1), 800), (Some(16), 1001)] {
            let mut invalid = model.clone();
            invalid.run.workloads[0].partition_key_space = size;
            invalid.run.workloads[0].partition_hot_key_permille = Some(bad_share);
            assert!(NetworkEngine::new(invalid).is_err());
        }
    }
}

#[test]
fn content_cache_fills_after_success_evicts_lru_and_invalidates_participating_writes() {
    let mut document = graph(
        vec![
            node("cdn", NodeKind::Cdn, Default::default()),
            node("api", NodeKind::Service, Default::default()),
            node("db", NodeKind::Database, Default::default()),
        ],
        vec![
            edge("cdn", Relationship::ServesFrom, "api"),
            edge("api", Relationship::ReadsFrom, "db"),
        ],
    );
    document.schema_version = "0.3.0".into();
    for writes in [false, true] {
        let mut inputs = run_inputs();
        inputs.duration_ms = 20;
        inputs.service_ms = vec![
            (NodeKind::Cdn, 1),
            (NodeKind::Service, 0),
            (NodeKind::Database, 0),
        ];
        inputs.workloads=serde_json::from_value(serde_json::json!([
            {"id":"first","partition_key":"A","path":["cdn","api","db"],"arrival_interval_ms":100,"duration_ms":1,"cache_rules":[{"node_id":"cdn","hit_permille":0,"capacity_entries":1}]},
            {"id":"second","partition_key":if writes {"A"} else {"B"},"path":["cdn","api","db"],"arrival_interval_ms":100,"duration_ms":1,"cache_rules":[{"node_id":"cdn","hit_permille":0,"capacity_entries":1}]},
            {"id":"third","operation":if writes {"write"} else {"read"},"partition_key":"A","path":["cdn","api","db"],"arrival_interval_ms":100,"duration_ms":1,"cache_rules":[{"node_id":"cdn","hit_permille":0,"capacity_entries":1}]},
            {"id":"fourth","partition_key":"A","path":["cdn","api","db"],"arrival_interval_ms":100,"duration_ms":1,"cache_rules":[{"node_id":"cdn","hit_permille":0,"capacity_entries":1}]}
        ])).unwrap();
        let model = from_graph(document.clone(), inputs).unwrap();
        let report = NetworkEngine::new(model.clone()).unwrap().run();
        let cache = report
            .stations
            .iter()
            .find(|station| station.station_id == "cdn")
            .unwrap()
            .cache
            .as_ref()
            .unwrap();
        assert_eq!(
            (
                cache.hits,
                cache.misses,
                cache.fills,
                cache.entries,
                cache.pending_fills
            ),
            if writes {
                (1, 2, 2, 1, 0)
            } else {
                (1, 3, 3, 1, 0)
            }
        );
        assert_eq!(
            (cache.writes, cache.invalidations, cache.evictions),
            if writes { (1, 1, 0) } else { (0, 0, 2) }
        );
        assert_eq!(
            report
                .stations
                .iter()
                .find(|station| station.station_id == "db")
                .unwrap()
                .arrivals,
            3
        );
        assert_eq!(report.network.completed, 4);
        assert!(report.network.conservation_holds());
        let mut clipped = model.clone();
        clipped.run.max_trace_events = 1;
        assert_eq!(
            NetworkEngine::new(clipped).unwrap().run().stations,
            report.stations
        );
        let mut engine = NetworkEngine::new(model.clone()).unwrap();
        while engine.step().is_some() {
            if engine.report().stations.iter().any(|station| {
                station
                    .cache
                    .as_ref()
                    .is_some_and(|cache| cache.pending_fills > 0)
            }) {
                break;
            }
        }
        assert!(engine.report().stations.iter().any(|station| {
            station
                .cache
                .as_ref()
                .is_some_and(|cache| cache.pending_fills > 0)
        }));
        assert_eq!(engine.snapshot().restore().run(), engine.run());
        for (capacity, probability) in [(0, 0), (10001, 0), (1, 100)] {
            let mut invalid = model.clone();
            invalid.run.workloads[0].cache_rules[0].capacity_entries = Some(capacity);
            invalid.run.workloads[0].cache_rules[0].hit_permille = probability;
            assert!(NetworkEngine::new(invalid).is_err());
        }
        let mut conflict = model.clone();
        conflict.run.workloads[1].cache_rules[0].capacity_entries = Some(2);
        assert!(NetworkEngine::new(conflict).is_err());
    }
}

#[test]
fn content_cache_never_fills_from_failed_unfinished_or_superseded_reads() {
    let mut document = graph(
        vec![
            node("cdn", NodeKind::Cdn, Default::default()),
            node("api", NodeKind::Service, Default::default()),
            node("db", NodeKind::Database, Default::default()),
        ],
        vec![
            edge("cdn", Relationship::ServesFrom, "api"),
            edge("api", Relationship::ReadsFrom, "db"),
        ],
    );
    document.schema_version = "0.3.0".into();
    for mode in [
        "pending",
        "deadline",
        "origin_outage",
        "cache_outage",
        "write",
    ] {
        let mut inputs = run_inputs();
        inputs.duration_ms = if mode == "pending" { 2 } else { 30 };
        inputs.service_ms = vec![
            (NodeKind::Cdn, 0),
            (NodeKind::Service, 5),
            (NodeKind::Database, 0),
        ];
        inputs.workloads=serde_json::from_value(serde_json::json!([{"id":"read","partition_key":"A","path":["cdn","api","db"],"arrival_interval_ms":100,"duration_ms":1,"deadline_ms":if mode=="deadline" {Some(2)} else {None},"outages":match mode {"origin_outage"=>serde_json::json!([{"node_id":"api","start_ms":0,"end_ms":10}]),"cache_outage"=>serde_json::json!([{"node_id":"cdn","start_ms":1,"end_ms":10}]),_=>serde_json::json!([])},"cache_rules":[{"node_id":"cdn","hit_permille":0,"capacity_entries":2}]}])).unwrap();
        if mode == "write" {
            let mut write = inputs.workloads[0].clone();
            write.id = "write".into();
            write.operation = azmuth_hld_simulation::RequestOperation::Write;
            inputs.workloads.push(write);
        }
        let report = NetworkEngine::new(from_graph(document.clone(), inputs).unwrap())
            .unwrap()
            .run();
        let cache = report
            .stations
            .iter()
            .find(|station| station.station_id == "cdn")
            .unwrap()
            .cache
            .as_ref()
            .unwrap();
        assert_eq!(cache.entries, 0, "{mode}");
        assert_eq!(cache.fills, 0, "{mode}");
        assert_eq!(cache.pending_fills, u64::from(mode == "pending"), "{mode}");
        assert_eq!(
            cache.discarded_fills,
            u64::from(mode == "write" || mode == "cache_outage"),
            "{mode}"
        );
        assert_eq!(
            cache.misses,
            cache.fills + cache.pending_fills + cache.discarded_fills + cache.abandoned_fills,
            "{mode}"
        );
        assert!(report.network.conservation_holds());
    }
}

#[test]
fn content_cache_request_keys_do_not_require_a_database_origin() {
    let mut document = graph(
        vec![
            node("cdn", NodeKind::Cdn, Default::default()),
            node("api", NodeKind::Service, Default::default()),
        ],
        vec![edge("cdn", Relationship::ServesFrom, "api")],
    );
    document.schema_version = "0.3.0".into();
    let mut inputs = run_inputs();
    inputs.duration_ms = 30;
    inputs.service_ms = vec![(NodeKind::Cdn, 1), (NodeKind::Service, 0)];
    inputs.workloads=serde_json::from_value(serde_json::json!([{"id":"read","partition_key":"page-A","path":["cdn","api"],"arrival_interval_ms":5,"duration_ms":20,"cache_rules":[{"node_id":"cdn","hit_permille":0,"capacity_entries":2}]}])).unwrap();
    let model = from_graph(document, inputs).unwrap();
    let report = NetworkEngine::new(model.clone()).unwrap().run();
    let cache = report
        .stations
        .iter()
        .find(|station| station.station_id == "cdn")
        .unwrap()
        .cache
        .as_ref()
        .unwrap();
    assert_eq!((cache.hits, cache.misses, cache.fills), (3, 1, 1));
    let mut invalid = model.clone();
    invalid.run.workloads[0].cache_rules.clear();
    assert!(NetworkEngine::new(invalid).is_err());
    let mut synthetic = model;
    synthetic.run.workloads[0].partition_key = None;
    synthetic.run.workloads[0].partition_key_space = Some(64);
    assert!(NetworkEngine::new(synthetic).is_ok());
}

#[test]
fn cache_ttl_controls_origin_load_and_expires_at_an_idle_observation_boundary() {
    let mut document = graph(
        vec![
            node("cdn", NodeKind::Cdn, Default::default()),
            node("api", NodeKind::Service, Default::default()),
        ],
        vec![edge("cdn", Relationship::ServesFrom, "api")],
    );
    document.schema_version = "0.3.0".into();
    for (ttl, hits, misses, entries, expired) in [
        (None, 3, 1, 1, 0),
        (Some(5), 0, 4, 0, 4),
        (Some(10), 2, 2, 0, 2),
        (Some(100), 3, 1, 1, 0),
    ] {
        let mut inputs = run_inputs();
        inputs.duration_ms = 30;
        inputs.service_ms = vec![(NodeKind::Cdn, 1), (NodeKind::Service, 0)];
        inputs.workloads=serde_json::from_value(serde_json::json!([{"id":"read","partition_key":"page-A","path":["cdn","api"],"arrival_interval_ms":5,"duration_ms":20,"cache_rules":[{"node_id":"cdn","hit_permille":0,"capacity_entries":2,"ttl_ms":ttl}]}])).unwrap();
        let model = from_graph(document.clone(), inputs).unwrap();
        let report = NetworkEngine::new(model.clone()).unwrap().run();
        let cache = report
            .stations
            .iter()
            .find(|station| station.station_id == "cdn")
            .unwrap()
            .cache
            .as_ref()
            .unwrap();
        assert_eq!(
            (cache.hits, cache.misses, cache.entries, cache.expired),
            (hits, misses, entries, expired)
        );
        assert_eq!(cache.fills, misses);
        assert_eq!(cache.evictions, 0);
        assert_eq!(
            report
                .stations
                .iter()
                .find(|station| station.station_id == "api")
                .unwrap()
                .arrivals,
            misses
        );
        assert!(report.network.conservation_holds());
        let mut clipped = model.clone();
        clipped.run.max_trace_events = 1;
        assert_eq!(
            NetworkEngine::new(clipped).unwrap().run().stations,
            report.stations
        );
        let mut engine = NetworkEngine::new(model.clone()).unwrap();
        while engine.step().is_some() {
            if engine.now().millis() >= 6 {
                break;
            }
        }
        assert_eq!(engine.snapshot().restore().run(), report);
        for invalid in [0, 86400001] {
            let mut invalid_model = model.clone();
            invalid_model.run.workloads[0].cache_rules[0].ttl_ms = Some(invalid);
            assert!(NetworkEngine::new(invalid_model).is_err());
        }
        let mut conflict = model.clone();
        let mut peer = conflict.run.workloads[0].clone();
        peer.id = "peer".into();
        peer.cache_rules[0].ttl_ms = if ttl == Some(10) { Some(5) } else { Some(10) };
        conflict.run.workloads.push(peer);
        assert!(NetworkEngine::new(conflict).unwrap_err().contains("TTL"));
        let mut probability = model;
        probability.run.workloads[0].cache_rules[0].capacity_entries = None;
        probability.run.workloads[0].cache_rules[0].ttl_ms = Some(10);
        assert!(NetworkEngine::new(probability).is_err());
    }
}

#[test]
fn logical_write_through_keeps_read_and_write_fills_separate_and_suppresses_old_generations() {
    let mut document = graph(
        vec![
            node("cdn", NodeKind::Cdn, Default::default()),
            node("api", NodeKind::Service, Default::default()),
        ],
        vec![edge("cdn", Relationship::ServesFrom, "api")],
    );
    document.schema_version = "0.3.0".into();
    for (
        mode,
        operations,
        read_hits,
        read_misses,
        entries,
        filled,
        pending,
        discarded,
        abandoned,
    ) in [
        (
            "warm",
            vec!["read", "read", "write", "read"],
            2,
            1,
            1,
            1,
            0,
            0,
            0,
        ),
        ("concurrent", vec!["write", "write"], 0, 0, 1, 1, 0, 1, 0),
        ("read_write", vec!["read", "write"], 0, 1, 1, 1, 0, 0, 0),
        ("failed", vec!["write"], 0, 0, 0, 0, 0, 0, 1),
        ("pending", vec!["write"], 0, 0, 0, 0, 1, 0, 0),
        ("unavailable", vec!["write"], 0, 0, 0, 0, 0, 1, 0),
        ("ttl", vec!["write"], 0, 0, 0, 1, 0, 0, 0),
    ] {
        let mut inputs = run_inputs();
        inputs.duration_ms = if mode == "pending" { 2 } else { 30 };
        inputs.service_ms = vec![
            (NodeKind::Cdn, if mode == "warm" { 1 } else { 0 }),
            (
                NodeKind::Service,
                if mode == "warm" || mode == "ttl" {
                    0
                } else {
                    5
                },
            ),
        ];
        inputs.workloads=operations.iter().enumerate().map(|(index,operation)| serde_json::from_value(serde_json::json!({"id":format!("{operation}-{index}"),"operation":operation,"partition_key":"page-A","path":["cdn","api"],"arrival_interval_ms":100,"duration_ms":1,"deadline_ms":if mode=="failed" {Some(2)}else{None},"outages":if mode=="unavailable" {serde_json::json!([{"node_id":"cdn","start_ms":1,"end_ms":10}])}else{serde_json::json!([])},"cache_rules":[{"node_id":"cdn","hit_permille":0,"capacity_entries":2,"write_policy":"write_through","ttl_ms":if mode=="ttl" {Some(5)}else{None}}]})).unwrap()).collect();
        let model = from_graph(document.clone(), inputs).unwrap();
        let report = NetworkEngine::new(model.clone()).unwrap().run();
        let cache = report
            .stations
            .iter()
            .find(|station| station.station_id == "cdn")
            .unwrap()
            .cache
            .as_ref()
            .unwrap();
        let writes = cache.write_through.as_ref().unwrap();
        assert_eq!(
            (cache.hits, cache.misses, cache.entries),
            (read_hits, read_misses, entries),
            "{mode}"
        );
        assert_eq!(
            (
                writes.filled,
                writes.pending,
                writes.discarded,
                writes.abandoned
            ),
            (filled, pending, discarded, abandoned),
            "{mode}"
        );
        assert_eq!(
            cache.writes,
            writes.filled + writes.pending + writes.discarded + writes.abandoned,
            "{mode}"
        );
        assert_eq!(
            cache.misses,
            cache.fills + cache.pending_fills + cache.discarded_fills + cache.abandoned_fills,
            "{mode}"
        );
        assert_eq!(report.network.ingress_arrivals, operations.len() as u64);
        assert!(report.network.conservation_holds());
        if mode == "warm" {
            assert_eq!(cache.invalidations, 1);
            assert_eq!(cache.fills, 1);
            assert_eq!(
                report
                    .stations
                    .iter()
                    .find(|station| station.station_id == "api")
                    .unwrap()
                    .arrivals,
                2
            );
        }
        if mode == "read_write" {
            assert_eq!(cache.discarded_fills, 1);
            assert_eq!(cache.fills, 0);
        }
        if mode == "ttl" {
            assert_eq!(cache.expired, 1);
        }
        let mut clipped = model.clone();
        clipped.run.max_trace_events = 1;
        assert_eq!(
            NetworkEngine::new(clipped).unwrap().run().stations,
            report.stations
        );
        let mut stepping = NetworkEngine::new(model.clone()).unwrap();
        while stepping.step().is_some() {
            if stepping.report().stations.iter().any(|station| {
                station
                    .cache
                    .as_ref()
                    .and_then(|cache| cache.write_through.as_ref())
                    .is_some_and(|write| write.pending > 0)
            }) {
                break;
            }
        }
        assert_eq!(stepping.snapshot().restore().run(), report);
        let mut invalid = model.clone();
        invalid.run.workloads[0].cache_rules[0].capacity_entries = None;
        invalid.run.workloads[0].partition_key = None;
        assert!(
            NetworkEngine::new(invalid)
                .unwrap_err()
                .contains("write-through")
        );
        if model.run.workloads.len() > 1 {
            let mut conflict = model;
            conflict.run.workloads[1].cache_rules[0].write_policy =
                azmuth_hld_simulation::CacheWritePolicy::Invalidate;
            assert!(
                NetworkEngine::new(conflict)
                    .unwrap_err()
                    .contains("write policy")
            );
        }
    }
}

#[test]
fn visibility_expiry_overlaps_attempts_without_new_ingress_or_stealing_workers() {
    use azmuth_hld_domain::NodeConfiguration;
    for (mode, servers, service, completed, rejected, busy, worker_completed, worker_rejected) in [
        ("overlap", 2, 10, 0, 1, 20, 2, 0),
        ("queued", 1, 20, 0, 1, 20, 1, 1),
        ("full", 1, 20, 1, 1, 40, 2, 1),
        ("deadline", 2, 20, 0, 1, 22, 1, 1),
        ("ack_recovery", 2, 1, 1, 0, 2, 2, 0),
    ] {
        let document = graph(
            vec![
                node("api", NodeKind::Service, Default::default()),
                node("queue", NodeKind::Queue, Default::default()),
                node(
                    "worker",
                    NodeKind::Worker,
                    NodeConfiguration {
                        concurrency: Some(servers),
                        ..Default::default()
                    },
                ),
            ],
            vec![
                edge("api", Relationship::PublishesTo, "queue"),
                edge("worker", Relationship::ConsumesFrom, "queue"),
            ],
        );
        let mut inputs = run_inputs();
        inputs.duration_ms = 40;
        inputs.service_ms = vec![
            (NodeKind::Service, 0),
            (NodeKind::Queue, 0),
            (NodeKind::Worker, service),
        ];
        inputs.queue_capacity = Some(1);
        inputs.workloads=serde_json::from_value(serde_json::json!([{"id":"jobs","path":["api","queue","worker"],"async_handoff":"queue","consumer_ack_delay_ms":0,"consumer_visibility_ms":5,"consumer_redelivery":{"max_redeliveries":1,"backoff_ms":1},"arrival_interval_ms":100,"duration_ms":1,"deadline_ms":if mode=="deadline" {Some(8)}else{None},"outages":if mode=="ack_recovery" {serde_json::json!([{"node_id":"queue","start_ms":1,"end_ms":6}])}else{serde_json::json!([])}}])).unwrap();
        if mode == "full" {
            let mut peer = inputs.workloads[0].clone();
            peer.id = "peer".into();
            peer.async_handoff = None;
            peer.consumer_ack_delay_ms = None;
            peer.consumer_visibility_ms = None;
            peer.consumer_redelivery = None;
            inputs.workloads.push(peer);
        }
        let model = from_graph(document, inputs).unwrap();
        let report = NetworkEngine::new(model.clone()).unwrap().run();
        assert_eq!(
            (
                report.network.ingress_arrivals,
                report.network.completed,
                report.network.rejected,
                report.network.in_system
            ),
            (if mode == "full" { 2 } else { 1 }, completed, rejected, 0),
            "{mode}"
        );
        assert!(report.network.conservation_holds());
        let worker = report
            .stations
            .iter()
            .find(|station| station.station_id == "worker")
            .unwrap();
        assert_eq!(
            (
                worker.arrivals,
                worker.completed,
                worker.rejected,
                worker.in_system,
                worker.busy_ms
            ),
            (
                if mode == "full" { 3 } else { 2 },
                worker_completed,
                worker_rejected,
                0,
                busy
            ),
            "{mode}"
        );
        let lease = report.workloads[0].consumer_visibility.as_ref().unwrap();
        assert_eq!(
            (lease.active, lease.running_expired, lease.acknowledged),
            (0, 0, u64::from(mode == "ack_recovery")),
            "{mode}"
        );
        assert_eq!(
            lease.expired,
            if mode == "deadline" || mode == "ack_recovery" {
                1
            } else {
                2
            },
            "{mode}"
        );
        assert_eq!(lease.queued_expired, u64::from(mode == "queued"));
        assert_eq!(lease.cancelled, u64::from(mode == "deadline"));
        assert_eq!(lease.ack_waits_expired, u64::from(mode == "ack_recovery"));
        let handoff = report.workloads[0].async_handoff.as_ref().unwrap();
        assert_eq!(handoff.accepted, 1);
        let ack = handoff.consumer_ack.as_ref().unwrap();
        assert_eq!((ack.pending, ack.redeliveries, ack.timed_out), (0, 1, 0));
        if rejected > 0 {
            let terminal = report
                .trace
                .iter()
                .find(|event| event.kind == TraceKind::Rejection)
                .unwrap();
            assert!(
                report
                    .trace
                    .iter()
                    .any(|event| event.kind == TraceKind::ServiceEnd
                        && event.station_id == "worker"
                        && event.time_ms > terminal.time_ms
                        && event.delivery_expired == Some(true)),
                "{mode}"
            );
        }
        let mut clipped = model.clone();
        clipped.run.max_trace_events = 1;
        let clipped = NetworkEngine::new(clipped).unwrap().run();
        assert_eq!(clipped.workloads, report.workloads);
        assert_eq!(clipped.stations, report.stations);
        let mut stepping = NetworkEngine::new(model.clone()).unwrap();
        while stepping.step().is_some() {
            if stepping.now().millis() >= 6 {
                break;
            }
        }
        assert_eq!(stepping.snapshot().restore().run(), report);
        for invalid in [0, 86400001] {
            let mut invalid_model = model.clone();
            invalid_model.run.workloads[0].consumer_visibility_ms = Some(invalid);
            assert!(NetworkEngine::new(invalid_model).is_err());
        }
    }
}

#[test]
fn a_valid_new_lease_can_ack_while_an_expired_attempt_finishes_later() {
    use azmuth_hld_domain::NodeConfiguration;
    let document = graph(
        vec![
            node("api", NodeKind::Service, Default::default()),
            node("queue", NodeKind::Queue, Default::default()),
            node(
                "worker",
                NodeKind::Worker,
                NodeConfiguration {
                    concurrency: Some(2),
                    ..Default::default()
                },
            ),
        ],
        vec![
            edge("api", Relationship::PublishesTo, "queue"),
            edge("worker", Relationship::ConsumesFrom, "queue"),
        ],
    );
    let mut inputs = run_inputs();
    inputs.seed = 54;
    inputs.duration_ms = 100;
    inputs.jitter_ms = 10;
    inputs.queue_capacity = Some(1);
    inputs.service_ms = vec![
        (NodeKind::Service, 0),
        (NodeKind::Queue, 0),
        (NodeKind::Worker, 1),
    ];
    inputs.workloads=serde_json::from_value(serde_json::json!([{"id":"jobs","path":["api","queue","worker"],"async_handoff":"queue","consumer_ack_delay_ms":0,"consumer_visibility_ms":6,"consumer_redelivery":{"max_redeliveries":1,"backoff_ms":1},"arrival_interval_ms":100,"duration_ms":1}])).unwrap();
    let model = from_graph(document, inputs).unwrap();
    let report = NetworkEngine::new(model.clone()).unwrap().run();
    assert_eq!(
        (
            report.network.ingress_arrivals,
            report.network.completed,
            report.network.rejected
        ),
        (1, 1, 0)
    );
    let lease = report.workloads[0].consumer_visibility.as_ref().unwrap();
    assert_eq!(
        (
            lease.expired,
            lease.acknowledged,
            lease.completed_after_expiry,
            lease.ignored_acks
        ),
        (1, 1, 1, 1)
    );
    let end = report
        .trace
        .iter()
        .find(|event| event.kind == TraceKind::JourneyEnd)
        .unwrap();
    assert_eq!(end.time_ms, 23);
    assert!(
        report
            .trace
            .iter()
            .any(|event| event.kind == TraceKind::ServiceEnd
                && event.station_id == "worker"
                && event.time_ms == 25
                && event.delivery_expired == Some(true))
    );
    let worker = report
        .stations
        .iter()
        .find(|station| station.station_id == "worker")
        .unwrap();
    assert_eq!(
        (worker.completed, worker.busy_ms, worker.in_system),
        (2, 11, 0)
    );
    let mut engine = NetworkEngine::new(model).unwrap();
    while engine.step().is_some() {
        if engine.report().network.completed == 1 {
            break;
        }
    }
    let snapshot = engine.report();
    assert_eq!(snapshot.network.in_system, 0);
    assert_eq!(
        snapshot.workloads[0]
            .consumer_visibility
            .as_ref()
            .unwrap()
            .running_expired,
        1
    );
    assert_eq!(
        snapshot
            .stations
            .iter()
            .find(|station| station.station_id == "worker")
            .unwrap()
            .in_system,
        1
    );
    assert_eq!(engine.snapshot().restore().run(), report);
}

#[test]
fn visibility_ack_boundary_is_half_open_and_restorable() {
    for (service_ms, ack_delay_ms) in [(4, 0), (5, 0), (6, 0), (4, 1), (4, 2)] {
        let document = graph(
            vec![
                node("api", NodeKind::Service, Default::default()),
                node("queue", NodeKind::Queue, Default::default()),
                node("worker", NodeKind::Worker, Default::default()),
            ],
            vec![
                edge("api", Relationship::PublishesTo, "queue"),
                edge("worker", Relationship::ConsumesFrom, "queue"),
            ],
        );
        let mut inputs = run_inputs();
        inputs.duration_ms = 40;
        inputs.jitter_ms = 0;
        inputs.service_ms = vec![
            (NodeKind::Service, 0),
            (NodeKind::Queue, 0),
            (NodeKind::Worker, service_ms),
        ];
        inputs.workloads = serde_json::from_value(serde_json::json!([{
            "id":"jobs","path":["api","queue","worker"],"async_handoff":"queue",
            "backpressure":["queue"],"consumer_ack_delay_ms":ack_delay_ms,"consumer_visibility_ms":5,
            "consumer_redelivery":{"max_redeliveries":1,"backoff_ms":1},
            "arrival_interval_ms":100,"duration_ms":1
        }]))
        .unwrap();
        let model = from_graph(document, inputs).unwrap();
        let report = NetworkEngine::new(model.clone()).unwrap().run();
        let success = service_ms + ack_delay_ms < 5;
        assert_eq!(report.network.ingress_arrivals, 1);
        assert_eq!(report.network.completed, u64::from(success));
        assert_eq!(report.network.rejected, u64::from(!success));
        assert_eq!(report.network.in_system, 0);
        let lease = report.workloads[0].consumer_visibility.as_ref().unwrap();
        assert_eq!(lease.active, 0);
        assert_eq!(lease.running_expired, 0);
        assert_eq!(lease.acknowledged, u64::from(success));
        assert_eq!(lease.expired, if success { 0 } else { 2 });
        assert_eq!(lease.ignored_acks, if success { 0 } else { 2 });
        let worker = report
            .stations
            .iter()
            .find(|station| station.station_id == "worker")
            .unwrap();
        assert_eq!(worker.completed, if success { 1 } else { 2 });
        assert_eq!(worker.rejected, 0);
        assert_eq!(worker.in_system, 0);
        if service_ms == 5 {
            let expiry = report
                .trace
                .iter()
                .find(|event| event.kind == TraceKind::ConsumerLeaseExpired)
                .unwrap();
            let completed = report
                .trace
                .iter()
                .find(|event| event.kind == TraceKind::ServiceEnd && event.station_id == "worker")
                .unwrap();
            assert_eq!(expiry.time_ms, completed.time_ms);
            assert!(expiry.sequence < completed.sequence);
        }
        let mut stepped = NetworkEngine::new(model.clone()).unwrap();
        while stepped.step().is_some() {
            assert_eq!(stepped.snapshot().restore().run(), report);
        }
        let mut unsupported = model.clone();
        unsupported.run.workloads[0].backpressure = vec!["worker".into()];
        assert!(
            NetworkEngine::new(unsupported)
                .unwrap_err()
                .contains("backpressure targets")
        );
        let mut clipped = model;
        clipped.run.max_trace_events = 1;
        let clipped = NetworkEngine::new(clipped).unwrap().run();
        assert_eq!(clipped.network, report.network);
        assert_eq!(clipped.stations, report.stations);
        assert_eq!(clipped.workloads, report.workloads);
    }
}

#[test]
fn write_back_acceptance_is_independent_of_real_origin_work() {
    for mode in ["complete", "outage", "deadline", "ttl", "entry"] {
        let document = graph(
            vec![
                node("api", NodeKind::Worker, Default::default()),
                node("cache", NodeKind::Cache, Default::default()),
                node("db", NodeKind::Service, Default::default()),
            ],
            vec![
                edge("api", Relationship::ReadsFrom, "cache"),
                edge("cache", Relationship::Calls, "db"),
            ],
        );
        let mut inputs = run_inputs();
        inputs.duration_ms = 40;
        inputs.jitter_ms = 0;
        inputs.service_ms = vec![
            (NodeKind::Worker, 0),
            (NodeKind::Cache, 1),
            (NodeKind::Service, 10),
        ];
        inputs.workloads=serde_json::from_value(serde_json::json!([
            {"id":"write","path":["api","cache","db"],"operation":"write","async_handoff":"cache","deadline_ms":if mode=="deadline" {Some(2)} else {None},"cache_rules":[{"node_id":"cache","capacity_entries":2,"hit_permille":0,"write_policy":"write_back","ttl_ms":if mode=="ttl" {Some(3)}else{None}}],"outages":if mode=="outage" {serde_json::json!([{"node_id":"db","start_ms":0,"end_ms":40}])} else {serde_json::json!([])},"arrival_interval_ms":100,"duration_ms":1},
            {"id":"read","path":["api","cache","db"],"operation":"read","cache_rules":[{"node_id":"cache","capacity_entries":2,"hit_permille":0,"write_policy":"write_back","ttl_ms":if mode=="ttl" {Some(3)}else{None}}],"arrival_interval_ms":100,"duration_ms":1}
        ])).unwrap();
        if mode == "entry" {
            for workload in &mut inputs.workloads {
                workload.path.remove(0);
            }
        }
        let model =
            from_graph(document, inputs).unwrap_or_else(|error| panic!("{mode}: {error:?}"));
        let report = NetworkEngine::new(model.clone()).unwrap().run();
        let cache = report
            .stations
            .iter()
            .find(|station| station.station_id == "cache")
            .unwrap()
            .cache
            .as_ref()
            .unwrap();
        let writes = cache.write_back.as_ref().unwrap();
        assert_eq!(writes.accepted, 1);
        assert_eq!(writes.pending, 0);
        assert_eq!(
            writes.completed,
            u64::from(mode == "complete" || mode == "ttl" || mode == "entry")
        );
        assert_eq!(
            writes.failed,
            u64::from(mode != "complete" && mode != "ttl" && mode != "entry")
        );
        assert_eq!(
            cache.hits, 1,
            "read sees accepted cache contents before origin completion"
        );
        assert_eq!(
            cache.entries,
            u32::from(mode != "ttl"),
            "origin failure does not roll back cache acceptance"
        );
        let producer = report.workloads[0].async_handoff.as_ref().unwrap();
        assert_eq!(producer.accepted, 1);
        assert_eq!(report.network.ingress_arrivals, 2);
        assert_eq!(report.network.in_system, 0);
        let accepted = report
            .trace
            .iter()
            .find(|event| event.kind == TraceKind::AsyncHandoff)
            .unwrap();
        assert_eq!((&*accepted.station_id, accepted.time_ms), ("cache", 1));
        assert!(
            report
                .trace
                .iter()
                .any(|event| event.kind == TraceKind::Route
                    && event.station_id == "cache"
                    && event.route_to.as_deref() == Some("db"))
        );
        if mode == "complete" {
            let mut engine = NetworkEngine::new(model.clone()).unwrap();
            while engine.step().is_some() {
                let snapshot = engine.report();
                if snapshot.workloads[1].completed == 1 {
                    let cache = snapshot
                        .stations
                        .iter()
                        .find(|station| station.station_id == "cache")
                        .unwrap()
                        .cache
                        .as_ref()
                        .unwrap();
                    assert_eq!(cache.write_back.as_ref().unwrap().pending, 1);
                    assert_eq!(snapshot.workloads[0].completed, 0);
                    assert_eq!(engine.snapshot().restore().run(), report);
                    break;
                }
            }
        }
        let mut clipped = model.clone();
        clipped.run.max_trace_events = 1;
        let clipped = NetworkEngine::new(clipped).unwrap().run();
        assert_eq!(clipped.workloads, report.workloads);
        assert_eq!(clipped.stations, report.stations);
        let mut invalid = model;
        invalid.run.workloads[0].async_handoff = None;
        assert!(
            NetworkEngine::new(invalid)
                .unwrap_err()
                .contains("write-back")
        );
    }
}

#[test]
fn broker_retention_is_one_message_across_transit_and_overlapping_attempts() {
    for service in [1, 10] {
        let document = graph(
            vec![
                node("api", NodeKind::Service, Default::default()),
                node("queue", NodeKind::Queue, Default::default()),
                node("worker", NodeKind::Worker, Default::default()),
            ],
            vec![
                edge("api", Relationship::PublishesTo, "queue"),
                edge("worker", Relationship::ConsumesFrom, "queue"),
            ],
        );
        let mut inputs = run_inputs();
        inputs.duration_ms = 100;
        inputs.jitter_ms = 0;
        inputs.service_ms = vec![
            (NodeKind::Service, 0),
            (NodeKind::Queue, 0),
            (NodeKind::Worker, service),
        ];
        inputs.workloads=serde_json::from_value(serde_json::json!([{"id":"jobs","path":["api","queue","worker"],"async_handoff":"queue","consumer_ack_delay_ms":0,"consumer_visibility_ms":5,"consumer_redelivery":{"max_redeliveries":1,"backoff_ms":1},"link_delays":[{"from":"queue","to":"worker","latency_ms":10}],"arrival_interval_ms":100,"duration_ms":1}])).unwrap();
        let model = from_graph(document, inputs).unwrap();
        let report = NetworkEngine::new(model.clone()).unwrap().run();
        let mut engine = NetworkEngine::new(model).unwrap();
        let mut observed_transit = false;
        let mut observed_late_work = false;
        while engine.step().is_some() {
            let snapshot = engine.report();
            let broker = snapshot.workloads[0].async_handoff.as_ref().unwrap();
            assert_eq!(broker.broker_retained, Some(broker.in_system));
            assert_eq!(
                snapshot
                    .stations
                    .iter()
                    .find(|station| station.station_id == "queue")
                    .unwrap()
                    .broker_retained,
                broker.broker_retained
            );
            assert!(broker.broker_retained.unwrap() <= 1);
            if broker.accepted == 1
                && snapshot
                    .trace
                    .iter()
                    .all(|event| event.station_id != "worker")
            {
                assert_eq!(broker.broker_retained, Some(1));
                observed_transit = true;
            }
            if snapshot.network.rejected == 1
                && snapshot.workloads[0]
                    .consumer_visibility
                    .as_ref()
                    .unwrap()
                    .running_expired
                    > 0
            {
                assert_eq!(broker.broker_retained, Some(0));
                observed_late_work = true;
            }
            assert_eq!(engine.snapshot().restore().run(), report);
        }
        assert!(observed_transit);
        assert_eq!(observed_late_work, service == 10);
        assert_eq!(report.network.ingress_arrivals, 1);
        assert_eq!(
            report.workloads[0]
                .async_handoff
                .as_ref()
                .unwrap()
                .broker_retained,
            Some(0)
        );
    }
}

#[test]
fn durable_broker_restart_preserves_messages_but_interrupts_unaccepted_work() {
    for mode in ["retained", "deadline", "processing", "queued"] {
        let document = graph(
            vec![
                node("api", NodeKind::Service, Default::default()),
                node("queue", NodeKind::Queue, Default::default()),
                node("worker", NodeKind::Worker, Default::default()),
            ],
            vec![
                edge("api", Relationship::PublishesTo, "queue"),
                edge("worker", Relationship::ConsumesFrom, "queue"),
            ],
        );
        let mut inputs = run_inputs();
        inputs.duration_ms = 40;
        inputs.jitter_ms = 0;
        inputs.service_ms = vec![
            (NodeKind::Service, 0),
            (
                NodeKind::Queue,
                if mode == "processing" || mode == "queued" {
                    10
                } else {
                    2
                },
            ),
            (NodeKind::Worker, 1),
        ];
        inputs.workloads=serde_json::from_value(serde_json::json!([{"id":"jobs","path":["api","queue","worker"],"async_handoff":"queue","broker_restarts":[{"node_id":"queue","start_ms":3,"end_ms":8}],"consumer_ack_delay_ms":3,"consumer_visibility_ms":5,"consumer_redelivery":{"max_redeliveries":1,"backoff_ms":1},"deadline_ms":if mode=="deadline" {Some(6)}else{None},"arrival_interval_ms":if mode=="queued" {1}else{100},"duration_ms":if mode=="queued" {2}else{1}}])).unwrap();
        let model = from_graph(document, inputs).unwrap();
        let report = NetworkEngine::new(model.clone()).unwrap().run();
        let broker = report.workloads[0].async_handoff.as_ref().unwrap();
        let restart = broker.broker_restarts.as_ref().unwrap();
        assert_eq!((restart.crashes, restart.recoveries), (1, 1));
        assert_eq!(broker.broker_retained, Some(0));
        let retained = mode == "retained" || mode == "deadline";
        assert_eq!(restart.message_survivals, u64::from(retained));
        assert_eq!(
            restart.interrupted_visits,
            if mode == "queued" {
                2
            } else {
                u64::from(!retained)
            }
        );
        assert_eq!(broker.accepted, u64::from(retained));
        assert_eq!(report.network.completed, u64::from(mode == "retained"));
        assert_eq!(
            report.network.rejected,
            if mode == "queued" {
                2
            } else {
                u64::from(mode != "retained")
            }
        );
        assert_eq!(report.network.in_system, 0);
        let queue = report
            .stations
            .iter()
            .find(|station| station.station_id == "queue")
            .unwrap();
        if !retained {
            assert_eq!(queue.busy_ms, 3);
            assert_eq!(queue.completed, 0);
            assert_eq!(queue.rejected, report.network.rejected);
        }
        if mode == "retained" {
            assert_eq!(
                report.workloads[0]
                    .consumer_visibility
                    .as_ref()
                    .unwrap()
                    .expired,
                1
            );
            assert_eq!(
                report.workloads[0]
                    .consumer_visibility
                    .as_ref()
                    .unwrap()
                    .ignored_acks,
                1
            );
            assert_eq!(
                report
                    .trace
                    .iter()
                    .find(|event| event.kind == TraceKind::JourneyEnd)
                    .unwrap()
                    .time_ms,
                12
            );
        }
        let mut stepped = NetworkEngine::new(model.clone()).unwrap();
        while stepped.step().is_some() {
            assert_eq!(stepped.snapshot().restore().run(), report);
        }
        let mut clipped = model.clone();
        clipped.run.max_trace_events = 1;
        let clipped = NetworkEngine::new(clipped).unwrap().run();
        assert_eq!(clipped.workloads, report.workloads);
        assert_eq!(clipped.stations, report.stations);
        for (start, end) in [(3, 3), (8, 3), (3, 41)] {
            let mut invalid = model.clone();
            invalid.run.workloads[0].broker_restarts[0].start_ms = start;
            invalid.run.workloads[0].broker_restarts[0].end_ms = end;
            assert!(
                NetworkEngine::new(invalid)
                    .unwrap_err()
                    .contains("broker restart")
            );
        }
        if mode == "retained" {
            let mut synchronous = model.clone();
            let workload = &mut synchronous.run.workloads[0];
            workload.async_handoff = None;
            workload.consumer_ack_delay_ms = None;
            workload.consumer_visibility_ms = None;
            workload.consumer_redelivery = None;
            let synchronous = NetworkEngine::new(synchronous).unwrap().run();
            assert_eq!(synchronous.network.completed, 1);
            assert!(synchronous.workloads[0].async_handoff.is_none());
            let queue = synchronous
                .stations
                .iter()
                .find(|station| station.station_id == "queue")
                .unwrap();
            assert_eq!(queue.broker_restarts.as_ref().unwrap().crashes, 1);
            assert_eq!(queue.broker_restarts.as_ref().unwrap().message_survivals, 0);
            assert!(queue.broker_retained.is_none());
        }
        let mut duplicate = model.clone();
        let same = duplicate.run.workloads[0].broker_restarts[0].clone();
        duplicate.run.workloads[0].broker_restarts.push(same);
        assert_eq!(
            NetworkEngine::new(duplicate).unwrap().run().workloads,
            report.workloads
        );
        let mut conflict = model.clone();
        let mut opposite = conflict.run.workloads[0].broker_restarts[0].clone();
        opposite.durable = false;
        conflict.run.workloads[0].broker_restarts.push(opposite);
        assert!(
            NetworkEngine::new(conflict)
                .unwrap_err()
                .contains("must not overlap")
        );
        let mut overlap = model.clone();
        let mut window = overlap.run.workloads[0].broker_restarts[0].clone();
        window.start_ms = 4;
        window.end_ms = 9;
        overlap.run.workloads[0].broker_restarts.push(window);
        assert!(
            NetworkEngine::new(overlap)
                .unwrap_err()
                .contains("must not overlap")
        );
        let mut ordinary = model;
        ordinary.run.workloads[0].outages = ordinary.run.workloads[0]
            .broker_restarts
            .iter()
            .map(|window| azmuth_hld_simulation::DependencyOutage {
                node_id: window.node_id.clone(),
                start_ms: window.start_ms,
                end_ms: window.end_ms,
            })
            .collect();
        ordinary.run.workloads[0].broker_restarts.clear();
        if mode == "processing" {
            let mut reuse = ordinary.clone();
            reuse.run.workloads[0].broker_restarts = reuse.run.workloads[0]
                .outages
                .iter()
                .map(|window| azmuth_hld_simulation::BrokerRestart {
                    node_id: window.node_id.clone(),
                    start_ms: window.start_ms,
                    end_ms: window.end_ms,
                    durable: true,
                })
                .collect();
            reuse.run.workloads[0].outages.clear();
            reuse.run.workloads[0].arrival_interval_ms = 8;
            reuse.run.workloads[0].duration_ms = 9;
            let reused = NetworkEngine::new(reuse).unwrap().run();
            assert_eq!((reused.network.completed, reused.network.rejected), (1, 1));
            let queue = reused
                .stations
                .iter()
                .find(|station| station.station_id == "queue")
                .unwrap();
            assert_eq!(
                (queue.completed, queue.busy_ms, queue.in_system),
                (1, 13, 0)
            );
            assert!(
                reused
                    .trace
                    .iter()
                    .any(|event| event.kind == TraceKind::JourneyEnd && event.time_ms == 22)
            );
        }
        if mode == "processing" {
            let ordinary = NetworkEngine::new(ordinary).unwrap().run();
            assert_eq!(ordinary.network.completed, 1);
            assert_eq!(
                ordinary
                    .stations
                    .iter()
                    .find(|station| station.station_id == "queue")
                    .unwrap()
                    .completed,
                1
            );
        }
    }
}

#[test]
fn volatile_broker_loss_is_terminal_but_delivered_processing_is_not_rolled_back() {
    for (mode, jobs, worker_completed, worker_rejected, busy, orphaned, ignored) in [
        ("running", 1, 1, 0, 10, 1, 1),
        ("queued", 2, 2, 0, 20, 2, 2),
        ("queued_timeout", 2, 1, 1, 10, 1, 1),
        ("ack_wait", 1, 1, 0, 1, 0, 1),
        ("transit", 1, 0, 0, 0, 0, 0),
        ("backoff", 1, 1, 0, 10, 0, 0),
        ("no_lease", 1, 1, 0, 10, 1, 1),
    ] {
        let document = graph(
            vec![
                node("api", NodeKind::Service, Default::default()),
                node("queue", NodeKind::Queue, Default::default()),
                node("worker", NodeKind::Worker, Default::default()),
            ],
            vec![
                edge("api", Relationship::PublishesTo, "queue"),
                edge("worker", Relationship::ConsumesFrom, "queue"),
            ],
        );
        let mut inputs = run_inputs();
        inputs.duration_ms = 50;
        inputs.jitter_ms = 0;
        inputs.queue_capacity = Some(1);
        inputs.service_ms = vec![
            (NodeKind::Service, 0),
            (NodeKind::Queue, 0),
            (NodeKind::Worker, if mode == "ack_wait" { 1 } else { 10 }),
        ];
        inputs.workloads=serde_json::from_value(serde_json::json!([{"id":"jobs","path":["api","queue","worker"],"async_handoff":"queue","broker_restarts":[{"node_id":"queue","start_ms":3,"end_ms":8,"durable":false}],"consumer_ack_delay_ms":if mode=="ack_wait" {10}else{0},"consumer_visibility_ms":if mode=="no_lease" {None}else{Some(if mode=="backoff" {2}else{20})},"consumer_redelivery":if mode=="no_lease" {serde_json::Value::Null}else{serde_json::json!({"max_redeliveries":1,"backoff_ms":5})},"queue_timeout_ms":if mode=="queued_timeout" {Some(5)}else{None},"link_delays":if mode=="transit" {serde_json::json!([{"from":"queue","to":"worker","latency_ms":10}])}else{serde_json::json!([])},"arrival_interval_ms":if jobs==2 {1}else{100},"duration_ms":if jobs==2 {2}else{1}}])).unwrap();
        let model = from_graph(document, inputs).unwrap();
        let report = NetworkEngine::new(model.clone()).unwrap().run();
        assert_eq!(
            (
                report.network.ingress_arrivals,
                report.network.completed,
                report.network.rejected,
                report.network.in_system
            ),
            (jobs, 0, jobs, 0),
            "{mode}"
        );
        let broker = report.workloads[0].async_handoff.as_ref().unwrap();
        let restart = broker.broker_restarts.as_ref().unwrap();
        assert_eq!(
            (
                restart.crashes,
                restart.recoveries,
                restart.message_survivals,
                restart.message_losses,
                restart.orphaned_completions,
                restart.ignored_acks
            ),
            (1, 1, 0, jobs, orphaned, ignored),
            "{mode}"
        );
        assert_eq!(broker.broker_retained, Some(0));
        assert_eq!(
            report.workloads[0].rejection_counts.broker_message_lost,
            jobs
        );
        assert_eq!(
            broker.consumer_ack.as_ref().unwrap().lost,
            u64::from(mode == "ack_wait")
        );
        let worker = report
            .stations
            .iter()
            .find(|station| station.station_id == "worker")
            .unwrap();
        assert_eq!(
            (
                worker.completed,
                worker.rejected,
                worker.busy_ms,
                worker.in_system
            ),
            (worker_completed, worker_rejected, busy, 0),
            "{mode}"
        );
        assert!(
            report
                .trace
                .iter()
                .filter(|event| event.kind == TraceKind::Rejection)
                .all(|event| event.time_ms == 3
                    && event.rejection_reason
                        == Some(azmuth_hld_simulation::RejectionReason::BrokerMessageLost)
                    && event.counts_as_station_rejection == Some(false))
        );
        let mut stepped = NetworkEngine::new(model.clone()).unwrap();
        while stepped.step().is_some() {
            assert_eq!(stepped.snapshot().restore().run(), report);
        }
        let mut clipped = model;
        clipped.run.max_trace_events = 1;
        let clipped = NetworkEngine::new(clipped).unwrap().run();
        assert_eq!(clipped.workloads, report.workloads);
        assert_eq!(clipped.stations, report.stations);
    }
}

#[test]
fn volatile_broker_loss_cancels_copy_wait_without_undoing_the_origin_commit() {
    let document = graph(
        vec![
            node("api", NodeKind::Service, Default::default()),
            node("queue", NodeKind::Queue, Default::default()),
            node("worker", NodeKind::Worker, Default::default()),
            node("primary", NodeKind::Database, Default::default()),
            node("replica", NodeKind::Database, Default::default()),
        ],
        vec![
            edge("api", Relationship::PublishesTo, "queue"),
            edge("worker", Relationship::ConsumesFrom, "queue"),
            edge("worker", Relationship::WritesTo, "primary"),
            edge("primary", Relationship::ReplicatesTo, "replica"),
        ],
    );
    let mut inputs = run_inputs();
    inputs.duration_ms = 40;
    inputs.jitter_ms = 0;
    inputs.service_ms = vec![
        (NodeKind::Service, 0),
        (NodeKind::Queue, 0),
        (NodeKind::Worker, 1),
        (NodeKind::Database, 1),
    ];
    inputs.workloads=serde_json::from_value(serde_json::json!([{"id":"writes","path":["api","queue","worker","primary"],"operation":"write","async_handoff":"queue","broker_restarts":[{"node_id":"queue","start_ms":3,"end_ms":8,"durable":false}],"write_ack_copies":2,"replication":[{"primary":"primary","replica":"replica","lag_ms":10}],"arrival_interval_ms":100,"duration_ms":1}])).unwrap();
    let report = NetworkEngine::new(from_graph(document, inputs).unwrap())
        .unwrap()
        .run();
    assert_eq!((report.network.completed, report.network.rejected), (0, 1));
    let workload = &report.workloads[0];
    assert_eq!(
        (
            workload.write_acks_pending,
            workload.write_acks_expired,
            workload.write_acks_cancelled
        ),
        (0, 0, 1)
    );
    assert_eq!(report.replication[0].applied_updates, 1);
    assert_eq!(
        report.replication[0].primary_version,
        report.replication[0].replica_version
    );
    assert_eq!(
        report
            .stations
            .iter()
            .find(|station| station.station_id == "primary")
            .unwrap()
            .completed,
        1
    );
}

#[test]
fn physical_read_quorum_waits_for_replies_and_preserves_late_work() {
    let document = graph(
        vec![
            node("api", NodeKind::Service, Default::default()),
            node("primary", NodeKind::Database, Default::default()),
            node("replica", NodeKind::Database, Default::default()),
        ],
        vec![
            edge("api", Relationship::ReadsFrom, "primary"),
            edge("api", Relationship::ReadsFrom, "replica"),
            edge("primary", Relationship::ReplicatesTo, "replica"),
        ],
    );
    for (required, outage, deadline) in [
        (1, false, None),
        (2, false, None),
        (1, true, None),
        (2, true, None),
        (2, false, Some(2)),
        (2, false, Some(5)),
        (2, false, Some(7)),
        (2, false, Some(10)),
    ] {
        let mut inputs = run_inputs();
        inputs.duration_ms = 30;
        inputs.service_ms = vec![(NodeKind::Service, 1), (NodeKind::Database, 2)];
        inputs.workloads = serde_json::from_value(serde_json::json!([{
            "id":"read", "path":["api","primary"], "operation":"read",
            "arrival_interval_ms":100, "duration_ms":1, "deadline_ms":deadline,
            "outages": if outage {serde_json::json!([{"node_id":"primary","start_ms":0,"end_ms":20}])} else {serde_json::json!([])},
            "replication":[{"primary":"primary","replica":"replica","lag_ms":0}],
            "physical_read_quorum":{"targets":["primary","replica"],"required_replies":required,"response_payload_bytes":0},
            "link_delays":[{"from":"api","to":"primary","latency_ms":3},{"from":"api","to":"replica","latency_ms":5}]
        }])).unwrap();
        let model = from_graph(document.clone(), inputs).unwrap();
        assert!(
            model
                .assumptions
                .iter()
                .any(|assumption| assumption.contains("only received successful replies"))
        );
        assert!(
            model
                .assumptions
                .iter()
                .any(|assumption| assumption.contains("directions serialize independently"))
        );
        assert!(
            model
                .assumptions
                .iter()
                .any(|assumption| assumption.contains("quorum can return stale data"))
        );
        assert!(
            !azmuth_hld_simulation::NOT_MODELLED
                .iter()
                .any(|limit| limit.contains("quorum protocols")
                    || limit.contains("round-trip time between stations is not modelled"))
        );

        if required == 1 && !outage && deadline.is_none() {
            for (targets, replies) in [
                (vec!["primary", "primary"], 1),
                (vec!["primary", "api"], 1),
                (vec!["replica"], 1),
                (vec!["primary", "replica"], 0),
                (vec!["primary", "replica"], 3),
            ] {
                let mut invalid = model.clone();
                let policy = invalid.run.workloads[0]
                    .physical_read_quorum
                    .as_mut()
                    .unwrap();
                policy.targets = targets.into_iter().map(str::to_owned).collect();
                policy.required_replies = replies;
                assert!(NetworkEngine::new(invalid).is_err());
            }
        }
        let report = NetworkEngine::new(model.clone()).unwrap().run();
        let mut stepping = NetworkEngine::new(model.clone()).unwrap();
        while stepping.step().is_some() {
            assert_eq!(stepping.snapshot().restore().run(), report);
        }
        let mut clipped_model = model;
        clipped_model.run.max_trace_events = 1;
        let clipped = NetworkEngine::new(clipped_model).unwrap().run();
        assert_eq!(clipped.workloads, report.workloads);
        assert_eq!(clipped.stations, report.stations);
        assert_eq!(clipped.links, report.links);
        let counts = report.workloads[0].physical_reads.as_ref().unwrap();
        assert_eq!(counts.started, 1);
        assert_eq!(counts.queries_sent, 2);
        assert_eq!(counts.queries_pending, 0);
        if let Some(deadline) = deadline {
            assert_eq!(counts.deadline, 1);
            assert_eq!(counts.satisfied, 0);
            assert_eq!(
                counts.queries_cancelled,
                if deadline <= 5 {
                    2
                } else if deadline == 7 {
                    1
                } else {
                    0
                }
            );
        } else {
            let complete = report
                .trace
                .iter()
                .find(|event| event.kind == TraceKind::ReadQuorumComplete)
                .unwrap();
            assert_eq!(
                complete.time_ms,
                if outage && required == 2 {
                    7
                } else if required == 1 && !outage {
                    9
                } else {
                    13
                }
            );
            assert_eq!(counts.satisfied, u64::from(!outage || required == 1));
            assert_eq!(counts.unavailable, u64::from(outage && required == 2));
            assert_eq!(counts.replies_received, 2);
            assert_eq!(counts.negative_replies, u64::from(outage));
            assert_eq!(
                counts.late_replies,
                u64::from((!outage && required == 1) || (outage && required == 2))
            );
        }
    }
}

#[test]
fn physical_read_packets_pay_serialization_and_propagation_in_each_direction() {
    let document = graph(
        vec![
            node("api", NodeKind::Service, Default::default()),
            node("db", NodeKind::Database, Default::default()),
        ],
        vec![edge("api", Relationship::ReadsFrom, "db")],
    );
    let mut inputs = run_inputs();
    inputs.duration_ms = 50;
    inputs.service_ms = vec![(NodeKind::Service, 1), (NodeKind::Database, 2)];
    inputs.workloads = serde_json::from_value(serde_json::json!([{
        "id":"read", "path":["api","db"], "operation":"read", "arrival_interval_ms":100,"duration_ms":1,
        "physical_read_quorum":{"targets":["db"],"required_replies":1,"response_payload_bytes":10},
        "link_delays":[{"from":"api","to":"db","latency_ms":3,"payload_bytes":5,"bandwidth_bytes_per_sec":1000}]
    }])).unwrap();
    let report = NetworkEngine::new(from_graph(document, inputs).unwrap())
        .unwrap()
        .run();
    // Caller ends at 1; query serializes 1..6 and arrives 9; database ends 11;
    // reply serializes 11..21 and arrives 24. Neither propagation occupies the wire.
    let end = report
        .trace
        .iter()
        .find(|event| event.kind == TraceKind::ReadQuorumComplete)
        .unwrap();
    assert_eq!(end.time_ms, 24);
    let query = report
        .trace
        .iter()
        .find(|event| event.kind == TraceKind::ReadQuerySend)
        .unwrap()
        .query
        .as_ref()
        .unwrap();
    assert_eq!(
        (
            query.transmission_start_ms,
            query.transmission_end_ms,
            query.arrival_due_ms
        ),
        (Some(1), Some(6), Some(9))
    );
    let reply = report
        .trace
        .iter()
        .find(|event| event.kind == TraceKind::ReadReplySend)
        .unwrap()
        .query
        .as_ref()
        .unwrap();
    assert_eq!(
        (
            reply.transmission_start_ms,
            reply.transmission_end_ms,
            reply.arrival_due_ms
        ),
        (Some(11), Some(21), Some(24))
    );
    assert_eq!(report.network.ingress_arrivals, 1);
    assert_eq!(report.network.completed, 1);
}

#[test]
fn physical_quorum_can_return_stale_replica_without_claiming_strong_consistency() {
    let document = graph(
        vec![
            node("writer", NodeKind::Worker, Default::default()),
            node("api", NodeKind::Service, Default::default()),
            node("primary", NodeKind::Database, Default::default()),
            node("replica", NodeKind::Database, Default::default()),
        ],
        vec![
            edge("writer", Relationship::WritesTo, "primary"),
            edge("api", Relationship::ReadsFrom, "primary"),
            edge("api", Relationship::ReadsFrom, "replica"),
            edge("primary", Relationship::ReplicatesTo, "replica"),
        ],
    );
    let mut inputs = run_inputs();
    inputs.duration_ms = 60;
    inputs.service_ms = vec![
        (NodeKind::Service, 3),
        (NodeKind::Worker, 0),
        (NodeKind::Database, 2),
    ];
    inputs.workloads=serde_json::from_value(serde_json::json!([
        {"id":"write","path":["writer","primary"],"operation":"write","partition_key":"A","arrival_interval_ms":100,"duration_ms":1,"replication":[{"primary":"primary","replica":"replica","lag_ms":20}]},
        {"id":"read","path":["api","primary"],"operation":"read","partition_key":"A","arrival_interval_ms":100,"duration_ms":1,"physical_read_quorum":{"targets":["primary","replica"],"required_replies":1,"response_payload_bytes":0},"link_delays":[{"from":"api","to":"primary","latency_ms":10},{"from":"api","to":"replica","latency_ms":3}]},
        {"id":"barrier","path":["api","primary"],"operation":"read","partition_key":"A","read_quorum_copies":1,"arrival_interval_ms":100,"duration_ms":1}
    ])).unwrap();
    let report = NetworkEngine::new(from_graph(document, inputs).unwrap())
        .unwrap()
        .run();
    assert_eq!(report.workloads[2].completed, 1);
    assert!(report.workloads[2].physical_reads.is_none());
    assert!(report.model.assumptions.iter().any(|assumption| {
        assumption.contains("physical read queries are a separate workload policy")
    }));
    let start = report
        .trace
        .iter()
        .find(|event| event.kind == TraceKind::ReadQuorumStart)
        .unwrap();
    assert_eq!(start.time_ms, 3);
    assert_eq!(start.query.as_ref().unwrap().version, Some(1));
    let end = report
        .trace
        .iter()
        .find(|event| event.kind == TraceKind::ReadQuorumComplete)
        .unwrap();
    assert_eq!(end.time_ms, 11);
    assert_eq!(end.query.as_ref().unwrap().version, Some(0));
    let counts = report.workloads[1].physical_reads.as_ref().unwrap();
    assert_eq!(counts.stale_at_start, 1);
    assert_eq!(counts.satisfied, 1);
    assert_eq!(counts.late_replies, 1);
}

#[test]
fn overlapping_quorum_reads_preserve_held_callers_and_detached_queue_timeouts() {
    let document = graph(
        vec![
            node("api", NodeKind::Service, Default::default()),
            node("blocker", NodeKind::Worker, Default::default()),
            node("primary", NodeKind::Database, Default::default()),
            node("replica", NodeKind::Database, Default::default()),
        ],
        vec![
            edge("api", Relationship::ReadsFrom, "primary"),
            edge("api", Relationship::ReadsFrom, "replica"),
            edge("blocker", Relationship::ReadsFrom, "replica"),
            edge("primary", Relationship::ReplicatesTo, "replica"),
        ],
    );
    for deadline in [None, Some(15)] {
        let mut inputs = run_inputs();
        inputs.duration_ms = 50;
        inputs.service_ms = vec![
            (NodeKind::Service, 1),
            (NodeKind::Worker, 0),
            (NodeKind::Database, 10),
        ];
        inputs.workloads = serde_json::from_value(serde_json::json!([
            {"id":"blocker","path":["blocker","replica"],"operation":"read","arrival_interval_ms":1,"duration_ms":2},
            {"id":"read","path":["api","primary"],"operation":"read","arrival_interval_ms":2,"duration_ms":3,"synchronous_callers":["api"],"queue_timeout_ms":15,"deadline_ms":deadline,
             "replication":[{"primary":"primary","replica":"replica","lag_ms":0}],
             "physical_read_quorum":{"targets":["primary","replica"],"required_replies":1,"response_payload_bytes":0},
             "link_delays":[{"from":"api","to":"replica","latency_ms":2}]}
        ])).unwrap();
        let model = from_graph(document.clone(), inputs).unwrap();
        let report = NetworkEngine::new(model.clone()).unwrap().run();
        assert!(report.network.conservation_holds());
        assert_eq!(report.network.ingress_arrivals, 4);
        assert_eq!(
            report.network.completed,
            if deadline.is_some() { 3 } else { 4 }
        );
        assert_eq!(report.network.rejected, u64::from(deadline.is_some()));
        let api = report
            .stations
            .iter()
            .find(|station| station.station_id == "api")
            .unwrap();
        assert_eq!(api.busy_ms, if deadline.is_some() { 17 } else { 22 });
        let replica = report
            .stations
            .iter()
            .find(|station| station.station_id == "replica")
            .unwrap();
        assert_eq!(replica.busy_ms, if deadline.is_some() { 20 } else { 30 });
        assert_eq!(replica.rejection_counts.queue_timeout, 1);
        let counts = report.workloads[1].physical_reads.as_ref().unwrap();
        assert_eq!(counts.started, 2);
        assert_eq!(counts.satisfied, if deadline.is_some() { 1 } else { 2 });
        assert_eq!(counts.deadline, u64::from(deadline.is_some()));
        assert_eq!(
            counts.queries_cancelled,
            if deadline.is_some() { 2 } else { 0 }
        );
        assert_eq!(counts.negative_replies, 1);
        assert_eq!(counts.late_replies, if deadline.is_some() { 1 } else { 2 });
        assert_eq!(counts.queries_pending, 0);
        let local_timeout = report
            .trace
            .iter()
            .find(|event| {
                event.kind == TraceKind::ReadQueryRejected
                    && event.rejection_reason
                        == Some(azmuth_hld_simulation::RejectionReason::QueueTimeout)
            })
            .unwrap();
        assert_eq!(local_timeout.time_ms, 18);
        let mut stepping = NetworkEngine::new(model.clone()).unwrap();
        while stepping.step().is_some() {
            assert_eq!(stepping.snapshot().restore().run(), report);
        }
        let mut clipped = model;
        clipped.run.max_trace_events = 1;
        let clipped = NetworkEngine::new(clipped).unwrap().run();
        assert_eq!(clipped.workloads, report.workloads);
        assert_eq!(clipped.stations, report.stations);
    }
}

#[test]
fn read_through_cache_fills_after_physical_quorum_and_later_hits_skip_fanout() {
    let document = graph(
        vec![
            node("cache", NodeKind::Cache, Default::default()),
            node("api", NodeKind::Service, Default::default()),
            node("db", NodeKind::Database, Default::default()),
        ],
        vec![
            edge("cache", Relationship::Calls, "api"),
            edge("api", Relationship::ReadsFrom, "db"),
        ],
    );
    let mut inputs = run_inputs();
    inputs.duration_ms = 50;
    inputs.service_ms = vec![
        (NodeKind::Cache, 1),
        (NodeKind::Service, 1),
        (NodeKind::Database, 2),
    ];
    inputs.workloads=serde_json::from_value(serde_json::json!([{
        "id":"read","path":["cache","api","db"],"operation":"read","partition_key":"A","arrival_interval_ms":20,"duration_ms":21,
        "cache_rules":[{"node_id":"cache","hit_permille":0,"capacity_entries":1}],
        "physical_read_quorum":{"targets":["db"],"required_replies":1,"response_payload_bytes":0},
        "link_delays":[{"from":"api","to":"db","latency_ms":3}]
    }])).unwrap();
    let model = from_graph(document, inputs).unwrap();
    let report = NetworkEngine::new(model.clone()).unwrap().run();
    assert!(report.network.conservation_holds());
    assert_eq!(report.network.ingress_arrivals, 2);
    assert_eq!(report.network.completed, 2);
    let ends: Vec<_> = report
        .trace
        .iter()
        .filter(|event| event.kind == TraceKind::JourneyEnd)
        .map(|event| event.time_ms)
        .collect();
    assert_eq!(ends, [10, 21]);
    let counts = report.workloads[0].physical_reads.as_ref().unwrap();
    assert_eq!(counts.started, 1);
    assert_eq!(counts.satisfied, 1);
    assert_eq!(counts.queries_sent, 1);
    let cache = report
        .stations
        .iter()
        .find(|station| station.station_id == "cache")
        .unwrap()
        .cache
        .as_ref()
        .unwrap();
    assert_eq!(cache.hits, 1);
    assert_eq!(cache.misses, 1);
    let mut stepping = NetworkEngine::new(model).unwrap();
    while stepping.step().is_some() {
        assert_eq!(stepping.snapshot().restore().run(), report);
    }
}

#[test]
fn autoscaling_that_checks_every_millisecond_for_a_day_is_refused() {
    use azmuth_hld_simulation::AutoscalePolicy;
    let mut inputs = run_inputs();
    inputs.duration_ms = 86_400_000;
    inputs.arrival_interval_ms = 86_400_000;
    inputs.autoscaling = vec![AutoscalePolicy {
        node_id: "api".into(),
        min_servers: 1,
        max_servers: 4,
        target_utilisation_permille: 700,
        interval_ms: 1,
        warmup_ms: 0,
    }];
    match from_graph(ui_002_example(), inputs) {
        Err(ModelError::RunInputOutOfBounds { field, .. }) => {
            assert_eq!(field, "autoscaling.interval_ms")
        }
        other => panic!("expected the interval to be refused, got {other:?}"),
    }
}

#[test]
fn a_run_that_outgrows_its_visit_cap_stops_and_says_so() {
    use azmuth_hld_simulation::StopReason;
    // A chain of twelve services under one arrival a millisecond for 400 s: 400 000 arrivals, each
    // making a visit per service, so well past MAX_REQUEST_VISITS before the run could finish.
    let mut nodes = vec![node("users", NodeKind::WebClient, Default::default())];
    let mut edges = Vec::new();
    for index in 0..12 {
        let name = format!("s{index}");
        nodes.push(node(&name, NodeKind::Service, Default::default()));
        let from = if index == 0 {
            "users".to_owned()
        } else {
            format!("s{}", index - 1)
        };
        edges.push(edge(&from, Relationship::Calls, &name));
    }
    let mut inputs = run_inputs();
    inputs.duration_ms = 400_000;
    inputs.arrival_interval_ms = 1;
    inputs.service_ms = vec![(NodeKind::Service, 0)];
    inputs.max_events = azmuth_hld_simulation::MAX_EVENTS;
    inputs.max_sim_time_ms = 400_000;
    let report = NetworkEngine::new(from_graph(graph(nodes, edges), inputs).expect("maps"))
        .expect("engine builds")
        .run();
    assert_eq!(report.stop, Some(StopReason::Bounded));
    // It stopped early, before every arrival was even let in.
    assert!(report.covered_ms < 400_000);
}
