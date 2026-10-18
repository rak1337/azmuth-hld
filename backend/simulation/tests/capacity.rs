//! Tests for the capacity analysis: load conversion, the sweep, modelled saturation, headroom and the
//! re-simulated scaling guidance.
//!
//! Expected values are hand-computed from the derived model and the run inputs, not recorded from a
//! previous run. The UI-002 example topology is reconstructed here from the packet's table and edge
//! list so the sweep exercises the same document shape the workbench submits.

use azmuth_hld_domain::{
    DatabaseEngine, Edge, EdgeBehavior, EvictionPolicy, Graph, GraphId, LoadBalancerAlgorithm,
    Node, NodeConfiguration, NodeId, NodeKind, Provenance, QueueOrdering, Relationship, SourceKind,
    SourceRef,
};
use azmuth_hld_simulation::{
    AnalysisInputs, CapacityError, CapacityReport, CapacityRunInputs, Guidance, Headroom,
    KIND_CAPACITY, LatencyStats, LoadRate, LoadSweep, LoadUnit, MAX_SWEEP_POINTS, Saturation,
    ThroughputSaturation, analyse, kind_capacity,
};

/// Nearest-rank median of a latency sample set, or `None` when there is no sample.
fn median_of(latency: &LatencyStats) -> Option<u64> {
    match latency {
        LatencyStats::Available { median_ms, .. } => Some(*median_ms),
        LatencyStats::Unavailable => None,
    }
}

/// Nearest-rank 95th percentile of a latency sample set, or `None` when there is no sample.
fn p95_of(latency: &LatencyStats) -> Option<u64> {
    match latency {
        LatencyStats::Available { p95_ms, .. } => Some(*p95_ms),
        LatencyStats::Unavailable => None,
    }
}

fn id(value: &str) -> NodeId {
    NodeId::new(value).expect("test identifier is valid")
}

fn gid(value: &str) -> GraphId {
    GraphId::new(value).expect("test identifier is valid")
}

fn eid(value: &str) -> azmuth_hld_domain::EdgeId {
    azmuth_hld_domain::EdgeId::new(value).expect("test identifier is valid")
}

fn node(id_value: &str, kind: NodeKind, configuration: NodeConfiguration) -> Node {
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
                reference: "SIM-003 test".to_owned(),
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
        node("cdn", NodeKind::External, NodeConfiguration::default()),
        node(
            "lb",
            NodeKind::LoadBalancer,
            NodeConfiguration {
                algorithm: Some(LoadBalancerAlgorithm::RoundRobin),
                ..NodeConfiguration::default()
            },
        ),
        node(
            "api",
            NodeKind::Service,
            NodeConfiguration {
                replicas: Some(3),
                ..NodeConfiguration::default()
            },
        ),
        node(
            "cache",
            NodeKind::Cache,
            NodeConfiguration {
                eviction: Some(EvictionPolicy::Lru),
                ..NodeConfiguration::default()
            },
        ),
        node(
            "primary",
            NodeKind::Database,
            NodeConfiguration {
                engine: Some(DatabaseEngine::Postgres),
                ..NodeConfiguration::default()
            },
        ),
        node(
            "replica",
            NodeKind::Database,
            NodeConfiguration {
                engine: Some(DatabaseEngine::Postgres),
                ..NodeConfiguration::default()
            },
        ),
        node(
            "queue",
            NodeKind::Queue,
            NodeConfiguration {
                ordering: Some(QueueOrdering::Fifo),
                ..NodeConfiguration::default()
            },
        ),
        node(
            "worker",
            NodeKind::Worker,
            NodeConfiguration {
                concurrency: Some(4),
                ..NodeConfiguration::default()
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

/// A two-station chain whose ingress station is a `service`, so a server-count change is expressible
/// in the contract.
fn service_chain() -> Graph {
    let nodes = vec![
        node(
            "api",
            NodeKind::Service,
            NodeConfiguration {
                replicas: Some(1),
                ..NodeConfiguration::default()
            },
        ),
        node(
            "db",
            NodeKind::Database,
            NodeConfiguration {
                engine: Some(DatabaseEngine::Postgres),
                ..NodeConfiguration::default()
            },
        ),
    ];
    let edges = vec![edge("api", Relationship::ReadsFrom, "db")];
    graph(nodes, edges)
}

/// The run inputs every test uses: every field explicit, nothing defaulted silently.
fn run_inputs() -> CapacityRunInputs {
    CapacityRunInputs {
        id: "sim-003-test".to_owned(),
        seed: 20_260_920,
        duration_ms: 1_000,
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
    }
}

/// Run inputs for the two-station chain with the database ten times faster than the service, so the
/// `service` ingress station is the binding one and a server-count change is expressible.
fn service_chain_run() -> CapacityRunInputs {
    let mut run = run_inputs();
    run.service_ms = vec![(NodeKind::Service, 10), (NodeKind::Database, 1)];
    run
}

/// A sweep of `count` points from `start` requests per second, `step` apart.
fn per_second_sweep(start: u64, step: u64, count: usize) -> LoadSweep {
    LoadSweep::Range {
        start: LoadRate::new(start, LoadUnit::PerSecond),
        step: LoadRate::new(step, LoadUnit::PerSecond),
        count,
    }
}

fn analysis(
    threshold_permille: u32,
    latency_budget_ms: Option<u64>,
    rejection_budget: Option<u64>,
    tolerance_permille: u32,
) -> AnalysisInputs {
    AnalysisInputs {
        utilisation_threshold_permille: threshold_permille,
        latency_budget_ms,
        rejection_budget,
        tolerance_permille,
    }
}

fn report_for(
    graph: Graph,
    run: CapacityRunInputs,
    sweep: LoadSweep,
    analysis: AnalysisInputs,
) -> CapacityReport {
    analyse(graph, run, sweep, analysis).expect("the sweep runs")
}

#[test]
fn load_converts_across_units_against_round_numbers() {
    let cases = [
        (1_u64, LoadUnit::PerSecond, 1_000_u64, 3_600_u64),
        (100, LoadUnit::PerSecond, 10, 360_000),
        (10, LoadUnit::PerSecond, 100, 36_000),
        (60, LoadUnit::PerMinute, 1_000, 3_600),
        (10, LoadUnit::PerMinute, 6_000, 600),
        (3_600, LoadUnit::PerHour, 1_000, 3_600),
        (10_000, LoadUnit::PerHour, 360, 10_000),
        (1, LoadUnit::PerHour, 3_600_000, 1),
    ];
    for (value, unit, expected_interval, expected_per_hour) in cases {
        let conversion = LoadRate::new(value, unit).conversion();
        assert_eq!(
            conversion.interval_ms, expected_interval,
            "{value} {unit:?} must convert to {expected_interval}ms"
        );
        assert_eq!(
            conversion.effective_per_hour, expected_per_hour,
            "{value} {unit:?} must produce {expected_per_hour} requests per hour"
        );
        assert_eq!(conversion.requested, LoadRate::new(value, unit));
        assert_eq!(conversion.unit_ms, unit.unit_ms());
    }

    // The ceiling rule is one-directional: a rate that does not divide its unit exactly produces a
    // longer interval, so the modelled offered load never exceeds the requested rate.
    let seven = LoadRate::new(7, LoadUnit::PerSecond).conversion();
    assert_eq!(seven.interval_ms, 143, "ceil(1000 / 7) is 143ms");
    assert_eq!(seven.effective_per_hour, 25_174, "floor(3600000 / 143)");
    assert!(
        seven.effective_per_hour <= 7 * 3_600,
        "the effective rate must never exceed the requested rate"
    );
}

#[test]
fn the_example_sweep_rises_with_load_and_the_reported_knee_matches_the_first_crossing() {
    let report = report_for(
        ui_002_example(),
        run_inputs(),
        per_second_sweep(10, 10, 10),
        analysis(800, Some(500), Some(0), 50),
    );

    assert_eq!(report.points.len(), 10);
    assert_eq!(report.model.ingress_ids, ["cdn", "lb"]);
    assert_eq!(report.summary.incomplete_points, Vec::<usize>::new());
    for point in &report.points {
        assert!(
            point.conservation_holds,
            "conservation must hold at every load: {point:?}"
        );
        assert_eq!(
            point.network.ingress_arrivals,
            point.network.completed + point.network.rejected + point.network.in_system
        );
        // One ingress stream per ingress station: the aggregate rate is the per-stream rate times
        // the ingress count, and it is echoed rather than implied.
        assert_eq!(point.ingress_count, 2);
        assert_eq!(
            point.aggregate_effective_per_hour,
            point.conversion.effective_per_hour * 2
        );
    }

    // Utilisation rises monotonically with load: the maximum station utilisation over the complete
    // points never falls as the offered load increases.
    let peaks: Vec<u32> = report
        .points
        .iter()
        .filter(|point| point.complete)
        .map(|point| {
            point
                .peak_station()
                .map_or(0, |(_, utilisation)| utilisation)
        })
        .collect();
    for window in peaks.windows(2) {
        assert!(
            window[1] >= window[0],
            "utilisation must not fall as load rises: {peaks:?}"
        );
    }
    assert!(
        peaks.first().copied().unwrap_or(0) < peaks.last().copied().unwrap_or(0),
        "the sweep must show utilisation rising: {peaks:?}"
    );

    // The reported saturation load is exactly the first complete point whose peak station exceeds
    // the threshold, and it names the station and the metric that binds.
    let Saturation::Reached {
        point_index,
        binding_station,
        binding_metric,
        observed_permille,
        threshold_permille,
        definition,
        ..
    } = report.saturation
    else {
        panic!(
            "the example must saturate below 60 requests per second: {:?}",
            report.saturation
        );
    };
    let crossing = &report.points[point_index];
    let (expected_station, expected_utilisation) = crossing
        .peak_station()
        .expect("a capacity-owning station exists");
    assert_eq!(binding_station, expected_station.station_id);
    assert_eq!(binding_metric, "utilisation_permille");
    assert_eq!(observed_permille, expected_utilisation);
    assert_eq!(threshold_permille, 800);
    assert!(observed_permille > threshold_permille);
    assert!(definition.contains("modelled"));
    for earlier in report
        .points
        .iter()
        .filter(|point| point.complete && point.index < point_index)
    {
        let peak = earlier
            .peak_station()
            .map_or(0, |(_, utilisation)| utilisation);
        assert!(
            peak <= threshold_permille,
            "point {} must not exceed the threshold before the reported crossing",
            earlier.index
        );
    }

    // The sweep is a modelled knee, not a measurement: the saturation sits beside the thresholds and
    // budgets that produced it.
    assert_eq!(report.analysis.utilisation_threshold_permille, 800);
    assert_eq!(report.analysis.latency_budget_ms, Some(500));
    assert_eq!(report.analysis.rejection_budget, Some(0));
    assert_eq!(report.analysis.tolerance_permille, 50);
    assert!(
        report
            .assumptions
            .iter()
            .any(|line| line.contains("per ingress stream"))
    );
    assert!(
        report
            .assumptions
            .iter()
            .any(|line| line.contains("modelled"))
    );

    // The throughput saturation is where completed work stops rising: the modelled point at which the
    // network completes at its ceiling and the remainder queues.
    let ThroughputSaturation::Reached {
        point_index: saturation_index,
        binding_station: saturation_station,
        binding_metric: saturation_metric,
        observed_completed: saturation_completed,
        previous_completed: saturation_previous,
        definition: saturation_definition,
        ..
    } = &report.throughput_saturation
    else {
        panic!(
            "the example must stop adding completed work by 100 requests per second: {:?} completed={:?}",
            report.throughput_saturation,
            report
                .points
                .iter()
                .map(|point| (point.index, point.network.completed))
                .collect::<Vec<_>>()
        );
    };
    assert_eq!(*saturation_metric, "completed");
    assert!(saturation_definition.contains("modelled"));
    assert!(*saturation_completed <= *saturation_previous);
    let saturation_point = &report.points[*saturation_index];
    if let Some((_station, _)) = saturation_point.peak_station() {
        assert!(saturation_station.is_some(), "a peak station is named");
    }
    // Every complete point below the reported saturation added completed work.
    for earlier in report
        .points
        .iter()
        .filter(|point| point.complete && point.index < *saturation_index)
    {
        let below = report
            .points
            .iter()
            .rfind(|candidate| candidate.complete && candidate.index < earlier.index);
        if let Some(below) = below {
            assert!(
                earlier.network.completed > below.network.completed,
                "point {} did not add completed work, so the saturation should have been reported there",
                earlier.index
            );
        }
    }
}

#[test]
fn conservation_holds_at_every_load_including_loads_with_a_bounded_queue() {
    let mut run = run_inputs();
    run.queue_capacity = Some(2);
    let report = report_for(
        ui_002_example(),
        run,
        per_second_sweep(20, 20, 5),
        analysis(800, Some(5_000), Some(10_000), 50),
    );

    let mut rejected_somewhere = false;
    for point in &report.points {
        let network = &point.network;
        assert_eq!(
            network.ingress_arrivals,
            network.completed + network.rejected + network.in_system,
            "conservation must hold with a bounded queue at load {:?}",
            point.load
        );
        assert!(point.conservation_holds);
        rejected_somewhere |= network.rejected > 0;
    }
    assert!(
        rejected_somewhere,
        "a queue of two at these loads must reject something"
    );
}

#[test]
fn guidance_resimulates_the_change_and_reports_the_projected_result() {
    let report = report_for(
        service_chain(),
        service_chain_run(),
        per_second_sweep(10, 10, 10),
        analysis(800, Some(5_000), Some(0), 50),
    );

    let Guidance::Derived {
        binding_station,
        before_permille,
        candidates,
        recommended,
        inputs,
        definition,
        ..
    } = &report.guidance
    else {
        panic!("the service chain must saturate: {:?}", report.guidance);
    };
    assert_eq!(binding_station, "api");
    assert_eq!(inputs.parameters.kind.as_str(), "service");
    assert!(definition.contains("model projection"));
    assert!(recommended.is_some());

    let scale = candidates
        .iter()
        .find(|candidate| candidate.change == "add_servers")
        .expect("a service kind offers a server-count change");
    assert!(scale.expressible_in_contract);
    assert!(scale.derivation.contains("offered_work_permille"));
    assert_eq!(scale.from_servers, Some(1));
    let scaled = scale
        .projection
        .as_ref()
        .expect("the change is re-simulated");
    assert!(
        scaled.observed_utilisation_permille.unwrap_or(u32::MAX) < *before_permille,
        "{}",
        scaled.explanation
    );
    assert!(scaled.clears_threshold, "{}", scaled.explanation);
    assert!(
        scaled.within_tolerance,
        "the predicted improvement must hold: {}",
        scaled.explanation
    );
    assert_eq!(scaled.verdict, "matched");
    assert!(scaled.conservation_holds);

    let service = candidates
        .iter()
        .find(|candidate| candidate.change == "reduce_service_ms")
        .expect("a service-time change is also derived");
    let reduced = service
        .projection
        .as_ref()
        .expect("the change is re-simulated");
    assert!(reduced.improved, "{}", reduced.explanation);
    assert!(reduced.clears_threshold, "{}", reduced.explanation);
    assert_eq!(reduced.verdict, "matched", "{}", reduced.explanation);
}

#[test]
fn a_non_scalable_kind_recommends_the_service_time_its_servers_can_absorb() {
    let report = report_for(
        ui_002_example(),
        run_inputs(),
        per_second_sweep(20, 10, 5),
        analysis(700, Some(5_000), Some(0), 50),
    );

    let Guidance::Derived {
        binding_station,
        candidates,
        recommended,
        inputs,
        ..
    } = &report.guidance
    else {
        panic!("the example must saturate: {:?}", report.guidance);
    };
    // `primary` is a database: the contract declares no capacity field for it.
    assert_eq!(binding_station, "primary");
    assert!(!inputs.parameters.scalable);
    assert_eq!(inputs.parameters.expressed_as, "run service_ms");
    let index = recommended.expect("a candidate is recommended");
    assert_eq!(candidates[index].change, "reduce_service_ms");
    assert!(candidates[index].expressible_in_contract);
    // A server-count change on a kind with no declared capacity field is derived and re-simulated,
    // but the response says it is not expressible in the contract rather than implying it is.
    let scale = candidates
        .iter()
        .find(|candidate| candidate.change == "add_servers")
        .expect("a server-count change is still derived");
    assert!(!scale.expressible_in_contract);
    assert!(scale.expressed_as.contains("not expressible"));
    let projection = candidates[index]
        .projection
        .as_ref()
        .expect("the recommended change is re-simulated");
    assert!(projection.improved, "{}", projection.explanation);
    assert!(projection.clears_threshold, "{}", projection.explanation);
}

#[test]
fn headroom_reports_the_highest_load_inside_the_declared_latency_budget() {
    let report = report_for(
        ui_002_example(),
        run_inputs(),
        per_second_sweep(10, 10, 6),
        analysis(1_000, Some(120), Some(10_000), 50),
    );

    let Headroom::Found {
        point_index,
        p95_ms,
        rejected,
        ..
    } = report.headroom
    else {
        panic!(
            "a 120ms p95 budget must bind inside this sweep: {:?}",
            report.headroom
        );
    };
    let point = &report.points[point_index];
    assert!(point.complete);
    assert!(point.network.completed > 0);
    assert!(p95_ms.unwrap_or(u64::MAX) <= 120);
    assert!(rejected <= 10_000);
    // Every complete point above the reported headroom is outside the budget.
    for later in report
        .points
        .iter()
        .filter(|later| later.complete && later.index > point_index)
    {
        let over_latency = p95_of(&later.end_to_end_latency).is_none_or(|p95| p95 > 120);
        assert!(
            over_latency,
            "point {} must be outside the declared budget: {later:?}",
            later.index
        );
    }

    // A budget no point can miss is reported as the sweep's top, not as a proven ceiling.
    let generous = report_for(
        ui_002_example(),
        run_inputs(),
        per_second_sweep(10, 10, 3),
        analysis(1_000, Some(86_400_000), Some(10_000), 50),
    );
    assert!(matches!(generous.headroom, Headroom::SweepExhausted { .. }));

    // A budget no point can meet is reported as none qualified, not as zero headroom.
    let impossible = report_for(
        ui_002_example(),
        run_inputs(),
        per_second_sweep(10, 10, 3),
        analysis(1_000, Some(0), Some(0), 50),
    );
    assert!(matches!(
        impossible.headroom,
        Headroom::NoneQualified { .. }
    ));
}

#[test]
fn the_same_sweep_replays_identically() {
    let first = report_for(
        ui_002_example(),
        run_inputs(),
        per_second_sweep(10, 10, 4),
        analysis(800, Some(500), Some(0), 50),
    );
    let second = report_for(
        ui_002_example(),
        run_inputs(),
        per_second_sweep(10, 10, 4),
        analysis(800, Some(500), Some(0), 50),
    );
    assert_eq!(first, second, "the same sweep and seed must replay exactly");
}

#[test]
fn every_per_kind_parameter_is_a_table_row() {
    for kind in NodeKind::ALL {
        assert_eq!(kind_capacity(kind).kind, kind);
    }
    assert!(kind_capacity(NodeKind::Service).scalable);
    assert_eq!(
        kind_capacity(NodeKind::Service).scale_field,
        Some("replicas")
    );
    assert!(kind_capacity(NodeKind::Worker).scalable);
    assert_eq!(
        kind_capacity(NodeKind::Worker).scale_field,
        Some("concurrency")
    );
    for kind in [
        NodeKind::Database,
        NodeKind::Cache,
        NodeKind::Queue,
        NodeKind::LoadBalancer,
        NodeKind::External,
    ] {
        assert!(
            !kind_capacity(kind).scalable,
            "{kind:?} declares no capacity field in contract v0"
        );
    }
    assert_eq!(KIND_CAPACITY.len(), NodeKind::ALL.len());
}

#[test]
fn sweep_and_analysis_refusals_are_typed() {
    let graph = service_chain();
    let run = run_inputs();
    let declared = analysis(800, Some(500), Some(0), 50);

    let empty = LoadSweep::Explicit { loads: Vec::new() };
    assert_eq!(
        analyse(graph.clone(), run.clone(), empty, declared),
        Err(CapacityError::EmptySweep)
    );

    let too_many = LoadSweep::Range {
        start: LoadRate::new(1, LoadUnit::PerSecond),
        step: LoadRate::new(1, LoadUnit::PerSecond),
        count: MAX_SWEEP_POINTS + 1,
    };
    assert_eq!(
        analyse(graph.clone(), run.clone(), too_many, declared),
        Err(CapacityError::TooManyPoints {
            points: MAX_SWEEP_POINTS + 1,
            limit: MAX_SWEEP_POINTS,
        })
    );

    let zero_case = LoadSweep::Explicit {
        loads: vec![LoadRate::new(0, LoadUnit::PerSecond)],
    };
    assert_eq!(
        analyse(graph.clone(), run.clone(), zero_case, declared),
        Err(CapacityError::ZeroRate { index: 0 })
    );

    let zero_step = LoadSweep::Range {
        start: LoadRate::new(10, LoadUnit::PerSecond),
        step: LoadRate::new(0, LoadUnit::PerSecond),
        count: 3,
    };
    assert_eq!(
        analyse(graph.clone(), run.clone(), zero_step, declared),
        Err(CapacityError::ZeroStep)
    );

    let unordered = LoadSweep::Explicit {
        loads: vec![
            LoadRate::new(20, LoadUnit::PerSecond),
            LoadRate::new(10, LoadUnit::PerSecond),
        ],
    };
    assert_eq!(
        analyse(graph.clone(), run.clone(), unordered, declared),
        Err(CapacityError::SweepNotIncreasing { index: 1 })
    );

    let too_fast = LoadSweep::Explicit {
        loads: vec![LoadRate::new(u64::MAX, LoadUnit::PerHour)],
    };
    assert_eq!(
        analyse(graph.clone(), run.clone(), too_fast, declared),
        Err(CapacityError::RateOutOfBounds {
            index: 0,
            value: u64::MAX,
        })
    );

    let good = per_second_sweep(10, 10, 2);
    assert_eq!(
        analyse(
            graph.clone(),
            run.clone(),
            good.clone(),
            analysis(0, Some(500), Some(0), 50)
        ),
        Err(CapacityError::ThresholdOutOfBounds {
            threshold_permille: 0
        })
    );
    assert_eq!(
        analyse(
            graph.clone(),
            run.clone(),
            good.clone(),
            analysis(800, Some(500), Some(0), 1_001)
        ),
        Err(CapacityError::ToleranceOutOfBounds {
            tolerance_permille: 1_001
        })
    );
    assert_eq!(
        analyse(graph, run, good, analysis(800, None, None, 50)),
        Err(CapacityError::NoBudgetDeclared)
    );
}

#[test]
fn end_to_end_latency_percentiles_are_the_engines_own() {
    let report = report_for(
        ui_002_example(),
        run_inputs(),
        per_second_sweep(10, 5, 4),
        analysis(800, Some(500), Some(0), 50),
    );
    for point in &report.points {
        if let Some(p95) = p95_of(&point.end_to_end_latency) {
            assert!(p95 >= median_of(&point.end_to_end_latency).unwrap_or(0));
        }
    }
}

#[test]
fn hop_limited_cycle_endings_do_not_support_capacity_guidance() {
    let drawing = graph(
        vec![
            node("a", NodeKind::Service, Default::default()),
            node("b", NodeKind::Service, Default::default()),
        ],
        vec![
            edge("a", Relationship::Calls, "b"),
            edge("b", Relationship::Calls, "a"),
        ],
    );
    let mut run = run_inputs();
    run.ingress = vec!["a".into()];
    run.max_hops = 4;
    let report = report_for(
        drawing,
        run,
        per_second_sweep(1, 1, 2),
        analysis(800, Some(1_000), None, 10),
    );
    assert_eq!(report.summary.complete_points, 0);
    assert_eq!(report.summary.incomplete_points, vec![0, 1]);
    assert!(
        report.points.iter().all(|point| point.conservation_holds
            && !point.complete
            && point.network.completed > 0)
    );
    assert!(matches!(report.guidance, Guidance::NotApplicable { .. }));
}
