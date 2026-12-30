//! Offered load as a rate, a load sweep, modelled saturation and headroom, and derived scaling guidance.
//!
//! SIM-002 executes one run at one arrival interval. This module answers the three questions a caller
//! actually asks of that engine: **what saturates first**, **how much headroom is left**, and **what
//! single change removes the binding constraint**. Everything it reports is derived from events the
//! engine processed in the sweep; nothing is a closed-form queueing estimate and nothing is advised
//! that was not re-simulated.
//!
//! # Load is a rate, converted once per point and echoed
//!
//! A caller declares offered load in requests per second, per minute or per hour. Each point is
//! converted to the arrival interval the engine takes by `ceil(unit_ms / value)`. The ceiling is
//! deliberate and one-directional: the modelled offered load never exceeds the requested rate. The
//! conversion, and the effective rate it produces, are echoed per point so the caller sees the number
//! that was actually simulated.
//!
//! The rate is **per ingress stream**, matching the engine's arrival rule: one stream per ingress
//! station. With `n` ingress stations the aggregate offered rate is `n` times the declared rate, and
//! the report echoes both the per-stream rate and the aggregate.
//!
//! # A sweep comes from the discrete-event model or it does not exist
//!
//! Each point clones the model derived once from the graph and re-runs it at that point's interval.
//! Per-point utilisation, queue depth, rejections and end-to-end latency percentiles are the engine's
//! own aggregates. A point whose run stopped at an event or time budget rather than at the observation
//! boundary is marked incomplete and is excluded from the saturation, throughput saturation and headroom analysis,
//! because its denominator is not comparable with a complete point's.
//!
//! # A modelled knee is never presented as a measured one
//!
//! Saturation is the first swept load at which a station's utilisation **exceeds** the declared
//! threshold. It is a property of the model and the threshold, and every saturation, throughput saturation and
//! headroom result carries the definition that produced it. Guidance is derived from the binding
//! station's own measured arrivals and declared service time, is labelled a model projection, and is
//! only reported after the change was re-simulated: when the re-run does not show the predicted
//! improvement, the result says so rather than asserting the prediction.
//!
//! # Per-kind model parameters are a table
//!
//! Which capacity knob a station kind offers is [`KIND_CAPACITY`], keyed by [`NodeKind`]. A new kind is
//! a new table entry, not a new branch scattered through the analysis.

use azmuth_hld_domain::{Graph, NodeKind};
use serde::{Deserialize, Serialize};

use crate::metrics::{LatencyStats, StopReason};
use crate::model::{ModelError, Network, RunInputs, StationRole, from_graph};
use crate::network::NetworkEngine;
use crate::scenario::MAX_SERVERS;

/// Most points one sweep may declare.
///
/// This is the structural bound: the analysis expands and runs at most this many points, so one
/// request cannot demand unbounded work. Transport may declare a smaller bound of its own.
pub const MAX_SWEEP_POINTS: usize = 64;

/// Largest value one rate component may declare, in its own unit.
///
/// The bound keeps the per-hour expansion and the interval arithmetic inside `u64` without saturation.
pub const MAX_LOAD_VALUE: u64 = 1_000_000_000;
/// The same bound on a range's points, which are counted in requests per hour.
const MAX_LOAD_PER_HOUR: u64 = MAX_LOAD_VALUE * 3_600;

/// Trace events retained by one sweep point.
///
/// A point's trace is never returned, and [`crate::network`] accumulates every aggregate and bucket as
/// the event happens, so trace retention cannot change a metric (ADR-0012). Retaining one event keeps
/// the engine's own trace machinery exercised without paying for an animation buffer nobody reads.
pub const SWEEP_POINT_TRACE_EVENTS: u64 = 1;

/// The conversion rule, echoed wherever a conversion is reported.
pub const LOAD_CONVERSION_RULE: &str = "interval_ms is the ceiling of unit_ms / value, so the modelled offered load never exceeds the requested rate; the effective rate follows from the interval";

/// How a saturation, throughput saturation or headroom result is defined, echoed beside it.
pub const SATURATION_DEFINITION: &str = "the first swept load at which a station's utilisation_permille exceeds the declared threshold; a modelled knee, not a measurement of any production system";
/// Definition echoed with a throughput-saturation result.
pub const THROUGHPUT_SATURATION_DEFINITION: &str = "the first swept load at which the network's completed count does not exceed the count at the load below it: the modelled point at which adding offered load stops adding completed work, so the network is completing at its ceiling; a modelled figure, not a measurement";
/// Definition echoed with a headroom result.
pub const HEADROOM_DEFINITION: &str = "the highest swept load that completed at least one request inside the declared end-to-end p95 latency budget and the declared rejection budget; a modelled figure, not a measurement";
/// Definition echoed with a guidance result.
pub const GUIDANCE_DEFINITION: &str = "each candidate is the smallest integer server count, or the largest service time, that clears the declared threshold for the binding station; the projection is the result of re-simulating the model with that single change, and is a model projection, not a measurement or a guarantee";

/// Unit an offered load is declared in.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, schemars::JsonSchema)]
#[serde(rename_all = "snake_case")]
pub enum LoadUnit {
    /// Requests per second.
    PerSecond,
    /// Requests per minute.
    PerMinute,
    /// Requests per hour.
    PerHour,
}

impl LoadUnit {
    /// Milliseconds in one unit.
    pub const fn unit_ms(self) -> u64 {
        match self {
            Self::PerSecond => 1_000,
            Self::PerMinute => 60_000,
            Self::PerHour => 3_600_000,
        }
    }

    /// Requests per hour one request per unit equals.
    pub const fn per_hour_factor(self) -> u64 {
        match self {
            Self::PerSecond => 3_600,
            Self::PerMinute => 60,
            Self::PerHour => 1,
        }
    }

    /// Stable wire name.
    pub const fn as_str(self) -> &'static str {
        match self {
            Self::PerSecond => "per_second",
            Self::PerMinute => "per_minute",
            Self::PerHour => "per_hour",
        }
    }
}

/// One offered load: a value and the unit it is expressed in.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, schemars::JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct LoadRate {
    /// Requests per `unit`. Must be at least one.
    pub value: u64,
    /// Unit the value is expressed in.
    pub unit: LoadUnit,
}

impl LoadRate {
    /// Builds a rate.
    pub const fn new(value: u64, unit: LoadUnit) -> Self {
        Self { value, unit }
    }

    /// This rate in requests per hour, saturating rather than wrapping.
    pub const fn per_hour(self) -> u64 {
        self.value.saturating_mul(self.unit.per_hour_factor())
    }

    /// Converts this rate to the arrival interval the engine takes, echoing every term.
    pub const fn conversion(self) -> RateConversion {
        let unit_ms = self.unit.unit_ms();
        // A zero rate has no interval; validation refuses it before any conversion is used.
        let interval_ms = if self.value == 0 {
            0
        } else {
            unit_ms.div_ceil(self.value)
        };
        let effective_per_hour = if interval_ms == 0 {
            0
        } else {
            3_600_000 / interval_ms
        };
        RateConversion {
            requested: self,
            unit_ms,
            interval_ms,
            effective_per_hour,
            rounding: LOAD_CONVERSION_RULE,
        }
    }
}

/// The conversion of one offered rate into the arrival interval the engine takes.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, schemars::JsonSchema)]
pub struct RateConversion {
    /// The rate the caller declared.
    pub requested: LoadRate,
    /// Milliseconds in the declared unit.
    pub unit_ms: u64,
    /// Arrival interval handed to the engine: `ceil(unit_ms / value)`.
    pub interval_ms: u64,
    /// Requests per hour the interval actually produces, truncated.
    pub effective_per_hour: u64,
    /// The rule that produced the interval, echoed.
    pub rounding: &'static str,
}

/// A declared range of loads, or an explicit list.
///
/// A range is expanded in requests per hour: `start + i * step` for `i` in `0..count`, so a step in
/// seconds and a start in hours add without a unit conversion the caller cannot see. Each expanded
/// point is echoed in requests per hour. An explicit list is kept verbatim and must be strictly
/// increasing in requests per hour, so "the first load" and "the highest load" are well defined.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, schemars::JsonSchema)]
#[serde(tag = "kind", rename_all = "snake_case", deny_unknown_fields)]
pub enum LoadSweep {
    /// `count` points starting at `start`, each `step` above the previous.
    Range {
        /// Lowest load in the sweep.
        start: LoadRate,
        /// Amount added to reach each successive load. Must be greater than zero.
        step: LoadRate,
        /// Number of points. Must be at least one.
        count: usize,
    },
    /// The loads exactly as declared, in strictly increasing order.
    Explicit {
        /// The declared loads.
        loads: Vec<LoadRate>,
    },
}

impl LoadSweep {
    /// Number of points this sweep declares, without expanding it.
    pub fn declared_len(&self) -> usize {
        match self {
            Self::Range { count, .. } => *count,
            Self::Explicit { loads } => loads.len(),
        }
    }

    /// Expands and validates the sweep.
    ///
    /// # Errors
    ///
    /// Returns a [`CapacityError`] when the sweep is empty, longer than [`MAX_SWEEP_POINTS`], contains
    /// a zero or out-of-bounds rate, has a zero step, or is not strictly increasing.
    pub fn expand(&self) -> Result<Vec<LoadRate>, CapacityError> {
        let declared = self.declared_len();
        if declared == 0 {
            return Err(CapacityError::EmptySweep);
        }
        if declared > MAX_SWEEP_POINTS {
            return Err(CapacityError::TooManyPoints {
                points: declared,
                limit: MAX_SWEEP_POINTS,
            });
        }
        let points = match self {
            Self::Range { start, step, count } => {
                if step.per_hour() == 0 {
                    return Err(CapacityError::ZeroStep);
                }
                check_rate(0, *start)?;
                let mut points = Vec::with_capacity(*count);
                let start_per_hour = start.per_hour();
                let step_per_hour = step.per_hour();
                for index in 0..*count {
                    let per_hour =
                        start_per_hour.saturating_add(step_per_hour.saturating_mul(index as u64));
                    if per_hour == 0 {
                        return Err(CapacityError::ZeroRate { index });
                    }
                    if per_hour > MAX_LOAD_PER_HOUR {
                        return Err(CapacityError::RateOutOfBounds {
                            index,
                            value: per_hour,
                        });
                    }
                    points.push(LoadRate::new(per_hour, LoadUnit::PerHour));
                }
                points
            }
            Self::Explicit { loads } => {
                let mut previous: Option<u64> = None;
                for (index, rate) in loads.iter().enumerate() {
                    check_rate(index, *rate)?;
                    let per_hour = rate.per_hour();
                    if previous.is_some_and(|previous| per_hour <= previous) {
                        return Err(CapacityError::SweepNotIncreasing { index });
                    }
                    previous = Some(per_hour);
                }
                loads.clone()
            }
        };
        Ok(points)
    }
}

/// Validates one declared rate: at least one request, at most [`MAX_LOAD_VALUE`].
fn check_rate(index: usize, rate: LoadRate) -> Result<(), CapacityError> {
    if rate.value == 0 {
        return Err(CapacityError::ZeroRate { index });
    }
    if rate.value > MAX_LOAD_VALUE {
        return Err(CapacityError::RateOutOfBounds {
            index,
            value: rate.value,
        });
    }
    Ok(())
}

/// Which capacity knob a node kind offers, and what changing it means.
///
/// This is the per-kind parameter table the analysis reads instead of branching on kind. A new
/// [`NodeKind`] is one entry here.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, schemars::JsonSchema)]
pub struct KindCapacity {
    /// The kind this row describes.
    pub kind: NodeKind,
    /// Whether the station queues and serves, or passes through.
    pub role: &'static str,
    /// Whether the contract declares a field that raises this kind's server count.
    pub scalable: bool,
    /// The contract field that raises the server count, when one exists.
    pub scale_field: Option<&'static str>,
    /// Where a change to this kind is expressed.
    pub expressed_as: &'static str,
}

/// Per-kind capacity parameters, keyed by [`NodeKind`].
///
/// ADR-0011 derives servers from `configuration.replicas` for a `service` and
/// `configuration.concurrency` for a `worker`; no other kind declares a capacity field, so for those
/// kinds the only modelled lever is the run's declared service time.
/// Which capacity knob each station kind offers.
///
/// Every kind the contract declares has a row; the test `every_per_kind_parameter_is_a_table_row`
/// fails if one is missing, which is how the vocabulary expansion to 34 kinds was caught.
///
/// `scalable` is deliberately narrow. It means the simulation model derives that station's server
/// count from the named field, which today is true only of `service` (replicas) and `worker`
/// (concurrency). The other kinds declare capacity-shaped fields — `node_count`, `shards`,
/// `partitions`, `memory_mb`, `max_batch_size` — but the model does not use them yet, so guidance
/// for those kinds is expressed as a service-time change instead. Marking them scalable here would
/// let the analysis predict an improvement the re-simulation could not deliver.
pub const KIND_CAPACITY: [(NodeKind, KindCapacity); 34] = [
    (
        NodeKind::Service,
        KindCapacity {
            kind: NodeKind::Service,
            role: "queueing",
            scalable: true,
            scale_field: Some("replicas"),
            expressed_as: "graph node configuration.replicas",
        },
    ),
    (
        NodeKind::Worker,
        KindCapacity {
            kind: NodeKind::Worker,
            role: "queueing",
            scalable: true,
            scale_field: Some("concurrency"),
            expressed_as: "graph node configuration.concurrency",
        },
    ),
    (
        NodeKind::Database,
        KindCapacity {
            kind: NodeKind::Database,
            role: "queueing",
            scalable: false,
            scale_field: None,
            expressed_as: "run service_ms",
        },
    ),
    (
        NodeKind::Cache,
        KindCapacity {
            kind: NodeKind::Cache,
            role: "queueing",
            scalable: false,
            scale_field: None,
            expressed_as: "run service_ms",
        },
    ),
    (
        NodeKind::Queue,
        KindCapacity {
            kind: NodeKind::Queue,
            role: "queueing",
            scalable: false,
            scale_field: None,
            expressed_as: "run service_ms",
        },
    ),
    (
        NodeKind::LoadBalancer,
        KindCapacity {
            kind: NodeKind::LoadBalancer,
            role: "queueing",
            scalable: false,
            scale_field: None,
            expressed_as: "run service_ms",
        },
    ),
    (
        NodeKind::External,
        KindCapacity {
            kind: NodeKind::External,
            role: "pass_through",
            scalable: false,
            scale_field: None,
            expressed_as: "not scalable: an external node owns no capacity",
        },
    ),
    (
        NodeKind::Dns,
        KindCapacity {
            kind: NodeKind::Dns,
            role: "queueing",
            scalable: false,
            scale_field: None,
            expressed_as: "run service_ms",
        },
    ),
    (
        NodeKind::Cdn,
        KindCapacity {
            kind: NodeKind::Cdn,
            role: "queueing",
            scalable: false,
            scale_field: None,
            expressed_as: "run service_ms",
        },
    ),
    (
        NodeKind::Waf,
        KindCapacity {
            kind: NodeKind::Waf,
            role: "queueing",
            scalable: false,
            scale_field: None,
            expressed_as: "run service_ms",
        },
    ),
    (
        NodeKind::NetworkLoadBalancer,
        KindCapacity {
            kind: NodeKind::NetworkLoadBalancer,
            role: "queueing",
            scalable: false,
            scale_field: None,
            expressed_as: "run service_ms",
        },
    ),
    (
        NodeKind::ApplicationLoadBalancer,
        KindCapacity {
            kind: NodeKind::ApplicationLoadBalancer,
            role: "queueing",
            scalable: false,
            scale_field: None,
            expressed_as: "run service_ms",
        },
    ),
    (
        NodeKind::ApiGateway,
        KindCapacity {
            kind: NodeKind::ApiGateway,
            role: "queueing",
            scalable: false,
            scale_field: None,
            expressed_as: "run service_ms",
        },
    ),
    (
        NodeKind::ReverseProxy,
        KindCapacity {
            kind: NodeKind::ReverseProxy,
            role: "queueing",
            scalable: false,
            scale_field: None,
            expressed_as: "run service_ms",
        },
    ),
    (
        NodeKind::ServerlessFunction,
        KindCapacity {
            kind: NodeKind::ServerlessFunction,
            role: "queueing",
            scalable: false,
            scale_field: None,
            expressed_as: "run service_ms",
        },
    ),
    (
        NodeKind::ContainerPlatform,
        KindCapacity {
            kind: NodeKind::ContainerPlatform,
            role: "queueing",
            scalable: false,
            scale_field: None,
            expressed_as: "run service_ms",
        },
    ),
    (
        NodeKind::VirtualMachine,
        KindCapacity {
            kind: NodeKind::VirtualMachine,
            role: "queueing",
            scalable: false,
            scale_field: None,
            expressed_as: "run service_ms",
        },
    ),
    (
        NodeKind::SearchIndex,
        KindCapacity {
            kind: NodeKind::SearchIndex,
            role: "queueing",
            scalable: false,
            scale_field: None,
            expressed_as: "run service_ms",
        },
    ),
    (
        NodeKind::ObjectStorage,
        KindCapacity {
            kind: NodeKind::ObjectStorage,
            role: "queueing",
            scalable: false,
            scale_field: None,
            expressed_as: "run service_ms",
        },
    ),
    (
        NodeKind::DataWarehouse,
        KindCapacity {
            kind: NodeKind::DataWarehouse,
            role: "queueing",
            scalable: false,
            scale_field: None,
            expressed_as: "run service_ms",
        },
    ),
    (
        NodeKind::TimeSeriesStore,
        KindCapacity {
            kind: NodeKind::TimeSeriesStore,
            role: "queueing",
            scalable: false,
            scale_field: None,
            expressed_as: "run service_ms",
        },
    ),
    (
        NodeKind::VectorStore,
        KindCapacity {
            kind: NodeKind::VectorStore,
            role: "queueing",
            scalable: false,
            scale_field: None,
            expressed_as: "run service_ms",
        },
    ),
    (
        NodeKind::EventStream,
        KindCapacity {
            kind: NodeKind::EventStream,
            role: "queueing",
            scalable: false,
            scale_field: None,
            expressed_as: "run service_ms",
        },
    ),
    (
        NodeKind::PubSubTopic,
        KindCapacity {
            kind: NodeKind::PubSubTopic,
            role: "queueing",
            scalable: false,
            scale_field: None,
            expressed_as: "run service_ms",
        },
    ),
    (
        NodeKind::ModelInference,
        KindCapacity {
            kind: NodeKind::ModelInference,
            role: "queueing",
            scalable: false,
            scale_field: None,
            expressed_as: "run service_ms",
        },
    ),
    (
        NodeKind::EmbeddingService,
        KindCapacity {
            kind: NodeKind::EmbeddingService,
            role: "queueing",
            scalable: false,
            scale_field: None,
            expressed_as: "run service_ms",
        },
    ),
    (
        NodeKind::TrainingJob,
        KindCapacity {
            kind: NodeKind::TrainingJob,
            role: "queueing",
            scalable: false,
            scale_field: None,
            expressed_as: "run service_ms",
        },
    ),
    (
        NodeKind::WebClient,
        KindCapacity {
            kind: NodeKind::WebClient,
            role: "queueing",
            scalable: false,
            scale_field: None,
            expressed_as: "run service_ms",
        },
    ),
    (
        NodeKind::MobileClient,
        KindCapacity {
            kind: NodeKind::MobileClient,
            role: "queueing",
            scalable: false,
            scale_field: None,
            expressed_as: "run service_ms",
        },
    ),
    (
        NodeKind::ExternalSystem,
        KindCapacity {
            kind: NodeKind::ExternalSystem,
            role: "queueing",
            scalable: false,
            scale_field: None,
            expressed_as: "run service_ms",
        },
    ),
    (
        NodeKind::IdentityProvider,
        KindCapacity {
            kind: NodeKind::IdentityProvider,
            role: "queueing",
            scalable: false,
            scale_field: None,
            expressed_as: "run service_ms",
        },
    ),
    (
        NodeKind::Region,
        KindCapacity {
            kind: NodeKind::Region,
            role: "queueing",
            scalable: false,
            scale_field: None,
            expressed_as: "run service_ms",
        },
    ),
    (
        NodeKind::AvailabilityZone,
        KindCapacity {
            kind: NodeKind::AvailabilityZone,
            role: "queueing",
            scalable: false,
            scale_field: None,
            expressed_as: "run service_ms",
        },
    ),
    (
        NodeKind::VirtualNetwork,
        KindCapacity {
            kind: NodeKind::VirtualNetwork,
            role: "queueing",
            scalable: false,
            scale_field: None,
            expressed_as: "run service_ms",
        },
    ),
];

/// The [`KIND_CAPACITY`] row for one kind.
///
/// A kind outside the table is reported conservatively as not scalable rather than guessed at; every
/// variant of the contract's closed [`NodeKind`] is a row, so this only triggers for a wire name that
/// is not a kind.
pub fn kind_capacity(kind: NodeKind) -> KindCapacity {
    KIND_CAPACITY
        .iter()
        .find(|(declared, _)| *declared == kind)
        .map(|(_, row)| *row)
        .unwrap_or(KindCapacity {
            kind,
            role: "queueing",
            scalable: false,
            scale_field: None,
            expressed_as: "no declared capacity field",
        })
}

/// Parses a station's wire kind back to the closed [`NodeKind`].
fn node_kind_of(wire: &str) -> Option<NodeKind> {
    NodeKind::ALL.into_iter().find(|kind| kind.as_str() == wire)
}

/// Run inputs for a capacity sweep: everything [`RunInputs`] carries except the arrival interval,
/// which the load conversion supplies for every point.
///
/// The interval is deliberately absent rather than silently overridden: a request that declares one
/// is refused as unreadable, so there is no input the caller sends that the analysis ignores.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, schemars::JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct CapacityRunInputs {
    /// Identifier echoed into the report so a run can be traced to its inputs.
    pub id: String,
    /// Seed for every random draw. The same graph, inputs and seed replay exactly.
    pub seed: u64,
    /// Planned simulated window in whole milliseconds.
    pub duration_ms: u64,
    /// Service time per node kind. A kind that is absent falls back to the model default.
    pub service_ms: Vec<(NodeKind, u64)>,
    /// Uniform jitter drawn per service, in whole milliseconds.
    pub jitter_ms: u64,
    /// Waiting-request bound applied to every non-pass-through station; `None` is unbounded.
    pub queue_capacity: Option<u32>,
    /// Ingress nodes named explicitly, or empty to derive them from in-degree zero.
    pub ingress: Vec<String>,
    /// Width of one declustered reporting bucket, in whole milliseconds.
    pub bucket_ms: u64,
    /// Most stations one request may traverse before its journey is truncated.
    pub max_hops: u32,
    /// Hard budget on events processed per point.
    pub max_events: u64,
    /// Hard budget on simulated time per point.
    pub max_sim_time_ms: u64,
    /// Most trace events retained before the oldest are dropped.
    pub max_trace_events: u64,
}

impl CapacityRunInputs {
    /// Completes the inputs with the arrival interval one sweep point converts to.
    pub fn into_run_inputs(self, arrival_interval_ms: u64) -> RunInputs {
        RunInputs {
            workloads: Vec::new(),
            id: self.id,
            seed: self.seed,
            duration_ms: self.duration_ms,
            arrival_interval_ms,
            service_ms: self.service_ms,
            jitter_ms: self.jitter_ms,
            queue_capacity: self.queue_capacity,
            ingress: self.ingress,
            bucket_ms: self.bucket_ms,
            max_hops: self.max_hops,
            max_events: self.max_events,
            max_sim_time_ms: self.max_sim_time_ms,
            max_trace_events: self.max_trace_events,
            arrival_process: crate::ArrivalProcess::Even,
            slow_tail: None,
            autoscaling: Vec::new(),
        }
    }
}

/// Budgets and thresholds the capacity analysis judges the sweep against.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, schemars::JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct AnalysisInputs {
    /// Utilisation, in whole per-mille, a station must exceed to be saturated.
    pub utilisation_threshold_permille: u32,
    /// End-to-end p95 latency budget in milliseconds, or `None` for no latency budget.
    pub latency_budget_ms: Option<u64>,
    /// Most rejections one point may produce, or `None` for no rejection budget.
    pub rejection_budget: Option<u64>,
    /// How far, in per-mille, a projection may miss its prediction and still match.
    pub tolerance_permille: u32,
}

impl AnalysisInputs {
    /// Validates the declared thresholds and budgets.
    ///
    /// # Errors
    ///
    /// Returns a [`CapacityError`] when the threshold or tolerance is outside `0..=1000`, or when no
    /// budget at all was declared, which would leave headroom undefined.
    pub fn validate(&self) -> Result<(), CapacityError> {
        if self.utilisation_threshold_permille == 0 || self.utilisation_threshold_permille > 1_000 {
            return Err(CapacityError::ThresholdOutOfBounds {
                threshold_permille: self.utilisation_threshold_permille,
            });
        }
        if self.tolerance_permille > 1_000 {
            return Err(CapacityError::ToleranceOutOfBounds {
                tolerance_permille: self.tolerance_permille,
            });
        }
        if self.latency_budget_ms.is_none() && self.rejection_budget.is_none() {
            return Err(CapacityError::NoBudgetDeclared);
        }
        Ok(())
    }

    /// Reports whether a point is inside the declared latency budget.
    fn latency_within_budget(&self, latency: &LatencyStats) -> bool {
        match self.latency_budget_ms {
            None => true,
            Some(budget) => match latency {
                LatencyStats::Unavailable => false,
                LatencyStats::Available { p95_ms, .. } => *p95_ms <= budget,
            },
        }
    }

    /// Reports whether a point is inside the declared rejection budget.
    fn rejections_within_budget(&self, rejected: u64) -> bool {
        self.rejection_budget
            .is_none_or(|budget| rejected <= budget)
    }
}

/// Why a capacity sweep was refused.
///
/// Every variant is a distinct typed refusal and none is reported as a successful analysis.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum CapacityError {
    /// The graph could not be mapped, or the run inputs are invalid.
    Model(ModelError),
    /// The sweep declares no points.
    EmptySweep,
    /// The sweep declares more points than [`MAX_SWEEP_POINTS`].
    TooManyPoints {
        /// Points declared.
        points: usize,
        /// Points allowed.
        limit: usize,
    },
    /// A declared rate is zero, so it has no arrival interval.
    ZeroRate {
        /// Point index the rate occupies.
        index: usize,
    },
    /// A range's step is zero, so the sweep would repeat one load.
    ZeroStep,
    /// A declared rate is larger than [`MAX_LOAD_VALUE`].
    RateOutOfBounds {
        /// Point index the rate occupies.
        index: usize,
        /// Value declared.
        value: u64,
    },
    /// An explicit list is not strictly increasing in requests per hour.
    SweepNotIncreasing {
        /// Index at which the order breaks.
        index: usize,
    },
    /// The utilisation threshold is outside `1..=1000` per-mille.
    ThresholdOutOfBounds {
        /// Threshold declared.
        threshold_permille: u32,
    },
    /// The tolerance is outside `0..=1000` per-mille.
    ToleranceOutOfBounds {
        /// Tolerance declared.
        tolerance_permille: u32,
    },
    /// Neither a latency budget nor a rejection budget was declared.
    NoBudgetDeclared,
    /// The derived model could not be executed.
    EngineRefused {
        /// Why the engine refused it.
        message: String,
    },
}

impl std::fmt::Display for CapacityError {
    fn fmt(&self, formatter: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        match self {
            Self::Model(error) => write!(formatter, "{error}"),
            Self::EmptySweep => formatter.write_str("the sweep declares no points"),
            Self::TooManyPoints { points, limit } => {
                write!(formatter, "the sweep declares {points} points, more than {limit}")
            }
            Self::ZeroRate { index } => {
                write!(formatter, "sweep point {index} declares a zero rate")
            }
            Self::ZeroStep => formatter.write_str("the sweep step must be greater than zero"),
            Self::RateOutOfBounds { index, value } => write!(
                formatter,
                "sweep point {index} declares rate {value}, more than {MAX_LOAD_VALUE}"
            ),
            Self::SweepNotIncreasing { index } => write!(
                formatter,
                "sweep point {index} is not above the point before it; a sweep must be strictly increasing"
            ),
            Self::ThresholdOutOfBounds {
                threshold_permille,
            } => write!(
                formatter,
                "utilisation_threshold_permille {threshold_permille} is outside 1..=1000"
            ),
            Self::ToleranceOutOfBounds { tolerance_permille } => write!(
                formatter,
                "tolerance_permille {tolerance_permille} is outside 0..=1000"
            ),
            Self::NoBudgetDeclared => formatter.write_str(
                "declare latency_budget_ms, rejection_budget, or both; headroom is undefined without one",
            ),
            Self::EngineRefused { message } => {
                write!(formatter, "the derived model could not be executed: {message}")
            }
        }
    }
}

impl std::error::Error for CapacityError {}

/// Per-station summary of one swept load.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, schemars::JsonSchema)]
pub struct PointStation {
    /// Station index in the derived model's station order.
    pub station: usize,
    /// Node identifier.
    pub station_id: String,
    /// Busy time over capacity in whole per-mille, or `None` for a pass-through station.
    pub utilisation_permille: Option<u32>,
    /// Largest waiting-request count observed at this station.
    pub max_queue_depth: u64,
    /// Requests that arrived at this station.
    pub arrivals: u64,
    /// Requests that completed service here.
    pub completed: u64,
    /// Requests refused here because the queue was full.
    pub rejected: u64,
    /// Requests arrived, not completed and not rejected, when the run stopped.
    pub in_system: u64,
}

/// Network totals for one swept load.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, schemars::JsonSchema)]
pub struct PointNetwork {
    /// Requests that entered at an ingress.
    pub ingress_arrivals: u64,
    /// Request-arrivals summed over every station.
    pub arrivals: u64,
    /// Requests that finished their journey.
    pub completed: u64,
    /// Requests refused at a full queue.
    pub rejected: u64,
    /// Requests still in the system when the run stopped.
    pub in_system: u64,
    /// Busy time over capacity across the network, in whole per-mille.
    pub utilisation_permille: Option<u32>,
}

/// Everything one swept load reported.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, schemars::JsonSchema)]
pub struct LoadPoint {
    /// Position of this load in the sweep.
    pub index: usize,
    /// The declared load, echoed.
    pub load: LoadRate,
    /// The conversion to an arrival interval, echoed.
    pub conversion: RateConversion,
    /// Ingress streams the rate applies to, one per ingress station.
    pub ingress_count: u64,
    /// Aggregate effective offered rate across every ingress stream, per hour.
    pub aggregate_effective_per_hour: u64,
    /// Network totals.
    pub network: PointNetwork,
    /// Per-station summaries in station order.
    pub stations: Vec<PointStation>,
    /// End-to-end latency over the requests that finished a journey.
    pub end_to_end_latency: LatencyStats,
    /// Whether `ingress_arrivals == completed + rejected + in_system` for this point.
    pub conservation_holds: bool,
    /// Whether the run reached the observation boundary rather than stopping at a budget.
    pub complete: bool,
    /// Why the run stopped.
    pub stop: Option<StopReason>,
    /// The observation boundary in milliseconds.
    pub covered_ms: u64,
    /// Events processed.
    pub events_processed: u64,
}

impl LoadPoint {
    /// The station the engine reports as the most utilised, ties going to the lower station index.
    pub fn peak_station(&self) -> Option<(&PointStation, u32)> {
        self.stations
            .iter()
            .filter_map(|station| {
                station
                    .utilisation_permille
                    .map(|utilisation| (station, utilisation))
            })
            .max_by_key(|(station, utilisation)| (*utilisation, std::cmp::Reverse(station.station)))
    }
}

/// The result of the saturation search.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, schemars::JsonSchema)]
#[serde(tag = "status", rename_all = "snake_case")]
pub enum Saturation {
    /// A station exceeded the threshold at this load.
    Reached {
        /// Position of the crossing load in the sweep.
        point_index: usize,
        /// The crossing load.
        load: LoadRate,
        /// The arrival interval the crossing load converts to.
        interval_ms: u64,
        /// Station that first exceeded the threshold.
        binding_station: String,
        /// Metric that made it binding.
        binding_metric: &'static str,
        /// Value the station reported.
        observed_permille: u32,
        /// Threshold the station exceeded.
        threshold_permille: u32,
        /// How the crossing is defined.
        definition: &'static str,
    },
    /// No complete point in the sweep exceeded the threshold.
    NotReached {
        /// Threshold that was not exceeded.
        threshold_permille: u32,
        /// Highest station utilisation any complete point reported.
        highest_observed_permille: u32,
        /// How the crossing is defined.
        definition: &'static str,
    },
}

/// The result of the throughput-saturation search: where the network stops completing more work.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, schemars::JsonSchema)]
#[serde(tag = "status", rename_all = "snake_case")]
pub enum ThroughputSaturation {
    /// Completed work stopped rising at this load.
    Reached {
        /// Position of the saturation load in the sweep.
        point_index: usize,
        /// The saturation load.
        load: LoadRate,
        /// The arrival interval the saturation load converts to.
        interval_ms: u64,
        /// Station the sweep reports as the peak-utilisation station at this load, when one exists.
        binding_station: Option<String>,
        /// Metric that makes it binding.
        binding_metric: &'static str,
        /// Requests the network completed at this load.
        observed_completed: u64,
        /// Requests it completed at the load below.
        previous_completed: u64,
        /// How the saturation is defined.
        definition: &'static str,
    },
    /// Every complete point in the swept range completed more work than the point below it.
    NotReached {
        /// Requests the network completed at the highest complete load.
        highest_observed_completed: u64,
        /// How the saturation is defined.
        definition: &'static str,
    },
}

/// The result of the headroom search.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, schemars::JsonSchema)]
#[serde(tag = "status", rename_all = "snake_case")]
pub enum Headroom {
    /// The highest swept load inside the declared budgets.
    Found {
        /// Position of the qualifying load in the sweep.
        point_index: usize,
        /// The qualifying load.
        load: LoadRate,
        /// The arrival interval the qualifying load converts to.
        interval_ms: u64,
        /// End-to-end p95 latency the point reported, when it had samples.
        p95_ms: Option<u64>,
        /// Rejections the point reported.
        rejected: u64,
        /// How headroom is defined.
        definition: &'static str,
    },
    /// Every complete point was inside the budgets, so the sweep's top is the highest tested load,
    /// not a proven ceiling.
    SweepExhausted {
        /// Position of the highest complete load in the sweep.
        point_index: usize,
        /// The highest tested load.
        load: LoadRate,
        /// The arrival interval it converts to.
        interval_ms: u64,
        /// End-to-end p95 latency the point reported, when it had samples.
        p95_ms: Option<u64>,
        /// Rejections the point reported.
        rejected: u64,
        /// How headroom is defined.
        definition: &'static str,
    },
    /// No complete point was inside both declared budgets.
    NoneQualified {
        /// Points that were complete and therefore considered.
        qualifying_points: usize,
        /// How headroom is defined.
        definition: &'static str,
    },
}

/// One scaling candidate: the smallest change of its kind that clears the threshold.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, schemars::JsonSchema)]
pub struct Candidate {
    /// `add_servers` or `reduce_service_ms`.
    pub change: &'static str,
    /// Server count before the change, for a server change.
    pub from_servers: Option<u32>,
    /// Server count after the change, for a server change.
    pub to_servers: Option<u32>,
    /// Service time before the change, for a service-time change.
    pub from_service_ms: Option<u64>,
    /// Service time after the change, for a service-time change.
    pub to_service_ms: Option<u64>,
    /// The arithmetic that produced the change, with the numbers it used.
    pub derivation: String,
    /// Utilisation the change is predicted to produce, in whole per-mille.
    pub predicted_utilisation_permille: u64,
    /// Whether the contract declares a field that expresses this change.
    pub expressible_in_contract: bool,
    /// Where the change is expressed.
    pub expressed_as: &'static str,
    /// The re-simulated result, when the change was projected.
    pub projection: Option<Projection>,
    /// Why the change could not be projected, when it could not.
    pub note: Option<String>,
}

/// The re-simulated result of applying one candidate at the binding load.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, schemars::JsonSchema)]
pub struct Projection {
    /// Utilisation the binding station reported after the change.
    pub observed_utilisation_permille: Option<u32>,
    /// End-to-end p95 latency after the change, when it had samples.
    pub observed_p95_ms: Option<u64>,
    /// Requests that finished a journey after the change.
    pub observed_completed: u64,
    /// Requests rejected after the change.
    pub observed_rejected: u64,
    /// Whether the projected run conserved requests.
    pub conservation_holds: bool,
    /// Whether the projected utilisation is strictly below the pre-change value.
    pub improved: bool,
    /// Whether the projected utilisation is at or below the declared threshold.
    pub clears_threshold: bool,
    /// Whether the projected utilisation is at or below the prediction plus the tolerance.
    pub within_tolerance: bool,
    /// `matched`, `did_not_match` or `not_projected`.
    pub verdict: &'static str,
    /// Why the verdict is what it is, with the numbers.
    pub explanation: String,
}

/// Inputs the guidance derived each candidate from.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, schemars::JsonSchema)]
pub struct GuidanceInputs {
    /// Station-arrivals the binding point measured.
    pub station_arrivals: u64,
    /// Observation boundary the measurement covers.
    pub covered_ms: u64,
    /// Service time the model declares for the binding station.
    pub service_ms: u64,
    /// Servers the model declares for the binding station.
    pub servers: u32,
    /// Offered work in per-mille of one server's capacity: `ceil(arrivals * service_ms * 1000 / covered_ms)`.
    pub offered_work_permille: u64,
    /// The per-kind parameter row used.
    pub parameters: KindCapacity,
}

/// The result of the scaling-guidance derivation.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, schemars::JsonSchema)]
#[serde(tag = "status", rename_all = "snake_case")]
pub enum Guidance {
    /// No constraint was found to remove, so no change was derived.
    NotApplicable {
        /// Why no guidance was derived.
        reason: &'static str,
        /// How guidance is defined.
        definition: &'static str,
    },
    /// One or more candidates, each re-simulated.
    Derived {
        /// Position of the load the guidance was derived at.
        point_index: usize,
        /// The load the guidance was derived at.
        load: LoadRate,
        /// The arrival interval it converts to.
        interval_ms: u64,
        /// Station the constraint binds at.
        binding_station: String,
        /// Kind of the binding station.
        binding_kind: &'static str,
        /// Metric that binds.
        binding_metric: &'static str,
        /// Utilisation before the change.
        before_permille: u32,
        /// Threshold the change must clear.
        threshold_permille: u32,
        /// Inputs every candidate was derived from.
        inputs: Box<GuidanceInputs>,
        /// Candidates, in the order they were derived.
        candidates: Vec<Candidate>,
        /// Index of the recommended candidate, when one is recommended.
        recommended: Option<usize>,
        /// Why that candidate is recommended.
        recommended_reason: &'static str,
        /// How guidance is defined.
        definition: &'static str,
    },
}

/// One station as the capacity report describes the model.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, schemars::JsonSchema)]
pub struct CapacityStation {
    /// Station index.
    pub station: usize,
    /// Node identifier.
    pub station_id: String,
    /// Node kind, as its stable wire name.
    pub kind: &'static str,
    /// Queueing or pass-through.
    pub role: StationRole,
    /// Parallel servers the model declares.
    pub servers: u32,
    /// Service time the model declares.
    pub service_ms: u64,
    /// The per-kind parameter row that applies.
    pub parameters: KindCapacity,
}

/// The derived model the sweep executed, as the capacity report echoes it.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, schemars::JsonSchema)]
pub struct CapacityModel {
    /// Stations in station order.
    pub stations: Vec<CapacityStation>,
    /// Ingress station indices, in station order.
    pub ingress: Vec<usize>,
    /// Ingress node identifiers.
    pub ingress_ids: Vec<String>,
    /// The per-kind capacity parameter table.
    pub kind_parameters: Vec<KindCapacity>,
    /// The mapping assumptions the base model declared.
    pub assumptions: Vec<String>,
    /// What the base model does not model.
    pub not_modelled: Vec<&'static str>,
}

/// Counts over the sweep, so a caller can see how many points the analysis used.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, schemars::JsonSchema)]
pub struct SweepSummary {
    /// Points declared and run.
    pub points: usize,
    /// Points that reached the observation boundary.
    pub complete_points: usize,
    /// Positions excluded by a processing budget or hop-limited workflow endings.
    pub incomplete_points: Vec<usize>,
    /// Request-arrivals scheduled across the whole sweep.
    pub total_scheduled_arrivals: u64,
}

/// Everything one capacity sweep reports.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, schemars::JsonSchema)]
pub struct CapacityReport {
    /// Graph identifier, echoed for provenance.
    pub graph_id: String,
    /// Graph revision, echoed for provenance.
    pub revision: String,
    /// Contract version of the document that produced the model.
    pub contract_version: String,
    /// Model version that executed the sweep.
    pub model_version: &'static str,
    /// Seed every point used.
    pub seed: u64,
    /// Run inputs the sweep used, without an arrival interval; each point echoes its own.
    pub run: CapacityRunInputs,
    /// The sweep as declared.
    pub sweep: LoadSweep,
    /// The thresholds and budgets as declared.
    pub analysis: AnalysisInputs,
    /// The derived model, summarised.
    pub model: CapacityModel,
    /// Counts over the sweep.
    pub summary: SweepSummary,
    /// One result per swept load, in sweep order.
    pub points: Vec<LoadPoint>,
    /// The modelled saturation point.
    pub saturation: Saturation,
    /// The modelled throughput saturation: where the network stops completing work it is offered.
    pub throughput_saturation: ThroughputSaturation,
    /// The modelled headroom.
    pub headroom: Headroom,
    /// The derived scaling guidance.
    pub guidance: Guidance,
    /// Every assumption this analysis adds on top of the mapping's own.
    pub assumptions: Vec<String>,
    /// What is explicitly not modelled.
    pub not_modelled: Vec<&'static str>,
}

/// Runs a declared load sweep over a graph and reports capacity, saturation, headroom and guidance.
///
/// Each point clones the model derived once from the graph, overrides only its arrival interval, and
/// runs the discrete-event engine. No metric is computed anywhere but from the engine's own report.
///
/// # Errors
///
/// Returns a [`CapacityError`] when the sweep, the thresholds or the run inputs are invalid, or when
/// the graph cannot be mapped. A refused sweep runs nothing.
pub fn analyse(
    graph: Graph,
    run: CapacityRunInputs,
    sweep: LoadSweep,
    analysis: AnalysisInputs,
) -> Result<CapacityReport, CapacityError> {
    analysis.validate()?;
    let points = sweep.expand()?;
    let first = points.first().copied().ok_or(CapacityError::EmptySweep)?;
    let first_interval = first.conversion().interval_ms;
    let network = from_graph(graph, run.clone().into_run_inputs(first_interval))
        .map_err(CapacityError::Model)?;

    let ingress_count = network.ingress.len() as u64;
    let mut results = Vec::with_capacity(points.len());
    let mut total_scheduled: u64 = 0;
    for (index, load) in points.iter().enumerate() {
        let point = run_point(&network, index, *load)?;
        total_scheduled = total_scheduled.saturating_add(scheduled_arrivals(
            run.duration_ms,
            point.conversion.interval_ms,
            ingress_count,
        ));
        results.push(point);
    }

    let complete_points = results.iter().filter(|point| point.complete).count();
    let incomplete_points: Vec<usize> = results
        .iter()
        .filter(|point| !point.complete)
        .map(|point| point.index)
        .collect();
    let summary = SweepSummary {
        points: results.len(),
        complete_points,
        incomplete_points,
        total_scheduled_arrivals: total_scheduled,
    };

    let saturation = saturation(&results, analysis.utilisation_threshold_permille);
    let throughput_saturation = throughput_saturation(&results);
    let headroom = headroom(&results, &analysis);
    let guidance = guidance(&network, &results, &saturation, &analysis);

    let model = CapacityModel {
        stations: network
            .stations
            .iter()
            .enumerate()
            .map(|(station, derived)| CapacityStation {
                station,
                station_id: derived.id.clone(),
                kind: derived.kind,
                role: derived.role,
                servers: derived.servers,
                service_ms: derived.service_ms,
                parameters: node_kind_of(derived.kind)
                    .map_or_else(fallback_parameters, kind_capacity),
            })
            .collect(),
        ingress: network.ingress.clone(),
        ingress_ids: network
            .ingress
            .iter()
            .map(|index| network.stations[*index].id.clone())
            .collect(),
        kind_parameters: KIND_CAPACITY.iter().map(|(_, row)| *row).collect(),
        assumptions: network.assumptions.clone(),
        not_modelled: crate::model::NOT_MODELLED.to_vec(),
    };

    let capacity_assumptions = vec![
        format!(
            "offered load is declared per ingress stream; with {ingress_count} ingress station(s) the aggregate offered rate is {ingress_count} times the per-stream rate echoed on each point"
        ),
        LOAD_CONVERSION_RULE.to_owned(),
        "a range is expanded in requests per hour, so a step declared in one unit is added to a start declared in another without a hidden conversion".to_owned(),
        format!("each sweep point retains at most {SWEEP_POINT_TRACE_EVENTS} trace event because no point's trace is returned; aggregates and buckets are accumulated as events happen, so trace retention cannot change a metric (ADR-0012)"),
        "a saturation point, a throughput saturation and a headroom figure are modelled results at the declared thresholds, not measurements of a production system".to_owned(),
        GUIDANCE_DEFINITION.to_owned(),
    ];

    Ok(CapacityReport {
        graph_id: network.graph_id.clone(),
        revision: network.revision.clone(),
        contract_version: network.contract_version.clone(),
        model_version: network.model_version,
        seed: network.run.seed,
        run,
        sweep,
        analysis,
        model,
        summary,
        points: results,
        saturation,
        throughput_saturation,
        headroom,
        guidance,
        assumptions: capacity_assumptions,
        not_modelled: crate::model::NOT_MODELLED.to_vec(),
    })
}

/// Fallback parameter row for a wire kind that is not a contract kind.
fn fallback_parameters() -> KindCapacity {
    KindCapacity {
        kind: NodeKind::Service,
        role: "queueing",
        scalable: false,
        scale_field: None,
        expressed_as: "no declared capacity field",
    }
}

/// Arrivals one point schedules: `ingress * ceil(duration / interval)`.
///
/// Exposed so the transport boundary can bound the work a sweep would demand before it derives a
/// model, using the same arithmetic the analysis itself uses.
pub fn scheduled_arrivals(duration_ms: u64, interval_ms: u64, ingress_count: u64) -> u64 {
    if interval_ms == 0 {
        return 0;
    }
    duration_ms
        .div_ceil(interval_ms)
        .saturating_mul(ingress_count)
}

/// Runs one swept load against a clone of the base model.
fn run_point(base: &Network, index: usize, load: LoadRate) -> Result<LoadPoint, CapacityError> {
    let conversion = load.conversion();
    if conversion.interval_ms == 0 {
        return Err(CapacityError::ZeroRate { index });
    }
    let mut model = base.clone();
    model.run.arrival_interval_ms = conversion.interval_ms;
    model.run.max_trace_events = model.run.max_trace_events.min(SWEEP_POINT_TRACE_EVENTS);
    let engine =
        NetworkEngine::new(model).map_err(|message| CapacityError::EngineRefused { message })?;
    let report = engine.finish();

    let stations = report
        .stations
        .iter()
        .zip(report.series.iter())
        .map(|(station, series)| PointStation {
            station: station.station,
            station_id: station.station_id.clone(),
            utilisation_permille: station.utilisation_permille,
            max_queue_depth: series
                .buckets
                .iter()
                .map(|bucket| bucket.max_queue_depth)
                .max()
                .unwrap_or(0),
            arrivals: station.arrivals,
            completed: station.completed,
            rejected: station.rejected,
            in_system: station.in_system,
        })
        .collect();

    let ingress_count = base.ingress.len() as u64;
    let network = PointNetwork {
        ingress_arrivals: report.network.ingress_arrivals,
        arrivals: report.network.arrivals,
        completed: report.network.completed,
        rejected: report.network.rejected,
        in_system: report.network.in_system,
        utilisation_permille: report.network.utilisation_permille,
    };
    let complete = matches!(
        report.stop,
        Some(StopReason::DurationReached | StopReason::Drained)
    ) && report.network.truncated_journeys == 0;
    let conservation_holds = report.network.conservation_holds();
    let end_to_end_latency = report.network.end_to_end_latency;

    Ok(LoadPoint {
        index,
        load,
        conversion,
        ingress_count,
        aggregate_effective_per_hour: conversion.effective_per_hour.saturating_mul(ingress_count),
        network,
        stations,
        end_to_end_latency,
        conservation_holds,
        complete,
        stop: report.stop,
        covered_ms: report.covered_ms,
        events_processed: report.events_processed,
    })
}

/// Finds the first complete load at which any station exceeds the threshold.
fn saturation(points: &[LoadPoint], threshold_permille: u32) -> Saturation {
    let complete: Vec<&LoadPoint> = points.iter().filter(|point| point.complete).collect();
    for point in &complete {
        if let Some((station, observed)) = point.peak_station()
            && observed > threshold_permille
        {
            return Saturation::Reached {
                point_index: point.index,
                load: point.load,
                interval_ms: point.conversion.interval_ms,
                binding_station: station.station_id.clone(),
                binding_metric: "utilisation_permille",
                observed_permille: observed,
                threshold_permille,
                definition: SATURATION_DEFINITION,
            };
        }
    }
    let highest_observed_permille = complete
        .iter()
        .filter_map(|point| point.peak_station().map(|(_, observed)| observed))
        .max()
        .unwrap_or(0);
    Saturation::NotReached {
        threshold_permille,
        highest_observed_permille,
        definition: SATURATION_DEFINITION,
    }
}

/// Finds the first complete load at which the network's completed count stops rising.
///
/// A work-conserving network completes more work as offered load rises until a station becomes the
/// ceiling; past that point the completed count plateaus while offered load keeps rising, and the
/// remainder queues, is rejected or is still in flight. The plateau is the modelled point at which
/// the network stops keeping up with the offered load. Comparing adjacent complete points keeps the
/// definition derived from the engine's own totals rather than from a closed form.
fn throughput_saturation(points: &[LoadPoint]) -> ThroughputSaturation {
    let complete: Vec<&LoadPoint> = points.iter().filter(|point| point.complete).collect();
    for pair in complete.windows(2) {
        let (previous, point) = (pair[0], pair[1]);
        // Two loads can round to the same arrivals, and then nothing was added for the network to finish.
        if point.network.ingress_arrivals > previous.network.ingress_arrivals
            && point.network.completed <= previous.network.completed
        {
            return ThroughputSaturation::Reached {
                point_index: point.index,
                load: point.load,
                interval_ms: point.conversion.interval_ms,
                binding_station: point
                    .peak_station()
                    .map(|(station, _)| station.station_id.clone()),
                binding_metric: "completed",
                observed_completed: point.network.completed,
                previous_completed: previous.network.completed,
                definition: THROUGHPUT_SATURATION_DEFINITION,
            };
        }
    }
    ThroughputSaturation::NotReached {
        highest_observed_completed: complete.last().map_or(0, |point| point.network.completed),
        definition: THROUGHPUT_SATURATION_DEFINITION,
    }
}

/// Finds the highest complete load inside both declared budgets.
fn headroom(points: &[LoadPoint], analysis: &AnalysisInputs) -> Headroom {
    let complete: Vec<&LoadPoint> = points.iter().filter(|point| point.complete).collect();
    let qualifies = |point: &LoadPoint| {
        point.network.completed > 0
            && analysis.latency_within_budget(&point.end_to_end_latency)
            && analysis.rejections_within_budget(point.network.rejected)
    };
    let qualifying: Vec<&LoadPoint> = complete
        .iter()
        .copied()
        .filter(|point| qualifies(point))
        .collect();
    let Some(highest) = qualifying.last() else {
        return Headroom::NoneQualified {
            qualifying_points: complete.len(),
            definition: HEADROOM_DEFINITION,
        };
    };
    let p95_ms = match highest.end_to_end_latency {
        LatencyStats::Available { p95_ms, .. } => Some(p95_ms),
        LatencyStats::Unavailable => None,
    };
    let exhausted = qualifying.len() == complete.len();
    let common = (
        highest.index,
        highest.load,
        highest.conversion.interval_ms,
        p95_ms,
        highest.network.rejected,
    );
    if exhausted {
        Headroom::SweepExhausted {
            point_index: common.0,
            load: common.1,
            interval_ms: common.2,
            p95_ms: common.3,
            rejected: common.4,
            definition: HEADROOM_DEFINITION,
        }
    } else {
        Headroom::Found {
            point_index: common.0,
            load: common.1,
            interval_ms: common.2,
            p95_ms: common.3,
            rejected: common.4,
            definition: HEADROOM_DEFINITION,
        }
    }
}

/// Derives the scaling guidance from the binding point, re-simulating every candidate.
fn guidance(
    base: &Network,
    points: &[LoadPoint],
    saturation: &Saturation,
    analysis: &AnalysisInputs,
) -> Guidance {
    // The binding point is the saturation crossing when one was found; otherwise the most loaded
    // complete point, so a caller still learns which station is closest to its threshold.
    let (binding_point, binding_station) = match saturation {
        Saturation::Reached {
            point_index,
            binding_station,
            ..
        } => {
            let point = points.iter().find(|point| point.index == *point_index);
            match point.and_then(|point| {
                point
                    .stations
                    .iter()
                    .find(|station| station.station_id == *binding_station)
                    .map(|station| (point, station))
            }) {
                Some(found) => found,
                None => {
                    return Guidance::NotApplicable {
                        reason: "the saturation point was not found among the sweep results",
                        definition: GUIDANCE_DEFINITION,
                    };
                }
            }
        }
        Saturation::NotReached { .. } => {
            let Some(point) = points.iter().rfind(|point| point.complete) else {
                return Guidance::NotApplicable {
                    reason: "no complete point exists in the sweep",
                    definition: GUIDANCE_DEFINITION,
                };
            };
            let Some((station, _)) = point.peak_station() else {
                return Guidance::NotApplicable {
                    reason: "no station in the sweep owns capacity",
                    definition: GUIDANCE_DEFINITION,
                };
            };
            (point, station)
        }
    };

    let Some(before_permille) = binding_station.utilisation_permille else {
        return Guidance::NotApplicable {
            reason: "the binding station is a pass-through and owns no capacity",
            definition: GUIDANCE_DEFINITION,
        };
    };
    let station_index = binding_station.station;
    let Some(derived) = base.stations.get(station_index) else {
        return Guidance::NotApplicable {
            reason: "the binding station is not in the derived model",
            definition: GUIDANCE_DEFINITION,
        };
    };
    let parameters = node_kind_of(derived.kind).map_or_else(fallback_parameters, kind_capacity);
    let inputs = GuidanceInputs {
        station_arrivals: binding_station.arrivals,
        covered_ms: binding_point.covered_ms,
        service_ms: derived.service_ms,
        servers: derived.servers,
        offered_work_permille: offered_work_permille(
            binding_station.arrivals,
            derived.service_ms,
            binding_point.covered_ms,
        ),
        parameters,
    };
    let threshold = u64::from(analysis.utilisation_threshold_permille);
    let tolerance = u64::from(analysis.tolerance_permille);
    let before = u64::from(before_permille);
    let current_servers = u64::from(derived.servers);

    let mut candidates: Vec<Candidate> = Vec::new();
    if inputs.offered_work_permille == 0 || inputs.service_ms == 0 || inputs.station_arrivals == 0 {
        return Guidance::NotApplicable {
            reason: "the binding station reported no offered work inside the window",
            definition: GUIDANCE_DEFINITION,
        };
    }

    // Scale out: the smallest integer server count whose capacity clears the threshold.
    let required_servers = inputs.offered_work_permille.div_ceil(threshold);
    if required_servers > current_servers {
        let predicted = inputs.offered_work_permille.div_ceil(required_servers);
        let mut candidate = Candidate {
            change: "add_servers",
            from_servers: Some(derived.servers),
            to_servers: u32::try_from(required_servers).ok(),
            from_service_ms: None,
            to_service_ms: None,
            derivation: format!(
                "ceil(offered_work_permille {offered} / threshold {threshold}) = {required_servers} server(s); offered_work_permille = ceil(arrivals {arrivals} * service_ms {service} * 1000 / covered_ms {covered})",
                offered = inputs.offered_work_permille,
                arrivals = inputs.station_arrivals,
                service = inputs.service_ms,
                covered = inputs.covered_ms,
            ),
            predicted_utilisation_permille: predicted,
            expressible_in_contract: parameters.scalable,
            expressed_as: if parameters.scalable {
                parameters.expressed_as
            } else {
                "not expressible in contract v0: this kind declares no capacity field"
            },
            projection: None,
            note: None,
        };
        if required_servers <= u64::from(MAX_SERVERS) {
            candidate.projection = project(
                base,
                binding_point.conversion.interval_ms,
                station_index,
                Some(required_servers as u32),
                None,
                before,
                threshold,
                predicted,
                tolerance,
            );
        } else {
            candidate.note = Some(format!(
                "the required server count {required_servers} is beyond the engine's server bound {MAX_SERVERS}, so the change was not re-simulated"
            ));
        }
        candidates.push(candidate);
    }

    // Reduce service time: the largest service time the current servers can absorb at the threshold.
    if inputs.station_arrivals > 0 {
        let absorbed = absorbed_service_ms(
            threshold,
            current_servers,
            inputs.covered_ms,
            inputs.station_arrivals,
        );
        if absorbed > 0 && absorbed < inputs.service_ms {
            let predicted = served_utilisation_permille(
                inputs.station_arrivals,
                absorbed,
                inputs.covered_ms,
                current_servers,
            );
            let mut candidate = Candidate {
                change: "reduce_service_ms",
                from_servers: None,
                to_servers: None,
                from_service_ms: Some(inputs.service_ms),
                to_service_ms: Some(absorbed),
                derivation: format!(
                    "floor(threshold {threshold} * servers {servers} * covered_ms {covered} / (1000 * arrivals {arrivals})) = {absorbed} ms, the largest service time the current servers absorb at the threshold",
                    servers = current_servers,
                    covered = inputs.covered_ms,
                    arrivals = inputs.station_arrivals,
                ),
                predicted_utilisation_permille: predicted,
                expressible_in_contract: true,
                expressed_as: "run service_ms",
                projection: None,
                note: None,
            };
            candidate.projection = project(
                base,
                binding_point.conversion.interval_ms,
                station_index,
                None,
                Some(absorbed),
                before,
                threshold,
                predicted,
                tolerance,
            );
            candidates.push(candidate);
        } else if absorbed == 0 {
            candidates.push(Candidate {
                change: "reduce_service_ms",
                from_servers: None,
                to_servers: None,
                from_service_ms: Some(inputs.service_ms),
                to_service_ms: None,
                derivation: format!(
                    "floor(threshold {threshold} * servers {servers} * covered_ms {covered} / (1000 * arrivals {arrivals})) = 0 ms",
                    servers = current_servers,
                    covered = inputs.covered_ms,
                    arrivals = inputs.station_arrivals,
                ),
                predicted_utilisation_permille: inputs.offered_work_permille,
                expressible_in_contract: true,
                expressed_as: "run service_ms",
                projection: None,
                note: Some(
                    "no positive service time clears the threshold at the current server count, so the model derives no service-time change".to_owned(),
                ),
            });
        }
    }

    if candidates.is_empty() {
        return Guidance::NotApplicable {
            reason: "no single change was derived from the binding point",
            definition: GUIDANCE_DEFINITION,
        };
    }

    let absorbs_none = !candidates
        .iter()
        .any(|candidate| candidate.to_service_ms.is_some());
    // Prefer a change the contract can express; otherwise prefer the change that was projected.
    let recommended = if parameters.scalable {
        candidates
            .iter()
            .position(|candidate| candidate.change == "add_servers")
    } else {
        candidates
            .iter()
            .position(|candidate| candidate.to_service_ms.is_some())
    }
    .or_else(|| {
        candidates
            .iter()
            .position(|candidate| candidate.projection.is_some())
    });
    let recommended_reason = if parameters.scalable {
        "the binding station's kind declares a capacity field, so the smallest server-count change is recommended"
    } else if absorbs_none {
        "the binding station's kind declares no capacity field and no positive service time clears the threshold, so the projected server-count change is recommended where there is one"
    } else {
        "the binding station's kind declares no capacity field, so the largest service time the current servers absorb is recommended"
    };

    Guidance::Derived {
        point_index: binding_point.index,
        load: binding_point.load,
        interval_ms: binding_point.conversion.interval_ms,
        binding_station: binding_station.station_id.clone(),
        binding_kind: derived.kind,
        binding_metric: "utilisation_permille",
        before_permille,
        threshold_permille: analysis.utilisation_threshold_permille,
        inputs: Box::new(inputs),
        candidates,
        recommended,
        recommended_reason,
        definition: GUIDANCE_DEFINITION,
    }
}

/// Re-simulates one change and reports whether it produced the prediction.
///
/// The single change is applied to the binding station of a clone of the base model and the binding
/// load is re-run. Everything the projection reports is that run's own output.
#[allow(clippy::too_many_arguments)]
fn project(
    base: &Network,
    interval_ms: u64,
    station: usize,
    servers: Option<u32>,
    service_ms: Option<u64>,
    before_permille: u64,
    threshold_permille: u64,
    predicted_permille: u64,
    tolerance_permille: u64,
) -> Option<Projection> {
    let mut model = base.clone();
    model.run.arrival_interval_ms = interval_ms;
    model.run.max_trace_events = model.run.max_trace_events.min(SWEEP_POINT_TRACE_EVENTS);
    if let Some(servers) = servers {
        model.stations[station].servers = servers;
    }
    if let Some(service_ms) = service_ms {
        model.stations[station].service_ms = service_ms;
    }
    let engine = NetworkEngine::new(model).ok()?;
    let report = engine.finish();
    let observed = report
        .stations
        .get(station)
        .and_then(|station| station.utilisation_permille);
    let observed_permille = observed.map(u64::from);
    let p95_ms = match report.network.end_to_end_latency {
        LatencyStats::Available { p95_ms, .. } => Some(p95_ms),
        LatencyStats::Unavailable => None,
    };
    let verdict = Verdict::of(
        observed_permille,
        before_permille,
        threshold_permille,
        predicted_permille,
        tolerance_permille,
    );
    let explanation = if verdict.matched {
        format!(
            "the re-simulation reported {} per-mille where {predicted_permille} was predicted, inside the {} per-mille tolerance, below the pre-change {before_permille} and at or below the threshold {threshold_permille}",
            observed_permille.unwrap_or(0),
            tolerance_permille,
        )
    } else {
        format!(
            "the re-simulation did not show the predicted improvement: predicted {predicted_permille}, observed {}, pre-change {before_permille}, threshold {threshold_permille}, tolerance {tolerance_permille}; improved={}, clears_threshold={}, within_tolerance={}",
            observed_permille.map_or_else(|| "unavailable".to_owned(), |value| value.to_string()),
            verdict.improved,
            verdict.clears_threshold,
            verdict.within_tolerance,
        )
    };
    Some(Projection {
        observed_utilisation_permille: observed,
        observed_p95_ms: p95_ms,
        observed_completed: report.network.completed,
        observed_rejected: report.network.rejected,
        conservation_holds: report.network.conservation_holds(),
        improved: verdict.improved,
        clears_threshold: verdict.clears_threshold,
        within_tolerance: verdict.within_tolerance,
        verdict: verdict.label(),
        explanation,
    })
}

/// The verdict one projection reached, derived from the numbers alone so it can be asserted directly.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
struct Verdict {
    /// Whether the projected utilisation is strictly below the pre-change value.
    improved: bool,
    /// Whether it is at or below the declared threshold.
    clears_threshold: bool,
    /// Whether it is at or below the prediction plus the declared tolerance.
    within_tolerance: bool,
    /// Whether all three hold.
    matched: bool,
}

impl Verdict {
    /// Judges one projection. A missing utilisation never matches.
    fn of(
        observed: Option<u64>,
        before: u64,
        threshold: u64,
        predicted: u64,
        tolerance: u64,
    ) -> Self {
        let improved = observed.is_some_and(|value| value < before);
        let clears_threshold = observed.is_some_and(|value| value <= threshold);
        let within_tolerance =
            observed.is_some_and(|value| value <= predicted.saturating_add(tolerance));
        Self {
            improved,
            clears_threshold,
            within_tolerance,
            matched: improved && clears_threshold && within_tolerance,
        }
    }

    /// `matched` or `did_not_match`, the string the response carries.
    fn label(self) -> &'static str {
        if self.matched {
            "matched"
        } else {
            "did_not_match"
        }
    }
}

/// Offered work in per-mille of one server's capacity: `ceil(arrivals * service_ms * 1000 / covered_ms)`.
fn offered_work_permille(arrivals: u64, service_ms: u64, covered_ms: u64) -> u64 {
    if covered_ms == 0 {
        return 0;
    }
    let numerator = u128::from(arrivals) * u128::from(service_ms) * 1_000;
    u64::try_from(numerator.div_ceil(u128::from(covered_ms))).unwrap_or(u64::MAX)
}

/// The largest service time the current servers absorb at the threshold, floored to whole ms.
fn absorbed_service_ms(
    threshold_permille: u64,
    servers: u64,
    covered_ms: u64,
    arrivals: u64,
) -> u64 {
    if arrivals == 0 {
        return 0;
    }
    let numerator = u128::from(threshold_permille) * u128::from(servers) * u128::from(covered_ms);
    let denominator = 1_000 * u128::from(arrivals);
    u64::try_from(numerator / denominator).unwrap_or(u64::MAX)
}

/// Utilisation a service time produces at a server count: `ceil(arrivals * service * 1000 / (covered * servers))`.
fn served_utilisation_permille(
    arrivals: u64,
    service_ms: u64,
    covered_ms: u64,
    servers: u64,
) -> u64 {
    if covered_ms == 0 || servers == 0 {
        return 0;
    }
    let numerator = u128::from(arrivals) * u128::from(service_ms) * 1_000;
    let denominator = u128::from(covered_ms) * u128::from(servers);
    u64::try_from(numerator.div_ceil(denominator)).unwrap_or(u64::MAX)
}

#[cfg(test)]
mod tests {
    use super::{LoadRate, LoadUnit, SWEEP_POINT_TRACE_EVENTS, Verdict};

    #[test]
    fn a_projection_that_misses_its_prediction_says_so() {
        // Improved and clears, but the prediction was too optimistic for the declared tolerance.
        let missed = Verdict::of(Some(700), 1_000, 800, 500, 50);
        assert!(missed.improved);
        assert!(missed.clears_threshold);
        assert!(!missed.within_tolerance);
        assert!(!missed.matched);
        assert_eq!(missed.label(), "did_not_match");

        // The predicted improvement, inside tolerance.
        let matched = Verdict::of(Some(520), 1_000, 800, 500, 50);
        assert!(matched.matched);
        assert_eq!(matched.label(), "matched");

        // A station with no utilisation cannot match.
        let unavailable = Verdict::of(None, 1_000, 800, 500, 50);
        assert!(!unavailable.matched);
        assert_eq!(unavailable.label(), "did_not_match");

        // A change that does not improve is not a match however close the prediction was.
        let flat = Verdict::of(Some(1_000), 1_000, 1_000, 1_000, 1_000);
        assert!(!flat.improved);
        assert!(!flat.matched);
    }

    #[test]
    fn the_conversion_ceiling_never_inflates_offered_load() {
        for value in 1..2_000_u64 {
            let conversion = LoadRate::new(value, LoadUnit::PerSecond).conversion();
            assert!(conversion.interval_ms >= 1);
            // The interval can only be longer than the exact quotient, never shorter.
            assert!(conversion.interval_ms * value >= 1_000);
        }
    }

    #[test]
    fn a_sweep_point_retains_no_usable_trace() {
        assert_eq!(SWEEP_POINT_TRACE_EVENTS, 1);
    }
}
