//! Run inputs and their validation.
//!
//! A scenario is explicit: seed, model version, window, arrival process, service capacity and hard
//! budgets. Nothing is defaulted silently.

use std::error::Error;
use std::fmt;

/// Model version reported by every run. Changing engine semantics requires bumping this.
///
/// - `sim-0.2.0` changed utilisation semantics: busy time now includes service intervals that are
///   still in progress at the observation boundary, clipped to that boundary.
/// - `sim-0.3.0` added multi-station execution derived from a System Graph, the bounded event trace,
///   the bucketed per-station series and end-to-end latency (ADR-0011, ADR-0012). The single-station
///   `Scenario`/`Engine` semantics are unchanged, but every run of either path now reports `0.3.0`,
///   because the crate's model version identifies the whole simulation model rather than one engine.
pub const MODEL_VERSION: &str = "sim-0.3.0";

/// Largest server count a scenario may declare.
///
/// The engine sizes its server state from this value at construction, so the bound exists before any
/// allocation grows with caller input. It is a construction guard, not a measured memory budget.
pub const MAX_SERVERS: u32 = 10_000;

/// Longest total service time (`service_ms + jitter_ms`) a scenario may declare: one day of simulated
/// time. The bound keeps scheduling arithmetic inside the declared unit and range.
pub const MAX_SERVICE_MS: u64 = 86_400_000;

/// Why a scenario was rejected.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct ScenarioError {
    /// Offending input.
    pub field: &'static str,
    /// What is wrong with it.
    pub reason: &'static str,
}

impl fmt::Display for ScenarioError {
    fn fmt(&self, formatter: &mut fmt::Formatter<'_>) -> fmt::Result {
        write!(
            formatter,
            "invalid scenario: {} {}",
            self.field, self.reason
        )
    }
}

impl Error for ScenarioError {}

/// How requests arrive: the first at time zero, then one every `interval_ms` while inside the window.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct ArrivalSpec {
    /// Milliseconds between arrivals. Must be at least 1.
    pub interval_ms: u64,
}

impl ArrivalSpec {
    /// Number of arrivals scheduled inside a window of `duration_ms`.
    ///
    /// Arrivals occur at `0, interval, 2 * interval, ...` while strictly less than the duration.
    pub const fn count_within(self, duration_ms: u64) -> u64 {
        if self.interval_ms == 0 {
            return 0;
        }
        duration_ms.div_ceil(self.interval_ms)
    }
}

/// Service behaviour: how many servers, how long each request takes, and the jitter band.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct ServiceSpec {
    /// Number of parallel servers. Must be at least 1.
    pub servers: u32,
    /// Minimum service time in milliseconds. Must be at least 1.
    pub service_ms: u64,
    /// Additional uniform jitter in `[0, jitter_ms]` drawn per request.
    pub jitter_ms: u64,
}

/// How long the waiting line may grow.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct QueueSpec {
    /// Maximum waiting requests, or `None` for unbounded. A request that arrives at a full queue is
    /// rejected, which is the backpressure signal.
    pub capacity: Option<u32>,
}

/// Hard budgets that stop a run instead of letting it grow without bound.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct Limits {
    /// Maximum events to process.
    pub max_events: u64,
    /// Maximum simulated time in milliseconds.
    pub max_sim_time_ms: u64,
}

/// Complete inputs for one run.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Scenario {
    /// Identifier echoed into the report so a result can be traced to its inputs.
    pub id: String,
    /// Seed for every random draw in the run. The same seed and scenario replay exactly.
    pub seed: u64,
    /// Planned simulated window in milliseconds. Must be at least 1.
    pub duration_ms: u64,
    /// Arrival process.
    pub arrivals: ArrivalSpec,
    /// Service process.
    pub service: ServiceSpec,
    /// Queue bound.
    pub queue: QueueSpec,
    /// Hard budgets.
    pub limits: Limits,
}

impl Scenario {
    /// Validates every input, and that the arrivals fit inside the event budget.
    ///
    /// # Errors
    ///
    /// Returns the first [`ScenarioError`] found. Arrival counts are compared with `max_events` because
    /// every arrival is scheduled up front, so an oversized window would otherwise build a huge queue.
    pub fn validate(&self) -> Result<(), ScenarioError> {
        if self.id.trim().is_empty() {
            return Err(ScenarioError {
                field: "id",
                reason: "must not be empty",
            });
        }
        if self.duration_ms == 0 {
            return Err(ScenarioError {
                field: "duration_ms",
                reason: "must be at least 1",
            });
        }
        if self.arrivals.interval_ms == 0 {
            return Err(ScenarioError {
                field: "arrivals.interval_ms",
                reason: "must be at least 1",
            });
        }
        if self.service.servers == 0 {
            return Err(ScenarioError {
                field: "service.servers",
                reason: "must be at least 1",
            });
        }
        if self.service.servers > MAX_SERVERS {
            return Err(ScenarioError {
                field: "service.servers",
                reason: "exceeds the supported server count; the engine sizes its state from this value",
            });
        }
        if self.service.service_ms == 0 {
            return Err(ScenarioError {
                field: "service.service_ms",
                reason: "must be at least 1",
            });
        }
        let Some(longest_service) = self.service.service_ms.checked_add(self.service.jitter_ms)
        else {
            return Err(ScenarioError {
                field: "service.jitter_ms",
                reason: "service_ms plus jitter_ms overflows a 64-bit millisecond count",
            });
        };
        if longest_service > MAX_SERVICE_MS {
            return Err(ScenarioError {
                field: "service.jitter_ms",
                reason: "service_ms plus jitter_ms exceeds the supported service time",
            });
        }
        if let Some(capacity) = self.queue.capacity
            && capacity == 0
        {
            return Err(ScenarioError {
                field: "queue.capacity",
                reason: "must be at least 1 when set; omit it for an unbounded queue",
            });
        }
        if self.limits.max_events == 0 {
            return Err(ScenarioError {
                field: "limits.max_events",
                reason: "must be at least 1",
            });
        }
        if self.limits.max_sim_time_ms == 0 {
            return Err(ScenarioError {
                field: "limits.max_sim_time_ms",
                reason: "must be at least 1",
            });
        }
        let arrivals = self.arrivals.count_within(self.duration_ms);
        if arrivals > self.limits.max_events {
            return Err(ScenarioError {
                field: "arrivals.interval_ms",
                reason: "schedules more arrivals than limits.max_events allows",
            });
        }
        Ok(())
    }
}

#[cfg(test)]
mod tests {
    use super::{ArrivalSpec, Limits, MAX_SERVICE_MS, QueueSpec, Scenario, ServiceSpec};

    fn scenario() -> Scenario {
        Scenario {
            id: "unit".to_owned(),
            seed: 7,
            duration_ms: 1_000,
            arrivals: ArrivalSpec { interval_ms: 100 },
            service: ServiceSpec {
                servers: 1,
                service_ms: 50,
                jitter_ms: 0,
            },
            queue: QueueSpec { capacity: None },
            limits: Limits {
                max_events: 1_000,
                max_sim_time_ms: 10_000,
            },
        }
    }

    #[test]
    fn counts_arrivals_strictly_inside_the_window() {
        let spec = ArrivalSpec { interval_ms: 200 };
        assert_eq!(spec.count_within(2_000), 10);
        assert_eq!(spec.count_within(1_999), 10);
        assert_eq!(spec.count_within(200), 1);
        assert_eq!(ArrivalSpec { interval_ms: 0 }.count_within(100), 0);
    }

    #[test]
    fn accepts_a_coherent_scenario() {
        assert!(scenario().validate().is_ok());
    }

    #[test]
    fn rejects_each_bad_input() {
        let mut bad = scenario();
        bad.duration_ms = 0;
        assert!(bad.validate().is_err());

        let mut bad = scenario();
        bad.service.servers = 0;
        assert!(bad.validate().is_err());

        let mut bad = scenario();
        bad.queue.capacity = Some(0);
        assert!(bad.validate().is_err());

        let mut bad = scenario();
        bad.limits.max_events = 0;
        assert!(bad.validate().is_err());
    }

    #[test]
    fn rejects_arrivals_that_exceed_the_event_budget() {
        let mut bad = scenario();
        bad.limits.max_events = 5;
        let error = bad.validate().expect_err("must reject");
        assert_eq!(error.field, "arrivals.interval_ms");
    }

    #[test]
    fn rejects_a_server_count_that_would_size_the_engine_from_caller_input() {
        let mut bad = scenario();
        bad.service.servers = u32::MAX;
        let error = bad.validate().expect_err("must reject");
        assert_eq!(error.field, "service.servers");
    }

    #[test]
    fn rejects_a_service_time_that_overflows_or_exceeds_the_supported_range() {
        let mut overflowing = scenario();
        overflowing.service.service_ms = u64::MAX;
        overflowing.service.jitter_ms = 1;
        let error = overflowing.validate().expect_err("must reject");
        assert_eq!(error.field, "service.jitter_ms");

        let mut excessive = scenario();
        excessive.service.service_ms = MAX_SERVICE_MS;
        excessive.service.jitter_ms = 1;
        assert!(excessive.validate().is_err());
    }

    #[test]
    fn accepts_the_largest_supported_service_time() {
        let mut boundary = scenario();
        boundary.service.service_ms = MAX_SERVICE_MS;
        boundary.service.jitter_ms = 0;
        assert!(boundary.validate().is_ok());
    }
}
