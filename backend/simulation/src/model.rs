//! Deriving a simulation model from a System Graph.
//!
//! This is the mapping ADR-0011 decides: a graph is a queueing network, one station per node, one
//! route per distinct successor node. The document supplies structure only; demand and service times
//! are explicit run inputs, because contract v0 declares no arrival rate and no service time. Nothing
//! is invented for the user, and every assumption the mapping makes is recorded in
//! [`Network::assumptions`] so a caller reading only the response body can see it.
//!
//! Mapping rules, all of which are covered by tests:
//!
//! - **Stations** are the graph's nodes, ordered by node identifier. Ordering by identifier rather
//!   than by document position keeps the derived model identical for a graph whose nodes were
//!   reordered, and keeps station indices stable across processes.
//! - **Servers** come from the document: `configuration.replicas` for a `service`,
//!   `configuration.concurrency` for a `worker`, and database `shards` only in explicit shard studies; one otherwise. An `external` station has one
//!   pass-through server and no queue.
//! - **Routing** follows graph edges, with `consumes_from` reversed for message delivery. Multiple edges between the
//!   same ordered pair of nodes are one route; the duplication count is reported, not counted twice.
//! - **Ingress** is derived: the nodes with in-degree zero that can route a request. A source with
//!   no outgoing route (a region, a network, an observing store) is structure and is skipped, unless
//!   no source can route, in which case the run is refused. An explicit ingress set replaces the
//!   derived one, and every named node must exist. An ingress that is not `external` and has no
//!   outgoing route is refused, because such a run could never complete a request.
//! - **Service time** is a run input, per node kind, with declared defaults. `external` is a
//!   pass-through: no queueing and no service time, so a request takes zero simulated time to cross
//!   it.
//! - **Only the first declared edge behavior is kept** for a deduplicated route. The run executes
//!   each route's `timeout_ms`, `retries` and `backoff_ms`: a caller stops waiting when the timeout
//!   passes, the abandoned work keeps running, and the call is re-sent after the backoff while
//!   retries remain. `retries` and `backoff_ms` do nothing on an edge without `timeout_ms`.

use std::collections::{BTreeMap, BTreeSet, HashMap, VecDeque};

use azmuth_hld_domain::{Graph, Node, NodeKind, Relationship};

/// Message delivery follows the subscription from its queue to its consumer.
/// The document arrow describes who consumes from whom, not message direction.
pub const fn reverses_request_flow(relationship: Relationship) -> bool {
    matches!(relationship, Relationship::ConsumesFrom)
}

/// Background replication and shard placement are not application-request hops.
pub const fn is_request_relationship(relationship: Relationship) -> bool {
    !matches!(
        relationship,
        Relationship::ReplicatesTo | Relationship::ShardsTo
    )
}

use serde::{Deserialize, Serialize};

/// Declared default service time per node kind, in whole milliseconds.
///
/// These are run inputs with a documented default, not properties of the graph: the document carries
/// no service time, and the response echoes the values that produced the numbers.
pub const DEFAULT_SERVICE_MS: [(NodeKind, u64); 7] = [
    (NodeKind::Service, 20),
    (NodeKind::Worker, 50),
    (NodeKind::Database, 10),
    (NodeKind::Cache, 2),
    (NodeKind::Queue, 5),
    (NodeKind::LoadBalancer, 1),
    (NodeKind::External, 0),
];

/// Longest uniform jitter a run may declare: one second.
pub const MAX_JITTER_MS: u64 = 1_000;

/// Most stations one run may derive, matching the domain's `MAX_NODES`.
pub const MAX_STATIONS: usize = 5_000;

/// Most distinct routes out of one station.
pub const MAX_ROUTES_PER_STATION: usize = 1_000;

/// Most explicit ingress nodes one run may name.
pub const MAX_INGRESS: usize = 64;

/// Statements about the model that must reach the caller.
///
/// Each is a declared assumption of the mapping, not a measurement of a real system.
pub const NOT_MODELLED: &[&str] = &[
    "cache values, refresh coalescing and physical fill traffic are not modelled; optional logical LRU key contents and fixed TTL are supported",
    "database internals, consensus, replica repair and physical replication throughput are not modelled; declared keyed-register visibility and explicit physical read queries are supported",
    "automatic request/response round trips are not inferred; timing is declared per directed wire, including explicit returns and physical read replies",
    "autoscaling adds and retires whole instances by measured utilisation; it ignores per-instance CPU, memory and placement limits",
    "payload size has no effect on service time",
    "cost is not simulated; the workbench estimates it from engine-reported instance counts and prices you enter",
];

/// Run inputs that change the model derived from a graph.
///
/// Every field is explicit. The response echoes them beside the metrics they produced, so no number
/// is presented as a property of the architecture when it is a property of the run.
///
/// The wire form uses these field names, so the inputs a caller sends are the inputs the response
/// echoes. `service_ms` is a list of `[kind, milliseconds]` pairs, which keeps the declared order and
/// lets a kind appear at most once.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, schemars::JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct RunInputs {
    /// Concurrent directed request paths. Empty retains the default ingress streams.
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub workloads: Vec<Workload>,
    /// Identifier echoed into the report so a run can be traced to its inputs.
    pub id: String,
    /// Seed for every random draw. The same graph, inputs and seed replay exactly.
    pub seed: u64,
    /// Planned simulated window in whole milliseconds.
    pub duration_ms: u64,
    /// Milliseconds between successive arrivals at each ingress. Must be at least 1.
    pub arrival_interval_ms: u64,
    /// Service time per node kind. A kind that is absent falls back to [`DEFAULT_SERVICE_MS`].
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
    /// Hard budget on events processed.
    pub max_events: u64,
    /// Hard budget on simulated time.
    pub max_sim_time_ms: u64,
    /// Most trace events retained before the oldest are dropped.
    pub max_trace_events: u64,
    /// How ingress arrivals are spaced. `even` (the default) keeps the fixed interval; `random` draws
    /// exponential gaps with the interval as their mean, so arrivals bunch the way independent users do.
    #[serde(default, skip_serializing_if = "ArrivalProcess::is_even")]
    pub arrival_process: ArrivalProcess,
    /// A share of services that take several times their declared time: the slow tail behind p99.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub slow_tail: Option<SlowTail>,
    /// Instance-count policies that add or remove servers at declared components while the run goes.
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub autoscaling: Vec<AutoscalePolicy>,
}

/// How arrivals are spaced at each ingress and in each workload segment.
#[derive(
    Debug, Clone, Copy, Default, PartialEq, Eq, Serialize, Deserialize, schemars::JsonSchema,
)]
#[serde(rename_all = "snake_case")]
pub enum ArrivalProcess {
    /// One arrival every interval, starting at the segment start.
    #[default]
    Even,
    /// Exponential gaps whose mean is the interval (a Poisson process), drawn from the seed.
    Random,
}

impl ArrivalProcess {
    /// Reports whether this is the default fixed spacing.
    pub fn is_even(&self) -> bool {
        *self == Self::Even
    }
}

/// Most a slow-tail service may be stretched.
pub const MAX_SLOW_TAIL_FACTOR: u32 = 100;
/// Largest share of services a slow tail may cover, in permille.
pub const MAX_SLOW_TAIL_PERMILLE: u32 = 500;

/// A share of services that run `factor` times longer than declared, drawn independently per service.
///
/// It stands for the pauses, cold paths and slow queries that make a real p99 far worse than a median.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, schemars::JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct SlowTail {
    /// Share of services that are slow, in permille (1 to 500).
    pub permille: u32,
    /// How many times longer a slow service takes (2 to 100).
    pub factor: u32,
}

/// Most instances an autoscaled component may reach.
pub const MAX_AUTOSCALE_SERVERS: u32 = 256;

/// Most stations one request may visit, and so the largest `max_hops` a run may declare.
pub const MAX_HOPS: u32 = 1_024;

/// Most events one run may ask the engine to process.
pub const MAX_EVENTS: u64 = 50_000_000;

/// Most autoscaling checks one policy may make over the run; each check is an event.
pub const MAX_AUTOSCALE_CHECKS: u64 = 100_000;

/// Most entries in any one per-workload rule list (backpressure, callers, links, caches).
pub const MAX_WORKLOAD_RULES: usize = 32;

/// A target-tracking instance policy for one component.
///
/// Every `interval_ms` the engine measures the component's utilisation over the last interval and asks
/// for `ceil(active * utilisation / target)` instances, bounded by `min` and `max`. New instances take
/// `warmup_ms` before they serve; surplus instances retire as soon as they are idle.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, schemars::JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct AutoscalePolicy {
    /// Component that scales; a service, worker or other non-database queueing component.
    pub node_id: String,
    /// Fewest instances kept running.
    pub min_servers: u32,
    /// Most instances allowed.
    pub max_servers: u32,
    /// Utilisation the policy aims for, in permille (100 to 1000).
    pub target_utilisation_permille: u32,
    /// How often the policy measures and decides, in milliseconds.
    pub interval_ms: u64,
    /// Time from deciding to add an instance until it serves, in milliseconds.
    pub warmup_ms: u64,
}

/// One workload shares station capacity with every other workload in the same run.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, schemars::JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct Workload {
    /// Parallel physical reads with replies on existing read connections; distinct from visibility barriers.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub physical_read_quorum: Option<PhysicalReadQuorum>,
    /// Queue or write-back cache whose completed acceptance releases producer caller reservations.
    /// The complete work lifecycle remains one journey; acceptance and background outcomes are separate.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub async_handoff: Option<String>,
    /// Logical acknowledgement delay after the final consumer finishes processing.
    /// Requires an asynchronous queue immediately before the terminal worker.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub consumer_ack_delay_ms: Option<u64>,
    /// Acknowledgement budget after consumer processing ends, separate from the workflow deadline.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub consumer_ack_timeout_ms: Option<u64>,
    /// Receipt-based visibility lease covering consumer queueing, processing and acknowledgement.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub consumer_visibility_ms: Option<u64>,
    /// Bounded redelivery after acknowledgement-budget or receipt-lease expiry; processing can repeat.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub consumer_redelivery: Option<ConsumerRedeliveryPolicy>,
    /// Targets using stop-and-wait admission: the preceding worker stays occupied until accepted.
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub backpressure: Vec<String>,
    /// Copies (primary included) that must expose this write before its journey can continue.
    /// This is logical visibility acknowledgement, not durable consensus or physical ACK traffic.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub write_ack_copies: Option<u32>,
    /// Available copies exposing the primary version captured at the selected member’s read arrival.
    /// Logical visibility barrier; no physical quorum query traffic is modelled.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub read_quorum_copies: Option<u32>,
    /// Processing stages that retain their worker until this sequential journey terminates.
    /// Empty preserves release-before-forwarding behavior. These are occupied workers, not CPU time.
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub synchronous_callers: Vec<String>,
    /// Circuit guards on declared dependency stages; shared by matching caller boundaries.
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub circuit_breakers: Vec<CircuitBreakerRule>,
    /// Healthy wired alternatives considered when a declared dependency is unavailable at departure.
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub failover: Vec<FailoverRule>,
    /// Bounded same-component retries for read failures, under the original journey deadline.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub retry: Option<RetryPolicy>,
    /// End-to-end budget from ingress arrival; expiration cancels the active visit.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub deadline_ms: Option<u64>,
    /// Explicitly enable configured database shard lanes, including unkeyed demand.
    #[serde(default)]
    pub sharded: bool,
    /// Replica read visibility policy, independent of physical replication lag.
    #[serde(default)]
    pub read_consistency: ReadConsistency,
    /// Explicit asynchronous visibility delays between wired databases.
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub replication: Vec<ReplicationRule>,
    /// Deterministic synthetic keys for cache contents and shard/register selection, mutually exclusive with a fixed key.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub partition_key_space: Option<u32>,
    /// Share of synthetic-key requests targeting key-0, in permille; remaining demand uses other keys.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub partition_hot_key_permille: Option<u16>,
    /// Optional stable request key selecting cache contents, shard affinity and the logical replicated register.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub partition_key: Option<String>,
    /// Reads may hit caches; writes always follow their declared origin path.
    #[serde(default)]
    pub operation: RequestOperation,
    /// Maximum waiting time at each component queue; service time is excluded.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub queue_timeout_ms: Option<u64>,
    /// Physical dependency outages contributed to the shared run.
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub outages: Vec<DependencyOutage>,
    /// Queue restarts: stop unaccepted broker work; durability controls retained-message survival.
    /// Windows affect all workloads using the queue; this is simulated persistence, not real storage.
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub broker_restarts: Vec<BrokerRestart>,
    /// One-way link latency assumptions on existing path hops.
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub link_delays: Vec<LinkDelay>,
    /// Explicit CDN cache lookups along this workload path.
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub cache_rules: Vec<CacheRule>,
    /// Ordered, non-overlapping rate overrides; omitted means steady traffic.
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub traffic_windows: Vec<TrafficWindow>,
    /// Unique name for trace attribution.
    pub id: String,
    /// Ordered node IDs; every adjacent pair must be an existing directed route.
    pub path: Vec<String>,
    /// Milliseconds between arrivals, at least one.
    pub arrival_interval_ms: u64,
    /// Window during which this workload generates arrivals, within the run duration.
    pub duration_ms: u64,
}

/// Physical parallel query policy for the final database dependency.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, schemars::JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct PhysicalReadQuorum {
    /// Distinct databases in one declared copy group, each directly wired from the caller.
    pub targets: Vec<String>,
    /// Successful replies required to complete the logical read, between one and target count.
    pub required_replies: u32,
    /// Payload size of each successful or negative response; reverse channels use the read wire's timing.
    pub response_payload_bytes: u64,
}

impl Workload {
    /// Possible workload hop pairs; the audit still requires every configured link to be wired.
    pub fn permitted_hops(&self) -> Vec<(String, String)> {
        let choices = |node: &String| {
            std::iter::once(node.clone())
                .chain(
                    self.failover
                        .iter()
                        .filter(|rule| &rule.primary == node)
                        .map(|rule| rule.backup.clone()),
                )
                .collect::<Vec<_>>()
        };
        let mut hops = Vec::new();
        for pair in self.path.windows(2) {
            for from in choices(&pair[0]) {
                for to in choices(&pair[1]) {
                    hops.push((from.clone(), to));
                }
            }
        }
        for rule in &self.cache_rules {
            if let Some(target) = &rule.hit_return_to {
                for destination in choices(target) {
                    hops.push((rule.node_id.clone(), destination));
                }
            }
        }
        if let Some(policy) = &self.physical_read_quorum
            && self.path.len() >= 2
        {
            let caller = &self.path[self.path.len() - 2];
            hops.extend(
                policy
                    .targets
                    .iter()
                    .map(|target| (caller.clone(), target.clone())),
            );
        }
        hops
    }

    /// Whether this workload enables the shared database shard-capacity study.
    pub fn uses_shards(&self) -> bool {
        self.sharded || self.partition_key.is_some() || self.partition_key_space.is_some()
    }
}

/// Logical asynchronous replication of keyed registers between databases.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, schemars::JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct ReplicationRule {
    /// Primary database receiving writes.
    pub primary: String,
    /// Replica receiving delayed visibility updates.
    pub replica: String,
    /// Fixed visibility delay after a write commits, in milliseconds.
    pub lag_ms: u64,
}

/// Consecutive-failure circuit guard at a caller/dependency boundary.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, schemars::JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct CircuitBreakerRule {
    /// Dependency stage on the path or a configured backup.
    pub node_id: String,
    /// Consecutive failed attempts required to open, from one to one thousand.
    pub failure_threshold: u16,
    /// Positive cooldown before a single recovery probe, in milliseconds.
    pub cooldown_ms: u64,
}

/// A same-kind backup for one unique dependency position.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, schemars::JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct FailoverRule {
    /// Dependency on the declared path, after its entry.
    pub primary: String,
    /// Same-kind backup outside the declared path.
    pub backup: String,
}

/// Retry a retained broker message after acknowledgement timeout, under the original job deadline.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, schemars::JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct ConsumerRedeliveryPolicy {
    /// Additional deliveries after the first attempt, capped at eight.
    pub max_redeliveries: u8,
    /// Delay before another delivery can leave the broker.
    pub backoff_ms: u64,
}

/// Additional read attempts shared across the whole journey.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, schemars::JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct RetryPolicy {
    /// Maximum additional attempts, from one to eight.
    pub max_retries: u8,
    /// Fixed delay between failed and new attempts, in milliseconds.
    pub backoff_ms: u64,
}

/// Read freshness requirement within a declared replication group for the request’s logical key.
#[derive(
    Debug, Clone, Copy, Default, PartialEq, Eq, Serialize, Deserialize, schemars::JsonSchema,
)]
#[serde(rename_all = "snake_case")]
pub enum ReadConsistency {
    /// Read the currently applied replica version without a freshness barrier.
    #[default]
    Eventual,
    /// Wait for the group primary version captured at read arrival; later writes are not included.
    PrimaryAtArrival,
}

/// Request class used for explicit cache routing semantics.
#[derive(
    Debug, Clone, Copy, Default, PartialEq, Eq, Serialize, Deserialize, schemars::JsonSchema,
)]
#[serde(rename_all = "snake_case")]
pub enum RequestOperation {
    /// Read traffic may use a configured cache lookup.
    #[default]
    Read,
    /// Write traffic bypasses lookup and follows the full declared path.
    Write,
}

fn durable_default() -> bool {
    true
}
fn is_durable(value: &bool) -> bool {
    *value
}
/// A broker crash/recovery window with an explicit message-persistence assumption.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, schemars::JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct BrokerRestart {
    /// Queue on the workload path; all traffic using it shares this physical crash.
    pub node_id: String,
    /// Inclusive process-crash time.
    pub start_ms: u64,
    /// Exclusive recovery time within the observation window.
    pub end_ms: u64,
    /// Retain accepted messages and leases across the crash; false loses retained message records.
    #[serde(default = "durable_default", skip_serializing_if = "is_durable")]
    pub durable: bool,
}

/// A half-open interval that rejects new arrivals and pauses queued dispatch.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, schemars::JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct DependencyOutage {
    /// Dependency on this workload path; the outage affects every workload using it.
    pub node_id: String,
    /// Inclusive outage start.
    pub start_ms: u64,
    /// Exclusive recovery time within the run observation window.
    pub end_ms: u64,
}

/// Propagation latency for an existing directed hop; it occupies no station worker.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, schemars::JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct LinkDelay {
    /// Workload payload bytes transmitted on this hop; defaults to zero.
    #[serde(default, skip_serializing_if = "link_zero")]
    pub payload_bytes: u64,
    /// Shared wire capacity in bytes per second; omitted means unlimited transmission.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub bandwidth_bytes_per_sec: Option<u64>,
    /// Additional one-way regional propagation latency, at most one day.
    #[serde(default, skip_serializing_if = "link_zero")]
    pub cross_region_ms: u64,
    /// Source node on this workload path.
    pub from: String,
    /// Next node on this workload path.
    pub to: String,
    /// One-way model latency in milliseconds, at most one day.
    pub latency_ms: u64,
}

fn link_zero(value: &u64) -> bool {
    *value == 0
}

impl LinkDelay {
    /// Serialization time, rounded up to the engine's whole-millisecond resolution.
    pub fn transmission_ms(&self) -> u64 {
        self.bandwidth_bytes_per_sec.map_or(0, |bandwidth| {
            ((u128::from(self.payload_bytes) * 1000).div_ceil(u128::from(bandwidth.max(1)))) as u64
        })
    }
}

/// How participating writes affect a logical content cache.
#[derive(
    Debug, Clone, Copy, Default, PartialEq, Eq, Serialize, Deserialize, schemars::JsonSchema,
)]
#[serde(rename_all = "snake_case")]
pub enum CacheWritePolicy {
    /// Remove the key before forwarding; successful writes do not populate it.
    #[default]
    Invalidate,
    /// Invalidate before forwarding, then populate only after successful downstream completion.
    WriteThrough,
    /// Populate at cache acceptance, then run the origin write independently of producer acceptance.
    WriteBack,
}
impl CacheWritePolicy {
    fn is_invalidate(&self) -> bool {
        *self == Self::Invalidate
    }
}

/// Declared cache policy: assumed hit probability or bounded logical read-through contents.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, schemars::JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct CacheRule {
    /// Participating-write policy; write-through and write-back require content mode.
    #[serde(default, skip_serializing_if = "CacheWritePolicy::is_invalidate")]
    pub write_policy: CacheWritePolicy,
    /// Optional initially empty read-through LRU contents; zero assumed hit probability is required.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub capacity_entries: Option<u32>,
    /// Optional fixed lifetime from each successful fill, in milliseconds; hits do not extend it.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub ttl_ms: Option<u64>,
    /// Optional wired hit return to the final response component.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub hit_return_to: Option<String>,
    /// CDN or application cache on the workload path before its destination.
    pub node_id: String,
    /// Assumed hit probability in permille; must be zero when capacity_entries enables contents.
    pub hit_permille: u16,
}

/// A half-open traffic interval with an explicit offered rate.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, schemars::JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct TrafficWindow {
    /// First arrival time in the window, inclusive.
    pub start_ms: u64,
    /// End of the override, exclusive; must lie within the workload duration.
    pub end_ms: u64,
    /// Milliseconds between arrivals in this window; zero makes the window quiet, sending nothing.
    pub arrival_interval_ms: u64,
}

impl Workload {
    /// Partition the generation window into steady and overridden intervals.
    /// Each segment starts its own deterministic arrival clock at its inclusive boundary; a quiet
    /// window (interval zero) is left out, so it sends nothing at all.
    pub fn traffic_segments(&self) -> Vec<(u64, u64, u64)> {
        let mut segments = Vec::new();
        let mut cursor = 0;
        for window in &self.traffic_windows {
            if window.start_ms > cursor {
                segments.push((cursor, window.start_ms, self.arrival_interval_ms));
            }
            if window.arrival_interval_ms > 0 {
                segments.push((window.start_ms, window.end_ms, window.arrival_interval_ms));
            }
            cursor = window.end_ms;
        }
        if cursor < self.duration_ms {
            segments.push((cursor, self.duration_ms, self.arrival_interval_ms));
        }
        segments
    }

    /// Construction count used by the scheduler guard, before requests are allocated.
    pub fn scheduled_arrivals(&self) -> u64 {
        self.traffic_segments()
            .iter()
            .fold(0_u64, |sum, &(start, end, interval)| {
                sum.saturating_add(end.saturating_sub(start).div_ceil(interval.max(1)))
            })
    }
}

/// Why a graph could not be mapped, or the run inputs could not be accepted.
///
/// Each variant is a distinct typed refusal. None of them is ever reported as a successful run.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum ModelError {
    /// The authoritative validator rejected the document.
    ValidatorRejected {
        /// One entry per failure: the stable code and the document path.
        errors: Vec<(String, String)>,
    },
    /// The document declares no nodes.
    NoNodes,
    /// In-degree zero derived no ingress and the run named none.
    NoIngress,
    /// An explicitly named ingress does not name a node.
    UnknownIngress {
        /// The identifier that did not resolve.
        id: String,
    },
    /// A non-`external` ingress has no outgoing route.
    IngressWithoutRoute {
        /// Offending ingress identifier.
        id: String,
    },
    /// The document has more nodes than [`MAX_STATIONS`].
    TooManyStations,
    /// A station has more distinct successors than [`MAX_ROUTES_PER_STATION`].
    TooManyRoutes {
        /// Offending station identifier.
        id: String,
    },
    /// An edge names a node that is not in the document.
    UnresolvableRoute {
        /// Edge identifier.
        edge: String,
        /// The endpoint that did not resolve.
        endpoint: String,
    },
    /// A node declares zero servers, which can never serve a request.
    ZeroServers {
        /// Offending station identifier.
        id: String,
    },
    /// A node declares more servers than the engine will size its state from.
    TooManyServers {
        /// Offending station identifier.
        id: String,
        /// Declared server count.
        servers: u32,
    },
    /// More explicit ingress nodes were named than [`MAX_INGRESS`] allows.
    TooMuchIngress,
    /// A run input is outside its declared bound.
    RunInputOutOfBounds {
        /// Offending input, named as it appears in the request.
        field: &'static str,
        /// What is wrong with it.
        reason: &'static str,
    },
    /// The model derived from the run's workloads failed its audit.
    WorkloadRefused {
        /// What the audit found.
        reason: String,
    },
}

impl std::fmt::Display for ModelError {
    fn fmt(&self, formatter: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        match self {
            Self::ValidatorRejected { errors } => {
                write!(
                    formatter,
                    "graph rejected by the validator: {} error(s)",
                    errors.len()
                )
            }
            Self::NoNodes => formatter.write_str("graph declares no nodes"),
            Self::NoIngress => {
                formatter.write_str("no node has in-degree zero and the run names no ingress")
            }
            Self::UnknownIngress { id } => write!(formatter, "ingress `{id}` is not a node"),
            Self::IngressWithoutRoute { id } => {
                write!(
                    formatter,
                    "ingress `{id}` has no outgoing route and cannot complete a request"
                )
            }
            Self::TooManyStations => write!(formatter, "graph exceeds the station bound"),
            Self::TooManyRoutes { id } => {
                write!(formatter, "station `{id}` exceeds the route bound")
            }
            Self::UnresolvableRoute { edge, endpoint } => {
                write!(
                    formatter,
                    "edge `{edge}` endpoint `{endpoint}` is not a node"
                )
            }
            Self::ZeroServers { id } => write!(formatter, "station `{id}` declares zero servers"),
            Self::TooManyServers { id, servers } => write!(
                formatter,
                "station `{id}` declares {servers} servers, more than the engine will size its state from"
            ),
            Self::TooMuchIngress => formatter.write_str("too many explicit ingress nodes"),
            Self::RunInputOutOfBounds { field, reason } => {
                write!(formatter, "run input `{field}` {reason}")
            }
            Self::WorkloadRefused { reason } => {
                write!(formatter, "run input `workloads`: {reason}")
            }
        }
    }
}

impl std::error::Error for ModelError {}

/// How the model treats one node kind.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, schemars::JsonSchema)]
#[serde(rename_all = "snake_case")]
pub enum StationRole {
    /// Queues and serves: the ordinary case.
    Queueing,
    /// `external`: demand source outside the boundary, pass-through, no queueing, no service time.
    PassThrough,
}

/// One station: one graph node as the engine models it.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, schemars::JsonSchema)]
pub struct Station {
    /// Node identifier.
    pub id: String,
    /// Node kind, as its stable wire name.
    pub kind: &'static str,
    /// Queueing or pass-through.
    pub role: StationRole,
    /// Parallel servers. Always one for a pass-through station.
    pub servers: u32,
    /// Service time in whole milliseconds. Always zero for a pass-through station.
    pub service_ms: u64,
    /// `timeout_ms` of the last request edge out of this station; the run executes each [`Route`]'s own.
    pub timeout_ms: Option<u32>,
    /// `retries` of the last request edge out of this station; the run executes each [`Route`]'s own.
    pub retries: Option<u16>,
    /// `backoff_ms` of the last request edge out of this station; the run executes each [`Route`]'s own.
    pub backoff_ms: Option<u32>,
    /// Distinct successor station indices, in station order.
    pub successors: Vec<usize>,
    /// Number of edge pairs collapsed into this station's routes.
    pub deduplicated_edges: usize,
}

impl Station {
    /// Reports whether requests pass straight through without queueing.
    pub fn is_pass_through(&self) -> bool {
        self.role == StationRole::PassThrough
    }

    /// Number of distinct routes out of this station.
    pub fn route_count(&self) -> usize {
        self.successors.len()
    }
}

/// One route out of a station, with the edge that declared it.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, schemars::JsonSchema)]
pub struct Route {
    /// Source station index.
    pub from: usize,
    /// Target station index.
    pub to: usize,
    /// Edge identifier that declared the route.
    pub edge_id: String,
    /// Relationship as its stable wire name.
    pub relationship: &'static str,
    /// How long the caller waits for a call over this route before giving up.
    pub timeout_ms: Option<u32>,
    /// Re-sends after a timeout; ignored without `timeout_ms`.
    pub retries: Option<u16>,
    /// Wait before each re-send after a timeout.
    pub backoff_ms: Option<u32>,
}

/// The derived model: stations, servers, service times, routes and ingress.
///
/// The structure of this value is published in the response beside the metrics, so a caller can see
/// exactly what was simulated.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, schemars::JsonSchema)]
pub struct Network {
    /// Graph identifier, echoed for provenance.
    pub graph_id: String,
    /// Graph revision, echoed for provenance.
    pub revision: String,
    /// Contract version of the document that produced the model.
    pub contract_version: String,
    /// Model version that will execute it.
    pub model_version: &'static str,
    /// Stations in station order.
    pub stations: Vec<Station>,
    /// Routes in `(from, to)` order.
    pub routes: Vec<Route>,
    /// Ingress station indices, in station order.
    pub ingress: Vec<usize>,
    /// Run inputs the model was derived from.
    pub run: RunInputs,
    /// Number of edge pairs collapsed by deduplication.
    pub deduplicated_edges: usize,
    /// Station pairs the document declares a `reads_from` wire for, kept because deduplication keeps only
    /// the first of two wires between one pair.
    #[serde(skip)]
    #[schemars(skip)]
    pub(crate) read_wires: BTreeSet<(usize, usize)>,
    /// Whether an unbounded queue was declared rather than a bounded one.
    pub queue_unbounded: bool,
    /// Whether ingress was derived from in-degree zero rather than named.
    pub ingress_derived: bool,
    /// Every assumption the mapping makes, stated for the caller.
    pub assumptions: Vec<String>,
}

impl Network {
    /// Station index for a node identifier.
    pub fn index_of(&self, id: &str) -> Option<usize> {
        self.stations.iter().position(|station| station.id == id)
    }

    /// Number of arrivals this model schedules for the declared window.
    ///
    /// Every ingress node has its own stream, so the total is
    /// `ingress * ceil(duration / interval)`, matching the single-station arrival rule.
    pub fn scheduled_arrivals(&self) -> u64 {
        if !self.run.workloads.is_empty() {
            return self.run.workloads.iter().fold(0_u64, |sum, workload| {
                sum.saturating_add(workload.scheduled_arrivals())
            });
        }
        let per_ingress = self.run.duration_ms.div_ceil(self.run.arrival_interval_ms);
        (self.ingress.len() as u64).saturating_mul(per_ingress)
    }

    /// Reports whether every route endpoint exists and every ingress has a route or is a source.
    ///
    /// This is a structural audit of a model already built by [`from_graph`]; it exists so a test can
    /// assert the mapping's invariants directly instead of inferring them from a run.
    pub fn audited(&self) -> Result<(), String> {
        let mut names = BTreeSet::new();
        let mut wire_specs = BTreeMap::new();
        let mut circuit_specs = BTreeMap::new();
        if self.run.workloads.len() > MAX_INGRESS {
            return Err("too many workloads".into());
        }
        let mut replicas = BTreeMap::new();
        let mut primaries = BTreeSet::new();
        for workload in &self.run.workloads {
            if workload.replication.len() > 32 {
                return Err("too many replication rules".into());
            }
            if workload.backpressure.len() > MAX_WORKLOAD_RULES
                || workload.synchronous_callers.len() > MAX_WORKLOAD_RULES
                || workload.link_delays.len() > MAX_WORKLOAD_RULES
                || workload.cache_rules.len() > MAX_WORKLOAD_RULES
            {
                return Err(
                    "too many backpressure, synchronous-caller, link-delay or cache rules".into(),
                );
            }
            for rule in &workload.replication {
                let primary = self
                    .index_of(&rule.primary)
                    .ok_or("unknown replication primary")?;
                let replica = self
                    .index_of(&rule.replica)
                    .ok_or("unknown replication replica")?;
                if primary == replica
                    || rule.lag_ms > 86_400_000
                    || self.stations[primary].kind != "database"
                    || self.stations[replica].kind != "database"
                    || !self.routes.iter().any(|route| {
                        route.from == primary
                            && route.to == replica
                            && route.relationship == "replicates_to"
                    })
                {
                    return Err(
                        "replication requires a replicates_to wire between two databases and lag within one day".into(),
                    );
                }
                if let Some(previous) = replicas.insert(replica, (primary, rule.lag_ms))
                    && previous != (primary, rule.lag_ms)
                {
                    return Err("replica rules must agree across workloads".into());
                }
                primaries.insert(primary);
            }
        }
        if replicas.keys().any(|replica| primaries.contains(replica)) {
            return Err("replication chains are not modelled".into());
        }
        let read_group = |station: usize| {
            replicas
                .get(&station)
                .map(|(primary, _)| *primary)
                .or_else(|| primaries.contains(&station).then_some(station))
        };
        for workload in &self.run.workloads {
            let timed = workload.permitted_hops().iter().any(|(from, to)| {
                let (Some(from), Some(to)) = (self.index_of(from), self.index_of(to)) else {
                    return false;
                };
                self.routes.iter().any(|route| {
                    route.from == from
                        && route.to == to
                        && route.timeout_ms.is_some()
                        && !matches!(route.relationship, "replicates_to" | "shards_to")
                })
            });
            if timed
                && (workload.async_handoff.is_some()
                    || workload.consumer_ack_delay_ms.is_some()
                    || workload.consumer_ack_timeout_ms.is_some()
                    || workload.consumer_visibility_ms.is_some()
                    || workload.consumer_redelivery.is_some()
                    || !workload.broker_restarts.is_empty()
                    || workload.physical_read_quorum.is_some()
                    || workload.write_ack_copies.is_some()
                    || workload.read_quorum_copies.is_some()
                    || !workload.backpressure.is_empty()
                    || workload
                        .cache_rules
                        .iter()
                        .any(|rule| rule.write_policy == CacheWritePolicy::WriteBack))
            {
                return Err(format!(
                    "workload {} crosses an edge with timeout_ms; edge timeouts and async handoff, consumer acknowledgement, broker restarts, physical read quorum, write or read copy barriers, admission backpressure and write-back caches cannot be combined yet",
                    workload.id
                ));
            }
            if let Some(policy) = &workload.physical_read_quorum {
                if workload.operation != RequestOperation::Read
                    || workload.read_quorum_copies.is_some()
                    || workload.read_consistency != ReadConsistency::Eventual
                    || workload.async_handoff.is_some()
                    || workload.retry.is_some()
                    || !workload.failover.is_empty()
                    || !workload.circuit_breakers.is_empty()
                    || !workload.backpressure.is_empty()
                    || workload.path.len() < 2
                    || policy.targets.is_empty()
                    || policy.targets.len() > 8
                    || policy.required_replies == 0
                    || policy.required_replies as usize > policy.targets.len()
                    || policy.response_payload_bytes > 1_073_741_824
                {
                    return Err("physical read quorum requires a read-only final database group, 1..8 distinct targets and a valid reply threshold; logical barriers, async handoff, retries, failover, circuits and admission backpressure cannot be combined yet".into());
                }
                let caller = self
                    .index_of(&workload.path[workload.path.len() - 2])
                    .ok_or("unknown query caller")?;
                let final_node = self
                    .index_of(workload.path.last().unwrap())
                    .ok_or("unknown query target")?;
                let primary = read_group(final_node).unwrap_or(final_node);
                if !matches!(self.stations[caller].kind, "service" | "worker")
                    || workload
                        .path
                        .iter()
                        .filter(|node| **node == self.stations[caller].id)
                        .count()
                        != 1
                    || !policy.targets.contains(workload.path.last().unwrap())
                {
                    return Err("physical read quorum needs one service/worker caller directly before its final target".into());
                }
                let mut unique = BTreeSet::new();
                for target in &policy.targets {
                    let station = self
                        .index_of(target)
                        .ok_or("unknown physical query target")?;
                    if !unique.insert(target)
                        || self.stations[station].kind != "database"
                        || read_group(station).unwrap_or(station) != primary
                        || !self.read_wires.contains(&(caller, station))
                    {
                        return Err("physical query targets must be distinct copies of one group with actual caller reads_from wires".into());
                    }
                }
            }
            if workload.read_quorum_copies.is_some()
                || workload.read_consistency != ReadConsistency::Eventual
            {
                for rule in &workload.failover {
                    if let Some(group) = self.index_of(&rule.primary).and_then(&read_group)
                        && self.index_of(&rule.backup).and_then(&read_group) != Some(group)
                    {
                        return Err("guarded read failover must stay within the same declared primary-plus-replica group".into());
                    }
                }
            }
            if workload.consumer_visibility_ms.is_some_and(|lease| {
                lease == 0
                    || lease > 86400000
                    || workload.consumer_ack_delay_ms.is_none()
                    || workload.consumer_redelivery.is_none()
                    || workload.consumer_ack_timeout_ms.is_some()
            }) {
                return Err("consumer visibility requires 1..86400000 ms, logical acknowledgements and bounded redelivery, without a post-processing ACK timeout".into());
            }
            if let Some(policy) = &workload.consumer_redelivery
                && ((workload.consumer_ack_timeout_ms.is_none()
                    && workload.consumer_visibility_ms.is_none())
                    || policy.max_redeliveries == 0
                    || policy.max_redeliveries > 8
                    || policy.backoff_ms == 0
                    || policy.backoff_ms > 86_400_000)
            {
                return Err("consumer redelivery requires an acknowledgement timeout or visibility lease, one to eight additional attempts, and positive backoff no greater than one day".into());
            }
            if let Some(timeout) = workload.consumer_ack_timeout_ms
                && (timeout == 0
                    || timeout > 86_400_000
                    || workload.consumer_ack_delay_ms.is_none())
            {
                return Err("consumer acknowledgement timeout requires an acknowledgement policy and a positive budget no greater than one day".into());
            }
            if let Some(delay) = workload.consumer_ack_delay_ms
                && (delay > 86_400_000
                    || workload.path.len() < 2
                    || workload.async_handoff.as_ref()
                        != workload.path.get(workload.path.len() - 2)
                    || workload
                        .path
                        .last()
                        .and_then(|id| self.index_of(id))
                        .is_none_or(|station| self.stations[station].kind != "worker"))
            {
                return Err("consumer acknowledgement requires an async queue immediately before a final worker and a delay no greater than one day".into());
            }
            let mut unique_backpressure = std::collections::BTreeSet::new();
            for target in &workload.backpressure {
                let position = workload.path.iter().position(|node| node == target);
                if !unique_backpressure.insert(target)
                    || position.is_none_or(|position| {
                        position == 0
                            || workload.path.iter().filter(|node| *node == target).count() != 1
                            || !self
                                .index_of(&workload.path[position - 1])
                                .is_some_and(|station| {
                                    matches!(self.stations[station].kind, "service" | "worker")
                                })
                    })
                {
                    return Err("backpressure targets must be unique path visits directly after a service or worker".into());
                }
            }
            if let Some(queue) = &workload.async_handoff
                && (workload.path.iter().filter(|node| *node == queue).count() != 1
                    || !workload.path.iter().enumerate().any(|(position, node)| {
                        node == queue
                            && position + 1 < workload.path.len()
                            && (position > 0
                                || workload.operation == RequestOperation::Write
                                    && workload.cache_rules.iter().any(|rule| {
                                        &rule.node_id == queue
                                            && rule.write_policy == CacheWritePolicy::WriteBack
                                    }))
                    })
                    || self.index_of(queue).is_none_or(|station| {
                        self.stations[station].kind != "queue"
                            && !(workload.operation == RequestOperation::Write
                                && workload.cache_rules.iter().any(|rule| {
                                    &rule.node_id == queue
                                        && rule.write_policy == CacheWritePolicy::WriteBack
                                }))
                    }))
            {
                return Err("async handoff must name one nonterminal queue after the producer or declared write-back cache on the wired workload path".into());
            }
            if let Some(required) = workload.write_ack_copies {
                let targets: Vec<_> = workload
                    .path
                    .iter()
                    .filter_map(|id| self.index_of(id))
                    .filter(|station| primaries.contains(station))
                    .collect();
                if workload.operation != RequestOperation::Write
                    || targets.len() != 1
                    || required == 0
                    || required as usize
                        > 1 + replicas
                            .values()
                            .filter(|(primary, _)| *primary == targets[0])
                            .count()
                {
                    return Err("write acknowledgement requires a write visiting one declared primary and a copy count within its primary-plus-replica group".into());
                }
            }
            if let Some(required) = workload.read_quorum_copies {
                let groups: Vec<_> = workload
                    .path
                    .iter()
                    .chain(workload.failover.iter().map(|rule| &rule.backup))
                    .filter_map(|id| self.index_of(id))
                    .filter_map(&read_group)
                    .collect();
                if workload.operation != RequestOperation::Read
                    || groups.is_empty()
                    || required == 0
                    || groups.iter().any(|primary| {
                        required as usize
                            > 1 + replicas
                                .values()
                                .filter(|(owner, _)| owner == primary)
                                .count()
                    })
                {
                    return Err("read quorum requires a read visiting a declared replication group and a copy count within every visited primary-plus-replica group".into());
                }
            }
            if workload.read_consistency != ReadConsistency::Eventual
                && (workload.operation != RequestOperation::Read
                    || !workload
                        .path
                        .iter()
                        .chain(workload.failover.iter().map(|rule| &rule.backup))
                        .any(|id| self.index_of(id).and_then(&read_group).is_some()))
            {
                return Err(
                    "freshness barrier requires a read workload visiting a declared replication group".into(),
                );
            }
            if workload.operation == RequestOperation::Write
                && workload
                    .path
                    .iter()
                    .chain(workload.failover.iter().map(|rule| &rule.backup))
                    .any(|id| {
                        self.index_of(id)
                            .is_some_and(|index| replicas.contains_key(&index))
                    })
            {
                return Err("writes must target the primary, not a replica".into());
            }
        }
        for workload in &self.run.workloads {
            if workload.id.trim().is_empty()
                || workload.id.len() > 128
                || !names.insert(&workload.id)
                || workload.arrival_interval_ms == 0
                || workload.duration_ms == 0
                || workload.duration_ms > self.run.duration_ms
                || workload.path.len() < 2
                || workload.path.len() > self.run.max_hops as usize
            {
                return Err("invalid workload name, timing or path length".into());
            }
            if workload.sharded
                && !workload
                    .path
                    .iter()
                    .chain(workload.failover.iter().map(|rule| &rule.backup))
                    .any(|id| {
                        self.index_of(id)
                            .is_some_and(|index| self.stations[index].kind == "database")
                    })
            {
                return Err("shard study requires a database on the workload path".into());
            }
            let mut callers = std::collections::BTreeSet::new();
            for caller in &workload.synchronous_callers {
                if !callers.insert(caller)
                    || !(workload.path.iter().filter(|id| *id == caller).count() == 1
                        || (workload.path.first() == Some(caller)
                            && workload.path.last() == Some(caller)
                            && workload.path.iter().filter(|id| *id == caller).count() == 2))
                    || !workload
                        .path
                        .iter()
                        .take(workload.path.len().saturating_sub(1))
                        .any(|id| id == caller)
                    || !self.index_of(caller).is_some_and(|index| {
                        matches!(self.stations[index].kind, "service" | "worker")
                    })
                {
                    return Err("synchronous callers must be distinct nonterminal service or worker stages on the workload path".into());
                }
            }
            if workload
                .partition_key_space
                .is_some_and(|size| size == 0 || size > 1_000_000)
                || (workload.partition_key_space.is_some() && workload.partition_key.is_some())
            {
                return Err(
                    "key space must be between 1 and 1000000 and cannot accompany a fixed key"
                        .into(),
                );
            }
            if workload
                .partition_hot_key_permille
                .is_some_and(|share| share > 1000)
                || (workload.partition_hot_key_permille.is_some()
                    && workload.partition_key_space.is_none_or(|size| size < 2))
            {
                return Err(
                    "hot-key share must be 0..1000 permille with a key space of at least 2".into(),
                );
            }
            let keyed_storage = workload
                .path
                .iter()
                .chain(workload.failover.iter().map(|rule| &rule.backup))
                .any(|id| {
                    self.index_of(id)
                        .is_some_and(|index| self.stations[index].kind == "database")
                })
                || workload.cache_rules.iter().any(|rule| {
                    rule.capacity_entries.is_some() && workload.path.contains(&rule.node_id)
                });
            if workload.partition_key_space.is_some() && !keyed_storage {
                return Err(
                    "key space requires a database or content cache on the workload path".into(),
                );
            }
            if let Some(key) = &workload.partition_key
                && (key.is_empty() || key.len() > 128 || !keyed_storage)
            {
                return Err("partition key requires 1 to 128 bytes and a database or content cache on the workload path".into());
            }
            if workload.retry.as_ref().is_some_and(|retry| {
                workload.operation != RequestOperation::Read
                    || retry.max_retries == 0
                    || retry.max_retries > 8
                    || retry.backoff_ms == 0
                    || retry.backoff_ms > 86_400_000
            }) {
                return Err("retry requires a read workload, 1 to 8 retries, and backoff between 1 and 86400000 ms".into());
            }
            if workload
                .deadline_ms
                .is_some_and(|value| value == 0 || value > 86_400_000)
            {
                return Err("deadline must be between 1 and 86400000 ms".into());
            }
            if workload
                .queue_timeout_ms
                .is_some_and(|timeout| timeout == 0 || timeout > 86_400_000)
            {
                return Err("queue timeout must be between 1 and 86400000 ms".into());
            }
            if workload.failover.len() > 32 {
                return Err("too many failover rules".into());
            }
            let mut failover_nodes = BTreeSet::new();
            for rule in &workload.failover {
                let position = workload
                    .path
                    .iter()
                    .position(|id| id == &rule.primary)
                    .ok_or("failover primary is outside the path")?;
                let primary = self
                    .index_of(&rule.primary)
                    .ok_or("unknown failover primary")?;
                let backup = self
                    .index_of(&rule.backup)
                    .ok_or("unknown failover backup")?;
                if workload.operation == RequestOperation::Write
                    && self.stations[primary].kind == "database"
                {
                    return Err("database failover is read-only; promotion and write ownership are not modelled".into());
                }
                if position == 0
                    || workload
                        .path
                        .iter()
                        .filter(|id| *id == &rule.primary)
                        .count()
                        != 1
                    || workload.path.contains(&rule.backup)
                    || !failover_nodes.insert(&rule.primary)
                    || self.stations[primary].kind != self.stations[backup].kind
                    || !matches!(
                        self.stations[primary].kind,
                        "service" | "worker" | "database"
                    )
                {
                    return Err("failover requires a unique service, worker or database dependency and a same-kind backup outside the path".into());
                }
                let caller = self
                    .index_of(&workload.path[position - 1])
                    .ok_or("unknown failover caller")?;
                if !self.stations[caller].successors.contains(&backup)
                    || workload.path.get(position + 1).is_some_and(|id| {
                        !self.stations[backup]
                            .successors
                            .contains(&self.index_of(id).unwrap_or(usize::MAX))
                    })
                {
                    return Err("failover backup needs real caller and continuation wires".into());
                }
            }
            if workload.circuit_breakers.len() > 32 {
                return Err("too many circuit breaker rules".into());
            }
            let mut guarded = BTreeSet::new();
            for rule in &workload.circuit_breakers {
                if !guarded.insert(&rule.node_id)
                    || !(workload.path.iter().skip(1).any(|id| id == &rule.node_id)
                        || workload
                            .failover
                            .iter()
                            .any(|item| item.backup == rule.node_id))
                    || rule.failure_threshold == 0
                    || rule.failure_threshold > 1000
                    || rule.cooldown_ms == 0
                    || rule.cooldown_ms > 86_400_000
                {
                    return Err("circuit requires a dependency, threshold 1 to 1000 and cooldown 1 to 86400000 ms".into());
                }
                for (from, to) in workload
                    .permitted_hops()
                    .iter()
                    .filter(|(_, to)| to == &rule.node_id)
                {
                    let source = self.index_of(from).ok_or("unknown circuit caller")?;
                    let target = self.index_of(to).ok_or("unknown circuit target")?;
                    if self.stations[target].is_pass_through() {
                        return Err("circuit dependency must perform service rather than pass traffic through".into());
                    }
                    if !self.stations[source].successors.contains(&target) {
                        continue;
                    }
                    if let Some(previous) = circuit_specs
                        .insert((source, target), (rule.failure_threshold, rule.cooldown_ms))
                        && previous != (rule.failure_threshold, rule.cooldown_ms)
                    {
                        return Err(
                            "workloads sharing a circuit boundary must agree on its policy".into(),
                        );
                    }
                }
            }
            if workload.traffic_windows.len() > 32 {
                return Err("too many traffic windows".into());
            }
            let mut previous_end = 0;
            for window in &workload.traffic_windows {
                if window.start_ms < previous_end
                    || window.end_ms <= window.start_ms
                    || window.end_ms > workload.duration_ms
                {
                    return Err("traffic windows must be ordered, non-overlapping and inside the workload duration".into());
                }
                previous_end = window.end_ms;
            }
            if workload.outages.len() > 32 {
                return Err("too many dependency outages".into());
            }
            for outage in &workload.outages {
                if !(workload.path.contains(&outage.node_id)
                    || workload.replication.iter().any(|rule| {
                        rule.primary == outage.node_id || rule.replica == outage.node_id
                    })
                    || workload
                        .failover
                        .iter()
                        .any(|rule| rule.backup == outage.node_id))
                    || outage.end_ms <= outage.start_ms
                    || outage.end_ms > self.run.duration_ms
                {
                    return Err(
                        "dependency outage must name a path dependency or declared replica and lie within the run".into(),
                    );
                }
            }
            let mut links = BTreeSet::new();
            for link in &workload.link_delays {
                let physical = (
                    link.latency_ms,
                    link.cross_region_ms,
                    link.bandwidth_bytes_per_sec,
                );
                if let Some(previous) = wire_specs.insert((&link.from, &link.to), physical)
                    && previous != physical
                {
                    return Err(
                        "workloads on the same wire must agree on propagation and bandwidth".into(),
                    );
                }
                if link.bandwidth_bytes_per_sec == Some(0)
                    || link.payload_bytes > 1_073_741_824
                    || link.cross_region_ms > 86_400_000
                    || link.transmission_ms() > 86_400_000
                {
                    return Err("invalid link payload, bandwidth or regional delay".into());
                }
                if link.latency_ms > 86_400_000
                    || !links.insert((&link.from, &link.to))
                    || !workload
                        .permitted_hops()
                        .iter()
                        .any(|(from, to)| from == &link.from && to == &link.to)
                    || !self
                        .index_of(&link.from)
                        .zip(self.index_of(&link.to))
                        .is_some_and(|(from, to)| self.stations[from].successors.contains(&to))
                {
                    return Err(
                        "link delay must name a unique existing workload hop and be within one day"
                            .into(),
                    );
                }
            }
            let mut caches = BTreeSet::new();
            for rule in &workload.cache_rules {
                let position = workload
                    .path
                    .iter()
                    .position(|id| id == &rule.node_id)
                    .ok_or("cache lookup is outside the workload path")?;
                let station = self.index_of(&rule.node_id).ok_or("unknown cache node")?;
                if rule.write_policy == CacheWritePolicy::WriteBack
                    && (rule.capacity_entries.is_none()
                        || (workload.operation == RequestOperation::Write
                            && workload.async_handoff.as_ref() != Some(&rule.node_id)))
                {
                    return Err("write-back requires content mode and explicit cache producer acceptance for writes".into());
                }
                if rule.write_policy == CacheWritePolicy::WriteThrough
                    && rule.capacity_entries.is_none()
                {
                    return Err("write-through requires content-cache mode".into());
                }
                if rule.ttl_ms.is_some_and(|ttl| {
                    ttl == 0 || ttl > 86400000 || rule.capacity_entries.is_none()
                }) {
                    return Err(
                        "cache TTL requires content mode and 1..86400000 milliseconds".into(),
                    );
                }
                if rule.capacity_entries.is_some_and(|capacity| {
                    capacity == 0 || capacity > 10000 || rule.hit_permille != 0
                }) {
                    return Err("content cache capacity must be 1..10000 entries with zero assumed hit probability".into());
                }
                if rule.hit_permille > 1000
                    || workload.path.last() == Some(&rule.node_id)
                    || !caches.insert(&rule.node_id)
                    || !matches!(self.stations[station].kind, "cdn" | "cache")
                    || position + 1 >= workload.path.len()
                {
                    return Err("cache rule requires a cache with a wired origin and a probability from 0 to 1000".into());
                }
                if let Some(target) = &rule.hit_return_to {
                    let destination = self.index_of(target).ok_or("unknown cache return node")?;
                    if workload.path.last() != Some(target)
                        || target == &rule.node_id
                        || !self.stations[station].successors.contains(&destination)
                    {
                        return Err(
                            "cache hit return must be wired to the final response component".into(),
                        );
                    }
                }
            }
            for pair in workload.path.windows(2) {
                let from = self.index_of(&pair[0]).ok_or("unknown workload node")?;
                let to = self.index_of(&pair[1]).ok_or("unknown workload node")?;
                if !self.stations[from].successors.contains(&to) {
                    return Err("workload path has an unwired hop".into());
                }
            }
        }
        let mut restart_windows = BTreeMap::<String, BTreeSet<(u64, u64, bool)>>::new();
        for workload in &self.run.workloads {
            if workload.broker_restarts.len() > 32 {
                return Err("at most 32 broker restarts may be declared per workload".into());
            }
            for restart in &workload.broker_restarts {
                if !workload.path.contains(&restart.node_id)
                    || self
                        .index_of(&restart.node_id)
                        .is_none_or(|station| self.stations[station].kind != "queue")
                    || restart.start_ms >= restart.end_ms
                    || restart.end_ms > self.run.duration_ms
                {
                    return Err("broker restart requires a queue on the workload path and a positive window within the run".into());
                }
                restart_windows
                    .entry(restart.node_id.clone())
                    .or_default()
                    .insert((restart.start_ms, restart.end_ms, restart.durable));
            }
        }
        for windows in restart_windows.values() {
            let mut end = 0;
            for &(start, next, _) in windows {
                if start < end {
                    return Err("broker restart windows must not overlap".into());
                }
                end = next;
            }
        }
        let mut cache_owners = BTreeMap::new();
        for workload in &self.run.workloads {
            for rule in &workload.cache_rules {
                let position = workload
                    .path
                    .iter()
                    .position(|id| id == &rule.node_id)
                    .unwrap();
                let owner = (
                    rule.capacity_entries,
                    rule.ttl_ms,
                    rule.write_policy,
                    workload.path[position + 1].clone(),
                );
                if let Some(previous) = cache_owners.insert(rule.node_id.clone(), owner.clone())
                    && (owner.0.is_some() || previous.0.is_some())
                    && previous != owner
                {
                    return Err(
                        "shared content-cache rules must agree on capacity, TTL, write policy and wired origin"
                            .into(),
                    );
                }
            }
        }
        for (index, station) in self.stations.iter().enumerate() {
            for successor in &station.successors {
                if *successor >= self.stations.len() {
                    return Err(format!("station {index} routes outside the station list"));
                }
            }
            if station.role == StationRole::PassThrough
                && (station.servers != 1 || station.service_ms != 0)
            {
                return Err(format!(
                    "pass-through station `{}` has capacity",
                    station.id
                ));
            }
        }
        for route in &self.routes {
            if route.from >= self.stations.len() || route.to >= self.stations.len() {
                return Err(format!(
                    "route `{}` is outside the station list",
                    route.edge_id
                ));
            }
        }
        if self.ingress.is_empty() {
            return Err("model has no ingress".to_owned());
        }
        for ingress in &self.ingress {
            let station = self
                .stations
                .get(*ingress)
                .ok_or_else(|| format!("ingress station {ingress} does not exist"))?;
            if !station.is_pass_through() && station.successors.is_empty() {
                return Err(format!("ingress `{}` has no route", station.id));
            }
        }
        Ok(())
    }
}

/// Server count the document declares for a node.
///
/// `replicas` for a `service`, `concurrency` for a `worker`, one otherwise. An `external` node is
/// pass-through and reports one server; the engine never queues at it.
fn servers_for(node: &azmuth_hld_domain::Node) -> u32 {
    match node.kind {
        NodeKind::Service => node.configuration.replicas.unwrap_or(1),
        NodeKind::Worker => node.configuration.concurrency.unwrap_or(1),
        _ => 1,
    }
}

/// Service time a run declares for a node kind, falling back to the declared default.
fn service_ms_for(run: &RunInputs, kind: NodeKind) -> u64 {
    run.service_ms
        .iter()
        .find(|(declared, _)| *declared == kind)
        .map(|(_, millis)| *millis)
        .unwrap_or_else(|| {
            DEFAULT_SERVICE_MS
                .iter()
                .find(|(declared, _)| *declared == kind)
                .map(|(_, millis)| *millis)
                .unwrap_or(0)
        })
}

/// Validates run inputs against their declared bounds.
///
/// # Errors
///
/// Returns [`ModelError::RunInputOutOfBounds`] for the first input outside its bound, and
/// [`ModelError::TooMuchIngress`] when too many ingress nodes are named.
pub fn validate_run(run: &RunInputs) -> Result<(), ModelError> {
    if run.id.trim().is_empty() {
        return Err(ModelError::RunInputOutOfBounds {
            field: "id",
            reason: "must not be empty",
        });
    }
    if run.duration_ms == 0 {
        return Err(ModelError::RunInputOutOfBounds {
            field: "duration_ms",
            reason: "must be at least 1",
        });
    }
    if run.arrival_interval_ms == 0 {
        return Err(ModelError::RunInputOutOfBounds {
            field: "arrival_interval_ms",
            reason: "must be at least 1",
        });
    }
    if run.jitter_ms > MAX_JITTER_MS {
        return Err(ModelError::RunInputOutOfBounds {
            field: "jitter_ms",
            reason: "exceeds the supported jitter bound",
        });
    }
    if run.bucket_ms == 0 {
        return Err(ModelError::RunInputOutOfBounds {
            field: "bucket_ms",
            reason: "must be at least 1",
        });
    }
    if run.max_hops == 0 || run.max_hops > MAX_HOPS {
        return Err(ModelError::RunInputOutOfBounds {
            field: "max_hops",
            reason: "must be between 1 and 1024",
        });
    }
    if run.max_events == 0 || run.max_events > MAX_EVENTS {
        return Err(ModelError::RunInputOutOfBounds {
            field: "max_events",
            reason: "must be between 1 and 50000000",
        });
    }
    if run.max_sim_time_ms == 0 {
        return Err(ModelError::RunInputOutOfBounds {
            field: "max_sim_time_ms",
            reason: "must be at least 1",
        });
    }
    if run.max_trace_events == 0 {
        return Err(ModelError::RunInputOutOfBounds {
            field: "max_trace_events",
            reason: "must be at least 1",
        });
    }
    if run.queue_capacity == Some(0) {
        return Err(ModelError::RunInputOutOfBounds {
            field: "queue_capacity",
            reason: "must be at least 1 when set; omit it for an unbounded queue",
        });
    }
    for (position, (kind, millis)) in run.service_ms.iter().enumerate() {
        if run.service_ms[..position]
            .iter()
            .any(|(earlier, _)| earlier == kind)
        {
            return Err(ModelError::RunInputOutOfBounds {
                field: "service_ms",
                reason: "names a kind more than once",
            });
        }
        let longest = millis.saturating_add(run.jitter_ms);
        if longest > super::MAX_SERVICE_MS {
            return Err(ModelError::RunInputOutOfBounds {
                field: "service_ms",
                reason: "service_ms plus jitter_ms exceeds the supported service time",
            });
        }
    }
    if run.ingress.len() > MAX_INGRESS {
        return Err(ModelError::TooMuchIngress);
    }
    if let Some(tail) = run.slow_tail {
        if tail.permille == 0 || tail.permille > MAX_SLOW_TAIL_PERMILLE {
            return Err(ModelError::RunInputOutOfBounds {
                field: "slow_tail.permille",
                reason: "must be between 1 and 500",
            });
        }
        if tail.factor < 2 || tail.factor > MAX_SLOW_TAIL_FACTOR {
            return Err(ModelError::RunInputOutOfBounds {
                field: "slow_tail.factor",
                reason: "must be between 2 and 100",
            });
        }
    }
    if run.autoscaling.len() > MAX_STATIONS {
        return Err(ModelError::RunInputOutOfBounds {
            field: "autoscaling",
            reason: "names each component at most once",
        });
    }
    let mut scaled = BTreeSet::new();
    for policy in &run.autoscaling {
        if !scaled.insert(policy.node_id.as_str()) {
            return Err(ModelError::RunInputOutOfBounds {
                field: "autoscaling",
                reason: "names each component at most once",
            });
        }
        if policy.min_servers == 0
            || policy.min_servers > policy.max_servers
            || policy.max_servers > MAX_AUTOSCALE_SERVERS
        {
            return Err(ModelError::RunInputOutOfBounds {
                field: "autoscaling.servers",
                reason: "needs 1 <= min_servers <= max_servers <= 256",
            });
        }
        if !(100..=1000).contains(&policy.target_utilisation_permille) {
            return Err(ModelError::RunInputOutOfBounds {
                field: "autoscaling.target_utilisation_permille",
                reason: "must be between 100 and 1000",
            });
        }
        if policy.interval_ms == 0 || policy.warmup_ms > run.max_sim_time_ms {
            return Err(ModelError::RunInputOutOfBounds {
                field: "autoscaling.interval_ms",
                reason: "needs a positive interval and a warm-up within the time budget",
            });
        }
        if run.duration_ms.min(run.max_sim_time_ms) / policy.interval_ms > MAX_AUTOSCALE_CHECKS {
            return Err(ModelError::RunInputOutOfBounds {
                field: "autoscaling.interval_ms",
                reason: "checks at most 100000 times over the run; lengthen the interval",
            });
        }
    }
    Ok(())
}

/// Derives a queueing-network model from a System Graph and a set of run inputs.
///
/// # Errors
///
/// Returns a [`ModelError`] when the document fails authoritative validation, when it cannot be
/// mapped under ADR-0011's rules, or when a run input is outside its bound. A refused graph never
/// produces a model and is never partially run.
pub fn from_graph(graph: Graph, run: RunInputs) -> Result<Network, ModelError> {
    validate_run(&run)?;
    let validated =
        azmuth_hld_domain::validate(graph).map_err(|errors| ModelError::ValidatorRejected {
            errors: errors
                .iter()
                .map(|error| (format!("{:?}", error.code), error.path.clone()))
                .collect(),
        })?;
    let graph = validated.into_graph();
    for rule in run
        .workloads
        .iter()
        .flat_map(|workload| &workload.replication)
    {
        if !graph.edges.iter().any(|edge| {
            edge.source.as_str() == rule.primary
                && edge.target.as_str() == rule.replica
                && edge.relationship == azmuth_hld_domain::Relationship::ReplicatesTo
        }) {
            return Err(ModelError::RunInputOutOfBounds {
                field: "workloads.replication",
                reason: "must follow a declared replicates_to wire",
            });
        }
    }

    if graph.nodes.is_empty() {
        return Err(ModelError::NoNodes);
    }
    if graph.nodes.len() > MAX_STATIONS {
        return Err(ModelError::TooManyStations);
    }

    // Station order is node-identifier order, so a reordered document maps to the same model.
    let node_by_id: HashMap<&str, &Node> = graph
        .nodes
        .iter()
        .map(|node| (node.id.as_str(), node))
        .collect();
    let mut ids: Vec<&str> = graph.nodes.iter().map(|node| node.id.as_str()).collect();
    ids.sort_unstable();
    let index_of: BTreeMap<&str, usize> = ids
        .iter()
        .enumerate()
        .map(|(index, id)| (*id, index))
        .collect();

    let mut stations: Vec<Station> = Vec::with_capacity(graph.nodes.len());
    for id in &ids {
        let node = node_by_id
            .get(id)
            .copied()
            .ok_or_else(|| ModelError::UnresolvableRoute {
                edge: String::new(),
                endpoint: (*id).to_owned(),
            })?;
        let role = if node.kind == NodeKind::External {
            StationRole::PassThrough
        } else {
            StationRole::Queueing
        };
        let servers = if node.kind == NodeKind::Database
            && run.workloads.iter().any(|workload| workload.uses_shards())
        {
            u32::from(node.configuration.shards.unwrap_or(1))
        } else {
            servers_for(node)
        };
        if role == StationRole::Queueing && servers == 0 {
            return Err(ModelError::ZeroServers {
                id: (*id).to_owned(),
            });
        }
        // The engine sizes per-station server state from this value before any event runs, so the
        // bound is refused here rather than clamped later.
        if servers > super::MAX_SERVERS {
            return Err(ModelError::TooManyServers {
                id: (*id).to_owned(),
                servers,
            });
        }
        let service_ms = if role == StationRole::PassThrough {
            0
        } else {
            service_ms_for(&run, node.kind)
        };
        stations.push(Station {
            id: (*id).to_owned(),
            kind: node.kind.as_str(),
            role,
            servers,
            service_ms,
            timeout_ms: None,
            retries: None,
            backoff_ms: None,
            successors: Vec::new(),
            deduplicated_edges: 0,
        });
    }

    // Deduplicate each route class by ordered pair. The first edge declares the route and its
    // behavior is carried; later edges between the same pair are counted as duplicates.
    //
    // Derive traffic direction from relationship semantics; preserve document IDs.
    let mut routes: Vec<Route> = Vec::new();
    let mut seen_pairs = BTreeSet::new();
    let mut read_wires = BTreeSet::new();
    let mut duplicated = 0_usize;
    for edge in &graph.edges {
        let from =
            *index_of
                .get(edge.source.as_str())
                .ok_or_else(|| ModelError::UnresolvableRoute {
                    edge: edge.id.to_string(),
                    endpoint: edge.source.to_string(),
                })?;
        let to =
            *index_of
                .get(edge.target.as_str())
                .ok_or_else(|| ModelError::UnresolvableRoute {
                    edge: edge.id.to_string(),
                    endpoint: edge.target.to_string(),
                })?;
        let (from, to) = if reverses_request_flow(edge.relationship) {
            (to, from)
        } else {
            (from, to)
        };
        let request_route = is_request_relationship(edge.relationship);
        if edge.relationship == Relationship::ReadsFrom {
            read_wires.insert((from, to));
        }
        let pair = (
            stations[from].id.clone(),
            stations[to].id.clone(),
            request_route,
        );
        if !seen_pairs.insert(pair) {
            duplicated += 1;
            stations[from].deduplicated_edges += 1;
            continue;
        }
        if request_route {
            stations[from].successors.push(to);
            stations[from].timeout_ms = edge.behavior.timeout_ms;
            stations[from].retries = edge.behavior.retries;
            stations[from].backoff_ms = edge.behavior.backoff_ms;
        }
        routes.push(Route {
            from,
            to,
            edge_id: edge.id.to_string(),
            relationship: edge.relationship.as_str(),
            timeout_ms: edge.behavior.timeout_ms,
            retries: edge.behavior.retries,
            backoff_ms: edge.behavior.backoff_ms,
        });
    }

    for station in &mut stations {
        station.successors.sort_unstable();
        station.successors.dedup();
        if station.successors.len() > MAX_ROUTES_PER_STATION {
            return Err(ModelError::TooManyRoutes {
                id: station.id.clone(),
            });
        }
    }

    for station in &stations {
        if station.servers == 0 {
            return Err(ModelError::ZeroServers {
                id: station.id.clone(),
            });
        }
    }

    let ingress_derived = run.ingress.is_empty() && run.workloads.is_empty();
    let ingress: Vec<usize> = if ingress_derived {
        // Default ingress excludes nodes with incoming traffic or infrastructure wires. When every
        // node has an incoming edge that set is empty, and the run is refused rather than guessed at.
        let with_incoming: BTreeSet<usize> = routes.iter().map(|route| route.to).collect();
        let sources: Vec<usize> = (0..stations.len())
            .filter(|index| !with_incoming.contains(index))
            .collect();
        // A source with nowhere to send a request (a region, a network, a store that only observes)
        // is structure, not a caller. Traffic starts at the sources that can route it. When no
        // source can, the run is refused below rather than silently started somewhere else.
        let routable: Vec<usize> = sources
            .iter()
            .copied()
            .filter(|index| {
                let station = &stations[*index];
                station.is_pass_through() || !station.successors.is_empty()
            })
            .collect();
        if routable.is_empty() {
            sources
        } else {
            routable
        }
    } else {
        let mut named = Vec::with_capacity(run.ingress.len());
        let workload_sources: Vec<_> = run
            .workloads
            .iter()
            .filter_map(|workload| workload.path.first().cloned())
            .collect();
        for id in if run.workloads.is_empty() {
            &run.ingress
        } else {
            &workload_sources
        } {
            let index = *index_of
                .get(id.as_str())
                .ok_or_else(|| ModelError::UnknownIngress { id: id.clone() })?;
            named.push(index);
        }
        named.sort_unstable();
        named.dedup();
        named
    };

    if ingress.is_empty() {
        return Err(ModelError::NoIngress);
    }
    for index in &ingress {
        let station = &stations[*index];
        if !station.is_pass_through() && station.successors.is_empty() {
            return Err(ModelError::IngressWithoutRoute {
                id: station.id.clone(),
            });
        }
    }

    let queue_unbounded = run.queue_capacity.is_none();
    let mut assumptions = vec![
        if run.workloads.is_empty() {
            "traffic is split equally across a station's distinct successors".to_owned()
        } else {
            "named workloads follow their declared paths and share station capacity".to_owned()
        },
        format!(
            "multiple edges between the same ordered pair are one route; {duplicated} edge pairing(s) were deduplicated"
        ),
        "replicates_to and shards_to are infrastructure relationships, not application-request routes; replica visibility requires an explicit workload replication rule".to_owned(),
        "consumes_from delivers messages from the queue to the consuming worker; it does not create independent worker demand".to_owned(),
        "an `external` node is a pass-through demand source: no queueing and no service time"
            .to_owned(),
        if queue_unbounded {
            "the queue is unbounded; the run declared no capacity".to_owned()
        } else {
            format!(
                "the queue holds {} waiting requests at every station",
                run.queue_capacity.unwrap_or(0)
            )
        },
        format!(
            "service times, jitter, interval and seed are run inputs, not properties of the graph; the model version is {}",
            super::MODEL_VERSION
        ),
    ];
    if routes.iter().any(|route| route.timeout_ms.is_some()) {
        assumptions.push("a call over an edge with timeout_ms is answered when the journey next arrives at the caller or ends; if the timeout passes first, the caller gives up".to_owned());
        assumptions.push("work a caller gave up on keeps running and occupying capacity until it finishes, is refused, or its response reaches that caller; it is reported as abandoned and never counted as a completed or rejected journey".to_owned());
        assumptions.push("after a timeout the caller re-sends the call after backoff_ms while the edge's retries remain, keeping any synchronously held worker through the backoff; with none left the journey fails with call_timeout".to_owned());
        assumptions.push("edge retries fire only after that edge's timeout; refusals downstream follow the workload retry policy, and timeouts do not count as circuit-breaker failures".to_owned());
    } else if routes
        .iter()
        .any(|route| route.retries.is_some() || route.backoff_ms.is_some())
    {
        assumptions.push("edge retries and backoff_ms fire only after that edge's timeout_ms; no edge here declares one, so they have no effect".to_owned());
    }
    if run.workloads.iter().any(|workload| {
        workload
            .cache_rules
            .iter()
            .any(|rule| rule.capacity_entries.is_some())
    }) {
        assumptions.push("declared content caches start empty, share bounded LRU key contents across participating workloads, and fill reads/write-through only after successful downstream journey completion; write-back installs at cache acceptance; no fill packets or stored values are modelled".to_owned());
        assumptions.push("optional logical write-through populates only after successful downstream write completion, retains the pre-origin invalidation and suppresses fills superseded by a later participating write; it models key presence, not stored values, durable write-back or an atomic cache/database transaction".to_owned());
        assumptions.push("optional cache TTL starts at each successful logical fill, expires at fill time plus TTL even during outages, and is not extended by hits; expiry is materialized at lookup and observation time without physical traffic".to_owned());
        assumptions.push("participating invalidate and write-through writes invalidate their key at cache processing completion before following the origin; intervening writes prevent older reads from filling, and fills during cache outages are discarded; failed, unfinished or hop-limited journeys do not install pending read/write-through fills; writes bypassing the cache do not invalidate it".to_owned());
    }
    if run.workloads.iter().any(|workload| workload.uses_shards()) {
        assumptions.push("explicit shard study: generic database shards are independent single-worker processing lanes; other storage kinds are not partitioned".to_owned());
        assumptions.push("database keys bind to FNV-1a(key) modulo the configured lane count; finite key spaces select a reproducible key from workload, seed and ingress creation time".to_owned());
        assumptions.push("database dispatch preserves FIFO within each lane while allowing other lanes to progress; waiting capacity is shared by the whole component, not allocated per shard".to_owned());
        assumptions.push("unkeyed pooled waiting is not attributed to an arbitrary shard; shard occupancy covers the observed window and keyed waiting is measured at its boundary".to_owned());
    }

    if run
        .workloads
        .iter()
        .any(|workload| workload.partition_hot_key_permille.is_some())
    {
        assumptions.push("hot-key demand selects synthetic key-0 with the declared permille share; remaining requests select keys 1..key-space-1 reproducibly from workload, seed and ingress time; finite runs need not match the exact declared share".to_owned());
    }

    if run
        .workloads
        .iter()
        .any(|workload| !workload.replication.is_empty())
    {
        assumptions.push("declared replication is asynchronous visibility of keyed registers; unkeyed workloads share a default register; updates do not consume replica workers or model physical bandwidth".to_owned());
        assumptions.push("replica staleness is checked against the same key’s committed primary sequence at read service completion; freshness barriers capture only that key’s sequence; same-time updates and reads follow scheduler insertion order".to_owned());
    }
    if run.workloads.iter().any(|workload| {
        workload
            .cache_rules
            .iter()
            .any(|rule| rule.write_policy == CacheWritePolicy::WriteBack)
    }) {
        assumptions.push("write-back installs the logical key and acknowledges the producer at cache processing completion, then follows the existing wired origin path using actual workers, queues and link timing; each accepted write remains a separate background job without coalescing, durability or rollback".to_owned());
        assumptions.push("write-back cache contents may be read before origin completion and remain resident after origin failure until ordinary TTL, invalidation or eviction; TTL and eviction do not cancel already accepted origin jobs; deadlines still bound background jobs and acceptance does not promise persistence".to_owned());
    }
    if run
        .workloads
        .iter()
        .any(|workload| workload.physical_read_quorum.is_some())
    {
        assumptions.push("physical read quorum fans out over actual caller reads_from wires to one to eight declared database copies; branch visits consume ordinary database queues and workers, and only received successful replies count toward the requested threshold".to_owned());
        assumptions.push("physical query replies use the reverse channel of the read connection, inheriting forward propagation and bandwidth unless an explicit reverse declaration exists; directions serialize independently, and positive and negative replies use the declared response payload size".to_owned());
        assumptions.push("issued queries continue consuming physical capacity after quorum succeeds or becomes impossible; workflow deadlines cancel unfinished query work but do not erase packets already sent, and late replies cannot change a terminal journey outcome".to_owned());
        assumptions.push("a physical quorum result selects the maximum logical register version among its first sufficient successful replies and compares it with the same key's primary version captured at fan-out start; quorum can return stale data and does not establish strong consistency, consensus, stored values or replica repair".to_owned());
    }
    if run
        .workloads
        .iter()
        .any(|workload| !workload.broker_restarts.is_empty())
    {
        assumptions.push("declared broker restarts interrupt unaccepted broker visits and reject admission until recovery; durable restarts preserve accepted messages and receipt lease clocks, while volatile restarts lose retained records from explicit queue handoffs and fail those jobs once; already delivered consumer processing is not rolled back".to_owned());
        assumptions.push("durability is an explicit simulated assumption, not real data persistence: no fsync, replication delay, durable-receipt loss or crash corruption is modelled; after volatile loss, already delivered consumer visits may complete or hit their local queue timeout, but do not start further workflow stages or resurrect the lost job; workflow deadlines and bounded redelivery remain in force during a restart".to_owned());
    }
    if run
        .workloads
        .iter()
        .any(|workload| workload.consumer_redelivery.is_some())
    {
        assumptions.push("declared consumer redelivery reuses a retained broker message after a post-processing acknowledgement timeout or receipt visibility expiry, with bounded backoff and the original job deadline; each delivery traverses the existing broker-to-worker wire without another ingress or publish".to_owned());
        assumptions.push("retained broker redelivery does not repeat broker service or admission; broker outages defer delivery; old attempt acknowledgements are ignored; processing can repeat and its side effects are not rolled back or deduplicated; durability is assumed only for explicit durable restart rules; volatile restart rules lose retained message records; physical persistence is not modelled".to_owned());
    }
    if run
        .workloads
        .iter()
        .any(|workload| workload.consumer_visibility_ms.is_some())
    {
        assumptions.push("consumer visibility starts at final-worker receipt and covers queueing, processing and logical acknowledgement; expiry invalidates that attempt's ACK and permits bounded redelivery of the same job; an expired running attempt keeps its worker until physical completion, even after the job ends".to_owned());
        assumptions.push("visibility leases are half-open: acknowledgement at the expiry timestamp loses the lease; queued expired attempts leave the waiting line; workflow deadlines cancel the current attempt without rolling back older expired processing".to_owned());
    }
    if run
        .workloads
        .iter()
        .any(|workload| workload.consumer_ack_delay_ms.is_some())
    {
        assumptions.push("consumer processing frees its worker before logical acknowledgement; accepted jobs remain active until acknowledgement, the configured acknowledgement timeout or the original workflow deadline; a broker admission outage defers acknowledgement until recovery".to_owned());
        assumptions.push("consumer acknowledgement delay models a logical broker record without physical ACK traffic, persistence latency or consumer-pull; a workflow timeout does not undo completed consumer processing".to_owned());
    }
    if run
        .workloads
        .iter()
        .any(|workload| !workload.backpressure.is_empty())
    {
        assumptions.push("stop-and-wait admission retains the sending worker through physical forward transmission until the next component accepts into a worker or queue; full-queue arrivals wait outside the bounded local queue; acceptance feedback is instantaneous, not physical ACK traffic".to_owned());
        assumptions.push("admission waiting counts against the original queue timeout and workflow deadline; configured outages still reject new arrivals, while already blocked transfers resume at recovery; bounded senders can propagate blocking upstream and cyclic mixes can remain blocked at the observation cutoff".to_owned());
    }
    if run
        .workloads
        .iter()
        .any(|workload| !workload.synchronous_callers.is_empty())
    {
        assumptions.push("declared synchronous callers retain a worker through downstream service, retries and transmission until journey completion or terminal failure; occupied time includes dependency waiting, not just CPU processing".to_owned());
        assumptions.push("an explicit final return to a retained entry caller resumes its reserved worker through the actual return wire; the response visit does not compete for a new worker or constitute a new admission".to_owned());
    }
    if run
        .workloads
        .iter()
        .any(|workload| workload.read_quorum_copies.is_some())
    {
        assumptions.push("logical read quorum waits for the arrival-captured key version on the selected group member and the declared number of available copies, primary included; later writes do not move the target; this barrier adds no physical query traffic or response latency and guarantees neither repair nor consensus; physical read queries are a separate workload policy".to_owned());
    }
    if run
        .workloads
        .iter()
        .any(|workload| workload.write_ack_copies.is_some())
    {
        assumptions.push("write copy acknowledgement waits for the committed key’s sequence on the declared number of copies, primary included; local database processing is already complete and does not retain a worker".to_owned());
        assumptions.push("copy visibility is a logical acknowledgement without physical ACK traffic, durability, elections or consensus; the original journey deadline can expire after local commit without rolling back that write".to_owned());
    }
    if run
        .workloads
        .iter()
        .any(|workload| workload.async_handoff.is_some())
    {
        assumptions.push("declared asynchronous handoff acknowledges the producer after queue or write-back cache acceptance processing, releases upstream caller workers and continues one background work lifecycle on the wired path".to_owned());
        assumptions.push("producer acceptance is independent of background completion; downstream failure does not retract acceptance; the original workflow deadline still covers the background stage; durable restart rules assume accepted-message persistence without physical disk or replication traffic; consumer-pull acknowledgements are not modelled".to_owned());
    }
    for policy in &run.autoscaling {
        let Some(station) = stations.iter().find(|station| station.id == policy.node_id) else {
            return Err(ModelError::RunInputOutOfBounds {
                field: "autoscaling.node_id",
                reason: "must name a component in the graph",
            });
        };
        if station.is_pass_through() || station.kind == "database" {
            return Err(ModelError::RunInputOutOfBounds {
                field: "autoscaling.node_id",
                reason: "must name a queueing component that is not a database",
            });
        }
    }
    if !run.autoscaling.is_empty() {
        assumptions.push("autoscaled components start at their declared instance count clamped to the policy, add instances after the warm-up delay and retire idle instances immediately; capacity and utilisation integrate the instances actually running".to_owned());
    }
    if run.slow_tail.is_some() {
        assumptions.push("the slow tail stretches a seeded share of services by a fixed factor, independently of component and request".to_owned());
    }
    if !run.arrival_process.is_even() {
        assumptions.push("random arrivals draw exponential gaps from the seed with the declared interval as their mean".to_owned());
    }
    let network = Network {
        graph_id: graph.graph_id.to_string(),
        revision: graph.revision.clone(),
        contract_version: graph.schema_version.clone(),
        model_version: super::MODEL_VERSION,
        stations,
        routes,
        ingress,
        run,
        deduplicated_edges: duplicated,
        read_wires,
        queue_unbounded,
        ingress_derived,
        assumptions,
    };
    network.audited().map_err(|reason| {
        if network.run.workloads.is_empty() {
            ModelError::NoIngress
        } else {
            ModelError::WorkloadRefused { reason }
        }
    })?;
    Ok(network)
}

/// Breadth-first reachability from the ingress set, used by audits and tests.
pub fn reachable_from_ingress(network: &Network) -> BTreeSet<usize> {
    let mut seen: BTreeSet<usize> = network.ingress.iter().copied().collect();
    let mut queue: VecDeque<usize> = network.ingress.iter().copied().collect();
    while let Some(index) = queue.pop_front() {
        for successor in &network.stations[index].successors {
            if seen.insert(*successor) {
                queue.push_back(*successor);
            }
        }
    }
    seen
}
