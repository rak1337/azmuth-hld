//! Multi-station execution, the bounded event trace and the declared time buckets.
//!
//! The engine is a discrete-event scheduler whose ordering is strictly `(time, sequence)`, exactly as
//! the single-station engine orders events. `sequence` is assigned when an event is scheduled, so an
//! event scheduled earlier at the same timestamp is processed first, and a run replays exactly.
//!
//! Semantics a reviewer should be able to check from the code:
//!
//! - **One station per node**, derived by [`crate::model::from_graph`]. Each station owns its queue,
//!   its server pool and its latency samples.
//! - **A completed request routes to its successors.** Traffic is split equally, implemented as a
//!   deterministic round-robin over the station's successor list in station order: the first request a
//!   station completes goes to its first successor, the second to its second, and so on. This is the
//!   equal-split assumption ADR-0011 declares, made reproducible rather than sampled. A route is one
//!   request, not a fork: a station with `n` successors gives each of them one in every `n`
//!   completions. A duplicated edge pair cannot inflate the count because the mapping deduplicated it
//!   before the run.
//! - **`external` stations are pass-through**: no queue, no server and no service time, so a request
//!   crosses one in zero simulated time and occupies no capacity. Their capacity is zero, so
//!   utilisation is reported as unavailable rather than as a percentage of nothing. A pass-through
//!   with an outgoing edge forwards its demand like any other station; one without is terminal.
//! - **End-to-end latency** is measured from the request's creation, which is the arrival instant at
//!   the ingress station that created it, to the completion that ends its journey.
//! - **The only randomness is SplitMix64**, seeded from the run inputs and drawn once per service
//!   start to produce the jitter.
//! - **The trace is a retained suffix.** When the retained count reaches `max_trace_events`, the
//!   oldest event is dropped. Kept and dropped counts are always reported, so truncation is never
//!   silent.
//! - **Aggregates and buckets are accumulated as events happen**, not read back from the trace, so
//!   truncating the trace never changes a metric or a bucket. Only the trace itself shrinks.
//! - **The buckets are a declared reduction** of the same events by the same width: exact counts and
//!   exact busy time, with queue depth as a declared time-weighted reduction over bucket boundaries.

mod quorum;
pub use quorum::{PhysicalReadMetrics, QueryTrace};

use std::collections::{BTreeMap, BTreeSet, VecDeque};

use schemars::JsonSchema;
use serde::{Deserialize, Serialize};

use crate::event::SimTime;
use crate::metrics::{LatencyStats, StopReason};
use crate::model::Network;
use crate::rng::SplitMix64;

/// Largest schedulable timestamp. Bounded so the scheduler's key arithmetic cannot overflow.
pub const MAX_SCHEDULABLE_MS: u64 = (1 << 40) - 1;
/// Largest schedulable sequence number.
pub const MAX_SCHEDULER_SEQUENCE: u64 = (1 << 24) - 1;
/// Most request visits one run may hold. Every visit keeps a few hundred bytes for the whole run, so
/// past this a long chain under heavy load would outgrow a browser tab; the run stops and reports
/// [`StopReason::Bounded`] instead.
pub const MAX_REQUEST_VISITS: usize = 3_000_000;

/// One entry of the bounded event trace.
///
/// Every field derives from an event the engine processed. `queue_depth` and `busy_servers` are the
/// state **after** the event's action, so a frame rendered between two consecutive events is exact
/// without the client inferring anything.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, JsonSchema)]
pub struct TraceEvent {
    /// Coordinator identity for a physical query branch; not another ingress journey.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub query_coordinator: Option<u64>,
    /// Actual query protocol event/packet evidence.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub query: Option<QueryTrace>,
    /// Actual consumer receipt lease deadline, when this visit has one.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub visibility_deadline_ms: Option<u64>,
    /// Delivered consumer work that remains physical after its broker record was lost.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub delivery_orphaned: Option<bool>,
    /// This delivered attempt has lost acknowledgement rights.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub delivery_expired: Option<bool>,
    /// Logical copy requirement for a locally committed write, including its primary.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub required_write_copies: Option<u32>,
    /// Copies observed at or beyond this key's committed write sequence.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub visible_write_copies: Option<u32>,
    /// Primary commit sequence whose visibility this write is awaiting.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub write_version: Option<u64>,
    /// Actual database register key for this visit; absent denotes the default unkeyed register.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub storage_key: Option<String>,
    /// True when this reported call was admitted as the circuit recovery probe.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub circuit_probe: Option<bool>,
    /// Original unavailable dependency replaced by the actual route destination.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub failover_from: Option<String>,
    /// Identity of a scheduled same-component retry or retained-broker redelivery stage.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub retry_request: Option<u64>,
    /// Broker retaining this message during a declared redelivery backoff, not a return-wire target.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub redelivery_broker: Option<String>,
    /// Earliest retry or redelivery readiness time; broker outages can defer redelivery.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub retry_due_ms: Option<u64>,
    /// False for a transit deadline: the emitting station had already completed its visit.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub counts_as_station_rejection: Option<bool>,
    /// Group primary version captured at this read arrival, when a freshness barrier was requested.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub required_replica_version: Option<u64>,
    /// True when this journey-end is a hop-limit closure, not completion of remaining processing.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub hop_limited: Option<bool>,
    /// Available copies required by the logical read visibility barrier.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub required_read_copies: Option<u32>,
    /// Available copies exposing the captured key version at this event, not a future count.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub visible_read_copies: Option<u32>,
    /// Global event sequence, in processing order.
    pub sequence: u64,
    /// Simulated time in whole milliseconds.
    pub time_ms: u64,
    /// Station index in the derived model's station order.
    pub station: usize,
    /// Node identifier of that station.
    pub station_id: String,
    /// Request identity.
    pub request: u64,
    /// Previous station visit that created this routed visit; null for ingress.
    pub parent_request: Option<u64>,
    /// Named workload responsible for this visit, when running a concurrent mix.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub workload_id: Option<String>,
    /// Cache outcome, present only after a declared lookup was executed.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub cache_outcome: Option<CacheOutcome>,
    /// Destination selected by the engine for a route event.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub route_to: Option<String>,
    /// Scheduled destination arrival, not an observed completion.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub arrival_due_ms: Option<u64>,
    /// Scheduled serialization start after waiting for shared wire capacity.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub transmission_start_ms: Option<u64>,
    /// Scheduled serialization end; propagation follows without occupying the wire.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub transmission_end_ms: Option<u64>,
    /// Present on a rejection event, distinguishing overload from outage failure.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub rejection_reason: Option<RejectionReason>,
    /// What happened.
    pub kind: TraceKind,
    /// Waiting requests at this station after the event.
    pub queue_depth: u64,
    /// Occupied servers at this station after the event.
    pub busy_servers: u32,
    /// For a service completion: how long this request occupied this station.
    pub station_latency_ms: Option<u64>,
    /// For a service completion or a journey end: how long this request has been in the system.
    pub end_to_end_latency_ms: Option<u64>,
}

impl TraceEvent {
    /// Reports whether this event is a service completion.
    pub fn is_completion(&self) -> bool {
        matches!(self.kind, TraceKind::ServiceEnd)
    }
}

/// What a trace event records.
///
/// The serde names are the same strings [`TraceKind::as_str`] returns; a unit test keeps the two from
/// diverging, so a client can key on either.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, JsonSchema)]
#[serde(rename_all = "snake_case")]
pub enum TraceKind {
    /// Physical parallel read started at its caller.
    ReadQuorumStart,
    /// Query packet scheduled on an actual caller read connection.
    ReadQuerySend,
    /// Query packet reached its database, including queries cancelled before arrival.
    ReadQueryReceived,
    /// Branch rejected locally without directly terminating the logical journey.
    ReadQueryRejected,
    /// Successful or negative response scheduled back over its read connection.
    ReadReplySend,
    /// Response actually received by the caller.
    ReadReplyReceived,
    /// Successful-reply threshold reached or proven impossible.
    ReadQuorumComplete,
    /// A consumer receipt started its visibility lease.
    ConsumerLeaseStart,
    /// A delivered attempt lost visibility ownership.
    ConsumerLeaseExpired,
    /// A delivered attempt failed admission but its retained job remains active.
    ConsumerDeliveryRejected,
    /// An expired attempt acknowledged after losing ownership.
    ConsumerAckIgnored,
    /// Queue acceptance acknowledged the producer; the background lifecycle continues.
    AsyncHandoff,
    /// Arrived transfer waiting outside a full destination queue; sender retains its worker.
    AdmissionWait,
    /// Consumer processing ended; logical broker acknowledgement remains pending.
    ConsumerAckWait,
    /// A retained broker message is scheduled for another delivery after acknowledgement timeout.
    ConsumerRedelivery,
    /// The retained broker message is ready to traverse its existing consumer wire again.
    ConsumerRedeliveryReady,
    /// The logical broker acknowledgement was recorded.
    ConsumerAck,
    /// Local commit is complete; the journey is waiting for its declared visible-copy threshold.
    WriteAckWait,
    /// The committed write has reached its declared visible-copy threshold.
    WriteAck,
    /// A failed read attempt scheduled a bounded retry, not a terminal rejection.
    Retry,
    /// A completed processing stage retains its worker for downstream dependency work.
    CallerWait,
    /// A retained caller reservation ends at journey termination or response-worker resumption.
    CallerRelease,
    /// A request enters a station.
    Arrival,
    /// A request joins a station's waiting line.
    Enqueue,
    /// A request begins service on one of a station's servers.
    ServiceStart,
    /// A request finishes service at a station.
    ServiceEnd,
    /// A request was refused because the station's queue was full.
    Rejection,
    /// A completed request leaves a station for its next station.
    Route,
    /// A request finished its journey and left the modelled system.
    JourneyEnd,
}

impl TraceKind {
    /// Stable wire name, used by every serialized form of the trace.
    pub const fn as_str(self) -> &'static str {
        match self {
            Self::ReadQuorumStart => "read_quorum_start",
            Self::ReadQuerySend => "read_query_send",
            Self::ReadQueryReceived => "read_query_received",
            Self::ReadQueryRejected => "read_query_rejected",
            Self::ReadReplySend => "read_reply_send",
            Self::ReadReplyReceived => "read_reply_received",
            Self::ReadQuorumComplete => "read_quorum_complete",
            Self::ConsumerLeaseStart => "consumer_lease_start",
            Self::ConsumerLeaseExpired => "consumer_lease_expired",
            Self::ConsumerDeliveryRejected => "consumer_delivery_rejected",
            Self::ConsumerAckIgnored => "consumer_ack_ignored",
            Self::AsyncHandoff => "async_handoff",
            Self::AdmissionWait => "admission_wait",
            Self::ConsumerAckWait => "consumer_ack_wait",
            Self::ConsumerRedelivery => "consumer_redelivery",
            Self::ConsumerRedeliveryReady => "consumer_redelivery_ready",
            Self::ConsumerAck => "consumer_ack",
            Self::WriteAckWait => "write_ack_wait",
            Self::WriteAck => "write_ack",
            Self::Retry => "retry",
            Self::CallerWait => "caller_wait",
            Self::CallerRelease => "caller_release",
            Self::Arrival => "arrival",
            Self::Enqueue => "enqueue",
            Self::ServiceStart => "service_start",
            Self::ServiceEnd => "service_end",
            Self::Rejection => "rejection",
            Self::Route => "route",
            Self::JourneyEnd => "journey_end",
        }
    }
}

/// The request's own state, which is all a routing decision needs.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
struct RequestState {
    async_accepted: bool,
    consumer_ack_pending: bool,
    consumer_lease_active: bool,
    consumer_lease_deadline: Option<u64>,
    consumer_detached: bool,
    consumer_orphaned: bool,
    query_coordinator: Option<u64>,
    query_reply_sent: bool,
    query_cancelled: bool,
    consumer_redeliveries: u8,
    write_ack: Option<(usize, u64, u32)>,
    circuit_caller: Option<usize>,
    circuit_epoch: Option<u64>,
    circuit_token: Option<u64>,
    recovery_probe: bool,
    failover_from: Option<usize>,
    retries: u8,
    retry_plan: Option<(u64, u64)>,
    root: u64,
    terminal: bool,
    current_visit: u64,
    station: Option<usize>,
    visit_completed: bool,
    reservation: Option<(usize, usize)>,
    rejection_accounted: bool,
    freshness_target: Option<u64>,
    /// Simulated time the ingress arrival created it.
    service_slot: Option<(usize, usize, u64, u64, bool)>,
    created_ms: u64,
    /// Stations already traversed, which bounds a routing cycle.
    hops: u32,
    /// Set when the hop bound was reached, so the successor ends the journey on arrival.
    end_on_arrival: bool,
    /// Set when this request was created by an ingress stream rather than by a route.
    ///
    /// The engine allocates one identity per created request from a single counter, so this flag — not
    /// a comparison against the current state length — is what makes an arrival an ingress arrival.
    origin_ingress: bool,
    parent_request: Option<u64>,
    workload: Option<usize>,
    cache_outcome: Option<CacheOutcome>,
    route_plan: Option<(usize, u64)>,
    route_from: Option<usize>,
    routed_child: Option<u64>,
    arrived: bool,
    payload_bytes: u64,
    transmission: Option<(u64, u64)>,
    rejection_reason: Option<RejectionReason>,
}

/// Outcome of an actual engine cache lookup.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, JsonSchema)]
#[serde(rename_all = "snake_case")]
pub enum CacheOutcome {
    /// Served without visiting the origin.
    Hit,
    /// Write skipped lookup and followed the origin path.
    Bypass,
    /// Continued along the declared origin path.
    Miss,
}

/// Reason an attempt or its post-processing acknowledgement failed.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, JsonSchema)]
#[serde(rename_all = "snake_case")]
pub enum RejectionReason {
    /// Physical read could no longer obtain the required successful replies.
    ReadQuorumUnavailable,
    /// Accepted broker message record was lost during a volatile restart.
    BrokerMessageLost,
    /// All bounded visibility deliveries expired without a valid acknowledgement.
    ConsumerVisibilityTimeout,
    /// Consumer processing finished but its logical acknowledgement budget expired.
    ConsumerAckTimeout,
    /// Waiting capacity was exhausted.
    QueueFull,
    /// Waiting exceeded the workload queue timeout.
    QueueTimeout,
    /// End-to-end budget expired and active processing was cancelled.
    Deadline,
    /// Caller circuit refused to issue a dependency call.
    CircuitOpen,
    /// The dependency was in a declared outage interval.
    Unavailable,
}

/// One schedulable event. The network engine's own closed vocabulary; it deliberately does not extend
/// the single-station [`crate::EventKind`], whose variants stay exactly as SIM-001 declared them.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum Scheduled {
    ScaleCheck {
        station: usize,
    },
    ScaleReady {
        station: usize,
        target: u32,
    },
    ReadQueryArrival {
        station: usize,
        request: u64,
        packet: usize,
    },
    ReadReplyArrival {
        request: u64,
        packet: usize,
        success: bool,
        version: Option<u64>,
    },
    BrokerCrash {
        station: usize,
        durable: bool,
    },
    BrokerRecovered {
        station: usize,
    },
    ConsumerVisibility {
        station: usize,
        request: u64,
    },
    ConsumerRedelivery {
        broker: usize,
        request: u64,
    },
    ConsumerAckTimeout {
        station: usize,
        request: u64,
    },
    ConsumerAck {
        station: usize,
        request: u64,
    },
    RetryArrival {
        station: usize,
        request: u64,
    },
    Deadline {
        root: u64,
    },
    Replicate {
        source_request: u64,
        primary: usize,
        replica: usize,
        version: u64,
    },
    QueueTimeout {
        station: usize,
        request: u64,
    },
    Recovery {
        station: usize,
    },
    Arrival {
        station: usize,
        request: u64,
    },
    ServiceEnd {
        station: usize,
        request: u64,
        server: usize,
    },
}

/// Bucketed series for one station.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, schemars::JsonSchema)]
pub struct Bucket {
    /// Zero-based bucket index.
    pub index: u64,
    /// Inclusive start of the bucket, in whole milliseconds.
    pub start_ms: u64,
    /// Exclusive end of the bucket, in whole milliseconds.
    pub end_ms: u64,
    /// Time-weighted mean waiting-request count over the bucket, in whole requests.
    pub mean_queue_depth: u64,
    /// Largest waiting-request count observed inside the bucket.
    pub max_queue_depth: u64,
    /// Server time occupied inside the bucket, in milliseconds.
    pub busy_ms: u64,
    /// Server time available inside the bucket: `servers * (end_ms - start_ms)`.
    pub capacity_ms: u64,
    /// `busy_ms / capacity_ms` in whole per-mille, truncated. `None` when capacity is zero, which is
    /// the case for a pass-through station.
    pub utilisation_permille: Option<u32>,
    /// Requests that arrived at this station inside the bucket.
    pub arrivals: u64,
    /// Requests that completed service at this station inside the bucket.
    pub completions: u64,
    /// Requests refused at this station inside the bucket.
    pub rejections: u64,
}

/// Declared time buckets for one station.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, schemars::JsonSchema)]
pub struct StationSeries {
    /// Station index.
    pub station: usize,
    /// Node identifier.
    pub station_id: String,
    /// Buckets in ascending time order.
    pub buckets: Vec<Bucket>,
}

/// The truncation report. Truncation is never silent.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, schemars::JsonSchema)]
pub struct Truncation {
    /// Whether any trace event was dropped.
    pub truncated: bool,
    /// Trace events retained.
    pub kept: u64,
    /// Trace events dropped from the front of the retained window.
    pub dropped: u64,
    /// Total trace events the engine generated.
    pub total: u64,
    /// Global sequence of the first retained event, when any were retained.
    pub first_retained_sequence: Option<u64>,
    /// Global sequence of the last retained event, when any were retained.
    pub last_retained_sequence: Option<u64>,
}

/// Per-station metrics. Every value derives from events the engine processed.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, JsonSchema)]
pub struct StationMetrics {
    /// Actual retained broker messages at the observation boundary; absent without queue acceptance.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub broker_retained: Option<u64>,
    /// Executed physical broker restart evidence, available even without producer acceptance.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub broker_restarts: Option<BrokerRestartMetrics>,
    /// Logical content-cache evidence, independent of retained trace.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub cache: Option<crate::CacheMetrics>,
    /// Station index.
    pub station: usize,
    /// Node identifier.
    pub station_id: String,
    /// Node kind as its stable wire name.
    pub kind: &'static str,
    /// Server count the model derived.
    pub servers: u32,
    /// Whether the station is a pass-through and therefore has no capacity.
    pub pass_through: bool,
    /// Arrived transfers blocked outside the bounded local queue; sender workers remain occupied.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub admission_waiting: Option<u64>,
    /// Visits closed at arrival by the hop limit, without completing local service.
    #[serde(default)]
    pub hop_limited: u64,
    /// Requests that arrived at this station.
    pub arrivals: u64,
    /// Requests that completed service here.
    pub completed: u64,
    /// Attempts refused or cancelled during this component visit; retries may recover the journey.
    pub rejected: u64,
    /// Component-visit rejection causes, independent of retained trace and terminal journey totals.
    #[serde(default)]
    pub rejection_counts: RejectionCounts,
    /// Additional attempts scheduled after failures at this component.
    #[serde(default)]
    pub retries_scheduled: u64,
    /// Arrived visits not completed, rejected or closed by a hop limit when the run stopped.
    pub in_system: u64,
    /// Server time occupied, including service in progress at the boundary, clipped to it.
    pub busy_ms: u64,
    /// Server time available: `servers * covered_ms`.
    pub capacity_ms: u64,
    /// Busy time over capacity in whole per-mille, or `None` when capacity is zero.
    pub utilisation_permille: Option<u32>,
    /// Per-request latency through this station, over every completion it processed.
    pub latency: LatencyStats,
    /// Instance changes an autoscaling policy made here; absent when the component does not scale.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub autoscaling: Option<AutoscaleMetrics>,
}

/// One instance-count change, at the moment the new count took effect.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, JsonSchema)]
pub struct ScalePoint {
    /// When the count took effect, in simulated milliseconds.
    pub at_ms: u64,
    /// Instances serving from then on.
    pub servers: u32,
}

/// What an autoscaling policy did at one component.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, JsonSchema)]
pub struct AutoscaleMetrics {
    /// Fewest instances the policy allowed.
    pub min_servers: u32,
    /// Most instances the policy allowed.
    pub max_servers: u32,
    /// Instances serving at time zero.
    pub start_servers: u32,
    /// Instances serving when the run stopped.
    pub final_servers: u32,
    /// Most instances serving at once.
    pub peak_servers: u32,
    /// Decisions that added instances and took effect.
    pub scale_ups: u64,
    /// Decisions that retired idle instances.
    pub scale_downs: u64,
    /// Mean instances serving over the covered window, in thousandths.
    pub mean_servers_milli: u64,
    /// Every count in force, starting with the count at time zero.
    pub timeline: Vec<ScalePoint>,
}

/// Engine-side state of one autoscaling policy.
#[derive(Debug, Clone)]
struct ScaleState {
    policy: crate::AutoscalePolicy,
    active: u32,
    pending: Option<u32>,
    last_check_ms: u64,
    last_busy_ms: u64,
    scale_ups: u64,
    scale_downs: u64,
    timeline: Vec<ScalePoint>,
}

/// Deterministic natural logarithm built only from IEEE add, multiply and divide, so the native and
/// browser builds draw identical random gaps. Defined for `0 < x`.
fn ln_exact(x: f64) -> f64 {
    const LN_2: f64 = core::f64::consts::LN_2;
    let bits = x.to_bits();
    let mut exponent = ((bits >> 52) & 0x7ff) as i64 - 1023;
    let mut mantissa = f64::from_bits((bits & 0x000f_ffff_ffff_ffff) | 0x3ff0_0000_0000_0000);
    if mantissa > core::f64::consts::SQRT_2 {
        mantissa /= 2.0;
        exponent += 1;
    }
    let t = (mantissa - 1.0) / (mantissa + 1.0);
    let t2 = t * t;
    let mut term = t;
    let mut sum = 0.0;
    let mut k = 1.0;
    for _ in 0..16 {
        sum += term / k;
        term *= t2;
        k += 2.0;
    }
    2.0 * sum + exponent as f64 * LN_2
}

/// Orders arrivals by time. Where several workloads arrive in the same millisecond, which goes first is
/// drawn from the seed and that millisecond, so the first-listed workload does not win every tie for a
/// free worker or a queue slot. A plain rotation would not do: it lines up with any service time that
/// is a multiple of the arrival spacing and hands the same workload every freed slot.
fn take_turns_on_ties(arrivals: &mut [(u64, usize)], workloads: usize, seed: u64) {
    arrivals.sort_by_key(|&(time, _)| time);
    let count = workloads.max(1);
    let mut start = 0;
    while start < arrivals.len() {
        let time = arrivals[start].0;
        let end = start + arrivals[start..].partition_point(|&(other, _)| other == time);
        if arrivals[start..end]
            .iter()
            .any(|&(_, index)| index != arrivals[start].1)
        {
            let first =
                (mix(seed ^ time.wrapping_mul(0x9E37_79B9_7F4A_7C15)) % count as u64) as usize;
            arrivals[start..end].sort_by_key(|&(_, index)| (index + count - first) % count);
        }
        start = end;
    }
}

/// SplitMix64's finaliser: a fixed, well-spread hash of one word.
fn mix(mut value: u64) -> u64 {
    value = (value ^ (value >> 30)).wrapping_mul(0xBF58_476D_1CE4_E5B9);
    value = (value ^ (value >> 27)).wrapping_mul(0x94D0_49BB_1331_11EB);
    value ^ (value >> 31)
}

/// One exponential gap with the given mean, in whole milliseconds.
fn exponential_gap(rng: &mut SplitMix64, mean_ms: u64) -> u64 {
    // 53 random bits give a uniform draw in (0, 1]; zero is excluded so the logarithm is finite.
    let uniform = ((rng.next_u64() >> 11) + 1) as f64 / (1u64 << 53) as f64;
    let gap = -ln_exact(uniform) * mean_ms as f64;
    // Rounding half away from zero, done by hand so no platform rounding mode is involved.
    (gap + 0.5) as u64
}

/// Network totals and end-to-end metrics.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, schemars::JsonSchema)]
pub struct NetworkMetrics {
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
    /// Journeys ended at the declared hop bound rather than by reaching a terminal station.
    pub truncated_journeys: u64,
    /// Server time occupied across the network.
    pub busy_ms: u64,
    /// Server time available across the network: `sum(servers) * covered_ms`.
    pub capacity_ms: u64,
    /// Busy time over capacity in whole per-mille, or `None` when capacity is zero.
    pub utilisation_permille: Option<u32>,
    /// End-to-end latency from ingress arrival to journey end.
    pub end_to_end_latency: LatencyStats,
}

impl NetworkMetrics {
    /// Reports whether every request-arrival is accounted for.
    ///
    /// The identity is `ingress_arrivals == completed + rejected + in_system`. A run that violates it has lost
    /// or invented requests and must not be trusted.
    pub fn conservation_holds(&self) -> bool {
        self.ingress_arrivals == self.completed + self.rejected + self.in_system
    }

    /// Station the engine reports as the most utilised, or `None` when no station has capacity.
    ///
    /// Ties are broken by the lower station index, so the answer is deterministic.
    pub fn bottleneck<'a>(&self, stations: &'a [StationMetrics]) -> Option<&'a StationMetrics> {
        stations
            .iter()
            .filter(|station| station.utilisation_permille.is_some())
            .max_by_key(|station| {
                (
                    station.utilisation_permille.unwrap_or(0),
                    std::cmp::Reverse(station.station),
                )
            })
    }
}

/// Rejection causes accumulated independently of retained trace. Scope is the containing metric.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
pub struct RejectionCounts {
    /// Logical reads whose successful-reply threshold became impossible.
    #[serde(default)]
    pub read_quorum_unavailable: u64,
    /// Accepted jobs whose volatile broker record was lost.
    #[serde(default)]
    pub broker_message_lost: u64,
    /// Terminal visibility-lease exhaustion or expired queued component visits.
    #[serde(default)]
    pub consumer_visibility_timeout: u64,
    /// Post-processing consumer acknowledgement deadline failures.
    #[serde(default)]
    pub consumer_ack_timeout: u64,
    /// Calls skipped by open or occupied half-open circuits.
    #[serde(default)]
    pub circuit_open: u64,
    /// End-to-end deadline failures.
    #[serde(default)]
    pub deadline: u64,
    pub queue_full: u64,
    pub queue_timeout: u64,
    pub unavailable: u64,
}
impl RejectionCounts {
    fn is_empty(&self) -> bool {
        self.read_quorum_unavailable == 0
            && self.broker_message_lost == 0
            && self.consumer_visibility_timeout == 0
            && self.consumer_ack_timeout == 0
            && self.queue_full == 0
            && self.queue_timeout == 0
            && self.unavailable == 0
            && self.deadline == 0
            && self.circuit_open == 0
    }
    fn record(&mut self, reason: RejectionReason) {
        match reason {
            RejectionReason::ReadQuorumUnavailable => self.read_quorum_unavailable += 1,
            RejectionReason::BrokerMessageLost => self.broker_message_lost += 1,
            RejectionReason::ConsumerVisibilityTimeout => self.consumer_visibility_timeout += 1,
            RejectionReason::ConsumerAckTimeout => self.consumer_ack_timeout += 1,
            RejectionReason::CircuitOpen => self.circuit_open += 1,
            RejectionReason::Deadline => self.deadline += 1,
            RejectionReason::QueueFull => self.queue_full += 1,
            RejectionReason::QueueTimeout => self.queue_timeout += 1,
            RejectionReason::Unavailable => self.unavailable += 1,
        }
    }
}
/// Visibility and read observations for one declared logical replica.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, JsonSchema)]
pub struct ReplicationMetrics {
    /// Distinct keys with committed versions or sampled replica reads, when keyed studies participate.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub keys_total: Option<u64>,
    /// At most twenty keys in lexical order. Whole-replica read totals cover all keys.
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub keys: Vec<KeyVisibility>,
    /// Primary component.
    pub primary: String,
    /// Replica component.
    pub replica: String,
    /// Declared fixed visibility delay.
    pub lag_ms: u64,
    /// Latest primary commit sequence across all keys; not a per-key freshness proof.
    pub primary_version: u64,
    /// Highest applied commit sequence across keys; other keys may still lag.
    pub replica_version: u64,
    /// Update events actually applied, including superseded versions.
    pub applied_updates: u64,
    /// Replica service completions sampled as reads.
    pub reads: u64,
    /// Reads whose replica version was behind the primary at service completion.
    pub stale_reads: u64,
}

/// Visibility and sampled reads for one logical database key.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, JsonSchema)]
pub struct KeyVisibility {
    /// Null denotes the default register used by workloads without a database key.
    pub key: Option<String>,
    /// Commit sequence of the latest write to this key.
    pub primary_version: u64,
    /// Latest commit sequence applied for this key.
    pub replica_version: u64,
    /// Completed replica reads of this key.
    pub reads: u64,
    /// Reads of this key behind its primary at service completion.
    pub stale_reads: u64,
}

/// Full-state evidence for one database processing lane.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, JsonSchema)]
pub struct ShardMetrics {
    /// Key-bound requests ready for service but held by an occupied lane, outside an outage.
    #[serde(default)]
    pub capacity_waiting: u64,
    /// Owning database component.
    pub station_id: String,
    /// Zero-based configured lane index.
    pub shard: u32,
    /// Actual service occupancy clipped to observation.
    pub busy_ms: u64,
    /// Service-end events processed on this lane.
    pub completed: u64,
    /// Bound-key requests still waiting; unkeyed pooled waits are not assigned to a lane.
    pub keyed_waiting: u64,
    /// Occupancy over one lane's observed window, or unavailable at zero time.
    pub utilisation_permille: Option<u32>,
}

/// Journey totals for one named workload, independent of retained trace coverage.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, JsonSchema)]
pub struct WorkloadMetrics {
    /// Physical query protocol evidence, independent of logical visibility barriers.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub physical_reads: Option<PhysicalReadMetrics>,
    /// Receipt-lease evidence when enabled.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub consumer_visibility: Option<ConsumerVisibilityMetrics>,
    /// Producer acceptance and subsequent background outcomes, when async handoff was declared.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub async_handoff: Option<AsyncHandoffMetrics>,
    /// Locally committed writes whose copy threshold is still pending.
    #[serde(default)]
    pub write_acks_pending: u64,
    /// Locally committed writes that reached the declared threshold, independently of later journey outcome.
    #[serde(default)]
    pub write_acks_satisfied: u64,
    /// Pending copy thresholds cancelled by the original journey deadline.
    #[serde(default)]
    pub write_acks_expired: u64,
    /// Pending copy thresholds cancelled by terminal failures other than the workflow deadline.
    #[serde(default)]
    pub write_acks_cancelled: u64,
    /// Route decisions that selected a healthy wired backup.
    #[serde(default)]
    pub failovers: u64,
    /// Additional read attempts actually scheduled, independent of retained trace.
    #[serde(default)]
    pub retries_scheduled: u64,
    /// Workload name from the run inputs.
    pub id: String,
    /// Journeys that actually entered before the observation boundary.
    pub ingress_arrivals: u64,
    /// Journeys completed at their path destination.
    pub completed: u64,
    /// Terminal failures by reported cause; omitted when all counts are zero.
    #[serde(default, skip_serializing_if = "RejectionCounts::is_empty")]
    pub rejection_counts: RejectionCounts,
    /// Journeys rejected by queue limits, deadlines or unavailability.
    pub rejected: u64,
    /// Entered journeys that have neither completed nor been rejected.
    pub in_system: u64,
    /// Latency distribution of completed journeys, including waiting.
    pub end_to_end_latency: LatencyStats,
}

/// Background work is a phase of the original lifecycle, not a duplicate ingress request.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, JsonSchema)]
pub struct AsyncHandoffMetrics {
    /// Executed restart evidence for the physical broker, shared across its workloads.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub broker_restarts: Option<BrokerRestartMetrics>,
    /// Actual accepted broker messages still retained, independent of active delivery attempts.
    /// Absent for cache acceptance or older reports; this does not imply crash durability.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub broker_retained: Option<u64>,
    /// Acknowledgement stages are independent of processing and producer acceptance.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub consumer_ack: Option<ConsumerAckMetrics>,
    /// Queue or write-back cache acceptances that acknowledged the producer.
    pub accepted: u64,
    /// Accepted work that completed its final background stage.
    pub completed: u64,
    /// Accepted work that subsequently failed, including workflow deadlines.
    pub rejected: u64,
    /// Accepted work whose background stage remains active.
    pub in_system: u64,
    /// Ingress-to-acceptance latency; excludes later background processing.
    pub producer_ack_latency: LatencyStats,
}

/// Receipt-lease outcomes, separate from original jobs and post-processing ACK budgets.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, JsonSchema)]
pub struct ConsumerVisibilityMetrics {
    /// Delivered attempts retaining valid acknowledgement rights.
    pub active: u64,
    /// Receipt leases that expired.
    pub expired: u64,
    /// Valid leases acknowledged successfully.
    pub acknowledged: u64,
    /// Valid leases cancelled by the overall workflow outcome.
    pub cancelled: u64,
    /// Old attempts still occupying workers at the observation boundary.
    pub running_expired: u64,
    /// Expired attempts that physically finished processing.
    pub completed_after_expiry: u64,
    /// Old acknowledgements actually ignored at the broker.
    pub ignored_acks: u64,
    /// Queued visits closed when their lease expired.
    pub queued_expired: u64,
    /// Post-processing ACK waits invalidated by receipt-lease expiry.
    pub ack_waits_expired: u64,
}

/// Logical broker acknowledgement outcomes, independent of worker occupancy.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, JsonSchema)]
pub struct ConsumerAckMetrics {
    /// Pending ACK waits closed when volatile broker records were lost.
    #[serde(default)]
    pub lost: u64,
    /// Additional broker deliveries scheduled for retained messages, not new ingress jobs.
    #[serde(default)]
    pub redeliveries: u64,
    /// Acknowledgements that missed their separate post-processing budget.
    #[serde(default)]
    pub timed_out: u64,
    /// Consumer processing completed but acknowledgement has not been recorded.
    pub pending: u64,
    /// Logical acknowledgements recorded before the workflow deadline.
    pub acknowledged: u64,
    /// Pending acknowledgements cancelled by workflow expiration.
    pub expired: u64,
}

#[derive(Debug, Clone, Default)]
struct WorkloadAccounting {
    physical_reads: PhysicalReadMetrics,
    consumer_visibility: ConsumerVisibilityMetrics,
    consumer_ack: ConsumerAckMetrics,
    producer_ack_samples: Vec<u64>,
    async_completed: u64,
    async_rejected: u64,
    write_acks_pending: u64,
    write_acks_satisfied: u64,
    write_acks_expired: u64,
    write_acks_cancelled: u64,
    failovers: u64,
    retries_scheduled: u64,
    rejection_counts: RejectionCounts,
    arrivals: u64,
    completed: u64,
    rejected: u64,
    latencies: Vec<u64>,
}

/// Full-state evidence for a declared physical wire at the observation boundary.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, JsonSchema)]
pub struct LinkMetrics {
    /// Reverse response channel of a declared caller reads_from connection.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub reply: Option<bool>,
    /// Source node.
    pub from: String,
    /// Destination node.
    pub to: String,
    /// Declared finite wire capacity; null means unlimited.
    pub bandwidth_bytes_per_sec: Option<u64>,
    /// Requests handed to this wire.
    pub departures: u64,
    /// Destination arrivals actually processed, including arrivals rejected there.
    pub deliveries: u64,
    /// Transfer time elapsed but destination arrival is not yet processed at this boundary.
    pub arrival_pending: u64,
    /// Payload serializations completed, including requests still propagating afterward.
    pub transmissions_completed: u64,
    /// Bytes in fully serialized payloads, excluding partial transmissions.
    pub completed_payload_bytes: u64,
    /// Requests waiting for a serialization slot at the observation boundary.
    pub waiting: u64,
    /// Requests currently serializing.
    pub transmitting: u64,
    /// Serialized requests still propagating to the destination.
    pub propagating: u64,
    /// Serialization slot time occupied inside the observed window.
    pub busy_ms: u64,
    /// Serialization occupancy over the observed window; null for unlimited wires.
    pub utilisation_permille: Option<u32>,
}

/// Everything one run reports.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, schemars::JsonSchema)]
pub struct SimulationReport {
    /// The derived model the run executed.
    pub model: Network,
    /// Per-station metrics in station order.
    pub stations: Vec<StationMetrics>,
    /// Network totals and end-to-end metrics.
    pub network: NetworkMetrics,
    /// Declared wire evidence, independent of retained trace coverage.
    #[serde(skip_serializing_if = "Vec::is_empty")]
    pub links: Vec<LinkMetrics>,
    /// Per-lane database evidence for explicit shard studies.
    #[serde(skip_serializing_if = "Vec::is_empty")]
    pub shards: Vec<ShardMetrics>,
    /// Actual logical replication and replica-read observations.
    #[serde(skip_serializing_if = "Vec::is_empty")]
    pub replication: Vec<ReplicationMetrics>,
    /// Caller-boundary state sampled at the observation boundary.
    #[serde(skip_serializing_if = "Vec::is_empty")]
    pub circuits: Vec<crate::CircuitMetrics>,
    /// Named workload journey totals, including events dropped from the replay trace.
    #[serde(skip_serializing_if = "Vec::is_empty")]
    pub workloads: Vec<WorkloadMetrics>,
    /// Declared time buckets, one series per station in station order.
    pub series: Vec<StationSeries>,
    /// Bucket width, in whole milliseconds, echoed.
    pub bucket_width_ms: u64,
    /// Bucket count, echoed.
    pub bucket_count: u64,
    /// The retained event trace.
    pub trace: Vec<TraceEvent>,
    /// Kept and dropped trace counts.
    pub truncation: Truncation,
    /// Why the run stopped, or `None` while it is still running.
    pub stop: Option<StopReason>,
    /// The observation boundary in milliseconds. Utilisation and bucket capacity use this.
    pub covered_ms: u64,
    /// Events processed, including any whose trace event was dropped.
    pub events_processed: u64,
}

impl SimulationReport {
    /// Reports whether this is a final report rather than a running snapshot.
    pub fn is_final(&self) -> bool {
        self.stop.is_some()
    }
}

/// A snapshot of the whole network engine, enough to resume a run exactly.
#[derive(Debug, Clone)]
pub struct NetworkSnapshot {
    engine: NetworkEngine,
}

impl NetworkSnapshot {
    /// Rebuilds the engine at the snapshotted point.
    pub fn restore(&self) -> NetworkEngine {
        self.engine.clone()
    }

    /// Simulated time captured by the snapshot.
    pub fn captured_at(&self) -> SimTime {
        self.engine.now
    }
}

/// Physical broker restart counters, independent of request trace retention.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, schemars::JsonSchema)]
pub struct BrokerRestartMetrics {
    /// Retained broker records lost in volatile crashes, not unique processing visits.
    #[serde(default)]
    pub message_losses: u64,
    /// Delivered visits that completed processing after their broker record was lost.
    #[serde(default)]
    pub orphaned_completions: u64,
    /// Acknowledgements actually ignored after volatile record loss.
    #[serde(default)]
    pub ignored_acks: u64,
    /// Crash events processed by the engine.
    pub crashes: u64,
    /// Restart-end events processed; another declared outage can still block admission.
    pub recoveries: u64,
    /// Retained messages at each crash, summed across restarts, not unique jobs.
    pub message_survivals: u64,
    /// Unaccepted broker visits interrupted by crashes.
    pub interrupted_visits: u64,
}

/// One immutable accepted broker message, independent of its delivery attempts.
#[derive(Debug, Clone)]
struct RetainedMessage {
    broker: usize,
    workload: usize,
    created_ms: u64,
    broker_hop: u32,
}

#[derive(Debug, Clone)]
struct PendingCacheFill {
    station: usize,
    key: Option<String>,
    generation: u64,
    write: bool,
}

type WriteAckWaiters = BTreeMap<(usize, Option<String>, u32), BTreeSet<(u64, u64)>>;

/// The multi-station discrete-event engine.
#[derive(Debug, Clone)]
pub struct NetworkEngine {
    query_groups: BTreeMap<u64, quorum::ReadGroup>,
    query_packets: Vec<quorum::QueryPacket>,
    query_reply_wires: BTreeSet<(usize, usize)>,
    query_trace: Option<QueryTrace>,
    // Group by copy threshold so resolving one committed key never scans unrelated requests.
    pending_write_acks: WriteAckWaiters,
    circuits: BTreeMap<(usize, usize), crate::circuit::Breaker>,
    replication: BTreeMap<(usize, usize), u64>,
    versions: BTreeMap<usize, u64>,
    keyed_versions: BTreeMap<(usize, Option<String>), u64>,
    keyed_replica_versions: BTreeMap<(usize, Option<String>), u64>,
    keyed_replica_reads: BTreeMap<(usize, Option<String>), (u64, u64)>,
    replica_versions: BTreeMap<usize, u64>,
    replica_reads: BTreeMap<usize, (u64, u64)>,
    replica_applied: BTreeMap<usize, u64>,
    model: Network,
    rng: SplitMix64,
    /// Draws for random arrival gaps, separate so even-arrival runs replay exactly as before.
    arrival_rng: SplitMix64,
    /// Draws for the slow tail, separate so runs without one replay exactly as before.
    tail_rng: SplitMix64,
    /// Instances serving at each station; a server slot at or above this count takes no new work.
    active_servers: Vec<u32>,
    /// Autoscaling state for the stations that scale.
    scaling: BTreeMap<usize, ScaleState>,
    queue: BTreeMap<(u64, u64), Scheduled>,
    next_sequence: u64,
    now: SimTime,
    /// Per station, when each server next becomes free.
    servers_free_at: Vec<Vec<SimTime>>,
    /// Per station, when each server last started the service it holds.
    busy_since: Vec<Vec<Option<SimTime>>>,
    /// Exact visit holding each worker, including retained caller reservations.
    server_owners: Vec<Vec<Option<u64>>>,
    /// Per station, waiting requests in arrival order.
    waiting: Vec<VecDeque<u64>>,
    state: Vec<RequestState>,
    held_callers: BTreeMap<u64, Vec<(usize, usize, u64)>>,
    admission_holds: BTreeSet<u64>,
    blocked_admissions: BTreeMap<usize, VecDeque<u64>>,
    retained_messages: BTreeMap<u64, RetainedMessage>,
    broker_restarts: BTreeMap<usize, BrokerRestartMetrics>,
    outage_windows: BTreeMap<usize, Vec<(u64, u64)>>,
    wire_clock: crate::wire::WireClock,
    link_specs: BTreeMap<(usize, usize), crate::LinkDelay>,
    arrivals: Vec<u64>,
    completions: Vec<u64>,
    hop_limited_visits: Vec<u64>,
    cache_contents: BTreeMap<usize, crate::cache::Contents>,
    pending_cache_fills: BTreeMap<u64, Vec<PendingCacheFill>>,
    pending_write_backs: BTreeMap<u64, Vec<usize>>,
    rejections: Vec<u64>,
    station_rejection_counts: Vec<RejectionCounts>,
    station_retries_scheduled: Vec<u64>,
    busy_servers: Vec<u32>,
    /// Per station and bucket: arrivals.
    bucket_arrivals: Vec<Vec<u64>>,
    /// Per station and bucket: service completions.
    bucket_completions: Vec<Vec<u64>>,
    /// Per station and bucket: rejections.
    bucket_rejections: Vec<Vec<u64>>,
    /// Integral of waiting depth over time, in request-milliseconds.
    bucket_queue_ms: Vec<Vec<u64>>,
    queue_accounted_at: Vec<u64>,
    /// Per station and bucket: server time occupied inside the bucket.
    bucket_busy_ms: Vec<Vec<u64>>,
    /// Per station and bucket: largest waiting-request count observed inside the bucket.
    bucket_max_queue: Vec<Vec<u64>>,
    /// Per station, latency of every completion it processed.
    latency_samples: Vec<Vec<u64>>,
    /// Per station, server time occupied by services that have already finished.
    busy_done_ms: Vec<u64>,
    workload_accounting: Vec<WorkloadAccounting>,
    ingress_arrivals: u64,
    completed: u64,
    rejected: u64,
    truncated_journeys: u64,
    end_to_end_samples: Vec<u64>,
    /// Per station, completions so far. Drives the equal-split round-robin.
    routed_from: Vec<u64>,
    trace: VecDeque<TraceEvent>,
    trace_sequence: u64,
    trace_dropped: u64,
    trace_total: u64,
    events_processed: u64,
    cancelled: bool,
    stop: Option<StopReason>,
}

impl NetworkEngine {
    /// Creates an engine and schedules every ingress arrival.
    ///
    /// # Errors
    ///
    /// Returns a message when the model is structurally unusable or when the scheduler cannot hold
    /// the run. A run whose budget is smaller than its schedule is not refused: the budget stops it
    /// early and is reported as [`StopReason::EventBudgetExhausted`].
    pub fn new(model: Network) -> Result<Self, String> {
        model.audited()?;
        if model.run.arrival_interval_ms == 0 {
            return Err("arrival_interval_ms must be at least 1".to_owned());
        }
        if model.run.bucket_ms == 0 {
            return Err("bucket_ms must be at least 1".to_owned());
        }
        if model.ingress.is_empty() {
            return Err("model has no ingress".to_owned());
        }
        if model.run.duration_ms > MAX_SCHEDULABLE_MS {
            return Err(format!(
                "run window exceeds the schedulable range of {MAX_SCHEDULABLE_MS}ms"
            ));
        }
        if model.run.max_sim_time_ms > MAX_SCHEDULABLE_MS {
            return Err(format!(
                "simulated-time budget exceeds the schedulable range of {MAX_SCHEDULABLE_MS}ms"
            ));
        }
        let scheduled = model.scheduled_arrivals();
        // `max_events` is a runtime budget, not a construction bound: when the run reaches it the
        // engine stops and reports `EventBudgetExhausted`, exactly as the single-station path does.
        // The hard construction guard is the scheduler's sequence space, which bounds how many
        // arrivals can be scheduled at all; the transport layer caps arrivals per run separately.
        if scheduled > MAX_SCHEDULER_SEQUENCE {
            return Err(format!(
                "run schedules {scheduled} arrivals, more than the scheduler's sequence space of {MAX_SCHEDULER_SEQUENCE}"
            ));
        }

        let station_count = model.stations.len();
        let bucket_count = model
            .run
            .duration_ms
            .min(model.run.max_sim_time_ms)
            .div_ceil(model.run.bucket_ms) as usize;
        let mut servers_free_at = Vec::with_capacity(station_count);
        let mut busy_since = Vec::with_capacity(station_count);
        let mut server_owners = Vec::with_capacity(station_count);
        let mut waiting = Vec::with_capacity(station_count);
        for station in &model.stations {
            // A pass-through station never queues and never occupies a server, so it is sized as zero
            // servers and its requests dispatch immediately. Its `servers` value stays one in the
            // model because the document declares no capacity for it.
            let capacity = if station.is_pass_through() {
                0
            } else {
                let ceiling = model
                    .run
                    .autoscaling
                    .iter()
                    .find(|policy| policy.node_id == station.id)
                    .map_or(0, |policy| policy.max_servers);
                station.servers.max(ceiling) as usize
            };
            servers_free_at.push(vec![SimTime::ZERO; capacity]);
            busy_since.push(vec![None; capacity]);
            server_owners.push(vec![None; capacity]);
            waiting.push(VecDeque::new());
        }

        let mut link_specs = BTreeMap::new();
        for workload in &model.run.workloads {
            for link in &workload.link_delays {
                link_specs
                    .entry((
                        model.index_of(&link.from).expect("audited link"),
                        model.index_of(&link.to).expect("audited link"),
                    ))
                    .or_insert_with(|| link.clone());
            }
        }
        let mut query_reply_wires = BTreeSet::new();
        for workload in &model.run.workloads {
            if let Some(policy) = &workload.physical_read_quorum {
                let caller = model
                    .index_of(&workload.path[workload.path.len() - 2])
                    .unwrap();
                for target in &policy.targets {
                    let target = model.index_of(target).unwrap();
                    let forward = link_specs
                        .entry((caller, target))
                        .or_insert_with(|| crate::LinkDelay {
                            from: model.stations[caller].id.clone(),
                            to: model.stations[target].id.clone(),
                            latency_ms: 0,
                            cross_region_ms: 0,
                            payload_bytes: 0,
                            bandwidth_bytes_per_sec: None,
                        })
                        .clone();
                    link_specs
                        .entry((target, caller))
                        .or_insert_with(|| crate::LinkDelay {
                            from: model.stations[target].id.clone(),
                            to: model.stations[caller].id.clone(),
                            ..forward
                        });
                    query_reply_wires.insert((target, caller));
                }
            }
        }
        let mut outage_windows: BTreeMap<usize, Vec<(u64, u64)>> = BTreeMap::new();
        for workload in &model.run.workloads {
            for (node, start, end) in workload
                .outages
                .iter()
                .map(|window| (&window.node_id, window.start_ms, window.end_ms))
                .chain(
                    workload
                        .broker_restarts
                        .iter()
                        .map(|window| (&window.node_id, window.start_ms, window.end_ms)),
                )
            {
                outage_windows
                    .entry(model.index_of(node).expect("audited outage"))
                    .or_default()
                    .push((start, end));
            }
        }
        let replication = model
            .run
            .workloads
            .iter()
            .flat_map(|workload| workload.replication.iter())
            .map(|rule| {
                (
                    (
                        model.index_of(&rule.primary).unwrap(),
                        model.index_of(&rule.replica).unwrap(),
                    ),
                    rule.lag_ms,
                )
            })
            .collect();
        let mut engine = Self {
            query_groups: BTreeMap::new(),
            query_packets: Vec::new(),
            query_reply_wires,
            query_trace: None,
            circuits: BTreeMap::new(),
            replication,
            versions: BTreeMap::new(),
            pending_write_acks: BTreeMap::new(),
            keyed_versions: BTreeMap::new(),
            keyed_replica_versions: BTreeMap::new(),
            keyed_replica_reads: BTreeMap::new(),
            replica_versions: BTreeMap::new(),
            replica_reads: BTreeMap::new(),
            replica_applied: BTreeMap::new(),
            rng: SplitMix64::new(model.run.seed),
            arrival_rng: SplitMix64::new(model.run.seed ^ 0xa771_7a15_0000_0002),
            tail_rng: SplitMix64::new(model.run.seed ^ 0x5157_7a11_0000_0001),
            active_servers: model
                .stations
                .iter()
                .map(|station| station.servers)
                .collect(),
            scaling: BTreeMap::new(),
            queue: BTreeMap::new(),
            next_sequence: 0,
            now: SimTime::ZERO,
            servers_free_at,
            busy_since,
            server_owners,
            waiting,
            state: Vec::new(),
            outage_windows,
            wire_clock: crate::wire::WireClock::default(),
            link_specs,
            arrivals: vec![0; station_count],
            completions: vec![0; station_count],
            hop_limited_visits: vec![0; station_count],
            cache_contents: model
                .run
                .workloads
                .iter()
                .flat_map(|workload| &workload.cache_rules)
                .filter_map(|rule| {
                    rule.capacity_entries.map(|capacity| {
                        (
                            model.index_of(&rule.node_id).unwrap(),
                            crate::cache::Contents::new(
                                capacity,
                                rule.ttl_ms,
                                rule.write_policy == crate::model::CacheWritePolicy::WriteThrough,
                            )
                            .with_write_back(
                                rule.write_policy == crate::model::CacheWritePolicy::WriteBack,
                            ),
                        )
                    })
                })
                .collect(),
            pending_cache_fills: BTreeMap::new(),
            pending_write_backs: BTreeMap::new(),
            rejections: vec![0; station_count],
            station_rejection_counts: vec![RejectionCounts::default(); station_count],
            station_retries_scheduled: vec![0; station_count],
            held_callers: BTreeMap::new(),
            admission_holds: BTreeSet::new(),
            blocked_admissions: BTreeMap::new(),
            retained_messages: BTreeMap::new(),
            broker_restarts: BTreeMap::new(),
            busy_servers: vec![0; station_count],
            bucket_arrivals: vec![vec![0; bucket_count]; station_count],
            bucket_completions: vec![vec![0; bucket_count]; station_count],
            bucket_rejections: vec![vec![0; bucket_count]; station_count],
            bucket_queue_ms: vec![vec![0; bucket_count]; station_count],
            queue_accounted_at: vec![0; station_count],
            bucket_busy_ms: vec![vec![0; bucket_count]; station_count],
            bucket_max_queue: vec![vec![0; bucket_count]; station_count],
            latency_samples: vec![Vec::new(); station_count],
            busy_done_ms: vec![0; station_count],
            workload_accounting: vec![WorkloadAccounting::default(); model.run.workloads.len()],
            ingress_arrivals: 0,
            completed: 0,
            rejected: 0,
            truncated_journeys: 0,
            end_to_end_samples: Vec::new(),
            routed_from: vec![0; station_count],
            trace: VecDeque::new(),
            trace_sequence: 0,
            trace_dropped: 0,
            trace_total: 0,
            events_processed: 0,
            cancelled: false,
            stop: None,
            model,
        };
        engine.rng = SplitMix64::new(engine.model.run.seed);
        engine.arrival_rng = SplitMix64::new(engine.model.run.seed ^ 0xa771_7a15_0000_0002);
        engine.tail_rng = SplitMix64::new(engine.model.run.seed ^ 0x5157_7a11_0000_0001);
        engine.scaling.clear();
        for policy in engine.model.run.autoscaling.clone() {
            let Some(station) = engine.model.index_of(&policy.node_id) else {
                continue;
            };
            let start = engine.model.stations[station]
                .servers
                .clamp(policy.min_servers, policy.max_servers);
            engine.active_servers[station] = start;
            let first_check = policy.interval_ms;
            engine.scaling.insert(
                station,
                ScaleState {
                    policy,
                    active: start,
                    pending: None,
                    last_check_ms: 0,
                    last_busy_ms: 0,
                    scale_ups: 0,
                    scale_downs: 0,
                    timeline: vec![ScalePoint {
                        at_ms: 0,
                        servers: start,
                    }],
                },
            );
            if first_check <= engine.cutoff_ms() {
                engine.schedule(first_check, Scheduled::ScaleCheck { station });
            }
        }
        let recoveries: std::collections::BTreeSet<_> = engine
            .outage_windows
            .iter()
            .flat_map(|(&station, windows)| windows.iter().map(move |&(_, end)| (end, station)))
            .collect();
        for (end, station) in recoveries {
            engine.schedule(end, Scheduled::Recovery { station });
        }
        let restarts: BTreeSet<_> = engine
            .model
            .run
            .workloads
            .iter()
            .flat_map(|workload| &workload.broker_restarts)
            .map(|restart| {
                (
                    restart.start_ms,
                    restart.end_ms,
                    engine.model.index_of(&restart.node_id).unwrap(),
                    restart.durable,
                )
            })
            .collect();
        for (start, end, station, durable) in restarts {
            engine.broker_restarts.entry(station).or_default();
            engine.schedule(start, Scheduled::BrokerCrash { station, durable });
            engine.schedule(end, Scheduled::BrokerRecovered { station });
        }
        engine.schedule_ingress();
        Ok(engine)
    }

    /// Allocates one request identity and its state.
    ///
    /// Every request — ingress or routed — takes its identity from this single counter, which is what
    /// keeps an ingress stream's pre-scheduled identity from colliding with a routed request's.
    fn create_request(
        &mut self,
        created_ms: u64,
        hops: u32,
        end_on_arrival: bool,
        origin_ingress: bool,
        parent_request: Option<u64>,
    ) -> u64 {
        let request = self.state.len() as u64;
        let root = parent_request.map_or(request, |parent| self.state[parent as usize].root);
        self.state.push(RequestState {
            circuit_caller: None,
            circuit_epoch: None,
            circuit_token: None,
            recovery_probe: false,
            failover_from: None,
            retries: 0,
            retry_plan: None,
            root,
            terminal: false,
            current_visit: request,
            station: None,
            visit_completed: false,
            reservation: None,
            rejection_accounted: true,
            async_accepted: false,
            consumer_ack_pending: false,
            consumer_lease_active: false,
            consumer_lease_deadline: None,
            consumer_detached: false,
            consumer_orphaned: false,
            query_coordinator: None,
            query_reply_sent: false,
            query_cancelled: false,
            consumer_redeliveries: 0,
            write_ack: None,
            freshness_target: None,
            service_slot: None,
            created_ms,
            hops,
            end_on_arrival,
            origin_ingress,
            parent_request,
            workload: None,
            cache_outcome: None,
            route_plan: None,
            route_from: None,
            routed_child: None,
            arrived: false,
            payload_bytes: 0,
            transmission: None,
            rejection_reason: None,
        });
        request
    }

    /// Schedules every ingress arrival: at each ingress, one stream starting at time zero.
    fn schedule_ingress(&mut self) {
        if !self.model.run.workloads.is_empty() {
            let workloads = self.model.run.workloads.clone();
            let stations: Vec<usize> = workloads
                .iter()
                .map(|workload| {
                    self.model
                        .index_of(&workload.path[0])
                        .expect("audited workload")
                })
                .collect();
            // Times are drawn workload by workload, so the random streams stay what they were.
            let mut arrivals: Vec<(u64, usize)> = Vec::new();
            for (index, workload) in workloads.iter().enumerate() {
                for (start, end, interval) in workload.traffic_segments() {
                    let times = self.arrival_times(start, end, interval);
                    arrivals.extend(times.into_iter().map(|time| (time, index)));
                }
            }
            take_turns_on_ties(&mut arrivals, workloads.len(), self.model.run.seed);
            for (time, index) in arrivals {
                let request = self.create_request(time, 0, false, true, None);
                self.state[request as usize].workload = Some(index);
                self.schedule(
                    time,
                    Scheduled::Arrival {
                        station: stations[index],
                        request,
                    },
                );
            }
            return;
        }

        let interval = self.model.run.arrival_interval_ms;
        let ingress = self.model.ingress.clone();
        let mut streams: Vec<(u64, usize)> = Vec::new();
        if self.model.run.arrival_process.is_even() {
            let count = self.model.run.duration_ms.div_ceil(interval);
            for tick in 0..count {
                let time = tick.saturating_mul(interval);
                streams.extend(ingress.iter().map(|station| (time, *station)));
            }
        } else {
            // Each ingress draws its own stream, so adding an ingress does not reshuffle the others.
            for station in &ingress {
                let times = self.arrival_times(0, self.model.run.duration_ms, interval);
                streams.extend(times.into_iter().map(|time| (time, *station)));
            }
            streams.sort_by_key(|&(time, station)| (time, station));
        }
        for (time, station) in streams {
            let request = self.create_request(time, 0, false, true, None);
            self.schedule(time, Scheduled::Arrival { station, request });
        }
    }

    /// Arrival times in `[start, end)`: every `interval` when arrivals are even, otherwise exponential
    /// gaps with `interval` as their mean, starting one gap after `start`.
    fn arrival_times(&mut self, start: u64, end: u64, interval: u64) -> Vec<u64> {
        if self.model.run.arrival_process.is_even() {
            return (0..(end - start).div_ceil(interval))
                .map(|tick| start + tick * interval)
                .collect();
        }
        let mut times = Vec::new();
        let mut time = start;
        loop {
            time = time.saturating_add(exponential_gap(&mut self.arrival_rng, interval));
            if time >= end {
                return times;
            }
            times.push(time);
        }
    }

    /// Borrows the model this engine executes.
    pub fn model(&self) -> &Network {
        &self.model
    }

    /// Seed every random draw in this run uses.
    pub fn seed(&self) -> u64 {
        self.model.run.seed
    }

    /// Simulated time reached so far.
    pub fn now(&self) -> SimTime {
        self.now
    }

    /// Events processed, including any whose trace event was dropped.
    pub fn events_processed(&self) -> u64 {
        self.events_processed
    }

    /// The retained trace so far.
    pub fn trace(&self) -> &VecDeque<TraceEvent> {
        &self.trace
    }

    /// Asks the run to stop at the next step boundary.
    pub fn cancel(&mut self) {
        self.cancelled = true;
    }

    /// Reports whether cancellation was requested.
    pub fn is_cancelled(&self) -> bool {
        self.cancelled
    }

    /// Captures the whole engine state for replay.
    pub fn snapshot(&self) -> NetworkSnapshot {
        NetworkSnapshot {
            engine: self.clone(),
        }
    }

    /// Processes exactly one event, returning the trace event it emitted.
    pub fn step(&mut self) -> Option<TraceEvent> {
        if self.stop.is_some() {
            return None;
        }
        if self.cancelled {
            self.stop = Some(StopReason::Cancelled);
            return None;
        }
        if self.events_processed >= self.model.run.max_events {
            self.stop = Some(StopReason::EventBudgetExhausted);
            return None;
        }
        if self.state.len() > MAX_REQUEST_VISITS {
            self.stop = Some(StopReason::Bounded);
            return None;
        }
        let Some((&(time_ms, _sequence), _)) = self.queue.iter().next() else {
            self.stop = Some(StopReason::Drained);
            return None;
        };
        if time_ms > self.cutoff_ms() {
            // The next event lies past the observation boundary; it is left scheduled, not processed.
            self.stop = Some(self.cutoff_stop());
            return None;
        }
        let Some((_, kind)) = self.queue.pop_first() else {
            self.stop = Some(StopReason::Drained);
            return None;
        };
        self.now = SimTime::from_millis(time_ms);
        self.events_processed = self.events_processed.saturating_add(1);
        self.handle(kind);
        self.trace.back().cloned()
    }

    /// Runs until a stop condition is reached and reports the result.
    pub fn run(&mut self) -> SimulationReport {
        while self.step().is_some() {}
        self.report()
    }

    /// The observation cutoff: the earliest applicable boundary. An event exactly on it is processed.
    pub fn cutoff_ms(&self) -> u64 {
        self.model
            .run
            .duration_ms
            .min(self.model.run.max_sim_time_ms)
    }

    /// The stop reason implied by reaching the cutoff. Ties go to the explicit time budget.
    fn cutoff_stop(&self) -> StopReason {
        if self.model.run.max_sim_time_ms <= self.model.run.duration_ms {
            StopReason::TimeBudgetExhausted
        } else {
            StopReason::DurationReached
        }
    }

    /// The boundary this report observes.
    ///
    /// Reaching the cutoff or draining the queue observes the whole cutoff window. A budget or a halt
    /// that stops the run early observes only up to the last processed event, so its report is
    /// partial by construction.
    fn observation_ms(&self) -> u64 {
        match self.stop {
            Some(
                StopReason::DurationReached | StopReason::TimeBudgetExhausted | StopReason::Drained,
            ) => self.cutoff_ms(),
            Some(
                StopReason::EventBudgetExhausted | StopReason::Cancelled | StopReason::Bounded,
            )
            | None => self.now.millis(),
        }
    }

    /// Bucket index one timestamp belongs to, clamped into the declared series.
    ///
    /// The last bucket is a partial bucket: it ends at the observation boundary when that boundary
    /// does not fall on a bucket edge. An event exactly on the boundary therefore belongs to the last
    /// bucket, which keeps the buckets summing to the aggregates.
    fn bucket_of(&self, time_ms: u64) -> usize {
        let width = self.model.run.bucket_ms.max(1);
        let last = self
            .bucket_arrivals
            .first()
            .map_or(0, Vec::len)
            .saturating_sub(1);
        ((time_ms / width) as usize).min(last)
    }

    /// Schedules one event under the total order `(time, sequence)`.
    ///
    /// The key and the event live in one map entry, so the order an event runs in cannot be separated
    /// from the event itself. `sequence` is assigned at scheduling time, which is what makes a tie at
    /// one timestamp replay identically.
    fn schedule(&mut self, time_ms: u64, kind: Scheduled) {
        if self.next_sequence > MAX_SCHEDULER_SEQUENCE || time_ms > MAX_SCHEDULABLE_MS {
            // Refuse out-of-range events rather than wrapping sequence or running them early.
            self.stop = Some(StopReason::Bounded);
            return;
        }
        let sequence = self.next_sequence;
        self.next_sequence = self.next_sequence.saturating_add(1);
        self.queue.insert((time_ms, sequence), kind);
    }

    /// Pushes a trace event, dropping the oldest when the retained cap is reached.
    fn emit(
        &mut self,
        station: usize,
        request: u64,
        kind: TraceKind,
        station_latency_ms: Option<u64>,
        end_to_end_latency_ms: Option<u64>,
    ) {
        let cap = self.model.run.max_trace_events as usize;
        let depth = self.waiting[station].len() as u64;
        let index = self.bucket_of(self.now.millis());
        if let Some(slot) = self
            .bucket_max_queue
            .get_mut(station)
            .and_then(|buckets| buckets.get_mut(index))
        {
            *slot = (*slot).max(depth);
        }
        let event = TraceEvent {
            query_coordinator: self.state[request as usize].query_coordinator,
            query: self.query_trace.clone(),
            visibility_deadline_ms: self.state[request as usize].consumer_lease_deadline,
            delivery_orphaned: self.state[request as usize]
                .consumer_orphaned
                .then_some(true),
            delivery_expired: self.state[request as usize]
                .consumer_lease_deadline
                .map(|_| self.state[request as usize].consumer_detached),
            circuit_probe: if matches!(kind, TraceKind::Route | TraceKind::Arrival)
                && (self.state[request as usize].recovery_probe
                    || self.state[request as usize]
                        .circuit_token
                        .is_some_and(|token| self.state[token as usize].recovery_probe))
            {
                Some(true)
            } else {
                None
            },
            failover_from: if kind == TraceKind::Route {
                self.state[request as usize]
                    .failover_from
                    .map(|index| self.model.stations[index].id.clone())
            } else {
                None
            },
            redelivery_broker: if kind == TraceKind::ConsumerRedelivery {
                self.state[request as usize]
                    .workload
                    .and_then(|index| self.model.run.workloads[index].async_handoff.clone())
            } else {
                None
            },
            retry_request: if matches!(kind, TraceKind::Retry | TraceKind::ConsumerRedelivery) {
                self.state[request as usize].retry_plan.map(|plan| plan.1)
            } else {
                None
            },
            retry_due_ms: if matches!(kind, TraceKind::Retry | TraceKind::ConsumerRedelivery) {
                self.state[request as usize].retry_plan.map(|plan| plan.0)
            } else {
                None
            },
            counts_as_station_rejection: if matches!(
                kind,
                TraceKind::Rejection
                    | TraceKind::Retry
                    | TraceKind::ConsumerDeliveryRejected
                    | TraceKind::ConsumerLeaseExpired
                    | TraceKind::ReadQueryRejected
            ) {
                Some(self.state[request as usize].rejection_accounted)
            } else {
                None
            },
            required_write_copies: self.state[request as usize]
                .write_ack
                .map(|(_, _, required)| required),
            write_version: self.state[request as usize]
                .write_ack
                .map(|(_, version, _)| version),
            visible_write_copies: self.state[request as usize].write_ack.map(
                |(primary, version, _)| {
                    self.visible_write_copies(primary, &self.storage_key(request), version)
                },
            ),
            storage_key: if self.model.stations[station].kind == "database" {
                self.storage_key(request)
            } else {
                None
            },
            required_read_copies: self
                .read_copy_visibility(station, request)
                .map(|(required, _)| required),
            visible_read_copies: self
                .read_copy_visibility(station, request)
                .map(|(_, visible)| visible),
            hop_limited: (kind == TraceKind::JourneyEnd)
                .then_some(self.state[request as usize].end_on_arrival),
            required_replica_version: self
                .state
                .get(request as usize)
                .and_then(|state| state.freshness_target),
            sequence: self.trace_sequence,
            time_ms: self.now.millis(),
            station,
            station_id: self.model.stations[station].id.clone(),
            request,
            parent_request: self
                .state
                .get(request as usize)
                .and_then(|state| state.parent_request),
            workload_id: self
                .state
                .get(request as usize)
                .and_then(|state| state.workload)
                .map(|index| self.model.run.workloads[index].id.clone()),
            cache_outcome: self
                .state
                .get(request as usize)
                .and_then(|state| state.cache_outcome),
            route_to: if kind == TraceKind::Route {
                self.state
                    .get(request as usize)
                    .and_then(|state| state.route_plan)
                    .map(|(to, _)| self.model.stations[to].id.clone())
            } else {
                None
            },
            arrival_due_ms: if kind == TraceKind::Route {
                self.state
                    .get(request as usize)
                    .and_then(|state| state.route_plan)
                    .map(|(_, due)| due)
            } else {
                None
            },
            transmission_start_ms: if kind == TraceKind::Route {
                self.state
                    .get(request as usize)
                    .and_then(|state| state.transmission)
                    .map(|(start, _)| start)
            } else {
                None
            },
            transmission_end_ms: if kind == TraceKind::Route {
                self.state
                    .get(request as usize)
                    .and_then(|state| state.transmission)
                    .map(|(_, end)| end)
            } else {
                None
            },
            rejection_reason: if matches!(
                kind,
                TraceKind::Rejection
                    | TraceKind::Retry
                    | TraceKind::ConsumerDeliveryRejected
                    | TraceKind::ConsumerLeaseExpired
                    | TraceKind::ReadQueryRejected
            ) {
                self.state
                    .get(request as usize)
                    .and_then(|state| state.rejection_reason)
            } else {
                None
            },
            kind,
            queue_depth: depth,
            busy_servers: self.busy_servers[station],
            station_latency_ms,
            end_to_end_latency_ms,
        };
        self.trace_total = self.trace_total.saturating_add(1);
        self.trace_sequence = self.trace_sequence.saturating_add(1);
        if cap == 0 {
            self.trace_dropped = self.trace_dropped.saturating_add(1);
            return;
        }
        if self.trace.len() >= cap {
            self.trace.pop_front();
            self.trace_dropped = self.trace_dropped.saturating_add(1);
        }
        self.trace.push_back(event);
    }

    /// Records a finished service interval: it joins the station total and the buckets it spans.
    ///
    /// The interval is split at bucket boundaries so every occupied millisecond lands in exactly one
    /// bucket, and the station total is the sum of the finished intervals plus the still-running ones
    /// clipped to the observation boundary.
    fn account_busy(&mut self, station: usize, start_ms: u64, end_ms: u64) {
        if end_ms <= start_ms {
            return;
        }
        self.busy_done_ms[station] = self.busy_done_ms[station].saturating_add(end_ms - start_ms);
        let width = self.model.run.bucket_ms.max(1);
        split_busy(&mut self.bucket_busy_ms[station], width, start_ms, end_ms);
    }

    /// Server time occupied at `station` over the covered window.
    ///
    /// Finished intervals come from the accumulated total; a service still running at the boundary
    /// contributes the part of its interval that falls inside the window, clipped to it. Reading this
    /// repeatedly cannot double count because the running part is derived, never accumulated.
    fn busy_ms_covered(&self, station: usize, covered_ms: u64) -> u64 {
        let mut total = self.busy_done_ms[station];
        for (index, started) in self.busy_since[station].iter().enumerate() {
            let Some(started) = started else {
                continue;
            };
            let end = self.servers_free_at[station][index]
                .millis()
                .min(covered_ms);
            total = total.saturating_add(end.saturating_sub(started.millis()));
        }
        total
    }

    fn handle(&mut self, kind: Scheduled) {
        match kind {
            Scheduled::ConsumerVisibility { station, request } => {
                self.expire_consumer_visibility(station, request)
            }
            Scheduled::ConsumerAckTimeout { station, request } => {
                let root = self.state[request as usize].root;
                if !self.state[root as usize].terminal
                    && self.state[request as usize].consumer_ack_pending
                {
                    if self.redeliver_consumer(station, request, true) {
                        return;
                    }
                    self.reject_request(
                        station,
                        request,
                        self.bucket_of(self.now.millis()),
                        RejectionReason::ConsumerAckTimeout,
                    );
                }
            }
            Scheduled::ConsumerRedelivery { broker, request } => {
                let root = self.state[request as usize].root;
                if self.state[root as usize].terminal {
                    return;
                }
                if self.unavailable(broker) {
                    let recovery = self.outage_windows[&broker]
                        .iter()
                        .filter(|&&(start, end)| {
                            start <= self.now.millis() && self.now.millis() < end
                        })
                        .map(|&(_, end)| end)
                        .max()
                        .unwrap();
                    self.schedule(recovery, Scheduled::ConsumerRedelivery { broker, request });
                    return;
                }
                self.emit(
                    broker,
                    request,
                    TraceKind::ConsumerRedeliveryReady,
                    None,
                    None,
                );
                self.route_to_successors(broker, request);
            }
            Scheduled::ConsumerAck { station, request } => {
                let root = self.state[request as usize].root;
                let detached = self.state[request as usize].consumer_detached;
                let orphaned = self.state[request as usize].consumer_orphaned;
                if !detached
                    && !orphaned
                    && (self.state[root as usize].terminal
                        || !self.state[request as usize].consumer_ack_pending)
                {
                    return;
                }
                let index = self.state[request as usize].workload.unwrap();
                let broker = self
                    .model
                    .index_of(
                        self.model.run.workloads[index]
                            .async_handoff
                            .as_ref()
                            .unwrap(),
                    )
                    .unwrap();
                if self.unavailable(broker) {
                    let recovery = self.outage_windows[&broker]
                        .iter()
                        .filter(|&&(start, end)| {
                            start <= self.now.millis() && self.now.millis() < end
                        })
                        .map(|&(_, end)| end)
                        .max()
                        .unwrap();
                    self.schedule(recovery, Scheduled::ConsumerAck { station, request });
                    return;
                }
                if orphaned {
                    self.broker_restarts.get_mut(&broker).unwrap().ignored_acks += 1;
                    self.emit(station, request, TraceKind::ConsumerAckIgnored, None, None);
                    self.state[request as usize].consumer_orphaned = false;
                    return;
                }
                if detached {
                    self.workload_accounting[index]
                        .consumer_visibility
                        .ignored_acks += 1;
                    self.emit(station, request, TraceKind::ConsumerAckIgnored, None, None);
                    self.state[request as usize].consumer_detached = false;
                    return;
                }
                if self.state[request as usize].consumer_lease_active {
                    self.state[request as usize].consumer_lease_active = false;
                    self.workload_accounting[index].consumer_visibility.active -= 1;
                    self.workload_accounting[index]
                        .consumer_visibility
                        .acknowledged += 1;
                }
                self.state[request as usize].consumer_ack_pending = false;
                self.workload_accounting[index].consumer_ack.pending -= 1;
                self.workload_accounting[index].consumer_ack.acknowledged += 1;
                self.emit(station, request, TraceKind::ConsumerAck, None, None);
                self.finish_journey(station, request, self.end_to_end_for(request));
            }
            Scheduled::RetryArrival { station, request } => {
                if self.state[self.state[request as usize].root as usize].terminal {
                    return;
                }
                let caller = self.state[request as usize].circuit_caller;
                let index = self.state[request as usize].workload.unwrap();
                if caller
                    .is_some_and(|caller| !self.circuit_allows(caller, station, request, index))
                {
                    let parent = self.state[request as usize].parent_request.unwrap();
                    self.reject_request(
                        station,
                        parent,
                        self.bucket_of(self.now.millis()),
                        RejectionReason::CircuitOpen,
                    );
                } else {
                    self.handle_arrival(station, request);
                }
            }
            Scheduled::Deadline { root } => self.expire_journey(root),
            Scheduled::QueueTimeout { station, request } => {
                if let Some(blocked) = self.blocked_admissions.get_mut(&station)
                    && let Some(position) = blocked.iter().position(|&id| id == request)
                {
                    blocked.remove(position);
                    self.reject_request(
                        station,
                        request,
                        self.bucket_of(self.now.millis()),
                        RejectionReason::QueueTimeout,
                    );
                    self.dispatch(station);
                    return;
                }
                if let Some(position) = self.waiting[station].iter().position(|&id| id == request) {
                    self.account_queue(station);
                    self.waiting[station].remove(position);
                    self.reject_request(
                        station,
                        request,
                        self.bucket_of(self.now.millis()),
                        RejectionReason::QueueTimeout,
                    );
                    self.dispatch(station);
                }
            }
            Scheduled::Replicate {
                source_request,
                primary,
                replica,
                version,
            } => {
                if self.unavailable(replica) {
                    let recovery = self.outage_windows[&replica]
                        .iter()
                        .filter(|&&(start, end)| {
                            start <= self.now.millis() && self.now.millis() < end
                        })
                        .map(|&(_, end)| end)
                        .max()
                        .unwrap();
                    self.schedule(
                        recovery,
                        Scheduled::Replicate {
                            source_request,
                            primary,
                            replica,
                            version,
                        },
                    );
                } else {
                    let key = self.storage_key(source_request);
                    let keyed = self
                        .keyed_replica_versions
                        .entry((replica, key))
                        .or_default();
                    *keyed = (*keyed).max(version);
                    let current = self.replica_versions.entry(replica).or_default();
                    *current = (*current).max(version);
                    *self.replica_applied.entry(replica).or_default() += 1;
                    self.resolve_write_copies(primary, self.storage_key(source_request));
                    self.dispatch(replica);
                    self.dispatch_read_quorums();
                }
            }
            Scheduled::ReadQueryArrival {
                station,
                request,
                packet,
            } => self.physical_query_arrival(station, request, packet),
            Scheduled::ReadReplyArrival {
                request,
                packet,
                success,
                version,
            } => self.physical_reply_arrival(request, packet, success, version),
            Scheduled::BrokerCrash { station, durable } => {
                let interrupted: Vec<_> = self
                    .state
                    .iter()
                    .enumerate()
                    .filter_map(|(request, state)| {
                        (state.station == Some(station)
                            && !state.visit_completed
                            && !self.state[state.root as usize].terminal
                            && self.state[state.root as usize].current_visit == request as u64)
                            .then_some(state.root)
                    })
                    .collect();
                let metrics = self.broker_restarts.get_mut(&station).unwrap();
                metrics.crashes += 1;
                let retained: Vec<_> = self
                    .retained_messages
                    .iter()
                    .filter_map(|(&root, message)| (message.broker == station).then_some(root))
                    .collect();
                if durable {
                    metrics.message_survivals += retained.len() as u64;
                } else {
                    metrics.message_losses += retained.len() as u64;
                }

                metrics.interrupted_visits += interrupted.len() as u64;
                for root in interrupted {
                    self.cancel_current_visit(root, RejectionReason::Unavailable);
                }
                if !durable {
                    for root in retained {
                        let request = self.state[root as usize].current_visit;
                        let state = &mut self.state[request as usize];
                        if state.arrived
                            && (!state.visit_completed || state.consumer_ack_pending)
                            && !state.consumer_detached
                        {
                            state.consumer_orphaned = true;
                        }
                        let current_station = state.station.unwrap_or(station);
                        self.reject_request(
                            current_station,
                            request,
                            self.bucket_of(self.now.millis()),
                            RejectionReason::BrokerMessageLost,
                        );
                    }
                }
            }
            Scheduled::BrokerRecovered { station } => {
                self.broker_restarts.get_mut(&station).unwrap().recoveries += 1;
                self.dispatch(station);
            }
            Scheduled::Recovery { station } => {
                self.dispatch(station);
                self.dispatch_read_quorums();
            }
            Scheduled::ScaleCheck { station } => self.scale_check(station),
            Scheduled::ScaleReady { station, target } => self.scale_ready(station, target),
            Scheduled::Arrival { station, request } => self.handle_arrival(station, request),
            Scheduled::ServiceEnd {
                station,
                request,
                server,
            } => self.handle_service_end(station, request, server),
        }
    }

    fn expire_journey(&mut self, root: u64) {
        self.cancel_current_visit(root, RejectionReason::Deadline);
    }

    fn cancel_current_visit(&mut self, root: u64, reason: RejectionReason) {
        if self.state[root as usize].terminal {
            return;
        }
        self.cancel_physical_read(root);
        if reason == RejectionReason::Deadline {
            for circuit in self.circuits.values_mut() {
                if let Some(token) = circuit.probe
                    && self.state[token as usize].root == root
                {
                    circuit.failure(
                        self.now.millis(),
                        token,
                        self.state[token as usize].circuit_epoch.unwrap(),
                    );
                }
            }
        }
        let request = self.state[root as usize].current_visit;
        let Some(station) = self.state[request as usize].station else {
            return;
        };
        if let Some(position) = self.waiting[station].iter().position(|&id| id == request) {
            self.account_queue(station);
            self.waiting[station].remove(position);
        }
        if let Some(blocked) = self.blocked_admissions.get_mut(&station) {
            blocked.retain(|&id| id != request);
        }
        if let Some((owner, server)) = self.state[request as usize].reservation.take()
            && let Some(start) = self.release_worker(owner, server, request)
        {
            self.account_busy(owner, start.millis(), self.now.millis());
            if let Some(slot) = self.state[request as usize].service_slot.as_mut() {
                slot.3 = self.now.millis();
            }
        }
        self.reject_request(station, request, self.bucket_of(self.now.millis()), reason);
        self.dispatch(station);
    }

    fn handle_arrival(&mut self, station: usize, request: u64) {
        self.state[request as usize].arrived = true;
        let root = self.state[request as usize].root;
        if self.state[root as usize].terminal && !self.query_detached(request) {
            return;
        }
        if self.state[request as usize].query_coordinator.is_none() {
            self.state[root as usize].current_visit = request;
        }
        self.state[request as usize].station = Some(station);
        if let Some(index) = self.state[request as usize].workload
            && self.state[root as usize].async_accepted
            && self.state[request as usize].hops as usize + 1
                == self.model.run.workloads[index].path.len()
            && let Some(lease) = self.model.run.workloads[index].consumer_visibility_ms
        {
            let deadline = self.now.millis().saturating_add(lease);
            self.state[request as usize].consumer_lease_active = true;
            self.state[request as usize].consumer_lease_deadline = Some(deadline);
            self.workload_accounting[index].consumer_visibility.active += 1;
            self.schedule(deadline, Scheduled::ConsumerVisibility { station, request });
            self.emit(station, request, TraceKind::ConsumerLeaseStart, None, None);
        }

        if self.state[request as usize].origin_ingress
            && let Some(deadline) = self.state[request as usize]
                .workload
                .and_then(|index| self.model.run.workloads[index].deadline_ms)
        {
            self.schedule(
                self.now.millis().saturating_add(deadline),
                Scheduled::Deadline { root },
            );
        }
        if self.state[request as usize].workload.is_some_and(|index| {
            self.model.run.workloads[index].operation == crate::RequestOperation::Read
                && (self.model.run.workloads[index].read_consistency
                    == crate::ReadConsistency::PrimaryAtArrival
                    || self.model.run.workloads[index].read_quorum_copies.is_some())
        }) && let Some(primary) = self.read_group(station)
        {
            self.state[request as usize].freshness_target = Some(
                *self
                    .keyed_versions
                    .get(&(primary, self.storage_key(request)))
                    .unwrap_or(&0),
            );
        }
        self.arrivals[station] = self.arrivals[station].saturating_add(1);
        let index = self.bucket_of(self.now.millis());
        if let Some(bucket) = self
            .bucket_arrivals
            .get_mut(station)
            .and_then(|buckets| buckets.get_mut(index))
        {
            *bucket = bucket.saturating_add(1);
        }
        let state = self.state.get(request as usize).copied();
        if state.is_some_and(|state| state.origin_ingress) {
            // Only the ingress stream that created the request counts it; a routed request arriving
            // downstream is a station arrival, not a new ingress arrival.
            self.ingress_arrivals = self.ingress_arrivals.saturating_add(1);
            if let Some(index) = state.and_then(|state| state.workload) {
                self.workload_accounting[index].arrivals += 1;
            }
        }
        self.emit(station, request, TraceKind::Arrival, None, None);

        // A journey ended at the declared hop bound arrives only to be closed out, so conservation
        // still counts the arrival it is closing.
        if state.is_some_and(|state| state.end_on_arrival) {
            self.hop_limited_visits[station] += 1;
            self.truncated_journeys = self.truncated_journeys.saturating_add(1);
            let end_to_end = self.end_to_end_for(request);
            self.finish_journey(station, request, end_to_end);
            return;
        }

        // An explicit response visit resumes an already admitted caller, rather than
        // competing with unrelated queued requests for its own retained worker.
        let returning = state.and_then(|state| state.workload).is_some_and(|index| {
            self.state[request as usize].hops as usize + 1
                == self.model.run.workloads[index].path.len()
        });
        if returning && let Some(server) = self.resume_caller(root, station) {
            self.reserve_start(station, request, server);
            return;
        }

        if self.unavailable(station) {
            self.reject_request(station, request, index, RejectionReason::Unavailable);
            return;
        }

        // An `external` station is a pass-through demand source: no queue, no server, no service time.
        if self.model.stations[station].is_pass_through() {
            self.release_admission(request);
            self.pass_through_cross(station, request);
            return;
        }

        // A request that can take a free worker never joins the waiting line.
        self.dispatch(station);
        if let Some(server) = self.free_server_for(station, request) {
            self.reserve_start(station, request, server);
            self.release_admission(request);
            return;
        }

        let full = match self.model.run.queue_capacity {
            Some(capacity) => (self.waiting[station].len() as u32) >= capacity,
            None => false,
        };
        if full
            && self.state[request as usize].workload.is_some_and(|index| {
                let workload = &self.model.run.workloads[index];
                workload
                    .path
                    .get(self.state[request as usize].hops as usize)
                    .is_some_and(|target| workload.backpressure.contains(target))
            })
        {
            self.blocked_admissions
                .entry(station)
                .or_default()
                .push_back(request);
            if let Some(timeout) = state
                .and_then(|state| state.workload)
                .and_then(|index| self.model.run.workloads[index].queue_timeout_ms)
            {
                self.schedule(
                    self.now.millis().saturating_add(timeout),
                    Scheduled::QueueTimeout { station, request },
                );
            }
            self.emit(station, request, TraceKind::AdmissionWait, None, None);
            return;
        }
        if full {
            self.reject_request(station, request, index, RejectionReason::QueueFull);
            return;
        }
        self.account_queue(station);
        self.waiting[station].push_back(request);
        if let Some(timeout) = state
            .and_then(|state| state.workload)
            .and_then(|index| self.model.run.workloads[index].queue_timeout_ms)
        {
            self.schedule(
                self.now.millis().saturating_add(timeout),
                Scheduled::QueueTimeout { station, request },
            );
        }
        self.emit(station, request, TraceKind::Enqueue, None, None);
        self.release_admission(request);
        self.dispatch(station);
    }

    fn unavailable(&self, station: usize) -> bool {
        self.outage_windows.get(&station).is_some_and(|windows| {
            windows
                .iter()
                .any(|&(start, end)| self.now.millis() >= start && self.now.millis() < end)
        })
    }

    fn reject_request(
        &mut self,
        station: usize,
        request: u64,
        bucket: usize,
        reason: RejectionReason,
    ) {
        if self.state[request as usize].query_coordinator.is_some() {
            self.reject_physical_query(station, request, bucket, reason);
            return;
        }
        let root = self.state[request as usize].root;
        if self.state[root as usize].terminal {
            if self.state[request as usize].consumer_orphaned
                && !self.state[request as usize].visit_completed
                && reason == RejectionReason::QueueTimeout
            {
                self.state[request as usize].visit_completed = true;
                self.state[request as usize].rejection_accounted = true;
                self.state[request as usize].rejection_reason = Some(reason);
                self.rejections[station] += 1;
                self.station_rejection_counts[station].record(reason);
                self.bucket_rejections[station][bucket] += 1;
                self.emit(
                    station,
                    request,
                    TraceKind::ConsumerDeliveryRejected,
                    None,
                    None,
                );
                self.state[request as usize].consumer_orphaned = false;
            }
            return;
        }
        if matches!(
            reason,
            RejectionReason::QueueFull
                | RejectionReason::QueueTimeout
                | RejectionReason::Unavailable
        ) {
            self.circuit_result(station, request, false);
        }
        let station_rejection = !self.state[request as usize].visit_completed
            && !matches!(
                reason,
                RejectionReason::ConsumerVisibilityTimeout
                    | RejectionReason::BrokerMessageLost
                    | RejectionReason::ReadQuorumUnavailable
            );
        self.state[request as usize].rejection_accounted = station_rejection;
        self.state[request as usize].rejection_reason = Some(reason);
        if station_rejection {
            self.rejections[station] += 1;
            self.station_rejection_counts[station].record(reason);
            if let Some(slot) = self.bucket_rejections[station].get_mut(bucket) {
                *slot += 1;
            }
        }
        let workload = self.state[request as usize].workload;
        if self.state[request as usize].consumer_lease_active
            && !matches!(
                reason,
                RejectionReason::Deadline
                    | RejectionReason::ConsumerVisibilityTimeout
                    | RejectionReason::BrokerMessageLost
            )
        {
            self.state[request as usize].visit_completed = true;
            self.emit(
                station,
                request,
                TraceKind::ConsumerDeliveryRejected,
                None,
                None,
            );
            return;
        }
        let retry = workload
            .and_then(|index| self.model.run.workloads[index].retry.as_ref())
            .filter(|policy| {
                matches!(
                    reason,
                    RejectionReason::QueueFull
                        | RejectionReason::QueueTimeout
                        | RejectionReason::Unavailable
                ) && self.state[root as usize].retries < policy.max_retries
            })
            .cloned();
        if let Some(policy) = retry {
            let due = self.now.millis().saturating_add(policy.backoff_ms);
            if due > MAX_SCHEDULABLE_MS {
                self.stop = Some(StopReason::Bounded);
                return;
            }
            self.state[root as usize].retries += 1;
            let state = self.state[request as usize];
            let next = self.create_request(
                state.created_ms,
                state.hops,
                state.end_on_arrival,
                false,
                Some(request),
            );
            self.state[next as usize].workload = workload;
            self.state[next as usize].circuit_caller = state.circuit_caller;
            self.state[next as usize].circuit_token = Some(next);
            self.state[request as usize].visit_completed = true;
            self.state[request as usize].retry_plan = Some((due, next));
            self.workload_accounting[workload.unwrap()].retries_scheduled += 1;
            self.station_retries_scheduled[station] += 1;
            self.schedule(
                due,
                Scheduled::RetryArrival {
                    station,
                    request: next,
                },
            );
            self.emit(station, request, TraceKind::Retry, None, None);
            return;
        }
        if self.state[request as usize].consumer_ack_pending {
            self.state[request as usize].consumer_ack_pending = false;
            let index = self.state[request as usize].workload.unwrap();
            self.workload_accounting[index].consumer_ack.pending -= 1;
            if reason == RejectionReason::ConsumerAckTimeout {
                self.workload_accounting[index].consumer_ack.timed_out += 1;
            } else if reason == RejectionReason::BrokerMessageLost {
                self.workload_accounting[index].consumer_ack.lost += 1;
            } else {
                self.workload_accounting[index].consumer_ack.expired += 1;
            }
        }
        if self.state[request as usize].consumer_lease_active {
            self.state[request as usize].consumer_lease_active = false;
            let index = workload.unwrap();
            self.workload_accounting[index].consumer_visibility.active -= 1;
            self.workload_accounting[index]
                .consumer_visibility
                .cancelled += 1;
        }
        self.cancel_write_ack(request, reason);
        self.state[root as usize].terminal = true;
        self.retained_messages.remove(&root);
        for cache in self.pending_write_backs.remove(&root).unwrap_or_default() {
            self.cache_contents
                .get_mut(&cache)
                .unwrap()
                .finish_write_back(false);
        }
        for fill in self.pending_cache_fills.remove(&root).unwrap_or_default() {
            let cache = self.cache_contents.get_mut(&fill.station).unwrap();
            if fill.write {
                cache.abandon_write();
            } else {
                cache.abandon();
            }
        }
        self.rejected += 1;
        if let Some(index) = workload {
            self.workload_accounting[index].rejected += 1;
            if self.state[root as usize].async_accepted {
                self.workload_accounting[index].async_rejected += 1;
            }
            self.workload_accounting[index]
                .rejection_counts
                .record(reason);
        }
        self.emit(station, request, TraceKind::Rejection, None, None);
        self.release_callers(root);
    }

    /// Crosses one request over a pass-through station.
    ///
    /// A pass-through station owns no server and never queues, so the crossing occupies no server
    /// time and is recorded as an immediate zero-latency completion: an arrival, a completion that
    /// carries the end-to-end latency, and then a route or a journey end. It emits no enqueue and no
    /// service start, because neither a waiting line nor a server ever exists there.
    fn pass_through_cross(&mut self, station: usize, request: u64) {
        self.state[request as usize].visit_completed = true;
        let index = self.bucket_of(self.now.millis());
        self.completions[station] = self.completions[station].saturating_add(1);
        self.latency_samples[station].push(0);
        if let Some(bucket) = self
            .bucket_completions
            .get_mut(station)
            .and_then(|buckets| buckets.get_mut(index))
        {
            *bucket = bucket.saturating_add(1);
        }
        let end_to_end = self.end_to_end_for(request);
        self.emit(
            station,
            request,
            TraceKind::ServiceEnd,
            Some(0),
            Some(end_to_end),
        );
        self.complete_and_route(station, request, end_to_end);
    }

    fn handle_service_start(&mut self, station: usize, request: u64, server: usize) {
        if self.state[self.state[request as usize].root as usize].terminal
            && !self.state[request as usize].consumer_orphaned
            && !self.query_detached(request)
        {
            return;
        }
        let jitter = self.rng.range_inclusive(0, self.model.run.jitter_ms);
        let mut duration = self.model.stations[station]
            .service_ms
            .saturating_add(jitter);
        if let Some(tail) = self.model.run.slow_tail
            && self.tail_rng.range_inclusive(0, 999) < u64::from(tail.permille)
        {
            duration = duration.saturating_mul(u64::from(tail.factor));
        }
        let end = self.now.millis().saturating_add(duration);
        if end > MAX_SCHEDULABLE_MS {
            self.stop = Some(StopReason::Bounded);
            return;
        }
        self.state[request as usize].service_slot =
            Some((station, server, self.now.millis(), end, false));
        self.server_owners[station][server] = Some(request);
        if let Some(slot) = self.servers_free_at[station].get_mut(server) {
            *slot = SimTime::from_millis(end);
        }
        if let Some(slot) = self.busy_since[station].get_mut(server) {
            *slot = Some(self.now);
        }
        self.busy_servers[station] = self.busy_servers[station].saturating_add(1);
        self.schedule(
            end,
            Scheduled::ServiceEnd {
                station,
                request,
                server,
            },
        );
        self.emit(station, request, TraceKind::ServiceStart, None, None);
    }

    fn handle_service_end(&mut self, station: usize, request: u64, server: usize) {
        if (self.state[self.state[request as usize].root as usize].terminal
            && !self.state[request as usize].consumer_detached
            && !self.state[request as usize].consumer_orphaned
            && !self.query_detached(request))
            || self.state[request as usize].visit_completed
            || self.server_owners[station][server] != Some(request)
        {
            return;
        }
        self.state[request as usize].visit_completed = true;
        self.state[request as usize].reservation = None;
        if let Some(slot) = self.state[request as usize].service_slot.as_mut() {
            slot.4 = true;
        }
        let hold = !self.state[request as usize].consumer_orphaned
            && self.state[request as usize].workload.is_some_and(|index| {
                let workload = &self.model.run.workloads[index];
                workload
                    .path
                    .get(self.state[request as usize].hops as usize)
                    .is_some_and(|node| workload.synchronous_callers.contains(node))
                    && (self.state[request as usize].hops as usize + 1) < workload.path.len()
            });
        let admission_hold = !self.state[request as usize].consumer_orphaned
            && !hold
            && self.state[request as usize].workload.is_some_and(|index| {
                let workload = &self.model.run.workloads[index];
                workload
                    .path
                    .get(self.state[request as usize].hops as usize + 1)
                    .is_some_and(|target| workload.backpressure.contains(target))
            });
        if admission_hold {
            self.admission_holds.insert(request);
        }
        let hold = hold || admission_hold;
        let started = if hold {
            let root = self.state[request as usize].root;
            self.held_callers
                .entry(root)
                .or_default()
                .push((station, server, request));
            self.servers_free_at[station][server] = SimTime::from_millis(u64::MAX);
            self.busy_since[station][server]
        } else {
            self.release_worker(station, server, request)
        };
        let station_latency = started.map_or(0, |start| self.now.since(start));
        if let Some(start) = started.filter(|_| !hold) {
            self.account_busy(station, start.millis(), self.now.millis());
        }
        self.completions[station] = self.completions[station].saturating_add(1);
        let index = self.bucket_of(self.now.millis());
        if let Some(bucket) = self
            .bucket_completions
            .get_mut(station)
            .and_then(|buckets| buckets.get_mut(index))
        {
            *bucket = bucket.saturating_add(1);
        }
        self.latency_samples[station].push(station_latency);
        self.circuit_result(station, request, true);
        self.observe_storage(station, request);
        if !self.state[request as usize].consumer_orphaned
            && let Some(index) = self
                .state
                .get(request as usize)
                .and_then(|state| state.workload)
            && let Some(rule) = self.model.run.workloads[index]
                .cache_rules
                .iter()
                .find(|rule| rule.node_id == self.model.stations[station].id)
                .cloned()
        {
            let write =
                self.model.run.workloads[index].operation == crate::model::RequestOperation::Write;
            let hit = if rule.capacity_entries.is_some() {
                let key = self.storage_key(request);
                let cache = self.cache_contents.get_mut(&station).unwrap();
                let hit = if write {
                    if rule.write_policy == crate::model::CacheWritePolicy::WriteBack {
                        cache.accept_write_back(key.clone(), self.now.millis());
                        let root = self.state[request as usize].root;
                        self.pending_write_backs
                            .entry(root)
                            .or_default()
                            .push(station);
                    } else {
                        cache.invalidate(&key, self.now.millis());
                    }
                    false
                } else {
                    cache.lookup(&key, self.now.millis())
                };
                if !hit
                    && (!write || rule.write_policy == crate::model::CacheWritePolicy::WriteThrough)
                {
                    let generation = cache.generation(&key);
                    let root = self.state[request as usize].root;
                    self.pending_cache_fills
                        .entry(root)
                        .or_default()
                        .push(PendingCacheFill {
                            station,
                            key,
                            generation,
                            write,
                        });
                }
                hit
            } else {
                !write && self.rng.range_inclusive(0, 999) < u64::from(rule.hit_permille)
            };
            self.state[request as usize].cache_outcome = Some(if write {
                CacheOutcome::Bypass
            } else if hit {
                CacheOutcome::Hit
            } else {
                CacheOutcome::Miss
            });
        }

        let end_to_end = self.end_to_end_for(request);
        self.emit(
            station,
            request,
            TraceKind::ServiceEnd,
            Some(station_latency),
            Some(end_to_end),
        );
        if self.state[request as usize].consumer_orphaned {
            let index = self.state[request as usize].workload.unwrap();
            let broker = self
                .model
                .index_of(
                    self.model.run.workloads[index]
                        .async_handoff
                        .as_ref()
                        .unwrap(),
                )
                .unwrap();
            self.broker_restarts
                .get_mut(&broker)
                .unwrap()
                .orphaned_completions += 1;
            if let Some(delay) = self.model.run.workloads[index].consumer_ack_delay_ms {
                self.schedule(
                    self.now.millis().saturating_add(delay),
                    Scheduled::ConsumerAck { station, request },
                );
            } else {
                self.state[request as usize].consumer_orphaned = false;
            }
            self.dispatch(station);
            return;
        }
        if self.state[request as usize].consumer_detached {
            let index = self.state[request as usize].workload.unwrap();
            self.workload_accounting[index]
                .consumer_visibility
                .running_expired -= 1;
            self.workload_accounting[index]
                .consumer_visibility
                .completed_after_expiry += 1;
            let delay = self.model.run.workloads[index]
                .consumer_ack_delay_ms
                .unwrap();
            self.schedule(
                self.now.millis().saturating_add(delay),
                Scheduled::ConsumerAck { station, request },
            );
            self.dispatch(station);
            return;
        }
        if hold {
            self.emit(station, request, TraceKind::CallerWait, None, None);
        }
        let root = self.state[request as usize].root;
        if self.state[request as usize].workload.is_some_and(|index| {
            self.model.run.workloads[index].async_handoff.as_ref()
                == Some(&self.model.stations[station].id)
        }) && !self.state[root as usize].async_accepted
        {
            if self.model.stations[station].kind == "queue" {
                let previous = self.retained_messages.insert(
                    root,
                    RetainedMessage {
                        broker: station,
                        workload: self.state[request as usize].workload.unwrap(),
                        created_ms: self.state[request as usize].created_ms,
                        broker_hop: self.state[request as usize].hops,
                    },
                );
                debug_assert!(previous.is_none());
            }
            self.state[root as usize].async_accepted = true;
            let workload = self.state[request as usize].workload.unwrap();
            self.workload_accounting[workload]
                .producer_ack_samples
                .push(end_to_end);
            self.emit(
                station,
                request,
                TraceKind::AsyncHandoff,
                None,
                Some(end_to_end),
            );
            self.release_callers(root);
        }
        if let Some(delay) = self.state[request as usize]
            .workload
            .filter(|_| self.state[root as usize].async_accepted)
            .and_then(|index| {
                let workload = &self.model.run.workloads[index];
                (self.state[request as usize].hops as usize + 1 == workload.path.len())
                    .then_some(workload.consumer_ack_delay_ms)
                    .flatten()
            })
        {
            let index = self.state[request as usize].workload.unwrap();
            self.state[request as usize].consumer_ack_pending = true;
            self.workload_accounting[index].consumer_ack.pending += 1;
            self.emit(station, request, TraceKind::ConsumerAckWait, None, None);
            self.schedule(
                self.now.millis().saturating_add(delay),
                Scheduled::ConsumerAck { station, request },
            );
            if let Some(timeout) = self.model.run.workloads[index].consumer_ack_timeout_ms {
                self.schedule(
                    self.now.millis().saturating_add(timeout),
                    Scheduled::ConsumerAckTimeout { station, request },
                );
            }
            self.dispatch(station);
            return;
        }
        if self.wait_for_write_copies(station, request) {
            self.dispatch(station);
            return;
        }
        self.complete_and_route(station, request, end_to_end);
    }

    fn expire_consumer_visibility(&mut self, station: usize, request: u64) {
        let root = self.state[request as usize].root;
        if self.state[root as usize].terminal || !self.state[request as usize].consumer_lease_active
        {
            return;
        }
        let index = self.state[request as usize].workload.unwrap();
        self.state[request as usize].consumer_lease_active = false;
        self.state[request as usize].consumer_detached = true;
        self.state[request as usize].rejection_accounted = false;
        self.workload_accounting[index].consumer_visibility.active -= 1;
        self.workload_accounting[index].consumer_visibility.expired += 1;
        if self.state[request as usize].consumer_ack_pending {
            self.state[request as usize].consumer_ack_pending = false;
            self.workload_accounting[index].consumer_ack.pending -= 1;
            self.workload_accounting[index]
                .consumer_visibility
                .ack_waits_expired += 1;
        }
        if self.state[request as usize].reservation.is_some() {
            self.workload_accounting[index]
                .consumer_visibility
                .running_expired += 1;
        }
        if let Some(position) = self.waiting[station].iter().position(|&id| id == request) {
            self.account_queue(station);
            self.waiting[station].remove(position);
            self.state[request as usize].visit_completed = true;
            self.state[request as usize].rejection_accounted = true;
            self.state[request as usize].rejection_reason =
                Some(RejectionReason::ConsumerVisibilityTimeout);
            self.rejections[station] += 1;
            self.station_rejection_counts[station]
                .record(RejectionReason::ConsumerVisibilityTimeout);
            let bucket = self.bucket_of(self.now.millis());
            self.bucket_rejections[station][bucket] += 1;
            self.workload_accounting[index]
                .consumer_visibility
                .queued_expired += 1;
        }
        self.emit(
            station,
            request,
            TraceKind::ConsumerLeaseExpired,
            None,
            None,
        );
        if !self.redeliver_consumer(station, request, false) {
            self.reject_request(
                station,
                request,
                self.bucket_of(self.now.millis()),
                RejectionReason::ConsumerVisibilityTimeout,
            );
        }
        self.dispatch(station);
    }

    fn redeliver_consumer(&mut self, station: usize, request: u64, ack_timeout: bool) -> bool {
        let index = self.state[request as usize].workload.unwrap();
        let Some(policy) = self.model.run.workloads[index].consumer_redelivery.clone() else {
            return false;
        };
        let root = self.state[request as usize].root;
        if self.state[root as usize].consumer_redeliveries >= policy.max_redeliveries {
            return false;
        }
        let due = self.now.millis().saturating_add(policy.backoff_ms);
        if due > MAX_SCHEDULABLE_MS {
            self.stop = Some(StopReason::Bounded);
            return true;
        }
        let Some(message) = self.retained_messages.get(&root).cloned() else {
            return false;
        };
        debug_assert_eq!(message.workload, index);
        let broker = message.broker;
        if ack_timeout {
            self.state[request as usize].consumer_ack_pending = false;
            self.workload_accounting[index].consumer_ack.pending -= 1;
            self.workload_accounting[index].consumer_ack.timed_out += 1;
        }
        self.workload_accounting[index].consumer_ack.redeliveries += 1;
        self.state[root as usize].consumer_redeliveries += 1;
        let next = self.create_request(
            message.created_ms,
            message.broker_hop,
            false,
            false,
            Some(request),
        );
        self.state[next as usize].workload = Some(index);
        self.state[next as usize].station = Some(broker);
        // This is retained broker state, not another publish or queue service visit.
        self.state[next as usize].visit_completed = true;
        self.state[root as usize].current_visit = next;
        self.state[request as usize].retry_plan = Some((due, next));
        self.emit(station, request, TraceKind::ConsumerRedelivery, None, None);
        self.schedule(
            due,
            Scheduled::ConsumerRedelivery {
                broker,
                request: next,
            },
        );
        true
    }

    fn visible_write_copies(&self, primary: usize, key: &Option<String>, version: u64) -> u32 {
        1 + self
            .replication
            .range((primary, 0)..=(primary, usize::MAX))
            .filter(|((_, replica), _)| {
                self.keyed_replica_versions
                    .get(&(*replica, key.clone()))
                    .copied()
                    .unwrap_or(0)
                    >= version
            })
            .count() as u32
    }

    fn wait_for_write_copies(&mut self, station: usize, request: u64) -> bool {
        let Some((primary, version, required)) = self.state[request as usize].write_ack else {
            return false;
        };
        if primary != station {
            return false;
        }
        let workload = self.state[request as usize].workload.unwrap();
        let key = self.storage_key(request);
        if self.visible_write_copies(primary, &key, version) >= required {
            self.workload_accounting[workload].write_acks_satisfied += 1;
            self.emit(station, request, TraceKind::WriteAck, None, None);
            return false;
        }
        self.pending_write_acks
            .entry((primary, key, required))
            .or_default()
            .insert((version, request));
        self.workload_accounting[workload].write_acks_pending += 1;
        self.emit(station, request, TraceKind::WriteAckWait, None, None);
        true
    }

    fn resolve_write_copies(&mut self, primary: usize, key: Option<String>) {
        let groups: Vec<_> = self
            .pending_write_acks
            .range((primary, key.clone(), 0)..=(primary, key.clone(), u32::MAX))
            .map(|(group, _)| group.clone())
            .collect();
        if groups.is_empty() {
            return;
        }
        let mut copies: Vec<_> = self
            .replication
            .range((primary, 0)..=(primary, usize::MAX))
            .map(|((_, replica), _)| {
                self.keyed_replica_versions
                    .get(&(*replica, key.clone()))
                    .copied()
                    .unwrap_or(0)
            })
            .collect();
        copies.sort_unstable_by(|left, right| right.cmp(left));
        for group in groups {
            let visible_through = copies
                .get(group.2.saturating_sub(2) as usize)
                .copied()
                .unwrap_or(0);
            while let Some(&(version, request)) = self
                .pending_write_acks
                .get(&group)
                .and_then(|pending| pending.first())
            {
                if version > visible_through {
                    break;
                }
                self.pending_write_acks.get_mut(&group).unwrap().pop_first();
                let workload = self.state[request as usize].workload.unwrap();
                self.workload_accounting[workload].write_acks_pending -= 1;
                self.workload_accounting[workload].write_acks_satisfied += 1;
                self.emit(primary, request, TraceKind::WriteAck, None, None);
                let end_to_end = self.end_to_end_for(request);
                self.complete_and_route(primary, request, end_to_end);
            }
            if self
                .pending_write_acks
                .get(&group)
                .is_some_and(|pending| pending.is_empty())
            {
                self.pending_write_acks.remove(&group);
            }
        }
    }

    fn cancel_write_ack(&mut self, request: u64, reason: RejectionReason) {
        if let Some((primary, version, required)) = self.state[request as usize].write_ack {
            let group = (primary, self.storage_key(request), required);
            if self
                .pending_write_acks
                .get_mut(&group)
                .is_some_and(|pending| pending.remove(&(version, request)))
            {
                let workload = self.state[request as usize].workload.unwrap();
                self.workload_accounting[workload].write_acks_pending -= 1;
                if reason == RejectionReason::Deadline {
                    self.workload_accounting[workload].write_acks_expired += 1;
                } else {
                    self.workload_accounting[workload].write_acks_cancelled += 1;
                }
            }
            if self
                .pending_write_acks
                .get(&group)
                .is_some_and(|pending| pending.is_empty())
            {
                self.pending_write_acks.remove(&group);
            }
        }
    }

    /// Release a worker only when the exact visit still owns it. Late attempts cannot free reuse.
    fn release_worker(&mut self, station: usize, server: usize, request: u64) -> Option<SimTime> {
        if self.server_owners[station][server] != Some(request) {
            return None;
        }
        self.server_owners[station][server] = None;
        let start = self.busy_since[station][server].take();
        if start.is_some() {
            self.busy_servers[station] = self.busy_servers[station].saturating_sub(1);
        }
        self.servers_free_at[station][server] = self.now;
        start
    }

    fn release_caller_slot(&mut self, station: usize, server: usize, request: u64) {
        self.admission_holds.remove(&request);
        let Some(start) = self.release_worker(station, server, request) else {
            return;
        };
        self.account_busy(station, start.millis(), self.now.millis());
        self.emit(station, request, TraceKind::CallerRelease, None, None);
    }

    fn release_admission(&mut self, request: u64) {
        let root = self.state[request as usize].root;
        let Some(held) = self.held_callers.get_mut(&root) else {
            return;
        };
        let Some(position) = held
            .iter()
            .position(|(_, _, parent)| self.admission_holds.contains(parent))
        else {
            return;
        };
        let (station, server, parent) = held.remove(position);
        if held.is_empty() {
            self.held_callers.remove(&root);
        }
        self.release_caller_slot(station, server, parent);
        self.dispatch(station);
    }

    fn resume_caller(&mut self, root: u64, station: usize) -> Option<usize> {
        let held = self.held_callers.get_mut(&root)?;
        let position = held.iter().position(|&(owner, _, _)| owner == station)?;
        let (_, server, request) = held.remove(position);
        if held.is_empty() {
            self.held_callers.remove(&root);
        }
        self.release_caller_slot(station, server, request);
        Some(server)
    }

    fn release_callers(&mut self, root: u64) {
        let held = self.held_callers.remove(&root).unwrap_or_default();
        for (station, server, request) in held {
            self.release_caller_slot(station, server, request);
            self.dispatch(station);
        }
    }

    /// Closes one request's stay at a station: route on, or end its journey.
    ///
    /// A station with no successors is terminal, so a completion there is a journey end. That rule
    /// applies to a pass-through exactly as it does to a queueing station: an `external` node with an
    /// outgoing edge forwards the demand it sources rather than swallowing it. Either way the
    /// completion frees a server, so the next waiting request is dispatched — a terminal station's
    /// backlog must drain exactly like any other station's.
    fn complete_and_route(&mut self, station: usize, request: u64, end_to_end: u64) {
        if self.state[request as usize].query_coordinator.is_some() {
            self.physical_query_reply(station, request, true);
            self.dispatch(station);
            return;
        }
        if self.begin_physical_read(station, request) {
            self.dispatch(station);
            return;
        }

        let hit_return = self.state.get(request as usize).and_then(|state| {
            if state.cache_outcome != Some(CacheOutcome::Hit) {
                return None;
            }
            state.workload.and_then(|index| {
                self.model.run.workloads[index]
                    .cache_rules
                    .iter()
                    .find(|rule| {
                        rule.node_id == self.model.stations[station].id
                            && rule.hit_return_to.is_some()
                    })
                    .map(|_| index)
            })
        });
        if let Some(index) = hit_return {
            self.state[request as usize].hops =
                self.model.run.workloads[index].path.len() as u32 - 2;
            self.route_to_successors(station, request);
            self.dispatch(station);
            return;
        }
        if self.model.stations[station].successors.is_empty()
            || self
                .state
                .get(request as usize)
                .is_some_and(|state| state.cache_outcome == Some(CacheOutcome::Hit))
            || self.state.get(request as usize).is_some_and(|state| {
                state.workload.is_some_and(|index| {
                    state.hops as usize + 1 >= self.model.run.workloads[index].path.len()
                })
            })
        {
            self.finish_journey(station, request, end_to_end);
        } else {
            self.route_to_successors(station, request);
        }
        self.dispatch(station);
    }

    /// End-to-end latency for one request: now minus its creation instant.
    fn end_to_end_for(&self, request: u64) -> u64 {
        self.state.get(request as usize).map_or(0, |state| {
            self.now.millis().saturating_sub(state.created_ms)
        })
    }

    fn finish_journey(&mut self, station: usize, request: u64, end_to_end: u64) {
        let root = self.state[request as usize].root;
        if self.state[root as usize].terminal {
            return;
        }
        self.state[root as usize].terminal = true;
        self.retained_messages.remove(&root);
        for cache in self.pending_write_backs.remove(&root).unwrap_or_default() {
            self.cache_contents
                .get_mut(&cache)
                .unwrap()
                .finish_write_back(!self.state[request as usize].end_on_arrival);
        }
        let fills = self.pending_cache_fills.remove(&root).unwrap_or_default();
        for fill in fills {
            let available = !self.unavailable(fill.station);
            let cache = self.cache_contents.get_mut(&fill.station).unwrap();
            if self.state[request as usize].end_on_arrival {
                if fill.write {
                    cache.abandon_write();
                } else {
                    cache.abandon();
                }
            } else if fill.write {
                cache.fill_write(fill.key, fill.generation, available, self.now.millis());
            } else {
                cache.fill(fill.key, fill.generation, available, self.now.millis());
            }
        }
        self.completed = self.completed.saturating_add(1);
        if let Some(index) = self
            .state
            .get(request as usize)
            .and_then(|state| state.workload)
        {
            self.workload_accounting[index].completed += 1;
            if self.state[root as usize].async_accepted {
                self.workload_accounting[index].async_completed += 1;
            }
            self.workload_accounting[index].latencies.push(end_to_end);
        }
        self.end_to_end_samples.push(end_to_end);
        self.emit(
            station,
            request,
            TraceKind::JourneyEnd,
            None,
            Some(end_to_end),
        );
        self.release_callers(root);
    }

    /// Routes one completed request to its next station under the equal-split rule.
    fn route_to_successors(&mut self, station: usize, request: u64) {
        let successors = self.model.stations[station].successors.clone();
        if successors.is_empty() {
            return;
        }
        // Equal split, made reproducible: a station's completions rotate through its successor list in
        // station order, so of `n` successors each receives one in every `n` completions.
        let offset = self.routed_from[station] as usize;
        let workload = self
            .state
            .get(request as usize)
            .and_then(|state| state.workload);
        let mut successor = if let Some(index) = workload {
            let hops = self.state[request as usize].hops as usize;
            self.model
                .index_of(&self.model.run.workloads[index].path[hops + 1])
                .expect("audited path")
        } else {
            successors[offset % successors.len()]
        };
        if let Some(index) = workload
            && self.unavailable(successor)
            && let Some(backup) = self.model.run.workloads[index]
                .failover
                .iter()
                .find(|rule| rule.primary == self.model.stations[successor].id)
                .and_then(|rule| self.model.index_of(&rule.backup))
            && !self.unavailable(backup)
            && successors.contains(&backup)
        {
            self.state[request as usize].failover_from = Some(successor);
            successor = backup;
            self.workload_accounting[index].failovers += 1;
        }
        if let Some(index) = workload
            && !self.circuit_allows(station, successor, request, index)
        {
            self.reject_request(
                station,
                request,
                self.bucket_of(self.now.millis()),
                RejectionReason::CircuitOpen,
            );
            self.dispatch(station);
            return;
        }
        let local = workload.and_then(|index| {
            self.model.run.workloads[index]
                .link_delays
                .iter()
                .find(|link| {
                    link.from == self.model.stations[station].id
                        && link.to == self.model.stations[successor].id
                })
        });
        let physical = self.link_specs.get(&(station, successor));
        let delay = physical.map_or(0, |link| {
            link.latency_ms.saturating_add(link.cross_region_ms)
        });
        let Some(timing) = self.wire_clock.reserve(
            station,
            successor,
            self.now.millis(),
            local.map_or(0, |link| link.payload_bytes),
            crate::wire::WireSpec {
                propagation_ms: delay,
                bandwidth_bytes_per_sec: physical.and_then(|link| link.bandwidth_bytes_per_sec),
            },
            MAX_SCHEDULABLE_MS,
        ) else {
            self.stop = Some(StopReason::Bounded);
            return;
        };
        let (start, end, due) = (timing.start_ms, timing.end_ms, timing.arrival_ms);
        self.state[request as usize].transmission = Some((start, end));
        self.state[request as usize].route_from = Some(station);
        self.state[request as usize].payload_bytes = local.map_or(0, |link| link.payload_bytes);
        self.state[request as usize].route_plan = Some((successor, due));
        self.emit(station, request, TraceKind::Route, None, None);
        self.routed_from[station] = self.routed_from[station].saturating_add(1);

        let hops = self
            .state
            .get(request as usize)
            .map_or(0, |state| state.hops);
        let next_hops = hops.saturating_add(1);
        let created_ms = self
            .state
            .get(request as usize)
            .map_or(0, |state| state.created_ms);
        let end_on_arrival = next_hops >= self.model.run.max_hops;
        let next_request =
            self.create_request(created_ms, next_hops, end_on_arrival, false, Some(request));
        self.state[next_request as usize].workload = workload;
        self.state[next_request as usize].circuit_caller = Some(station);
        self.state[next_request as usize].circuit_token = Some(request);
        self.state[request as usize].routed_child = Some(next_request);
        self.schedule(
            due,
            Scheduled::Arrival {
                station: successor,
                request: next_request,
            },
        );
    }

    fn circuit_allows(&mut self, caller: usize, target: usize, token: u64, index: usize) -> bool {
        let Some(policy) = self.model.run.workloads[index]
            .circuit_breakers
            .iter()
            .find(|rule| rule.node_id == self.model.stations[target].id)
        else {
            return true;
        };
        let circuit = self.circuits.entry((caller, target)).or_insert_with(|| {
            crate::circuit::Breaker::new(policy.failure_threshold, policy.cooldown_ms)
        });
        let allowed = circuit.allows(self.now.millis(), token);
        if allowed {
            self.state[token as usize].circuit_epoch = Some(circuit.epoch());
        }
        if allowed && circuit.probe == Some(token) {
            self.state[token as usize].recovery_probe = true;
        }
        allowed
    }
    fn circuit_result(&mut self, target: usize, request: u64, success: bool) {
        let state = self.state[request as usize];
        let Some(index) = state.workload else {
            return;
        };
        if !self.model.run.workloads[index]
            .circuit_breakers
            .iter()
            .any(|rule| rule.node_id == self.model.stations[target].id)
        {
            return;
        }
        if let Some(circuit) = state
            .circuit_caller
            .and_then(|caller| self.circuits.get_mut(&(caller, target)))
        {
            if success {
                let token = state.circuit_token.unwrap_or(request);
                if let Some(epoch) = self.state[token as usize].circuit_epoch {
                    circuit.success(token, epoch);
                }
            } else {
                let token = state.circuit_token.unwrap_or(request);
                if let Some(epoch) = self.state[token as usize].circuit_epoch {
                    circuit.failure(self.now.millis(), token, epoch);
                }
            }
        }
    }

    fn observe_storage(&mut self, station: usize, request: u64) {
        let Some(index) = self.state[request as usize].workload else {
            return;
        };
        if self.model.run.workloads[index].operation == crate::RequestOperation::Write {
            let targets: Vec<_> = self
                .replication
                .iter()
                .filter(|((primary, _), _)| *primary == station)
                .map(|(&(primary, replica), &lag)| (primary, replica, lag))
                .collect();
            if targets.is_empty() {
                return;
            }
            let version = self.versions.entry(station).or_default();
            *version += 1;
            let version = *version;
            if let Some(required) = self.model.run.workloads[index].write_ack_copies {
                self.state[request as usize].write_ack = Some((station, version, required));
            }
            self.keyed_versions
                .insert((station, self.storage_key(request)), version);
            for (primary, replica, lag) in targets {
                self.schedule(
                    self.now.millis().saturating_add(lag),
                    Scheduled::Replicate {
                        source_request: request,
                        primary,
                        replica,
                        version,
                    },
                );
            }
        } else if let Some(&(primary, _)) = self
            .replication
            .keys()
            .find(|(_, replica)| *replica == station)
        {
            let key = self.storage_key(request);
            let latest = *self
                .keyed_versions
                .get(&(primary, key.clone()))
                .unwrap_or(&0);
            let observed = *self
                .keyed_replica_versions
                .get(&(station, key.clone()))
                .unwrap_or(&0);
            let keyed = self.keyed_replica_reads.entry((station, key)).or_default();
            keyed.0 += 1;
            keyed.1 += u64::from(observed < latest);
            let counts = self.replica_reads.entry(station).or_default();
            counts.0 += 1;
            counts.1 += u64::from(observed < latest);
        }
    }

    fn shard_metrics(&self, covered: u64) -> Vec<ShardMetrics> {
        if !self
            .model
            .run
            .workloads
            .iter()
            .any(|workload| workload.uses_shards())
        {
            return vec![];
        }
        let mut lanes: BTreeMap<(usize, usize), ShardMetrics> = BTreeMap::new();
        for (station, model) in self
            .model
            .stations
            .iter()
            .enumerate()
            .filter(|(_, model)| model.kind == "database")
        {
            for lane in 0..model.servers as usize {
                lanes.insert(
                    (station, lane),
                    ShardMetrics {
                        station_id: model.id.clone(),
                        shard: lane as u32,
                        busy_ms: 0,
                        completed: 0,
                        capacity_waiting: 0,
                        keyed_waiting: 0,
                        utilisation_permille: None,
                    },
                );
            }
            for &request in &self.waiting[station] {
                if let Some(lane) = self.partition_for(station, request) {
                    lanes.get_mut(&(station, lane)).unwrap().keyed_waiting += 1;
                    let outage = self.outage_windows.get(&station).is_some_and(|windows| {
                        windows
                            .iter()
                            .any(|&(start, end)| start <= covered && covered < end)
                    });
                    if !outage
                        && self.freshness_ready(station, request)
                        && self.busy_since[station][lane].is_some()
                    {
                        lanes.get_mut(&(station, lane)).unwrap().capacity_waiting += 1;
                    }
                }
            }
        }
        for state in &self.state {
            if let Some((station, lane, start, end, completed)) = state.service_slot
                && let Some(metric) = lanes.get_mut(&(station, lane))
            {
                metric.busy_ms += end.min(covered).saturating_sub(start.min(covered));
                metric.completed += u64::from(completed);
            }
        }
        lanes
            .into_values()
            .map(|mut metric| {
                metric.utilisation_permille = permille(metric.busy_ms, covered);
                metric
            })
            .collect()
    }

    fn storage_key(&self, request: u64) -> Option<String> {
        let state = &self.state[request as usize];
        let workload = &self.model.run.workloads[state.workload?];
        if let Some(key) = &workload.partition_key {
            return Some(key.clone());
        }
        let size = workload.partition_key_space?;
        let mut value = workload
            .id
            .bytes()
            .fold(self.model.run.seed ^ state.created_ms, |hash, byte| {
                (hash ^ u64::from(byte)).wrapping_mul(1099511628211)
            });
        value = (value ^ (value >> 30)).wrapping_mul(0xbf58476d1ce4e5b9);
        value = (value ^ (value >> 27)).wrapping_mul(0x94d049bb133111eb);
        value ^= value >> 31;
        let key = match workload.partition_hot_key_permille {
            Some(share) if value % 1000 < u64::from(share) => 0,
            Some(_) => 1 + (value / 1000) % u64::from(size - 1),
            None => value % u64::from(size),
        };
        Some(format!("key-{key}"))
    }

    fn partition_for(&self, station: usize, request: u64) -> Option<usize> {
        if self.model.stations[station].kind != "database" {
            return None;
        }
        let key = self.storage_key(request)?;
        let hash = key.bytes().fold(14695981039346656037u64, |hash, byte| {
            (hash ^ u64::from(byte)).wrapping_mul(1099511628211)
        });
        Some((hash % self.model.stations[station].servers as u64) as usize)
    }

    fn dispatch_read_quorums(&mut self) {
        let stations: BTreeSet<_> = self
            .model
            .run
            .workloads
            .iter()
            .filter(|workload| workload.read_quorum_copies.is_some())
            .flat_map(|workload| {
                workload
                    .path
                    .iter()
                    .chain(workload.failover.iter().map(|rule| &rule.backup))
            })
            .filter_map(|id| self.model.index_of(id))
            .collect();
        for station in stations {
            self.dispatch(station);
        }
    }

    fn read_group(&self, station: usize) -> Option<usize> {
        self.replication
            .keys()
            .find(|(_, replica)| *replica == station)
            .map(|(primary, _)| *primary)
            .or_else(|| {
                self.replication
                    .keys()
                    .any(|(primary, _)| *primary == station)
                    .then_some(station)
            })
    }

    fn freshness_ready(&self, station: usize, request: u64) -> bool {
        let Some(target) = self.state[request as usize].freshness_target else {
            return true;
        };
        let key = self.storage_key(request);
        let current = if self.read_group(station) == Some(station) {
            self.keyed_versions.get(&(station, key))
        } else {
            self.keyed_replica_versions.get(&(station, key))
        };
        if target > *current.unwrap_or(&0) {
            return false;
        }
        self.read_copy_visibility(station, request)
            .is_none_or(|(required, visible)| visible >= required)
    }

    fn read_copy_visibility(&self, station: usize, request: u64) -> Option<(u32, u32)> {
        let target = self.state[request as usize].freshness_target?;
        let key = self.storage_key(request);
        let required = self.state[request as usize]
            .workload
            .and_then(|index| self.model.run.workloads[index].read_quorum_copies)?;
        let primary = self.read_group(station)?;
        let mut visible = u32::from(
            !self.unavailable(primary)
                && *self
                    .keyed_versions
                    .get(&(primary, key.clone()))
                    .unwrap_or(&0)
                    >= target,
        );
        for &(owner, replica) in self.replication.keys() {
            if owner == primary
                && !self.unavailable(replica)
                && *self
                    .keyed_replica_versions
                    .get(&(replica, key.clone()))
                    .unwrap_or(&0)
                    >= target
            {
                visible += 1;
            }
        }
        Some((required, visible))
    }

    fn free_server_for(&self, station: usize, request: u64) -> Option<usize> {
        if !self.freshness_ready(station, request) {
            return None;
        }
        let affinity = self.partition_for(station, request);
        self.servers_free_at[station]
            .iter()
            .enumerate()
            .find_map(|(server, free_at)| {
                (affinity.is_none_or(|lane| lane == server)
                    && (server as u32) < self.active_servers[station]
                    && self.busy_since[station][server].is_none()
                    && free_at.millis() <= self.now.millis())
                .then_some(server)
            })
    }

    fn reserve_start(&mut self, station: usize, request: u64, server: usize) {
        self.state[request as usize].reservation = Some((station, server));
        self.servers_free_at[station][server] = SimTime::from_millis(u64::MAX);
        // Starting a reserved worker is atomic with removing it from the queue.
        // Otherwise same-time arrivals can expose a vanished queued request before
        // its service-start event exists, producing inconsistent pressure snapshots.
        self.handle_service_start(station, request, server);
    }

    fn account_queue(&mut self, station: usize) {
        split_queue(
            &mut self.bucket_queue_ms[station],
            &mut self.bucket_max_queue[station],
            self.model.run.bucket_ms,
            self.queue_accounted_at[station],
            self.now.millis(),
            self.waiting[station].len() as u64,
        );
        self.queue_accounted_at[station] = self.now.millis();
    }

    /// Measures the last interval's utilisation and asks for the instance count the target implies.
    fn scale_check(&mut self, station: usize) {
        let now = self.now.millis();
        let busy = self.busy_ms_covered(station, now);
        let Some(state) = self.scaling.get(&station) else {
            return;
        };
        let policy = state.policy.clone();
        let window = now.saturating_sub(state.last_check_ms).max(1);
        let worked = busy.saturating_sub(state.last_busy_ms);
        // Instances needed to do the measured work at the target utilisation.
        let wanted = (worked.saturating_mul(1000))
            .div_ceil(u64::from(policy.target_utilisation_permille).saturating_mul(window));
        let wanted = u32::try_from(wanted)
            .unwrap_or(u32::MAX)
            .clamp(policy.min_servers, policy.max_servers);
        let active = state.active;
        let pending = state.pending;
        if let Some(state) = self.scaling.get_mut(&station) {
            state.last_check_ms = now;
            state.last_busy_ms = busy;
        }
        if wanted > active && pending.is_none_or(|target| target < wanted) {
            if let Some(state) = self.scaling.get_mut(&station) {
                state.pending = Some(wanted);
            }
            self.schedule(
                now.saturating_add(policy.warmup_ms),
                Scheduled::ScaleReady {
                    station,
                    target: wanted,
                },
            );
        } else if wanted < active && pending.is_none() {
            self.retire_idle(station, wanted);
        }
        let next = now.saturating_add(policy.interval_ms);
        if next <= self.cutoff_ms() {
            self.schedule(next, Scheduled::ScaleCheck { station });
        }
    }

    /// Brings warmed-up instances into service and hands them waiting work.
    fn scale_ready(&mut self, station: usize, target: u32) {
        let now = self.now.millis();
        let Some(state) = self.scaling.get_mut(&station) else {
            return;
        };
        if state.pending == Some(target) {
            state.pending = None;
        }
        if target <= state.active {
            return;
        }
        state.active = target;
        state.scale_ups += 1;
        state.timeline.push(ScalePoint {
            at_ms: now,
            servers: target,
        });
        self.active_servers[station] = target;
        self.dispatch(station);
    }

    /// Retires idle instances from the top down until `target` remain or a busy one is reached.
    fn retire_idle(&mut self, station: usize, target: u32) {
        let now = self.now.millis();
        let mut active = self.active_servers[station];
        while active > target {
            let slot = (active - 1) as usize;
            let idle = self.server_owners[station][slot].is_none()
                && self.busy_since[station][slot].is_none()
                && self.servers_free_at[station][slot].millis() <= now;
            if !idle {
                break;
            }
            active -= 1;
        }
        if active == self.active_servers[station] {
            return;
        }
        self.active_servers[station] = active;
        if let Some(state) = self.scaling.get_mut(&station) {
            state.active = active;
            state.scale_downs += 1;
            state.timeline.push(ScalePoint {
                at_ms: now,
                servers: active,
            });
        }
    }

    /// Server time available at `station` over `[start_ms, end_ms)`, following any instance changes.
    fn capacity_between(&self, station: usize, start_ms: u64, end_ms: u64) -> u64 {
        if self.model.stations[station].is_pass_through() || end_ms <= start_ms {
            return 0;
        }
        let Some(state) = self.scaling.get(&station) else {
            return u64::from(self.model.stations[station].servers)
                .saturating_mul(end_ms - start_ms);
        };
        let mut total = 0_u64;
        for (index, point) in state.timeline.iter().enumerate() {
            let until = state
                .timeline
                .get(index + 1)
                .map_or(u64::MAX, |next| next.at_ms);
            let from = point.at_ms.max(start_ms);
            let to = until.min(end_ms);
            if to > from {
                total = total.saturating_add(u64::from(point.servers).saturating_mul(to - from));
            }
        }
        total
    }

    fn autoscale_metrics(&self, station: usize, covered_ms: u64) -> Option<AutoscaleMetrics> {
        let state = self.scaling.get(&station)?;
        let capacity = self.capacity_between(station, 0, covered_ms);
        Some(AutoscaleMetrics {
            min_servers: state.policy.min_servers,
            max_servers: state.policy.max_servers,
            start_servers: state.timeline[0].servers,
            final_servers: state.active,
            peak_servers: state
                .timeline
                .iter()
                .map(|point| point.servers)
                .max()
                .unwrap_or(state.active),
            scale_ups: state.scale_ups,
            scale_downs: state.scale_downs,
            mean_servers_milli: capacity
                .saturating_mul(1000)
                .checked_div(covered_ms)
                .unwrap_or(u64::from(state.active) * 1000),
            timeline: state.timeline.clone(),
        })
    }

    fn dispatch(&mut self, station: usize) {
        if self.unavailable(station) {
            return;
        }
        loop {
            let next = self.waiting[station]
                .iter()
                .enumerate()
                .find_map(|(position, &request)| {
                    self.free_server_for(station, request)
                        .map(|server| (position, request, server))
                });
            let Some((position, request, server)) = next else {
                break;
            };
            self.account_queue(station);
            self.waiting[station].remove(position);
            self.reserve_start(station, request, server);
        }
        loop {
            let Some(request) = self
                .blocked_admissions
                .get(&station)
                .and_then(|blocked| blocked.front())
                .copied()
            else {
                break;
            };
            if self.state[self.state[request as usize].root as usize].terminal {
                self.blocked_admissions
                    .get_mut(&station)
                    .unwrap()
                    .pop_front();
                continue;
            }
            let server = self.free_server_for(station, request);
            if server.is_none()
                && self
                    .model
                    .run
                    .queue_capacity
                    .is_some_and(|limit| self.waiting[station].len() as u32 >= limit)
            {
                break;
            }
            self.blocked_admissions
                .get_mut(&station)
                .unwrap()
                .pop_front();
            if let Some(server) = server {
                self.reserve_start(station, request, server);
            } else {
                self.account_queue(station);
                self.waiting[station].push_back(request);
                self.emit(station, request, TraceKind::Enqueue, None, None);
            }
            self.release_admission(request);
        }
    }

    /// Builds the report from the events processed so far.
    pub fn report(&self) -> SimulationReport {
        let covered_ms = self.observation_ms();
        let bucket_count = self
            .model
            .run
            .duration_ms
            .min(self.model.run.max_sim_time_ms)
            .div_ceil(self.model.run.bucket_ms);
        let mut retained_by_station = vec![0u64; self.model.stations.len()];
        let mut retained_by_workload = vec![0u64; self.model.run.workloads.len()];
        for message in self.retained_messages.values() {
            retained_by_station[message.broker] += 1;
            retained_by_workload[message.workload] += 1;
        }
        let broker_stations: BTreeSet<_> = self
            .model
            .run
            .workloads
            .iter()
            .filter_map(|workload| {
                workload
                    .async_handoff
                    .as_ref()
                    .and_then(|node| self.model.index_of(node))
            })
            .filter(|&station| self.model.stations[station].kind == "queue")
            .collect();
        let mut pending_cache_counts = vec![0u64; self.model.stations.len()];
        let mut pending_cache_writes = vec![0u64; self.model.stations.len()];
        for fill in self.pending_cache_fills.values().flatten() {
            if fill.write {
                pending_cache_writes[fill.station] += 1;
            } else {
                pending_cache_counts[fill.station] += 1;
            }
        }
        let mut stations = Vec::with_capacity(self.model.stations.len());
        let mut series = Vec::with_capacity(self.model.stations.len());
        let mut network_busy = 0_u64;
        let mut network_capacity = 0_u64;
        for (index, station) in self.model.stations.iter().enumerate() {
            let busy_ms = self.busy_ms_covered(index, covered_ms);
            // A pass-through station owns no server, so it has no capacity to be utilised.
            let capacity_ms = self.capacity_between(index, 0, covered_ms);
            let in_system = self.arrivals[index]
                .saturating_sub(self.completions[index])
                .saturating_sub(self.rejections[index])
                .saturating_sub(self.hop_limited_visits[index]);
            stations.push(StationMetrics {
                broker_retained: broker_stations
                    .contains(&index)
                    .then_some(retained_by_station[index]),
                broker_restarts: self.broker_restarts.get(&index).cloned(),
                station: index,
                station_id: station.id.clone(),
                kind: station.kind,
                servers: station.servers,
                pass_through: station.is_pass_through(),
                admission_waiting: self
                    .model
                    .run
                    .workloads
                    .iter()
                    .any(|workload| !workload.backpressure.is_empty())
                    .then(|| {
                        self.blocked_admissions
                            .get(&index)
                            .map_or(0, |blocked| blocked.len() as u64)
                    }),
                cache: self.cache_contents.get(&index).map(|cache| {
                    cache.report(
                        pending_cache_counts[index],
                        pending_cache_writes[index],
                        covered_ms,
                    )
                }),
                hop_limited: self.hop_limited_visits[index],
                arrivals: self.arrivals[index],
                completed: self.completions[index],
                rejected: self.rejections[index],
                rejection_counts: self.station_rejection_counts[index].clone(),
                retries_scheduled: self.station_retries_scheduled[index],
                in_system,
                busy_ms,
                capacity_ms,
                utilisation_permille: permille(busy_ms, capacity_ms),
                latency: LatencyStats::from_samples(self.latency_samples[index].clone()),
                autoscaling: self.autoscale_metrics(index, covered_ms),
            });
            series.push(StationSeries {
                station: index,
                station_id: station.id.clone(),
                buckets: self.build_buckets(index, covered_ms, bucket_count),
            });
            network_busy = network_busy.saturating_add(busy_ms);
            network_capacity = network_capacity.saturating_add(capacity_ms);
        }

        let arrivals: u64 = self.arrivals.iter().sum();
        let capacity_ms = network_capacity;
        let network = NetworkMetrics {
            ingress_arrivals: self.ingress_arrivals,
            arrivals,
            completed: self.completed,
            rejected: self.rejected,
            in_system: self
                .ingress_arrivals
                .saturating_sub(self.completed)
                .saturating_sub(self.rejected),
            truncated_journeys: self.truncated_journeys,
            busy_ms: network_busy,
            capacity_ms,
            utilisation_permille: permille(network_busy, capacity_ms),
            end_to_end_latency: LatencyStats::from_samples(self.end_to_end_samples.clone()),
        };

        SimulationReport {
            model: self.model.clone(),
            stations,
            network,
            links: self.link_metrics(covered_ms),
            shards: self.shard_metrics(covered_ms),
            circuits: self
                .circuits
                .iter()
                .map(|(&(caller, dependency), state)| {
                    state.metrics(
                        covered_ms,
                        self.model.stations[caller].id.clone(),
                        self.model.stations[dependency].id.clone(),
                    )
                })
                .collect(),
            replication: self
                .replication
                .iter()
                .map(|(&(primary, replica), &lag_ms)| {
                    let primary_version = *self.versions.get(&primary).unwrap_or(&0);
                    let replica_version = *self.replica_versions.get(&replica).unwrap_or(&0);
                    let (reads, stale_reads) = self
                        .replica_reads
                        .get(&replica)
                        .copied()
                        .unwrap_or_default();
                    let keyed = self.model.run.workloads.iter().any(|workload| {
                        (workload.partition_key.is_some() || workload.partition_key_space.is_some())
                            && workload
                                .path
                                .iter()
                                .chain(workload.failover.iter().map(|rule| &rule.backup))
                                .any(|node| {
                                    *node == self.model.stations[primary].id
                                        || *node == self.model.stations[replica].id
                                })
                    });
                    let known_keys: std::collections::BTreeSet<_> = self
                        .keyed_versions
                        .keys()
                        .filter(|(station, _)| *station == primary)
                        .map(|(_, key)| key)
                        .chain(
                            self.keyed_replica_reads
                                .keys()
                                .filter(|(station, _)| *station == replica)
                                .map(|(_, key)| key),
                        )
                        .collect();
                    let keys = if keyed {
                        known_keys
                            .iter()
                            .take(20)
                            .map(|key| {
                                let (reads, stale_reads) = self
                                    .keyed_replica_reads
                                    .get(&(replica, (*key).clone()))
                                    .copied()
                                    .unwrap_or_default();
                                KeyVisibility {
                                    key: (*key).clone(),
                                    primary_version: *self
                                        .keyed_versions
                                        .get(&(primary, (*key).clone()))
                                        .unwrap_or(&0),
                                    replica_version: *self
                                        .keyed_replica_versions
                                        .get(&(replica, (*key).clone()))
                                        .unwrap_or(&0),
                                    reads,
                                    stale_reads,
                                }
                            })
                            .collect()
                    } else {
                        Vec::new()
                    };
                    ReplicationMetrics {
                        keys_total: keyed.then_some(known_keys.len() as u64),
                        keys,
                        primary: self.model.stations[primary].id.clone(),
                        replica: self.model.stations[replica].id.clone(),
                        lag_ms,
                        primary_version,
                        replica_version,
                        reads,
                        stale_reads,
                        applied_updates: *self.replica_applied.get(&replica).unwrap_or(&0),
                    }
                })
                .collect(),
            workloads: self
                .workload_accounting
                .iter()
                .enumerate()
                .map(|(index, totals)| WorkloadMetrics {
                    physical_reads: self.model.run.workloads[index]
                        .physical_read_quorum
                        .as_ref()
                        .map(|_| totals.physical_reads.clone()),
                    consumer_visibility: self.model.run.workloads[index]
                        .consumer_visibility_ms
                        .map(|_| totals.consumer_visibility.clone()),
                    async_handoff: self.model.run.workloads[index].async_handoff.as_ref().map(
                        |station| AsyncHandoffMetrics {
                            broker_restarts: self
                                .model
                                .index_of(station)
                                .and_then(|station| self.broker_restarts.get(&station).cloned()),
                            broker_retained: self
                                .model
                                .index_of(station)
                                .filter(|&station| self.model.stations[station].kind == "queue")
                                .map(|_| retained_by_workload[index]),
                            consumer_ack: self.model.run.workloads[index]
                                .consumer_ack_delay_ms
                                .map(|_| totals.consumer_ack.clone()),
                            accepted: totals.producer_ack_samples.len() as u64,
                            completed: totals.async_completed,
                            rejected: totals.async_rejected,
                            in_system: (totals.producer_ack_samples.len() as u64)
                                .saturating_sub(totals.async_completed)
                                .saturating_sub(totals.async_rejected),
                            producer_ack_latency: LatencyStats::from_samples(
                                totals.producer_ack_samples.clone(),
                            ),
                        },
                    ),
                    write_acks_pending: totals.write_acks_pending,
                    write_acks_satisfied: totals.write_acks_satisfied,
                    write_acks_expired: totals.write_acks_expired,
                    write_acks_cancelled: totals.write_acks_cancelled,
                    id: self.model.run.workloads[index].id.clone(),
                    retries_scheduled: totals.retries_scheduled,
                    failovers: totals.failovers,
                    ingress_arrivals: totals.arrivals,
                    completed: totals.completed,
                    rejected: totals.rejected,
                    rejection_counts: totals.rejection_counts.clone(),
                    in_system: totals
                        .arrivals
                        .saturating_sub(totals.completed)
                        .saturating_sub(totals.rejected),
                    end_to_end_latency: LatencyStats::from_samples(totals.latencies.clone()),
                })
                .collect(),
            series,
            bucket_width_ms: self.model.run.bucket_ms,
            bucket_count,
            trace: self.trace.iter().cloned().collect(),
            truncation: self.truncation(),
            stop: self.stop,
            covered_ms,
            events_processed: self.events_processed,
        }
    }

    fn link_metrics(&self, covered: u64) -> Vec<LinkMetrics> {
        let mut links: BTreeMap<_, _> = self
            .link_specs
            .iter()
            .map(|(&(from, to), spec)| {
                (
                    (from, to),
                    LinkMetrics {
                        reply: self.query_reply_wires.contains(&(from, to)).then_some(true),
                        from: self.model.stations[from].id.clone(),
                        to: self.model.stations[to].id.clone(),
                        bandwidth_bytes_per_sec: spec.bandwidth_bytes_per_sec,
                        departures: 0,
                        deliveries: 0,
                        arrival_pending: 0,
                        transmissions_completed: 0,
                        completed_payload_bytes: 0,
                        waiting: 0,
                        transmitting: 0,
                        propagating: 0,
                        busy_ms: 0,
                        utilisation_permille: None,
                    },
                )
            })
            .collect();
        for state in &self.state {
            let (Some(from), Some((to, due)), Some((start, end))) =
                (state.route_from, state.route_plan, state.transmission)
            else {
                continue;
            };
            let Some(link) = links.get_mut(&(from, to)) else {
                continue;
            };
            link.departures += 1;
            let delivered = state
                .routed_child
                .is_some_and(|child| self.state[child as usize].arrived);
            if delivered {
                link.deliveries += 1;
            }
            link.busy_ms += end.min(covered).saturating_sub(start.min(covered));
            if covered < start {
                link.waiting += 1;
            } else if covered < end {
                link.transmitting += 1;
            } else {
                link.transmissions_completed += 1;
                link.completed_payload_bytes += state.payload_bytes;
                if covered < due {
                    link.propagating += 1;
                } else if !delivered {
                    link.arrival_pending += 1;
                }
            }
        }
        for packet in &self.query_packets {
            let Some(link) = links.get_mut(&(packet.from, packet.to)) else {
                continue;
            };
            link.departures += 1;
            link.deliveries += u64::from(packet.delivered);
            link.busy_ms += packet
                .timing
                .end_ms
                .min(covered)
                .saturating_sub(packet.timing.start_ms.min(covered));
            if covered < packet.timing.start_ms {
                link.waiting += 1;
            } else if covered < packet.timing.end_ms {
                link.transmitting += 1;
            } else {
                link.transmissions_completed += 1;
                link.completed_payload_bytes += packet.bytes;
                if covered < packet.timing.arrival_ms {
                    link.propagating += 1;
                } else if !packet.delivered {
                    link.arrival_pending += 1;
                }
            }
        }
        for link in links.values_mut() {
            link.utilisation_permille = if link.bandwidth_bytes_per_sec.is_some() {
                permille(link.busy_ms, covered)
            } else {
                None
            };
        }
        links.into_values().collect()
    }

    /// Kept and dropped trace counts.
    pub fn truncation(&self) -> Truncation {
        Truncation {
            truncated: self.trace_dropped > 0,
            kept: self.trace.len() as u64,
            dropped: self.trace_dropped,
            total: self.trace_total,
            first_retained_sequence: self.trace.front().map(|event| event.sequence),
            last_retained_sequence: self.trace.back().map(|event| event.sequence),
        }
    }

    /// Builds one station's declared buckets.
    ///
    /// Counts, busy time and queue depth are accumulated as the events happen, so truncating the
    /// trace never changes a bucket. A service still running at the observation boundary contributes
    /// its clipped occupied time here as well as to the aggregate, so the buckets always sum to the
    /// aggregate they reduce. Queue depth at a bucket boundary is `enqueued - started`, both
    /// accumulated per bucket, and the bucket's value is the declared time-weighted reduction of the
    /// boundary samples. A pass-through station enqueues nothing and starts nothing, so its depth is
    /// zero and its capacity is zero.
    fn build_buckets(&self, station: usize, covered_ms: u64, bucket_count: u64) -> Vec<Bucket> {
        let width = self.model.run.bucket_ms;
        let mut busy_by_bucket = self.bucket_busy_ms[station].clone();
        for (slot, started) in self.busy_since[station].iter().enumerate() {
            let Some(started) = started else {
                continue;
            };
            let end = self.servers_free_at[station][slot].millis().min(covered_ms);
            split_busy(&mut busy_by_bucket, width.max(1), started.millis(), end);
        }

        let mut queue_ms = self.bucket_queue_ms[station].clone();
        let mut queue_max = self.bucket_max_queue[station].clone();
        split_queue(
            &mut queue_ms,
            &mut queue_max,
            width,
            self.queue_accounted_at[station],
            covered_ms,
            self.waiting[station].len() as u64,
        );
        let mut buckets = Vec::with_capacity(bucket_count as usize);
        for index in 0..bucket_count {
            let start_ms = index.saturating_mul(width);
            let end_ms = start_ms.saturating_add(width).min(covered_ms.max(start_ms));
            let span = end_ms.saturating_sub(start_ms);
            let mean = if span == 0 {
                0
            } else {
                queue_ms[index as usize] / span
            };
            let busy_ms = busy_by_bucket[index as usize];
            let capacity_ms = self.capacity_between(station, start_ms, end_ms);
            buckets.push(Bucket {
                index,
                start_ms,
                end_ms,
                mean_queue_depth: mean,
                max_queue_depth: queue_max[index as usize],
                busy_ms,
                capacity_ms,
                utilisation_permille: permille(busy_ms, capacity_ms),
                arrivals: self.bucket_arrivals[station][index as usize],
                completions: self.bucket_completions[station][index as usize],
                rejections: self.bucket_rejections[station][index as usize],
            });
        }
        buckets
    }
}

/// Adds one occupied interval to the buckets it spans, splitting it at bucket boundaries.
///
/// Every occupied millisecond lands in exactly one bucket: the first bucket gets `[start, edge)`, the
/// middle buckets a full width each, and the last bucket the remainder. When an interval reaches past
/// the declared range — an occupied server clipped to the observation boundary can only do so by
/// ending exactly on it — the remainder stays in the last bucket, so nothing is counted twice and
/// nothing is lost.
fn split_busy(buckets: &mut [u64], width: u64, start_ms: u64, end_ms: u64) {
    if width == 0 || end_ms <= start_ms || buckets.is_empty() {
        return;
    }
    let last = buckets.len() - 1;
    let mut cursor = start_ms;
    while cursor < end_ms {
        let index = ((cursor / width) as usize).min(last);
        let edge = (index as u64).saturating_add(1).saturating_mul(width);
        let chunk_end = if edge > cursor {
            end_ms.min(edge)
        } else {
            end_ms
        };
        buckets[index] = buckets[index].saturating_add(chunk_end - cursor);
        cursor = chunk_end;
    }
}

/// `numerator / denominator` in whole per-mille, truncated, or `None` when the denominator is zero.
fn permille(numerator: u64, denominator: u64) -> Option<u32> {
    if denominator == 0 {
        return None;
    }
    let value = (u128::from(numerator) * 1_000) / u128::from(denominator);
    Some(u32::try_from(value).unwrap_or(u32::MAX))
}

/// Integrate a constant waiting depth across reporting bucket boundaries.
fn split_queue(
    area: &mut [u64],
    maximum: &mut [u64],
    width: u64,
    start: u64,
    end: u64,
    depth: u64,
) {
    if width == 0 || end <= start || area.is_empty() {
        return;
    }
    let mut cursor = start;
    while cursor < end {
        let index = ((cursor / width) as usize).min(area.len() - 1);
        let edge = (index as u64 + 1).saturating_mul(width);
        let until = if edge > cursor { end.min(edge) } else { end };
        area[index] = area[index].saturating_add((until - cursor).saturating_mul(depth));
        maximum[index] = maximum[index].max(depth);
        cursor = until;
    }
}

#[cfg(test)]
mod worker_ownership_tests {
    use super::*;

    fn engine(hold: bool) -> NetworkEngine {
        let graph=serde_json::from_value(serde_json::json!({
            "schema_version":"0.3.0","graph_id":"worker-ownership","revision":"rev-1",
            "nodes":[{"id":"api","kind":"service","label":"API","configuration":{"replicas":1}},{"id":"db","kind":"database","label":"Database","configuration":{}}],
            "edges":[{"id":"read","source":"api","target":"db","relationship":"reads_from"}],"provenance":{"sources":[]}
        })).unwrap();
        let inputs=serde_json::from_value(serde_json::json!({
            "id":"ownership","seed":1,"duration_ms":40,"arrival_interval_ms":5,"service_ms":[["service",1],["database",20]],"jitter_ms":0,"queue_capacity":null,"ingress":["api"],"bucket_ms":10,"max_hops":64,"max_events":10000,"max_sim_time_ms":1000,"max_trace_events":1000,
            "workloads":if hold {serde_json::json!([{"id":"held","path":["api","db"],"arrival_interval_ms":100,"duration_ms":1,"synchronous_callers":["api"]}])}else{serde_json::json!([])}
        })).unwrap();
        NetworkEngine::new(crate::from_graph(graph, inputs).unwrap()).unwrap()
    }

    #[test]
    fn stale_visit_completion_and_release_cannot_free_a_reused_worker() {
        let mut engine = engine(false);
        let api = engine.model.index_of("api").unwrap();
        while engine.step().is_some() {
            if engine.now.millis() == 5
                && engine.server_owners[api][0].is_some_and(|owner| owner != 0)
            {
                break;
            }
        }
        assert!(
            !engine.state[0].terminal,
            "the first journey is still in its database dependency"
        );
        let owner = engine.server_owners[api][0].unwrap();
        assert_ne!(owner, 0);
        let report = engine.report();
        let expected = engine.snapshot().restore().run();
        engine.handle_service_end(api, 0, 0);
        engine.release_caller_slot(api, 0, 0);
        assert_eq!(engine.server_owners[api][0], Some(owner));
        assert_eq!(engine.report(), report);
        assert_eq!(engine.run(), expected);
    }

    #[test]
    fn duplicate_completion_cannot_duplicate_a_held_reservation_or_its_release() {
        let mut engine = engine(true);
        let api = engine.model.index_of("api").unwrap();
        while engine.step().is_some() {
            if engine.state[0].visit_completed {
                break;
            }
        }
        assert_eq!(engine.server_owners[api][0], Some(0));
        assert_eq!(engine.held_callers[&0].len(), 1);
        let report = engine.report();
        engine.handle_service_end(api, 0, 0);
        assert_eq!(engine.report(), report);
        assert_eq!(engine.held_callers[&0].len(), 1);
        while engine.step().is_some() {}
        let completed = engine.report();
        assert_eq!(completed.network.completed, 1);
        assert_eq!(engine.server_owners[api][0], None);
        engine.release_caller_slot(api, 0, 0);
        assert_eq!(engine.report(), completed);
    }
}

#[cfg(test)]
mod tie_order_tests {
    use super::take_turns_on_ties;

    #[test]
    fn ties_are_ordered_by_time_and_shared_between_workloads() {
        let mut arrivals: Vec<(u64, usize)> = (0..1_000)
            .flat_map(|tick| [(tick * 10, 0), (tick * 10, 1)])
            .collect();
        arrivals.push((5, 1));
        take_turns_on_ties(&mut arrivals, 2, 7);
        assert!(arrivals.windows(2).all(|pair| pair[0].0 <= pair[1].0));
        assert_eq!(arrivals[2], (5, 1));
        // The first arrival of each tied millisecond: one before it is earlier.
        let firsts = arrivals
            .iter()
            .enumerate()
            .filter(|&(at, &(time, index))| {
                time % 10 == 0 && index == 1 && (at == 0 || arrivals[at - 1].0 != time)
            })
            .count();
        assert!(
            (400..=600).contains(&firsts),
            "workload 1 went first {firsts} times in 1000"
        );
        // The same seed orders the same ties the same way.
        let mut again: Vec<(u64, usize)> = (0..1_000)
            .flat_map(|tick| [(tick * 10, 0), (tick * 10, 1)])
            .collect();
        again.push((5, 1));
        take_turns_on_ties(&mut again, 2, 7);
        assert_eq!(arrivals, again);
    }
}
