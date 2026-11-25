//! The reported metrics: per-station series and totals, network totals and the run report.

use super::*;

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
    /// Calls this component stopped waiting for because a timed edge's timeout passed.
    #[serde(default)]
    pub call_timeouts: u64,
    /// Timed-out calls this component re-sent under the edge's declared retries.
    #[serde(default)]
    pub call_retries: u64,
    /// Arrivals here that were abandoned work, already counted in `arrivals`.
    #[serde(default)]
    pub abandoned_arrivals: u64,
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
    /// Calls abandoned at a timed edge with no edge retries left.
    #[serde(default)]
    pub call_timeout: u64,
    pub queue_full: u64,
    pub queue_timeout: u64,
    pub unavailable: u64,
}
impl RejectionCounts {
    pub(super) fn is_empty(&self) -> bool {
        self.read_quorum_unavailable == 0
            && self.broker_message_lost == 0
            && self.consumer_visibility_timeout == 0
            && self.consumer_ack_timeout == 0
            && self.queue_full == 0
            && self.queue_timeout == 0
            && self.unavailable == 0
            && self.deadline == 0
            && self.circuit_open == 0
            && self.call_timeout == 0
    }
    pub(super) fn record(&mut self, reason: RejectionReason) {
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
            RejectionReason::CallTimeout => self.call_timeout += 1,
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
    /// Calls over timed edges whose timeout passed before the journey returned.
    #[serde(default)]
    pub call_timeouts: u64,
    /// Timed-out calls re-sent under declared edge retries.
    #[serde(default)]
    pub call_retries: u64,
    /// Workload name from the run inputs.
    pub id: String,
    /// Journeys that actually entered before the observation boundary.
    pub ingress_arrivals: u64,
    /// Journeys completed at their path destination.
    pub completed: u64,
    /// Terminal failures by reported cause; omitted when all counts are zero.
    #[serde(default, skip_serializing_if = "RejectionCounts::is_empty")]
    pub rejection_counts: RejectionCounts,
    /// Journeys rejected by queue limits, deadlines, unavailability or call timeouts.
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
    pub(super) engine: NetworkEngine,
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
