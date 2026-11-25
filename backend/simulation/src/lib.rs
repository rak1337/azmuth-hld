//! Azmuth HLD deterministic discrete-event simulation.
//!
//! This crate owns simulation semantics (ADR-0004): a seeded, integer-time event scheduler, a
//! service/queue model, event-derived metrics, hard budgets, cancellation and snapshot/replay. Since
//! `sim-0.4.0` it also owns the mapping from a System Graph to a queueing network (ADR-0011) and the
//! bounded event trace a browser replays (ADR-0012).
//!
//! It is pure by construction: no wall clock, no file system, no network, no operating-system entropy
//! and no floating-point arithmetic. Every number it reports is derived from events it processed, with
//! the seed, model version and covered window reported alongside so a result can be traced and replayed.
//!
//! Two execution paths exist and both are supported:
//!
//! - The single-station path from SIM-001: [`Scenario`], [`Engine`], [`Metrics`]. Its semantics and its
//!   tests are unchanged.
//! - The multi-station path from SIM-002: [`model::from_graph`] derives a [`model::Network`] from a
//!   System Graph and run inputs, and [`NetworkEngine`] executes it, producing per-station metrics,
//!   network metrics, a bounded [`TraceEvent`] trace and declared time buckets.
//!
//! Deliberately excluded: empirical or floating-point distributions, calibration, confidence
//! intervals, durable persistence and any cost model. Logical contents and bounded retries are explicit opt-in workload assumptions.

mod cache;
pub use cache::{CacheMetrics, WriteBackMetrics, WriteThroughMetrics};
pub mod circuit;
pub use circuit::{CircuitMetrics, CircuitPhase};
mod capacity;
mod engine;
mod event;
mod id;
mod metrics;
pub mod model;
mod network;
mod rng;
mod scenario;
mod wire;

pub use capacity::{
    AnalysisInputs, Candidate, CapacityError, CapacityModel, CapacityReport, CapacityRunInputs,
    CapacityStation, GUIDANCE_DEFINITION, Guidance, GuidanceInputs, HEADROOM_DEFINITION, Headroom,
    KIND_CAPACITY, KindCapacity, LOAD_CONVERSION_RULE, LoadPoint, LoadRate, LoadSweep, LoadUnit,
    MAX_LOAD_VALUE, MAX_SWEEP_POINTS, PointNetwork, PointStation, Projection, RateConversion,
    SATURATION_DEFINITION, SWEEP_POINT_TRACE_EVENTS, Saturation, SweepSummary,
    THROUGHPUT_SATURATION_DEFINITION, ThroughputSaturation, analyse, kind_capacity,
    scheduled_arrivals,
};
pub use engine::{Engine, EngineSnapshot};
pub use event::{Event, EventKind, SimTime};
pub use id::Id;
pub use metrics::{LatencyStats, Metrics, StopReason};
pub use model::{
    ArrivalProcess, AutoscalePolicy, BrokerRestart, CacheRule, CacheWritePolicy,
    CircuitBreakerRule, ConsumerRedeliveryPolicy, DEFAULT_SERVICE_MS, DependencyOutage,
    FailoverRule, LinkDelay, MAX_AUTOSCALE_CHECKS, MAX_EVENTS, MAX_HOPS, MAX_INGRESS,
    MAX_JITTER_MS, MAX_ROUTES_PER_STATION, MAX_STATIONS, MAX_WORKLOAD_RULES, ModelError,
    NOT_MODELLED, Network, PhysicalReadQuorum, ReadConsistency, ReplicationRule, RequestOperation,
    RetryPolicy, Route, RunInputs, SlowTail, Station, StationRole, TrafficWindow, Workload,
    from_graph, validate_run,
};
pub use network::{
    AsyncHandoffMetrics, AutoscaleMetrics, BrokerRestartMetrics, Bucket, CacheOutcome,
    ConsumerAckMetrics, ConsumerVisibilityMetrics, KeyVisibility, LinkMetrics, MAX_REQUEST_VISITS,
    MAX_SCHEDULABLE_MS, MAX_SCHEDULER_SEQUENCE, NetworkEngine, NetworkMetrics, NetworkSnapshot,
    PhysicalReadMetrics, QueryTrace, RejectionReason, ReplicationMetrics, ShardMetrics,
    SimulationReport, StationMetrics, StationSeries, TraceEvent, TraceKind, Truncation,
    WorkloadMetrics,
};
pub use rng::SplitMix64;
pub use scenario::{
    ArrivalSpec, Limits, MAX_SERVERS, MAX_SERVICE_MS, MODEL_VERSION, QueueSpec, Scenario,
    ScenarioError, ServiceSpec,
};

/// Reports the domain contract version this crate was compiled against.
pub fn domain_contract_version() -> &'static str {
    azmuth_hld_domain::CONTRACT_VERSION
}

#[cfg(test)]
mod tests {
    use super::{MODEL_VERSION, TraceKind, domain_contract_version};

    #[test]
    fn simulation_builds_against_the_domain_contract() {
        // Anchored to the domain constant so a contract bump cannot leave this assertion stale.
        assert_eq!(
            domain_contract_version(),
            azmuth_hld_domain::CONTRACT_VERSION
        );
    }

    #[test]
    fn reports_a_versioned_model() {
        assert_eq!(MODEL_VERSION, "sim-0.4.0");
    }

    #[test]
    fn trace_kind_serializes_to_its_stable_wire_name() {
        for kind in [
            TraceKind::Arrival,
            TraceKind::Enqueue,
            TraceKind::ServiceStart,
            TraceKind::ServiceEnd,
            TraceKind::Rejection,
            TraceKind::AsyncHandoff,
            TraceKind::AdmissionWait,
            TraceKind::ConsumerAckWait,
            TraceKind::ConsumerAck,
            TraceKind::ConsumerRedelivery,
            TraceKind::ConsumerRedeliveryReady,
            TraceKind::WriteAckWait,
            TraceKind::WriteAck,
            TraceKind::Retry,
            TraceKind::CallerWait,
            TraceKind::CallerRelease,
            TraceKind::Route,
            TraceKind::JourneyEnd,
        ] {
            let encoded = serde_json::to_value(kind).expect("a trace kind serializes");
            assert_eq!(
                encoded.as_str(),
                Some(kind.as_str()),
                "the serialized form and as_str must not diverge"
            );
        }
    }
}
