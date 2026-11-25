//! Tests for the deterministic engine: analytic fixtures, conservation, replay, ordering, overload,
//! cancellation, budgets, observation boundaries and snapshot restoration.
//!
//! Every expected number in the analytic fixtures is hand-computed from the event trace, not recorded
//! from a previous run. If an implementation detail changes the arithmetic, these tests should fail.
//!
//! Busy time is measured through the observation cutoff, so a service that is still running when the
//! window ends contributes the part of its interval that falls inside the window. The backlog and
//! two-server fixtures assert exactly that.

use azmuth_hld_simulation::{
    ArrivalSpec, Engine, Event, EventKind, LatencyStats, Limits, MAX_SERVERS, Metrics, QueueSpec,
    Scenario, ServiceSpec, StopReason,
};

fn scenario(
    id: &str,
    duration_ms: u64,
    interval_ms: u64,
    servers: u32,
    service_ms: u64,
    jitter_ms: u64,
    capacity: Option<u32>,
) -> Scenario {
    Scenario {
        id: id.to_owned(),
        seed: 20_260_920,
        duration_ms,
        arrivals: ArrivalSpec { interval_ms },
        service: ServiceSpec {
            servers,
            service_ms,
            jitter_ms,
        },
        queue: QueueSpec { capacity },
        limits: Limits {
            max_events: 100_000,
            max_sim_time_ms: 1_000_000,
        },
    }
}

fn engine(scenario: Scenario) -> Engine {
    Engine::new("graph-fixture-revision", scenario).expect("scenario is valid")
}

fn run(scenario: Scenario) -> Metrics {
    engine(scenario).run()
}

fn trace(scenario: Scenario) -> Vec<Event> {
    let mut engine = engine(scenario);
    let mut events = Vec::new();
    while let Some(event) = engine.step() {
        events.push(event);
    }
    events
}

#[test]
fn single_server_without_queueing_is_exact() {
    // Arrivals every 200ms, service 100ms, one server, 2000ms window.
    // 10 arrivals at 0,200,...,1800; each starts immediately and completes 100ms later.
    let metrics = run(scenario("no-queueing", 2_000, 200, 1, 100, 0, None));

    assert_eq!(metrics.arrivals, 10);
    assert_eq!(metrics.completed, 10);
    assert_eq!(metrics.rejected, 0);
    assert_eq!(metrics.in_system, 0);
    assert_eq!(metrics.busy_ms, 1_000);
    assert_eq!(metrics.capacity_ms, 2_000);
    assert_eq!(metrics.utilisation_permille, Some(500));
    assert_eq!(
        metrics.latency,
        LatencyStats::Available {
            count: 10,
            min_ms: 100,
            median_ms: 100,
            p95_ms: 100,
            p99_ms: 100,
            p999_ms: 100,
            max_ms: 100,
        }
    );
    assert_eq!(metrics.stop, Some(StopReason::Drained));
    assert_eq!(metrics.covered_ms, 2_000);
    assert!(metrics.is_final());
    assert!(metrics.conservation_holds());
}

#[test]
fn single_server_with_backlog_is_exact() {
    // Arrivals every 100ms, service 260ms, one server, queue capacity 2, 950ms window.
    // Service ends at 260, 520 and 780; a fourth request is still being served at 950.
    // The server is therefore occupied for the whole window, which is what R01 asked for.
    let metrics = run(scenario("backlog", 950, 100, 1, 260, 0, Some(2)));

    assert_eq!(metrics.arrivals, 10);
    assert_eq!(metrics.completed, 3);
    assert_eq!(metrics.rejected, 4);
    assert_eq!(metrics.in_system, 3);
    assert_eq!(metrics.busy_ms, 950);
    assert_eq!(metrics.capacity_ms, 950);
    assert_eq!(metrics.utilisation_permille, Some(1_000));
    assert_eq!(
        metrics.latency,
        LatencyStats::Available {
            count: 3,
            min_ms: 260,
            median_ms: 420,
            p95_ms: 580,
            p99_ms: 580,
            p999_ms: 580,
            max_ms: 580,
        }
    );
    assert_eq!(metrics.stop, Some(StopReason::DurationReached));
    assert!(metrics.conservation_holds());
}

#[test]
fn two_servers_are_exact() {
    // Arrivals every 100ms, service 240ms, two servers, unbounded queue, 1000ms window.
    // Seven requests complete by 1000ms, and both servers are still occupied at the boundary:
    // one since 820ms (ends 1060ms) and one since 960ms (ends 1200ms).
    let metrics = run(scenario("two-servers", 1_000, 100, 2, 240, 0, None));

    assert_eq!(metrics.arrivals, 10);
    assert_eq!(metrics.completed, 7);
    assert_eq!(metrics.rejected, 0);
    assert_eq!(metrics.in_system, 3);
    // 1680ms of completed service plus 180ms and 40ms of unfinished service inside the window.
    assert_eq!(metrics.busy_ms, 1_900);
    assert_eq!(metrics.capacity_ms, 2_000);
    assert_eq!(metrics.utilisation_permille, Some(950));
    assert_eq!(
        metrics.latency,
        LatencyStats::Available {
            count: 7,
            min_ms: 240,
            median_ms: 280,
            p95_ms: 360,
            p99_ms: 360,
            p999_ms: 360,
            max_ms: 360,
        }
    );
    assert_eq!(metrics.stop, Some(StopReason::DurationReached));
    assert!(metrics.conservation_holds());
}

#[test]
fn tie_at_equal_timestamps_runs_the_earlier_scheduled_event_first() {
    // Arrivals every 100ms and service 100ms collide at 100, 200 and 300.
    // Arrivals are scheduled at creation, so the arrival wins the tie.
    let events = trace(scenario("ties", 300, 100, 1, 100, 0, None));

    let arrival_r1 = events
        .iter()
        .position(|event| event.kind == EventKind::Arrival { request: 1 })
        .expect("second arrival happened");
    let completion_r0 = events
        .iter()
        .position(|event| {
            event.kind
                == EventKind::ServiceEnd {
                    request: 0,
                    server: 0,
                }
        })
        .expect("first completion happened");
    assert!(
        arrival_r1 < completion_r0,
        "an arrival scheduled earlier must be processed before a completion scheduled later"
    );

    let metrics = run(scenario("ties", 300, 100, 1, 100, 0, None));
    assert_eq!(metrics.completed, 3);
    assert_eq!(metrics.rejected, 0);
    // One server busy for the whole 300ms window.
    assert_eq!(metrics.busy_ms, 300);
    assert_eq!(metrics.utilisation_permille, Some(1_000));
    assert_eq!(metrics.stop, Some(StopReason::Drained));
}

#[test]
fn overload_rejects_at_the_bound_and_conserves_requests() {
    let overloaded = scenario("overload", 500, 50, 1, 200, 0, Some(1));
    let metrics = run(overloaded.clone());

    assert_eq!(metrics.arrivals, 10);
    assert!(
        metrics.rejected > 0,
        "a capacity-1 queue must reject under overload"
    );
    assert!(metrics.conservation_holds());
    assert_eq!(metrics.latency.count(), metrics.completed);

    let trace_length = trace(overloaded).len() as u64;
    assert_eq!(metrics.events_processed, trace_length);
    assert!(metrics.events_processed > 0);
}

#[test]
fn empty_latency_samples_are_unavailable() {
    // Nothing can finish inside a 100ms window when service takes 1000ms, but the single server is
    // occupied for the entire window, so utilisation must be full rather than zero.
    let metrics = run(scenario("nothing-completes", 100, 50, 1, 1_000, 0, None));

    assert_eq!(metrics.arrivals, 2);
    assert_eq!(metrics.completed, 0);
    assert_eq!(metrics.latency, LatencyStats::Unavailable);
    assert_eq!(metrics.latency.count(), 0);
    assert_eq!(metrics.busy_ms, 100);
    assert_eq!(metrics.capacity_ms, 100);
    assert_eq!(metrics.utilisation_permille, Some(1_000));
    assert_eq!(metrics.stop, Some(StopReason::DurationReached));
    assert!(metrics.conservation_holds());
}

#[test]
fn repeated_metrics_reads_are_identical() {
    // Busy time is derived rather than accumulated per read, so reading twice cannot double count.
    let mut engine = engine(scenario("repeat", 950, 100, 1, 260, 0, Some(2)));
    let metrics = engine.run();

    assert_eq!(engine.metrics(), metrics);
    assert_eq!(engine.metrics(), metrics);
}

#[test]
fn a_running_engine_reports_a_partial_non_final_result() {
    let mut engine = engine(scenario("running", 1_000, 100, 1, 300, 0, None));
    assert!(engine.step().is_some());

    let partial = engine.metrics();
    assert_eq!(partial.stop, None);
    assert!(!partial.is_final());
    assert!(partial.events_processed > 0);

    let final_report = engine.run();
    assert!(final_report.is_final());
}

#[test]
fn cancellation_accounts_for_a_service_still_in_progress() {
    // Service 900ms, arrival every 100ms, one server: after four events the server has been occupied
    // since time 0 and the observed window ends at 200ms.
    let mut engine = engine(scenario("cancel-active", 5_000, 100, 1, 900, 0, None));
    for _ in 0..4 {
        assert!(engine.step().is_some());
    }
    let cancelled_at = engine.now();
    engine.cancel();

    let metrics = engine.run();
    assert_eq!(metrics.stop, Some(StopReason::Cancelled));
    assert_eq!(metrics.covered_ms, cancelled_at.millis());
    assert_eq!(metrics.busy_ms, cancelled_at.millis());
    assert!(metrics.conservation_holds());
}

#[test]
fn event_budget_accounts_for_a_service_still_in_progress() {
    // Four arrivals inside a 400ms window, with an event budget of four, so the run stops while the
    // first request is still being served.
    let mut limited = scenario("event-budget-active", 400, 100, 1, 300, 0, None);
    limited.limits.max_events = 4;

    let metrics = run(limited);
    assert_eq!(metrics.stop, Some(StopReason::EventBudgetExhausted));
    assert_eq!(metrics.events_processed, 4);
    // The first request has been in service since time 0; observation ends at the fourth event.
    assert_eq!(metrics.covered_ms, 200);
    assert_eq!(metrics.busy_ms, 200);
    assert!(metrics.conservation_holds());
}

#[test]
fn same_seed_replays_identical_traces_and_other_seeds_diverge() {
    let with_jitter = || scenario("replay", 1_000, 60, 2, 100, 90, None);

    let first = trace(with_jitter());
    let second = trace(with_jitter());
    assert_eq!(first, second, "the same seed must replay the same trace");
    assert_eq!(run(with_jitter()), run(with_jitter()));

    let mut other_seed = with_jitter();
    other_seed.seed = 20_260_921;
    let third = trace(other_seed);
    assert_ne!(
        first, third,
        "a different seed must produce a different trace when jitter is non-zero"
    );
}

#[test]
fn cancellation_stops_cleanly_at_a_step_boundary() {
    let mut engine = engine(scenario("cancelled", 1_000, 100, 1, 260, 0, Some(2)));
    for _ in 0..5 {
        assert!(engine.step().is_some());
    }
    let cancelled_at = engine.now();
    engine.cancel();

    let metrics = engine.run();
    assert_eq!(metrics.stop, Some(StopReason::Cancelled));
    assert_eq!(metrics.events_processed, 5);
    assert_eq!(metrics.covered_ms, cancelled_at.millis());
    assert!(metrics.conservation_holds());
}

#[test]
fn snapshot_restores_the_same_future() {
    let uninterrupted = run(scenario("snapshot", 2_000, 70, 2, 130, 40, Some(3)));

    let mut engine = engine(scenario("snapshot", 2_000, 70, 2, 130, 40, Some(3)));
    for _ in 0..7 {
        assert!(engine.step().is_some());
    }
    let snapshot = engine.snapshot();
    let stepped_then_run = engine.run();

    let mut restored = snapshot.restore();
    let restored_run = restored.run();

    assert_eq!(stepped_then_run, uninterrupted);
    assert_eq!(restored_run, uninterrupted);
}

#[test]
fn event_budget_stops_the_run() {
    let mut limited = scenario("event-budget", 1_000, 100, 1, 50, 0, None);
    limited.limits.max_events = 10;

    let metrics = run(limited);
    assert_eq!(metrics.stop, Some(StopReason::EventBudgetExhausted));
    assert_eq!(metrics.events_processed, 10);
    assert!(metrics.conservation_holds());
}

#[test]
fn simulated_time_budget_stops_the_run_at_the_budget() {
    let mut limited = scenario("time-budget", 1_000, 100, 1, 50, 0, None);
    limited.limits.max_sim_time_ms = 150;

    let metrics = run(limited);
    assert_eq!(metrics.stop, Some(StopReason::TimeBudgetExhausted));
    // The budget, not the last processed event, is the observation boundary.
    assert_eq!(metrics.covered_ms, 150);
    assert!(metrics.conservation_holds());
}

#[test]
fn a_tighter_time_budget_outranks_the_planned_window() {
    // R03: the next event exceeds both bounds. The budget is the controlling bound.
    let mut limited = scenario("budget-outranks", 100, 200, 1, 1_000, 0, None);
    limited.limits.max_sim_time_ms = 50;

    let metrics = run(limited);
    assert_eq!(metrics.stop, Some(StopReason::TimeBudgetExhausted));
    assert_eq!(metrics.covered_ms, 50);
    assert_eq!(metrics.busy_ms, 50);
}

#[test]
fn a_time_budget_between_events_still_observes_the_budget() {
    // R03: no event occurs between zero and the cutoff, so observation cannot come from the last event.
    let mut limited = scenario("budget-between-events", 1_000, 1_000, 1, 1_000, 0, None);
    limited.limits.max_sim_time_ms = 100;

    let metrics = run(limited);
    assert_eq!(metrics.stop, Some(StopReason::TimeBudgetExhausted));
    assert_eq!(metrics.covered_ms, 100);
    assert_eq!(metrics.busy_ms, 100);
    assert_eq!(metrics.completed, 0);
    assert_eq!(metrics.latency, LatencyStats::Unavailable);
}

#[test]
fn equal_limits_report_the_time_budget_and_observe_that_boundary() {
    let mut limited = scenario("equal-limits", 100, 200, 1, 1_000, 0, None);
    limited.limits.max_sim_time_ms = 100;

    let metrics = run(limited);
    assert_eq!(metrics.stop, Some(StopReason::TimeBudgetExhausted));
    assert_eq!(metrics.covered_ms, 100);
    assert_eq!(metrics.busy_ms, 100);
}

#[test]
fn an_event_exactly_on_the_cutoff_is_processed() {
    let metrics = run(scenario("boundary-event", 300, 100, 1, 100, 0, None));

    assert_eq!(metrics.arrivals, 3);
    assert_eq!(metrics.completed, 3);
    assert_eq!(metrics.stop, Some(StopReason::Drained));
    assert_eq!(metrics.covered_ms, 300);
    assert_eq!(metrics.busy_ms, 300);
}

#[test]
fn rejects_a_scenario_that_breaks_the_event_budget_at_creation() {
    let mut impossible = scenario("too-many-arrivals", 10_000, 1, 1, 50, 0, None);
    impossible.limits.max_events = 10;
    assert!(Engine::new("graph-fixture-revision", impossible).is_err());
}

#[test]
fn rejects_unsupported_service_bounds_at_creation_rather_than_panicking() {
    // R08: a full-range jitter used to reach the generator and overflow in debug builds.
    let mut full_range_jitter = scenario("full-range-jitter", 1_000, 100, 1, 1, u64::MAX, None);
    full_range_jitter.limits.max_events = 10;
    assert!(Engine::new("graph-fixture-revision", full_range_jitter).is_err());

    let mut huge_allocation = scenario("huge-servers", 1_000, 100, MAX_SERVERS + 1, 10, 0, None);
    huge_allocation.limits.max_events = 10;
    assert!(Engine::new("graph-fixture-revision", huge_allocation).is_err());
}

#[test]
fn metrics_echo_the_run_inputs_for_provenance() {
    let metrics = run(scenario("provenance", 500, 100, 1, 50, 0, None));

    assert_eq!(metrics.scenario_id, "provenance");
    assert_eq!(metrics.graph_revision, "graph-fixture-revision");
    assert_eq!(metrics.model_version, "sim-0.4.0");
    assert_eq!(metrics.seed, 20_260_920);
    assert_eq!(metrics.planned_duration_ms, 500);
}

#[test]
fn completion_ties_do_not_reserve_an_occupied_worker() {
    let mut engine = engine(scenario("worker-ownership", 1_000, 10, 1, 20, 0, None));
    let mut active = std::collections::HashSet::new();
    while let Some(event) = engine.step() {
        match event.kind {
            EventKind::ServiceStart { request, server } => {
                assert_eq!(server, 0);
                assert!(active.is_empty(), "worker already serving {active:?}");
                active.insert(request);
            }
            EventKind::ServiceEnd { request, .. } => {
                assert!(active.remove(&request));
            }
            _ => {}
        }
    }
    let metrics = engine.metrics();
    assert_eq!(metrics.completed, 50);
    assert_eq!(metrics.busy_ms, 1_000);
    assert!(metrics.conservation_holds());
}
