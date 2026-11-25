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

mod admission;
mod arrival;
mod consumer;
mod dispatch;
mod metrics;
mod quorum;
mod replication;
mod report;
mod routing;
mod scheduler;
mod service;
mod setup;
mod storage;
mod trace;

pub use metrics::{
    AsyncHandoffMetrics, AutoscaleMetrics, BrokerRestartMetrics, Bucket, ConsumerAckMetrics,
    ConsumerVisibilityMetrics, KeyVisibility, LinkMetrics, NetworkMetrics, NetworkSnapshot,
    RejectionCounts, ReplicationMetrics, ScalePoint, ShardMetrics, SimulationReport,
    StationMetrics, StationSeries, Truncation, WorkloadMetrics,
};
pub use quorum::{PhysicalReadMetrics, QueryTrace};
pub use trace::{CacheOutcome, RejectionReason, TraceEvent, TraceKind};

use std::collections::{BTreeMap, BTreeSet, VecDeque};

use schemars::JsonSchema;
use serde::{Deserialize, Serialize};

use crate::event::SimTime;
use crate::id::Id;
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

/// The request's own state, which is all a routing decision needs.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
struct RequestState {
    /// Whether the request sits in its station's waiting queue, so removal can skip the search.
    queued: bool,
    /// Set on the root of abandoned work: the caller station that timed out and gave up on it.
    abandoned_by: Option<usize>,
    /// Send number the next timed route from this visit carries; zero means a first send.
    call_attempt: u16,
    /// Destination a timed-out call is re-sent to, for runs without a workload path.
    call_target: Option<usize>,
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

/// One schedulable event. The network engine's own closed vocabulary; it deliberately does not extend
/// the single-station [`crate::EventKind`], whose variants stay exactly as SIM-001 declared them.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum Scheduled {
    CallTimeout {
        call: u64,
    },
    CallRetry {
        call: u64,
    },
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
    call_timeouts: u64,
    call_retries: u64,
    rejection_counts: RejectionCounts,
    arrivals: u64,
    completed: u64,
    rejected: u64,
    latencies: Vec<u64>,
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
    /// Visit that scheduled the fill, so a timed-out call can hand it to the abandoned work.
    request: u64,
    station: usize,
    key: Option<String>,
    generation: u64,
    write: bool,
}

/// One outstanding call over a timed edge, or a timed-out call waiting out its backoff.
#[derive(Debug, Clone, Copy)]
struct Call {
    root: u64,
    caller: usize,
    target: usize,
    /// Visit at the caller that made the call, or the re-send visit while waiting out the backoff.
    caller_visit: u64,
    /// First visit of the called work; unused while waiting out the backoff.
    child: u64,
    /// One-based send number.
    attempt: u16,
    retries: u16,
    backoff_ms: u64,
    backing_off: bool,
}

/// Transient call evidence the next emitted trace event carries.
#[derive(Debug, Clone, Copy)]
struct CallTrace {
    target: usize,
    due_ms: Option<u64>,
    attempt: u16,
    abandoned: Option<u64>,
    retry: Option<(u64, u64)>,
}

type WriteAckWaiters = BTreeMap<(usize, Option<String>, u32), BTreeSet<(u64, u64)>>;

/// The multi-station discrete-event engine.
#[derive(Debug, Clone)]
pub struct NetworkEngine {
    /// Declared `(timeout_ms, retries, backoff_ms)` of each timed request route, by `(from, to)`.
    edge_calls: BTreeMap<(usize, usize), (u64, u16, u64)>,
    calls: BTreeMap<u64, Call>,
    /// Outstanding calls per journey root, outermost first.
    call_stacks: BTreeMap<u64, Vec<u64>>,
    next_call: u64,
    call_trace: Option<CallTrace>,
    station_call_timeouts: Vec<u64>,
    station_call_retries: Vec<u64>,
    station_abandoned_arrivals: Vec<u64>,
    query_groups: BTreeMap<u64, quorum::ReadGroup>,
    query_packets: Vec<quorum::QueryPacket>,
    query_reply_wires: BTreeSet<(usize, usize)>,
    query_trace: Option<Box<QueryTrace>>,
    /// Station ids shared by every trace event that names them.
    station_ids: Vec<Id>,
    /// Workload ids shared by every trace event that names them.
    workload_ids: Vec<Id>,
    /// Each workload's async broker id, shared by its redelivery events.
    broker_ids: Vec<Option<Id>>,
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
