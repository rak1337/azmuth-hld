//! The bounded event trace: what one engine event records, and why a request was refused.

use super::*;

/// One entry of the bounded event trace.
///
/// Every field derives from an event the engine processed. `queue_depth` and `busy_servers` are the
/// state **after** the event's action, so a frame rendered between two consecutive events is exact
/// without the client inferring anything.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, JsonSchema)]
pub struct TraceEvent {
    /// True when this visit is abandoned work: its caller timed out but the work keeps running.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub abandoned: Option<bool>,
    /// When the caller gives up on this call: on a route over a timed edge and on its timeout.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub call_timeout_due_ms: Option<u64>,
    /// One-based send number of a timed edge call; 2 and above are edge retries.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub call_attempt: Option<u16>,
    /// First visit of the work the caller abandoned when this call timed out.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub abandoned_request: Option<u64>,
    /// Coordinator identity for a physical query branch; not another ingress journey.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub query_coordinator: Option<u64>,
    /// Actual query protocol event/packet evidence.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub query: Option<Box<QueryTrace>>,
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
    #[schemars(with = "Option<String>")]
    pub failover_from: Option<Id>,
    /// Identity of a scheduled same-component retry or retained-broker redelivery stage.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub retry_request: Option<u64>,
    /// Broker retaining this message during a declared redelivery backoff, not a return-wire target.
    #[serde(skip_serializing_if = "Option::is_none")]
    #[schemars(with = "Option<String>")]
    pub redelivery_broker: Option<Id>,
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
    #[schemars(with = "String")]
    pub station_id: Id,
    /// Request identity.
    pub request: u64,
    /// Previous station visit that created this routed visit; null for ingress.
    pub parent_request: Option<u64>,
    /// Named workload responsible for this visit, when running a concurrent mix.
    #[serde(skip_serializing_if = "Option::is_none")]
    #[schemars(with = "Option<String>")]
    pub workload_id: Option<Id>,
    /// Cache outcome, present only after a declared lookup was executed.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub cache_outcome: Option<CacheOutcome>,
    /// Destination selected by the engine for a route event.
    #[serde(skip_serializing_if = "Option::is_none")]
    #[schemars(with = "Option<String>")]
    pub route_to: Option<Id>,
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
    /// A caller stopped waiting for a call over a timed edge; the called work keeps running.
    CallTimeout,
    /// A caller re-sent a timed-out call after the edge's backoff.
    CallRetry,
    /// Abandoned work stopped: it finished, was refused, or its response reached the caller that gave up.
    AbandonedEnd,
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
            Self::CallTimeout => "call_timeout",
            Self::CallRetry => "call_retry",
            Self::AbandonedEnd => "abandoned_end",
        }
    }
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
    /// The caller gave up on a call over a timed edge and had no edge retries left.
    CallTimeout,
}

impl TraceEvent {
    /// An empty slot for the trace ring; the engine fills every field before anyone reads it.
    pub(super) fn blank() -> Self {
        Self {
            abandoned: None,
            call_timeout_due_ms: None,
            call_attempt: None,
            abandoned_request: None,
            query_coordinator: None,
            query: None,
            visibility_deadline_ms: None,
            delivery_orphaned: None,
            delivery_expired: None,
            required_write_copies: None,
            visible_write_copies: None,
            write_version: None,
            storage_key: None,
            circuit_probe: None,
            failover_from: None,
            retry_request: None,
            redelivery_broker: None,
            retry_due_ms: None,
            counts_as_station_rejection: None,
            required_replica_version: None,
            hop_limited: None,
            required_read_copies: None,
            visible_read_copies: None,
            sequence: 0,
            time_ms: 0,
            station: 0,
            station_id: Id::default(),
            request: 0,
            parent_request: None,
            workload_id: None,
            cache_outcome: None,
            route_to: None,
            arrival_due_ms: None,
            transmission_start_ms: None,
            transmission_end_ms: None,
            rejection_reason: None,
            kind: TraceKind::Arrival,
            queue_depth: 0,
            busy_servers: 0,
            station_latency_ms: None,
            end_to_end_latency_ms: None,
        }
    }
}

/// Sets an optional id field, reusing its buffer when it already holds one.
pub(super) fn set_id(field: &mut Option<String>, value: Option<&str>) {
    match (field.as_mut(), value) {
        (Some(current), Some(value)) => {
            current.clear();
            current.push_str(value);
        }
        (_, value) => *field = value.map(str::to_owned),
    }
}
