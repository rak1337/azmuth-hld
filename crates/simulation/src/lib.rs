//! Azmuth HLD deterministic discrete-event simulation.
//!
//! This crate owns simulation semantics (ADR-0004): a seeded, integer-time event scheduler, a
//! service/queue model, event-derived metrics, hard budgets, cancellation and snapshot/replay.
//!
//! It is pure by construction: no wall clock, no file system, no network, no operating-system entropy
//! and no floating-point arithmetic. Every number it reports is derived from events it processed, with
//! the seed, model version and covered window reported alongside so a result can be traced and replayed.
//!
//! Deliberately excluded from this spike: deriving a model from a System Graph (no mapping is specified
//! yet), empirical or floating-point distributions, calibration, confidence intervals and persistence.

mod engine;
mod event;
mod metrics;
mod rng;
mod scenario;

pub use engine::{Engine, EngineSnapshot};
pub use event::{Event, EventKind, SimTime};
pub use metrics::{LatencyStats, Metrics, StopReason};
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
    use super::{MODEL_VERSION, domain_contract_version};

    #[test]
    fn simulation_builds_against_the_domain_contract() {
        assert_eq!(domain_contract_version(), "0.1.0");
    }

    #[test]
    fn reports_a_versioned_model() {
        assert_eq!(MODEL_VERSION, "sim-0.2.0");
    }
}
