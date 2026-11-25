/** GENERATED FILE - DO NOT EDIT. Source: backend/engine (Rust), the whole response as the engine serializes it. Regenerate with cargo run -p azmuth-hld-engine --example export_response_schema and pnpm contracts:gen. */

/**
 * Kind of a System Graph node.
 *
 * Grouped by role. The first seven variants are the 0.1.0 vocabulary, retained unchanged so a 0.1.0
 * document keeps parsing; `load_balancer` is the v0 generic distributor and `external` is the v0 name
 * for a system outside the boundary (see `external_system`). Both are documented as legacy in
 * ADR-0013 and are scheduled for removal only at 1.0.0.
 *
 * This interface was referenced by `SimulationResponse`'s JSON-Schema
 * via the `definition` "NodeKind".
 */
export type NodeKind =
  | "service"
  | "worker"
  | "database"
  | "cache"
  | "queue"
  | "load_balancer"
  | "external"
  | "dns"
  | "cdn"
  | "waf"
  | "network_load_balancer"
  | "application_load_balancer"
  | "api_gateway"
  | "reverse_proxy"
  | "serverless_function"
  | "container_platform"
  | "virtual_machine"
  | "search_index"
  | "object_storage"
  | "data_warehouse"
  | "time_series_store"
  | "vector_store"
  | "event_stream"
  | "pub_sub_topic"
  | "model_inference"
  | "embedding_service"
  | "training_job"
  | "web_client"
  | "mobile_client"
  | "external_system"
  | "identity_provider"
  | "region"
  | "availability_zone"
  | "virtual_network";
/**
 * Why a run stopped.
 *
 * This interface was referenced by `SimulationResponse`'s JSON-Schema
 * via the `definition` "StopReason".
 */
export type StopReason =
  "duration_reached" | "drained" | "event_budget_exhausted" | "time_budget_exhausted" | "cancelled" | "bounded";
/**
 * How arrivals are spaced at each ingress and in each workload segment.
 *
 * This interface was referenced by `SimulationResponse`'s JSON-Schema
 * via the `definition` "ArrivalProcess".
 */
export type ArrivalProcess = "even" | "random";
/**
 * Outcome of an actual engine cache lookup.
 *
 * This interface was referenced by `SimulationResponse`'s JSON-Schema
 * via the `definition` "CacheOutcome".
 */
export type CacheOutcome = "hit" | "bypass" | "miss";
/**
 * How participating writes affect a logical content cache.
 *
 * This interface was referenced by `SimulationResponse`'s JSON-Schema
 * via the `definition` "CacheWritePolicy".
 */
export type CacheWritePolicy = "invalidate" | "write_through" | "write_back";
/**
 * Circuit state at the observation boundary.
 *
 * This interface was referenced by `SimulationResponse`'s JSON-Schema
 * via the `definition` "CircuitPhase".
 */
export type CircuitPhase = "closed" | "open" | "half_open";
/**
 * Latency statistics over completed requests.
 *
 * This interface was referenced by `SimulationResponse`'s JSON-Schema
 * via the `definition` "LatencyStats".
 */
export type LatencyStats =
  | {
      status: "unavailable";
    }
  | {
      /**
       * Number of samples.
       */
      count: number;
      /**
       * Largest observed latency.
       */
      max_ms: number;
      /**
       * Nearest-rank median.
       */
      median_ms: number;
      /**
       * Smallest observed latency.
       */
      min_ms: number;
      /**
       * Nearest-rank 95th percentile.
       */
      p95_ms: number;
      /**
       * Nearest-rank 99.9th percentile: one request in a thousand is slower.
       */
      p999_ms: number;
      /**
       * Nearest-rank 99th percentile: one request in a hundred is slower.
       */
      p99_ms: number;
      status: "available";
    };
/**
 * Read freshness requirement within a declared replication group for the request’s logical key.
 *
 * This interface was referenced by `SimulationResponse`'s JSON-Schema
 * via the `definition` "ReadConsistency".
 */
export type ReadConsistency = "eventual" | "primary_at_arrival";
/**
 * Stable discriminator for one typed refusal.
 *
 * This interface was referenced by `SimulationResponse`'s JSON-Schema
 * via the `definition` "RefusalCode".
 */
export type RefusalCode =
  | "validator_rejected"
  | "no_nodes"
  | "no_ingress"
  | "unknown_ingress"
  | "ingress_without_route"
  | "too_many_stations"
  | "too_many_routes"
  | "unresolvable_route"
  | "zero_servers"
  | "too_many_servers"
  | "too_much_ingress"
  | "run_input_out_of_bounds"
  | "duration_over_limit"
  | "arrivals_over_limit"
  | "trace_events_over_limit"
  | "buckets_over_limit"
  | "engine_refused"
  | "unparseable"
  | "sweep_empty"
  | "sweep_over_limit"
  | "sweep_arrivals_over_limit"
  | "zero_rate"
  | "zero_step"
  | "rate_out_of_bounds"
  | "sweep_not_increasing"
  | "threshold_out_of_bounds"
  | "tolerance_out_of_bounds"
  | "no_budget_declared";
/**
 * Reason an attempt or its post-processing acknowledgement failed.
 *
 * This interface was referenced by `SimulationResponse`'s JSON-Schema
 * via the `definition` "RejectionReason".
 */
export type RejectionReason =
  | "read_quorum_unavailable"
  | "broker_message_lost"
  | "consumer_visibility_timeout"
  | "consumer_ack_timeout"
  | "queue_full"
  | "queue_timeout"
  | "deadline"
  | "circuit_open"
  | "unavailable"
  | "call_timeout";
/**
 * Request class used for explicit cache routing semantics.
 *
 * This interface was referenced by `SimulationResponse`'s JSON-Schema
 * via the `definition` "RequestOperation".
 */
export type RequestOperation = "read" | "write";
/**
 * What the boundary decided about a simulate request.
 *
 * This interface was referenced by `SimulationResponse`'s JSON-Schema
 * via the `definition` "SimulationOutcome".
 */
export type SimulationOutcome = "completed" | "refused" | "unparseable";
/**
 * How the model treats one node kind.
 *
 * This interface was referenced by `SimulationResponse`'s JSON-Schema
 * via the `definition` "StationRole".
 */
export type StationRole = "queueing" | "pass_through";
/**
 * What a trace event records.
 *
 * The serde names are the same strings [`TraceKind::as_str`] returns; a unit test keeps the two from
 * diverging, so a client can key on either.
 *
 * This interface was referenced by `SimulationResponse`'s JSON-Schema
 * via the `definition` "TraceKind".
 */
export type TraceKind =
  | "read_quorum_start"
  | "read_query_send"
  | "read_query_received"
  | "read_query_rejected"
  | "read_reply_send"
  | "read_reply_received"
  | "read_quorum_complete"
  | "consumer_lease_start"
  | "consumer_lease_expired"
  | "consumer_delivery_rejected"
  | "consumer_ack_ignored"
  | "async_handoff"
  | "admission_wait"
  | "consumer_ack_wait"
  | "consumer_redelivery"
  | "consumer_redelivery_ready"
  | "consumer_ack"
  | "write_ack_wait"
  | "write_ack"
  | "retry"
  | "caller_wait"
  | "caller_release"
  | "arrival"
  | "enqueue"
  | "service_start"
  | "service_end"
  | "rejection"
  | "route"
  | "journey_end"
  | "call_timeout"
  | "call_retry"
  | "abandoned_end";

/**
 * The single response shape every answered simulate request carries.
 */
export interface SimulationResponse {
  bounds: TransportBounds;
  /**
   * Every transport cap that actually bound this request.
   */
  caps_applied: AppliedCap[];
  /**
   * Domain contract version this service was compiled against.
   */
  contract_version: string;
  /**
   * `schema_version` read from the submitted graph, or `None` when it could not be read.
   */
  contract_version_seen: string | null;
  /**
   * Simulation model version that produced the result.
   */
  model_version: string;
  /**
   * What was explicitly not modelled. Always stated, so no approximation is silent.
   */
  not_modelled: string[];
  /**
   * What the boundary decided.
   */
  outcome: "completed" | "refused" | "unparseable";
  refusal?: Refusal;
  /**
   * Version of this response contract.
   */
  report_version: string;
  result?: SimulationReport;
}
/**
 * The transport bounds in force.
 */
export interface TransportBounds {
  /**
   * Largest accepted request body, in bytes.
   */
  max_body_bytes: number;
  /**
   * Most declared time buckets.
   */
  max_buckets: number;
  /**
   * Longest declared simulated window, in milliseconds.
   */
  max_duration_ms: number;
  /**
   * Most trace events one request may ask the engine to retain.
   */
  max_retained_trace_events: number;
  /**
   * Most scheduled request-arrivals, summed over every ingress.
   */
  max_scheduled_arrivals: number;
}
/**
 * One transport cap that bound this request.
 *
 * This interface was referenced by `SimulationResponse`'s JSON-Schema
 * via the `definition` "AppliedCap".
 */
export interface AppliedCap {
  /**
   * Name of the cap.
   */
  cap: string;
  /**
   * Value the cap allows.
   */
  limit: number;
  /**
   * Value the request or run produced.
   */
  observed: number;
}
/**
 * The refusal, when the outcome is `refused` or `unparseable`.
 */
export interface Refusal {
  /**
   * Name of the transport cap that applied, when one did.
   */
  cap?: string;
  /**
   * Stable discriminator.
   */
  code:
    | "validator_rejected"
    | "no_nodes"
    | "no_ingress"
    | "unknown_ingress"
    | "ingress_without_route"
    | "too_many_stations"
    | "too_many_routes"
    | "unresolvable_route"
    | "zero_servers"
    | "too_many_servers"
    | "too_much_ingress"
    | "run_input_out_of_bounds"
    | "duration_over_limit"
    | "arrivals_over_limit"
    | "trace_events_over_limit"
    | "buckets_over_limit"
    | "engine_refused"
    | "unparseable"
    | "sweep_empty"
    | "sweep_over_limit"
    | "sweep_arrivals_over_limit"
    | "zero_rate"
    | "zero_step"
    | "rate_out_of_bounds"
    | "sweep_not_increasing"
    | "threshold_out_of_bounds"
    | "tolerance_out_of_bounds"
    | "no_budget_declared";
  /**
   * Offending run input, when a run input is at fault.
   */
  field?: string;
  /**
   * Value the cap allows.
   */
  limit?: number;
  /**
   * Human-readable reason.
   */
  message: string;
  /**
   * Value the request asked for.
   */
  observed?: number;
  /**
   * Validator failures, when the validator is what refused the document.
   */
  validator_errors?: ValidatorFailure[];
}
/**
 * One validator failure carried through a refusal: the stable code and the document path.
 *
 * This interface was referenced by `SimulationResponse`'s JSON-Schema
 * via the `definition` "ValidatorFailure".
 */
export interface ValidatorFailure {
  /**
   * Stable validator error code.
   */
  code: string;
  /**
   * Document path the failure points at.
   */
  path: string;
}
/**
 * The run report, when the outcome is `completed`. Absent on every refusal.
 */
export interface SimulationReport {
  /**
   * Bucket count, echoed.
   */
  bucket_count: number;
  /**
   * Bucket width, in whole milliseconds, echoed.
   */
  bucket_width_ms: number;
  /**
   * Caller-boundary state sampled at the observation boundary.
   */
  circuits?: CircuitMetrics[];
  /**
   * The observation boundary in milliseconds. Utilisation and bucket capacity use this.
   */
  covered_ms: number;
  /**
   * Events processed, including any whose trace event was dropped.
   */
  events_processed: number;
  /**
   * Declared wire evidence, independent of retained trace coverage.
   */
  links?: LinkMetrics[];
  model: Network;
  network: NetworkMetrics;
  /**
   * Actual logical replication and replica-read observations.
   */
  replication?: ReplicationMetrics[];
  /**
   * Declared time buckets, one series per station in station order.
   */
  series: StationSeries[];
  /**
   * Per-lane database evidence for explicit shard studies.
   */
  shards?: ShardMetrics[];
  /**
   * Per-station metrics in station order.
   */
  stations: StationMetrics[];
  /**
   * Why the run stopped, or `None` while it is still running.
   */
  stop: StopReason | null;
  /**
   * The retained event trace.
   */
  trace: TraceEvent[];
  truncation: Truncation;
  /**
   * Named workload journey totals, including events dropped from the replay trace.
   */
  workloads?: WorkloadMetrics[];
}
/**
 * Full-state evidence for one participating caller/dependency boundary.
 *
 * This interface was referenced by `SimulationResponse`'s JSON-Schema
 * via the `definition` "CircuitMetrics".
 */
export interface CircuitMetrics {
  /**
   * Calls actually skipped by the guard.
   */
  blocked_calls: number;
  /**
   * Calling component.
   */
  caller: string;
  /**
   * Observed consecutive failures retained by the circuit.
   */
  consecutive_failures: number;
  /**
   * Guarded dependency.
   */
  dependency: string;
  /**
   * State at the observation boundary.
   */
  phase: "closed" | "open" | "half_open";
  /**
   * Recovery probes actually admitted.
   */
  probe_calls: number;
  /**
   * Whether a probe still owns the half-open slot.
   */
  probe_in_flight: boolean;
  /**
   * Remaining cooldown; absent for closed or half-open circuits.
   */
  retry_after_ms: number | null;
}
/**
 * Full-state evidence for a declared physical wire at the observation boundary.
 *
 * This interface was referenced by `SimulationResponse`'s JSON-Schema
 * via the `definition` "LinkMetrics".
 */
export interface LinkMetrics {
  /**
   * Transfer time elapsed but destination arrival is not yet processed at this boundary.
   */
  arrival_pending: number;
  /**
   * Declared finite wire capacity; null means unlimited.
   */
  bandwidth_bytes_per_sec: number | null;
  /**
   * Serialization slot time occupied inside the observed window.
   */
  busy_ms: number;
  /**
   * Bytes in fully serialized payloads, excluding partial transmissions.
   */
  completed_payload_bytes: number;
  /**
   * Destination arrivals actually processed, including arrivals rejected there.
   */
  deliveries: number;
  /**
   * Requests handed to this wire.
   */
  departures: number;
  /**
   * Source node.
   */
  from: string;
  /**
   * Serialized requests still propagating to the destination.
   */
  propagating: number;
  /**
   * Reverse response channel of a declared caller reads_from connection.
   */
  reply?: boolean;
  /**
   * Destination node.
   */
  to: string;
  /**
   * Payload serializations completed, including requests still propagating afterward.
   */
  transmissions_completed: number;
  /**
   * Requests currently serializing.
   */
  transmitting: number;
  /**
   * Serialization occupancy over the observed window; null for unlimited wires.
   */
  utilisation_permille: number | null;
  /**
   * Requests waiting for a serialization slot at the observation boundary.
   */
  waiting: number;
}
/**
 * The derived model the run executed.
 */
export interface Network {
  /**
   * Every assumption the mapping makes, stated for the caller.
   */
  assumptions: string[];
  /**
   * Contract version of the document that produced the model.
   */
  contract_version: string;
  /**
   * Number of edge pairs collapsed by deduplication.
   */
  deduplicated_edges: number;
  /**
   * Graph identifier, echoed for provenance.
   */
  graph_id: string;
  /**
   * Ingress station indices, in station order.
   */
  ingress: number[];
  /**
   * Whether ingress was derived from in-degree zero rather than named.
   */
  ingress_derived: boolean;
  /**
   * Model version that will execute it.
   */
  model_version: string;
  /**
   * Whether an unbounded queue was declared rather than a bounded one.
   */
  queue_unbounded: boolean;
  /**
   * Graph revision, echoed for provenance.
   */
  revision: string;
  /**
   * Routes in `(from, to)` order.
   */
  routes: Route[];
  run: RunInputs;
  /**
   * Stations in station order.
   */
  stations: Station[];
}
/**
 * One route out of a station, with the edge that declared it.
 *
 * This interface was referenced by `SimulationResponse`'s JSON-Schema
 * via the `definition` "Route".
 */
export interface Route {
  /**
   * Wait before each re-send after a timeout.
   */
  backoff_ms: number | null;
  /**
   * Edge identifier that declared the route.
   */
  edge_id: string;
  /**
   * Source station index.
   */
  from: number;
  /**
   * Relationship as its stable wire name.
   */
  relationship: string;
  /**
   * Re-sends after a timeout; ignored without `timeout_ms`.
   */
  retries: number | null;
  /**
   * How long the caller waits for a call over this route before giving up.
   */
  timeout_ms: number | null;
  /**
   * Target station index.
   */
  to: number;
}
/**
 * Run inputs the model was derived from.
 */
export interface RunInputs {
  /**
   * Milliseconds between successive arrivals at each ingress. Must be at least 1.
   */
  arrival_interval_ms: number;
  /**
   * How ingress arrivals are spaced. `even` (the default) keeps the fixed interval; `random` draws
   * exponential gaps with the interval as their mean, so arrivals bunch the way independent users do.
   */
  arrival_process?: "even" | "random";
  /**
   * Instance-count policies that add or remove servers at declared components while the run goes.
   */
  autoscaling?: AutoscalePolicy[];
  /**
   * Width of one declustered reporting bucket, in whole milliseconds.
   */
  bucket_ms: number;
  /**
   * Planned simulated window in whole milliseconds.
   */
  duration_ms: number;
  /**
   * Identifier echoed into the report so a run can be traced to its inputs.
   */
  id: string;
  /**
   * Ingress nodes named explicitly, or empty to derive them from in-degree zero.
   */
  ingress: string[];
  /**
   * Uniform jitter drawn per service, in whole milliseconds.
   */
  jitter_ms: number;
  /**
   * Hard budget on events processed.
   */
  max_events: number;
  /**
   * Most stations one request may traverse before its journey is truncated.
   */
  max_hops: number;
  /**
   * Hard budget on simulated time.
   */
  max_sim_time_ms: number;
  /**
   * Most trace events retained before the oldest are dropped.
   */
  max_trace_events: number;
  /**
   * Waiting-request bound applied to every non-pass-through station; `None` is unbounded.
   */
  queue_capacity: number | null;
  /**
   * Seed for every random draw. The same graph, inputs and seed replay exactly.
   */
  seed: number;
  /**
   * Service time per node kind. A kind that is absent falls back to [`DEFAULT_SERVICE_MS`].
   */
  service_ms: [NodeKind, number][];
  slow_tail?: SlowTail;
  /**
   * Concurrent directed request paths. Empty retains the default ingress streams.
   */
  workloads?: Workload[];
}
/**
 * A target-tracking instance policy for one component.
 *
 * Every `interval_ms` the engine measures the component's utilisation over the last interval and asks
 * for `ceil(active * utilisation / target)` instances, bounded by `min` and `max`. New instances take
 * `warmup_ms` before they serve; surplus instances retire as soon as they are idle.
 *
 * This interface was referenced by `SimulationResponse`'s JSON-Schema
 * via the `definition` "AutoscalePolicy".
 */
export interface AutoscalePolicy {
  /**
   * How often the policy measures and decides, in milliseconds.
   */
  interval_ms: number;
  /**
   * Most instances allowed.
   */
  max_servers: number;
  /**
   * Fewest instances kept running.
   */
  min_servers: number;
  /**
   * Component that scales; a service, worker or other non-database queueing component.
   */
  node_id: string;
  /**
   * Utilisation the policy aims for, in permille (100 to 1000).
   */
  target_utilisation_permille: number;
  /**
   * Time from deciding to add an instance until it serves, in milliseconds.
   */
  warmup_ms: number;
}
/**
 * A share of services that take several times their declared time: the slow tail behind p99.
 */
export interface SlowTail {
  /**
   * How many times longer a slow service takes (2 to 100).
   */
  factor: number;
  /**
   * Share of services that are slow, in permille (1 to 500).
   */
  permille: number;
}
/**
 * One workload shares station capacity with every other workload in the same run.
 *
 * This interface was referenced by `SimulationResponse`'s JSON-Schema
 * via the `definition` "Workload".
 */
export interface Workload {
  /**
   * Milliseconds between arrivals, at least one.
   */
  arrival_interval_ms: number;
  /**
   * Queue or write-back cache whose completed acceptance releases producer caller reservations.
   * The complete work lifecycle remains one journey; acceptance and background outcomes are separate.
   */
  async_handoff?: string;
  /**
   * Targets using stop-and-wait admission: the preceding worker stays occupied until accepted.
   */
  backpressure?: string[];
  /**
   * Queue restarts: stop unaccepted broker work; durability controls retained-message survival.
   * Windows affect all workloads using the queue; this is simulated persistence, not real storage.
   */
  broker_restarts?: BrokerRestart[];
  /**
   * Explicit CDN cache lookups along this workload path.
   */
  cache_rules?: CacheRule[];
  /**
   * Circuit guards on declared dependency stages; shared by matching caller boundaries.
   */
  circuit_breakers?: CircuitBreakerRule[];
  /**
   * Logical acknowledgement delay after the final consumer finishes processing.
   * Requires an asynchronous queue immediately before the terminal worker.
   */
  consumer_ack_delay_ms?: number;
  /**
   * Acknowledgement budget after consumer processing ends, separate from the workflow deadline.
   */
  consumer_ack_timeout_ms?: number;
  consumer_redelivery?: ConsumerRedeliveryPolicy;
  /**
   * Receipt-based visibility lease covering consumer queueing, processing and acknowledgement.
   */
  consumer_visibility_ms?: number;
  /**
   * End-to-end budget from ingress arrival; expiration cancels the active visit.
   */
  deadline_ms?: number;
  /**
   * Window during which this workload generates arrivals, within the run duration.
   */
  duration_ms: number;
  /**
   * Healthy wired alternatives considered when a declared dependency is unavailable at departure.
   */
  failover?: FailoverRule[];
  /**
   * Unique name for trace attribution.
   */
  id: string;
  /**
   * One-way link latency assumptions on existing path hops.
   */
  link_delays?: LinkDelay[];
  /**
   * Reads may hit caches; writes always follow their declared origin path.
   */
  operation: "read" | "write";
  /**
   * Physical dependency outages contributed to the shared run.
   */
  outages?: DependencyOutage[];
  /**
   * Share of synthetic-key requests targeting key-0, in permille; remaining demand uses other keys.
   */
  partition_hot_key_permille?: number;
  /**
   * Optional stable request key selecting cache contents, shard affinity and the logical replicated register.
   */
  partition_key?: string;
  /**
   * Deterministic synthetic keys for cache contents and shard/register selection, mutually exclusive with a fixed key.
   */
  partition_key_space?: number;
  /**
   * Ordered node IDs; every adjacent pair must be an existing directed route.
   */
  path: string[];
  physical_read_quorum?: PhysicalReadQuorum;
  /**
   * Maximum waiting time at each component queue; service time is excluded.
   */
  queue_timeout_ms?: number;
  /**
   * Replica read visibility policy, independent of physical replication lag.
   */
  read_consistency: "eventual" | "primary_at_arrival";
  /**
   * Available copies exposing the primary version captured at the selected member’s read arrival.
   * Logical visibility barrier; no physical quorum query traffic is modelled.
   */
  read_quorum_copies?: number;
  /**
   * Explicit asynchronous visibility delays between wired databases.
   */
  replication?: ReplicationRule[];
  retry?: RetryPolicy;
  /**
   * Explicitly enable configured database shard lanes, including unkeyed demand.
   */
  sharded: boolean;
  /**
   * Processing stages that retain their worker until this sequential journey terminates.
   * Empty preserves release-before-forwarding behavior. These are occupied workers, not CPU time.
   */
  synchronous_callers?: string[];
  /**
   * Ordered, non-overlapping rate overrides; omitted means steady traffic.
   */
  traffic_windows?: TrafficWindow[];
  /**
   * Copies (primary included) that must expose this write before its journey can continue.
   * This is logical visibility acknowledgement, not durable consensus or physical ACK traffic.
   */
  write_ack_copies?: number;
}
/**
 * A broker crash/recovery window with an explicit message-persistence assumption.
 *
 * This interface was referenced by `SimulationResponse`'s JSON-Schema
 * via the `definition` "BrokerRestart".
 */
export interface BrokerRestart {
  /**
   * Retain accepted messages and leases across the crash; false loses retained message records.
   */
  durable?: boolean;
  /**
   * Exclusive recovery time within the observation window.
   */
  end_ms: number;
  /**
   * Queue on the workload path; all traffic using it shares this physical crash.
   */
  node_id: string;
  /**
   * Inclusive process-crash time.
   */
  start_ms: number;
}
/**
 * Declared cache policy: assumed hit probability or bounded logical read-through contents.
 *
 * This interface was referenced by `SimulationResponse`'s JSON-Schema
 * via the `definition` "CacheRule".
 */
export interface CacheRule {
  /**
   * Optional initially empty read-through LRU contents; zero assumed hit probability is required.
   */
  capacity_entries?: number;
  /**
   * Assumed hit probability in permille; must be zero when capacity_entries enables contents.
   */
  hit_permille: number;
  /**
   * Optional wired hit return to the final response component.
   */
  hit_return_to?: string;
  /**
   * CDN or application cache on the workload path before its destination.
   */
  node_id: string;
  /**
   * Optional fixed lifetime from each successful fill, in milliseconds; hits do not extend it.
   */
  ttl_ms?: number;
  /**
   * Participating-write policy; write-through and write-back require content mode.
   */
  write_policy?: "invalidate" | "write_through" | "write_back";
}
/**
 * Consecutive-failure circuit guard at a caller/dependency boundary.
 *
 * This interface was referenced by `SimulationResponse`'s JSON-Schema
 * via the `definition` "CircuitBreakerRule".
 */
export interface CircuitBreakerRule {
  /**
   * Positive cooldown before a single recovery probe, in milliseconds.
   */
  cooldown_ms: number;
  /**
   * Consecutive failed attempts required to open, from one to one thousand.
   */
  failure_threshold: number;
  /**
   * Dependency stage on the path or a configured backup.
   */
  node_id: string;
}
/**
 * Bounded redelivery after acknowledgement-budget or receipt-lease expiry; processing can repeat.
 */
export interface ConsumerRedeliveryPolicy {
  /**
   * Delay before another delivery can leave the broker.
   */
  backoff_ms: number;
  /**
   * Additional deliveries after the first attempt, capped at eight.
   */
  max_redeliveries: number;
}
/**
 * A same-kind backup for one unique dependency position.
 *
 * This interface was referenced by `SimulationResponse`'s JSON-Schema
 * via the `definition` "FailoverRule".
 */
export interface FailoverRule {
  /**
   * Same-kind backup outside the declared path.
   */
  backup: string;
  /**
   * Dependency on the declared path, after its entry.
   */
  primary: string;
}
/**
 * Propagation latency for an existing directed hop; it occupies no station worker.
 *
 * This interface was referenced by `SimulationResponse`'s JSON-Schema
 * via the `definition` "LinkDelay".
 */
export interface LinkDelay {
  /**
   * Shared wire capacity in bytes per second; omitted means unlimited transmission.
   */
  bandwidth_bytes_per_sec?: number;
  /**
   * Additional one-way regional propagation latency, at most one day.
   */
  cross_region_ms?: number;
  /**
   * Source node on this workload path.
   */
  from: string;
  /**
   * One-way model latency in milliseconds, at most one day.
   */
  latency_ms: number;
  /**
   * Workload payload bytes transmitted on this hop; defaults to zero.
   */
  payload_bytes?: number;
  /**
   * Next node on this workload path.
   */
  to: string;
}
/**
 * A half-open interval that rejects new arrivals and pauses queued dispatch.
 *
 * This interface was referenced by `SimulationResponse`'s JSON-Schema
 * via the `definition` "DependencyOutage".
 */
export interface DependencyOutage {
  /**
   * Exclusive recovery time within the run observation window.
   */
  end_ms: number;
  /**
   * Dependency on this workload path; the outage affects every workload using it.
   */
  node_id: string;
  /**
   * Inclusive outage start.
   */
  start_ms: number;
}
/**
 * Parallel physical reads with replies on existing read connections; distinct from visibility barriers.
 */
export interface PhysicalReadQuorum {
  /**
   * Successful replies required to complete the logical read, between one and target count.
   */
  required_replies: number;
  /**
   * Payload size of each successful or negative response; reverse channels use the read wire's timing.
   */
  response_payload_bytes: number;
  /**
   * Distinct databases in one declared copy group, each directly wired from the caller.
   */
  targets: string[];
}
/**
 * Logical asynchronous replication of keyed registers between databases.
 *
 * This interface was referenced by `SimulationResponse`'s JSON-Schema
 * via the `definition` "ReplicationRule".
 */
export interface ReplicationRule {
  /**
   * Fixed visibility delay after a write commits, in milliseconds.
   */
  lag_ms: number;
  /**
   * Primary database receiving writes.
   */
  primary: string;
  /**
   * Replica receiving delayed visibility updates.
   */
  replica: string;
}
/**
 * Bounded same-component retries for read failures, under the original journey deadline.
 */
export interface RetryPolicy {
  /**
   * Fixed delay between failed and new attempts, in milliseconds.
   */
  backoff_ms: number;
  /**
   * Maximum additional attempts, from one to eight.
   */
  max_retries: number;
}
/**
 * A half-open traffic interval with an explicit offered rate.
 *
 * This interface was referenced by `SimulationResponse`'s JSON-Schema
 * via the `definition` "TrafficWindow".
 */
export interface TrafficWindow {
  /**
   * Milliseconds between arrivals in this window; zero makes the window quiet, sending nothing.
   */
  arrival_interval_ms: number;
  /**
   * End of the override, exclusive; must lie within the workload duration.
   */
  end_ms: number;
  /**
   * First arrival time in the window, inclusive.
   */
  start_ms: number;
}
/**
 * One station: one graph node as the engine models it.
 *
 * This interface was referenced by `SimulationResponse`'s JSON-Schema
 * via the `definition` "Station".
 */
export interface Station {
  /**
   * `backoff_ms` of the last request edge out of this station; the run executes each [`Route`]'s own.
   */
  backoff_ms: number | null;
  /**
   * Number of edge pairs collapsed into this station's routes.
   */
  deduplicated_edges: number;
  /**
   * Node identifier.
   */
  id: string;
  /**
   * Node kind, as its stable wire name.
   */
  kind: string;
  /**
   * `retries` of the last request edge out of this station; the run executes each [`Route`]'s own.
   */
  retries: number | null;
  /**
   * Queueing or pass-through.
   */
  role: "queueing" | "pass_through";
  /**
   * Parallel servers. Always one for a pass-through station.
   */
  servers: number;
  /**
   * Service time in whole milliseconds. Always zero for a pass-through station.
   */
  service_ms: number;
  /**
   * Distinct successor station indices, in station order.
   */
  successors: number[];
  /**
   * `timeout_ms` of the last request edge out of this station; the run executes each [`Route`]'s own.
   */
  timeout_ms: number | null;
}
/**
 * Network totals and end-to-end metrics.
 */
export interface NetworkMetrics {
  /**
   * Request-arrivals summed over every station.
   */
  arrivals: number;
  /**
   * Server time occupied across the network.
   */
  busy_ms: number;
  /**
   * Server time available across the network: `sum(servers) * covered_ms`.
   */
  capacity_ms: number;
  /**
   * Requests that finished their journey.
   */
  completed: number;
  /**
   * End-to-end latency from ingress arrival to journey end.
   */
  end_to_end_latency:
    | {
        status: "unavailable";
      }
    | {
        /**
         * Number of samples.
         */
        count: number;
        /**
         * Largest observed latency.
         */
        max_ms: number;
        /**
         * Nearest-rank median.
         */
        median_ms: number;
        /**
         * Smallest observed latency.
         */
        min_ms: number;
        /**
         * Nearest-rank 95th percentile.
         */
        p95_ms: number;
        /**
         * Nearest-rank 99.9th percentile: one request in a thousand is slower.
         */
        p999_ms: number;
        /**
         * Nearest-rank 99th percentile: one request in a hundred is slower.
         */
        p99_ms: number;
        status: "available";
      };
  /**
   * Requests still in the system when the run stopped.
   */
  in_system: number;
  /**
   * Requests that entered at an ingress.
   */
  ingress_arrivals: number;
  /**
   * Requests refused at a full queue.
   */
  rejected: number;
  /**
   * Journeys ended at the declared hop bound rather than by reaching a terminal station.
   */
  truncated_journeys: number;
  /**
   * Busy time over capacity in whole per-mille, or `None` when capacity is zero.
   */
  utilisation_permille: number | null;
}
/**
 * Visibility and read observations for one declared logical replica.
 *
 * This interface was referenced by `SimulationResponse`'s JSON-Schema
 * via the `definition` "ReplicationMetrics".
 */
export interface ReplicationMetrics {
  /**
   * Update events actually applied, including superseded versions.
   */
  applied_updates: number;
  /**
   * At most twenty keys in lexical order. Whole-replica read totals cover all keys.
   */
  keys?: KeyVisibility[];
  /**
   * Distinct keys with committed versions or sampled replica reads, when keyed studies participate.
   */
  keys_total?: number;
  /**
   * Declared fixed visibility delay.
   */
  lag_ms: number;
  /**
   * Primary component.
   */
  primary: string;
  /**
   * Latest primary commit sequence across all keys; not a per-key freshness proof.
   */
  primary_version: number;
  /**
   * Replica service completions sampled as reads.
   */
  reads: number;
  /**
   * Replica component.
   */
  replica: string;
  /**
   * Highest applied commit sequence across keys; other keys may still lag.
   */
  replica_version: number;
  /**
   * Reads whose replica version was behind the primary at service completion.
   */
  stale_reads: number;
}
/**
 * Visibility and sampled reads for one logical database key.
 *
 * This interface was referenced by `SimulationResponse`'s JSON-Schema
 * via the `definition` "KeyVisibility".
 */
export interface KeyVisibility {
  /**
   * Null denotes the default register used by workloads without a database key.
   */
  key: string | null;
  /**
   * Commit sequence of the latest write to this key.
   */
  primary_version: number;
  /**
   * Completed replica reads of this key.
   */
  reads: number;
  /**
   * Latest commit sequence applied for this key.
   */
  replica_version: number;
  /**
   * Reads of this key behind its primary at service completion.
   */
  stale_reads: number;
}
/**
 * Declared time buckets for one station.
 *
 * This interface was referenced by `SimulationResponse`'s JSON-Schema
 * via the `definition` "StationSeries".
 */
export interface StationSeries {
  /**
   * Buckets in ascending time order.
   */
  buckets: Bucket[];
  /**
   * Station index.
   */
  station: number;
  /**
   * Node identifier.
   */
  station_id: string;
}
/**
 * Bucketed series for one station.
 *
 * This interface was referenced by `SimulationResponse`'s JSON-Schema
 * via the `definition` "Bucket".
 */
export interface Bucket {
  /**
   * Requests that arrived at this station inside the bucket.
   */
  arrivals: number;
  /**
   * Server time occupied inside the bucket, in milliseconds.
   */
  busy_ms: number;
  /**
   * Server time available inside the bucket: `servers * (end_ms - start_ms)`.
   */
  capacity_ms: number;
  /**
   * Requests that completed service at this station inside the bucket.
   */
  completions: number;
  /**
   * Exclusive end of the bucket, in whole milliseconds.
   */
  end_ms: number;
  /**
   * Zero-based bucket index.
   */
  index: number;
  /**
   * Largest waiting-request count observed inside the bucket.
   */
  max_queue_depth: number;
  /**
   * Time-weighted mean waiting-request count over the bucket, in whole requests.
   */
  mean_queue_depth: number;
  /**
   * Requests refused at this station inside the bucket.
   */
  rejections: number;
  /**
   * Inclusive start of the bucket, in whole milliseconds.
   */
  start_ms: number;
  /**
   * `busy_ms / capacity_ms` in whole per-mille, truncated. `None` when capacity is zero, which is
   * the case for a pass-through station.
   */
  utilisation_permille: number | null;
}
/**
 * Full-state evidence for one database processing lane.
 *
 * This interface was referenced by `SimulationResponse`'s JSON-Schema
 * via the `definition` "ShardMetrics".
 */
export interface ShardMetrics {
  /**
   * Actual service occupancy clipped to observation.
   */
  busy_ms: number;
  /**
   * Key-bound requests ready for service but held by an occupied lane, outside an outage.
   */
  capacity_waiting: number;
  /**
   * Service-end events processed on this lane.
   */
  completed: number;
  /**
   * Bound-key requests still waiting; unkeyed pooled waits are not assigned to a lane.
   */
  keyed_waiting: number;
  /**
   * Zero-based configured lane index.
   */
  shard: number;
  /**
   * Owning database component.
   */
  station_id: string;
  /**
   * Occupancy over one lane's observed window, or unavailable at zero time.
   */
  utilisation_permille: number | null;
}
/**
 * Per-station metrics. Every value derives from events the engine processed.
 *
 * This interface was referenced by `SimulationResponse`'s JSON-Schema
 * via the `definition` "StationMetrics".
 */
export interface StationMetrics {
  /**
   * Arrivals here that were abandoned work, already counted in `arrivals`.
   */
  abandoned_arrivals: number;
  /**
   * Arrived transfers blocked outside the bounded local queue; sender workers remain occupied.
   */
  admission_waiting?: number;
  /**
   * Requests that arrived at this station.
   */
  arrivals: number;
  autoscaling?: AutoscaleMetrics;
  broker_restarts?: BrokerRestartMetrics;
  /**
   * Actual retained broker messages at the observation boundary; absent without queue acceptance.
   */
  broker_retained?: number;
  /**
   * Server time occupied, including service in progress at the boundary, clipped to it.
   */
  busy_ms: number;
  cache?: CacheMetrics;
  /**
   * Timed-out calls this component re-sent under the edge's declared retries.
   */
  call_retries: number;
  /**
   * Calls this component stopped waiting for because a timed edge's timeout passed.
   */
  call_timeouts: number;
  /**
   * Server time available: `servers * covered_ms`.
   */
  capacity_ms: number;
  /**
   * Requests that completed service here.
   */
  completed: number;
  /**
   * Visits closed at arrival by the hop limit, without completing local service.
   */
  hop_limited: number;
  /**
   * Arrived visits not completed, rejected or closed by a hop limit when the run stopped.
   */
  in_system: number;
  /**
   * Node kind as its stable wire name.
   */
  kind: string;
  /**
   * Per-request latency through this station, over every completion it processed.
   */
  latency:
    | {
        status: "unavailable";
      }
    | {
        /**
         * Number of samples.
         */
        count: number;
        /**
         * Largest observed latency.
         */
        max_ms: number;
        /**
         * Nearest-rank median.
         */
        median_ms: number;
        /**
         * Smallest observed latency.
         */
        min_ms: number;
        /**
         * Nearest-rank 95th percentile.
         */
        p95_ms: number;
        /**
         * Nearest-rank 99.9th percentile: one request in a thousand is slower.
         */
        p999_ms: number;
        /**
         * Nearest-rank 99th percentile: one request in a hundred is slower.
         */
        p99_ms: number;
        status: "available";
      };
  /**
   * Whether the station is a pass-through and therefore has no capacity.
   */
  pass_through: boolean;
  /**
   * Attempts refused or cancelled during this component visit; retries may recover the journey.
   */
  rejected: number;
  rejection_counts: RejectionCounts;
  /**
   * Additional attempts scheduled after failures at this component.
   */
  retries_scheduled: number;
  /**
   * Server count the model derived.
   */
  servers: number;
  /**
   * Station index.
   */
  station: number;
  /**
   * Node identifier.
   */
  station_id: string;
  /**
   * Busy time over capacity in whole per-mille, or `None` when capacity is zero.
   */
  utilisation_permille: number | null;
}
/**
 * Instance changes an autoscaling policy made here; absent when the component does not scale.
 */
export interface AutoscaleMetrics {
  /**
   * Instances serving when the run stopped.
   */
  final_servers: number;
  /**
   * Most instances the policy allowed.
   */
  max_servers: number;
  /**
   * Mean instances serving over the covered window, in thousandths.
   */
  mean_servers_milli: number;
  /**
   * Fewest instances the policy allowed.
   */
  min_servers: number;
  /**
   * Most instances serving at once.
   */
  peak_servers: number;
  /**
   * Decisions that retired idle instances.
   */
  scale_downs: number;
  /**
   * Decisions that added instances and took effect.
   */
  scale_ups: number;
  /**
   * Instances serving at time zero.
   */
  start_servers: number;
  /**
   * Every count in force, starting with the count at time zero.
   */
  timeline: ScalePoint[];
}
/**
 * One instance-count change, at the moment the new count took effect.
 *
 * This interface was referenced by `SimulationResponse`'s JSON-Schema
 * via the `definition` "ScalePoint".
 */
export interface ScalePoint {
  /**
   * When the count took effect, in simulated milliseconds.
   */
  at_ms: number;
  /**
   * Instances serving from then on.
   */
  servers: number;
}
/**
 * Executed physical broker restart evidence, available even without producer acceptance.
 */
export interface BrokerRestartMetrics {
  /**
   * Crash events processed by the engine.
   */
  crashes: number;
  /**
   * Acknowledgements actually ignored after volatile record loss.
   */
  ignored_acks: number;
  /**
   * Unaccepted broker visits interrupted by crashes.
   */
  interrupted_visits: number;
  /**
   * Retained broker records lost in volatile crashes, not unique processing visits.
   */
  message_losses: number;
  /**
   * Retained messages at each crash, summed across restarts, not unique jobs.
   */
  message_survivals: number;
  /**
   * Delivered visits that completed processing after their broker record was lost.
   */
  orphaned_completions: number;
  /**
   * Restart-end events processed; another declared outage can still block admission.
   */
  recoveries: number;
}
/**
 * Logical content-cache evidence, independent of retained trace.
 */
export interface CacheMetrics {
  /**
   * Misses abandoned by failed or hop-limited downstream journeys.
   */
  abandoned_fills: number;
  /**
   * Maximum resident logical keys.
   */
  capacity_entries: number;
  /**
   * Fills discarded because a participating write intervened or the cache was unavailable.
   */
  discarded_fills: number;
  /**
   * Resident keys at the observation boundary.
   */
  entries: number;
  /**
   * Resident keys removed by LRU replacement.
   */
  evictions: number;
  /**
   * Keys whose fixed fill lifetime ended by the observation boundary.
   */
  expired: number;
  /**
   * Successful downstream read-miss journeys that installed or refreshed a key.
   */
  fills: number;
  /**
   * Read lookups served from resident contents.
   */
  hits: number;
  /**
   * Cached keys actually removed by participating writes.
   */
  invalidations: number;
  /**
   * Read lookups forwarded to the declared origin.
   */
  misses: number;
  /**
   * Misses whose journey has not ended successfully or failed at the observation boundary.
   */
  pending_fills: number;
  /**
   * Fixed lifetime from successful fill; absent means no expiration.
   */
  ttl_ms?: number;
  write_back?: WriteBackMetrics;
  write_through?: WriteThroughMetrics;
  /**
   * Participating write lookups, including writes to a key not currently cached.
   */
  writes: number;
}
/**
 * Write-back origin jobs; acceptance is not a durability guarantee.
 */
export interface WriteBackMetrics {
  /**
   * Writes installed and acknowledged at cache processing completion.
   */
  accepted: number;
  /**
   * Accepted writes whose downstream job completed successfully.
   */
  completed: number;
  /**
   * Accepted writes whose downstream job failed or was hop-limited.
   */
  failed: number;
  /**
   * Accepted writes whose downstream job has no terminal outcome.
   */
  pending: number;
}
/**
 * Logical write-through population when configured, independent of read-miss accounting.
 */
export interface WriteThroughMetrics {
  /**
   * Cache fills abandoned by failed or hop-limited write journeys.
   */
  abandoned: number;
  /**
   * Successful writes whose cache fill was superseded or unavailable.
   */
  discarded: number;
  /**
   * Successful write journeys that populated or refreshed a key.
   */
  filled: number;
  /**
   * Write journeys whose fill awaits successful downstream completion.
   */
  pending: number;
}
/**
 * Component-visit rejection causes, independent of retained trace and terminal journey totals.
 */
export interface RejectionCounts {
  /**
   * Accepted jobs whose volatile broker record was lost.
   */
  broker_message_lost: number;
  /**
   * Calls abandoned at a timed edge with no edge retries left.
   */
  call_timeout: number;
  /**
   * Calls skipped by open or occupied half-open circuits.
   */
  circuit_open: number;
  /**
   * Post-processing consumer acknowledgement deadline failures.
   */
  consumer_ack_timeout: number;
  /**
   * Terminal visibility-lease exhaustion or expired queued component visits.
   */
  consumer_visibility_timeout: number;
  /**
   * End-to-end deadline failures.
   */
  deadline: number;
  queue_full: number;
  queue_timeout: number;
  /**
   * Logical reads whose successful-reply threshold became impossible.
   */
  read_quorum_unavailable: number;
  unavailable: number;
}
/**
 * One entry of the bounded event trace.
 *
 * Every field derives from an event the engine processed. `queue_depth` and `busy_servers` are the
 * state **after** the event's action, so a frame rendered between two consecutive events is exact
 * without the client inferring anything.
 *
 * This interface was referenced by `SimulationResponse`'s JSON-Schema
 * via the `definition` "TraceEvent".
 */
export interface TraceEvent {
  /**
   * True when this visit is abandoned work: its caller timed out but the work keeps running.
   */
  abandoned?: boolean;
  /**
   * First visit of the work the caller abandoned when this call timed out.
   */
  abandoned_request?: number;
  /**
   * Scheduled destination arrival, not an observed completion.
   */
  arrival_due_ms?: number;
  /**
   * Occupied servers at this station after the event.
   */
  busy_servers: number;
  /**
   * Cache outcome, present only after a declared lookup was executed.
   */
  cache_outcome?: "hit" | "bypass" | "miss";
  /**
   * One-based send number of a timed edge call; 2 and above are edge retries.
   */
  call_attempt?: number;
  /**
   * When the caller gives up on this call: on a route over a timed edge and on its timeout.
   */
  call_timeout_due_ms?: number;
  /**
   * True when this reported call was admitted as the circuit recovery probe.
   */
  circuit_probe?: boolean;
  /**
   * False for a transit deadline: the emitting station had already completed its visit.
   */
  counts_as_station_rejection?: boolean;
  /**
   * This delivered attempt has lost acknowledgement rights.
   */
  delivery_expired?: boolean;
  /**
   * Delivered consumer work that remains physical after its broker record was lost.
   */
  delivery_orphaned?: boolean;
  /**
   * For a service completion or a journey end: how long this request has been in the system.
   */
  end_to_end_latency_ms: number | null;
  /**
   * Original unavailable dependency replaced by the actual route destination.
   */
  failover_from?: string;
  /**
   * True when this journey-end is a hop-limit closure, not completion of remaining processing.
   */
  hop_limited?: boolean;
  /**
   * What happened.
   */
  kind:
    | "read_quorum_start"
    | "read_query_send"
    | "read_query_received"
    | "read_query_rejected"
    | "read_reply_send"
    | "read_reply_received"
    | "read_quorum_complete"
    | "consumer_lease_start"
    | "consumer_lease_expired"
    | "consumer_delivery_rejected"
    | "consumer_ack_ignored"
    | "async_handoff"
    | "admission_wait"
    | "consumer_ack_wait"
    | "consumer_redelivery"
    | "consumer_redelivery_ready"
    | "consumer_ack"
    | "write_ack_wait"
    | "write_ack"
    | "retry"
    | "caller_wait"
    | "caller_release"
    | "arrival"
    | "enqueue"
    | "service_start"
    | "service_end"
    | "rejection"
    | "route"
    | "journey_end"
    | "call_timeout"
    | "call_retry"
    | "abandoned_end";
  /**
   * Previous station visit that created this routed visit; null for ingress.
   */
  parent_request: number | null;
  query?: QueryTrace;
  /**
   * Coordinator identity for a physical query branch; not another ingress journey.
   */
  query_coordinator?: number;
  /**
   * Waiting requests at this station after the event.
   */
  queue_depth: number;
  /**
   * Broker retaining this message during a declared redelivery backoff, not a return-wire target.
   */
  redelivery_broker?: string;
  /**
   * Present on a rejection event, distinguishing overload from outage failure.
   */
  rejection_reason?:
    | "read_quorum_unavailable"
    | "broker_message_lost"
    | "consumer_visibility_timeout"
    | "consumer_ack_timeout"
    | "queue_full"
    | "queue_timeout"
    | "deadline"
    | "circuit_open"
    | "unavailable"
    | "call_timeout";
  /**
   * Request identity.
   */
  request: number;
  /**
   * Available copies required by the logical read visibility barrier.
   */
  required_read_copies?: number;
  /**
   * Group primary version captured at this read arrival, when a freshness barrier was requested.
   */
  required_replica_version?: number;
  /**
   * Logical copy requirement for a locally committed write, including its primary.
   */
  required_write_copies?: number;
  /**
   * Earliest retry or redelivery readiness time; broker outages can defer redelivery.
   */
  retry_due_ms?: number;
  /**
   * Identity of a scheduled same-component retry or retained-broker redelivery stage.
   */
  retry_request?: number;
  /**
   * Destination selected by the engine for a route event.
   */
  route_to?: string;
  /**
   * Global event sequence, in processing order.
   */
  sequence: number;
  /**
   * Station index in the derived model's station order.
   */
  station: number;
  /**
   * Node identifier of that station.
   */
  station_id: string;
  /**
   * For a service completion: how long this request occupied this station.
   */
  station_latency_ms: number | null;
  /**
   * Actual database register key for this visit; absent denotes the default unkeyed register.
   */
  storage_key?: string;
  /**
   * Simulated time in whole milliseconds.
   */
  time_ms: number;
  /**
   * Scheduled serialization end; propagation follows without occupying the wire.
   */
  transmission_end_ms?: number;
  /**
   * Scheduled serialization start after waiting for shared wire capacity.
   */
  transmission_start_ms?: number;
  /**
   * Actual consumer receipt lease deadline, when this visit has one.
   */
  visibility_deadline_ms?: number;
  /**
   * Available copies exposing the captured key version at this event, not a future count.
   */
  visible_read_copies?: number;
  /**
   * Copies observed at or beyond this key's committed write sequence.
   */
  visible_write_copies?: number;
  /**
   * Named workload responsible for this visit, when running a concurrent mix.
   */
  workload_id?: string;
  /**
   * Primary commit sequence whose visibility this write is awaiting.
   */
  write_version?: number;
}
/**
 * Actual query protocol event/packet evidence.
 */
export interface QueryTrace {
  /**
   * Scheduled packet arrival, distinct from a reported receipt.
   */
  arrival_due_ms: number | null;
  /**
   * Physical branch identity, absent for group-level events.
   */
  branch: number | null;
  /**
   * Other endpoint of a packet or reply, absent for group-level events.
   */
  peer: string | null;
  /**
   * Required successful replies.
   */
  required_replies: number;
  /**
   * Whether this reply or group succeeded.
   */
  success: boolean | null;
  /**
   * Successful replies observed at this event.
   */
  successful_replies: number;
  /**
   * Scheduled serialization end, absent without a packet.
   */
  transmission_end_ms: number | null;
  /**
   * Scheduled serialization start, absent without a packet.
   */
  transmission_start_ms: number | null;
  /**
   * Actual sampled or selected logical register version; not a stored value.
   */
  version: number | null;
}
/**
 * Kept and dropped trace counts.
 */
export interface Truncation {
  /**
   * Trace events dropped from the front of the retained window.
   */
  dropped: number;
  /**
   * Global sequence of the first retained event, when any were retained.
   */
  first_retained_sequence: number | null;
  /**
   * Trace events retained.
   */
  kept: number;
  /**
   * Global sequence of the last retained event, when any were retained.
   */
  last_retained_sequence: number | null;
  /**
   * Total trace events the engine generated.
   */
  total: number;
  /**
   * Whether any trace event was dropped.
   */
  truncated: boolean;
}
/**
 * Journey totals for one named workload, independent of retained trace coverage.
 *
 * This interface was referenced by `SimulationResponse`'s JSON-Schema
 * via the `definition` "WorkloadMetrics".
 */
export interface WorkloadMetrics {
  async_handoff?: AsyncHandoffMetrics;
  /**
   * Timed-out calls re-sent under declared edge retries.
   */
  call_retries: number;
  /**
   * Calls over timed edges whose timeout passed before the journey returned.
   */
  call_timeouts: number;
  /**
   * Journeys completed at their path destination.
   */
  completed: number;
  consumer_visibility?: ConsumerVisibilityMetrics;
  /**
   * Latency distribution of completed journeys, including waiting.
   */
  end_to_end_latency:
    | {
        status: "unavailable";
      }
    | {
        /**
         * Number of samples.
         */
        count: number;
        /**
         * Largest observed latency.
         */
        max_ms: number;
        /**
         * Nearest-rank median.
         */
        median_ms: number;
        /**
         * Smallest observed latency.
         */
        min_ms: number;
        /**
         * Nearest-rank 95th percentile.
         */
        p95_ms: number;
        /**
         * Nearest-rank 99.9th percentile: one request in a thousand is slower.
         */
        p999_ms: number;
        /**
         * Nearest-rank 99th percentile: one request in a hundred is slower.
         */
        p99_ms: number;
        status: "available";
      };
  /**
   * Route decisions that selected a healthy wired backup.
   */
  failovers: number;
  /**
   * Workload name from the run inputs.
   */
  id: string;
  /**
   * Entered journeys that have neither completed nor been rejected.
   */
  in_system: number;
  /**
   * Journeys that actually entered before the observation boundary.
   */
  ingress_arrivals: number;
  physical_reads?: PhysicalReadMetrics;
  /**
   * Journeys rejected by queue limits, deadlines, unavailability or call timeouts.
   */
  rejected: number;
  rejection_counts?: RejectionCounts1;
  /**
   * Additional read attempts actually scheduled, independent of retained trace.
   */
  retries_scheduled: number;
  /**
   * Pending copy thresholds cancelled by terminal failures other than the workflow deadline.
   */
  write_acks_cancelled: number;
  /**
   * Pending copy thresholds cancelled by the original journey deadline.
   */
  write_acks_expired: number;
  /**
   * Locally committed writes whose copy threshold is still pending.
   */
  write_acks_pending: number;
  /**
   * Locally committed writes that reached the declared threshold, independently of later journey outcome.
   */
  write_acks_satisfied: number;
}
/**
 * Producer acceptance and subsequent background outcomes, when async handoff was declared.
 */
export interface AsyncHandoffMetrics {
  /**
   * Queue or write-back cache acceptances that acknowledged the producer.
   */
  accepted: number;
  broker_restarts?: BrokerRestartMetrics1;
  /**
   * Actual accepted broker messages still retained, independent of active delivery attempts.
   * Absent for cache acceptance or older reports; this does not imply crash durability.
   */
  broker_retained?: number;
  /**
   * Accepted work that completed its final background stage.
   */
  completed: number;
  consumer_ack?: ConsumerAckMetrics;
  /**
   * Accepted work whose background stage remains active.
   */
  in_system: number;
  /**
   * Ingress-to-acceptance latency; excludes later background processing.
   */
  producer_ack_latency:
    | {
        status: "unavailable";
      }
    | {
        /**
         * Number of samples.
         */
        count: number;
        /**
         * Largest observed latency.
         */
        max_ms: number;
        /**
         * Nearest-rank median.
         */
        median_ms: number;
        /**
         * Smallest observed latency.
         */
        min_ms: number;
        /**
         * Nearest-rank 95th percentile.
         */
        p95_ms: number;
        /**
         * Nearest-rank 99.9th percentile: one request in a thousand is slower.
         */
        p999_ms: number;
        /**
         * Nearest-rank 99th percentile: one request in a hundred is slower.
         */
        p99_ms: number;
        status: "available";
      };
  /**
   * Accepted work that subsequently failed, including workflow deadlines.
   */
  rejected: number;
}
/**
 * Executed restart evidence for the physical broker, shared across its workloads.
 */
export interface BrokerRestartMetrics1 {
  /**
   * Crash events processed by the engine.
   */
  crashes: number;
  /**
   * Acknowledgements actually ignored after volatile record loss.
   */
  ignored_acks: number;
  /**
   * Unaccepted broker visits interrupted by crashes.
   */
  interrupted_visits: number;
  /**
   * Retained broker records lost in volatile crashes, not unique processing visits.
   */
  message_losses: number;
  /**
   * Retained messages at each crash, summed across restarts, not unique jobs.
   */
  message_survivals: number;
  /**
   * Delivered visits that completed processing after their broker record was lost.
   */
  orphaned_completions: number;
  /**
   * Restart-end events processed; another declared outage can still block admission.
   */
  recoveries: number;
}
/**
 * Acknowledgement stages are independent of processing and producer acceptance.
 */
export interface ConsumerAckMetrics {
  /**
   * Logical acknowledgements recorded before the workflow deadline.
   */
  acknowledged: number;
  /**
   * Pending acknowledgements cancelled by workflow expiration.
   */
  expired: number;
  /**
   * Pending ACK waits closed when volatile broker records were lost.
   */
  lost: number;
  /**
   * Consumer processing completed but acknowledgement has not been recorded.
   */
  pending: number;
  /**
   * Additional broker deliveries scheduled for retained messages, not new ingress jobs.
   */
  redeliveries: number;
  /**
   * Acknowledgements that missed their separate post-processing budget.
   */
  timed_out: number;
}
/**
 * Receipt-lease evidence when enabled.
 */
export interface ConsumerVisibilityMetrics {
  /**
   * Post-processing ACK waits invalidated by receipt-lease expiry.
   */
  ack_waits_expired: number;
  /**
   * Valid leases acknowledged successfully.
   */
  acknowledged: number;
  /**
   * Delivered attempts retaining valid acknowledgement rights.
   */
  active: number;
  /**
   * Valid leases cancelled by the overall workflow outcome.
   */
  cancelled: number;
  /**
   * Expired attempts that physically finished processing.
   */
  completed_after_expiry: number;
  /**
   * Receipt leases that expired.
   */
  expired: number;
  /**
   * Old acknowledgements actually ignored at the broker.
   */
  ignored_acks: number;
  /**
   * Queued visits closed when their lease expired.
   */
  queued_expired: number;
  /**
   * Old attempts still occupying workers at the observation boundary.
   */
  running_expired: number;
}
/**
 * Physical query protocol evidence, independent of logical visibility barriers.
 */
export interface PhysicalReadMetrics {
  /**
   * Groups cancelled by their original workflow deadline.
   */
  deadline: number;
  /**
   * Replies received after the logical journey ended.
   */
  late_replies: number;
  /**
   * Received rejection replies.
   */
  negative_replies: number;
  /**
   * Logical groups still awaiting a result.
   */
  pending: number;
  /**
   * Queries cancelled by workflow expiration before a reply was sent.
   */
  queries_cancelled: number;
  /**
   * Queries still awaiting replies, excluding explicit deadline cancellations.
   */
  queries_pending: number;
  /**
   * Query packets actually sent, not new ingress journeys.
   */
  queries_sent: number;
  /**
   * Reply packets actually received, including late and negative replies.
   */
  replies_received: number;
  /**
   * Groups satisfied by actual successful replies.
   */
  satisfied: number;
  /**
   * Successful results older than their primary version captured at fan-out start.
   */
  stale_at_start: number;
  /**
   * Logical fan-out groups actually started.
   */
  started: number;
  /**
   * Groups whose reply threshold became impossible.
   */
  unavailable: number;
}
/**
 * Terminal failures by reported cause; omitted when all counts are zero.
 */
export interface RejectionCounts1 {
  /**
   * Accepted jobs whose volatile broker record was lost.
   */
  broker_message_lost: number;
  /**
   * Calls abandoned at a timed edge with no edge retries left.
   */
  call_timeout: number;
  /**
   * Calls skipped by open or occupied half-open circuits.
   */
  circuit_open: number;
  /**
   * Post-processing consumer acknowledgement deadline failures.
   */
  consumer_ack_timeout: number;
  /**
   * Terminal visibility-lease exhaustion or expired queued component visits.
   */
  consumer_visibility_timeout: number;
  /**
   * End-to-end deadline failures.
   */
  deadline: number;
  queue_full: number;
  queue_timeout: number;
  /**
   * Logical reads whose successful-reply threshold became impossible.
   */
  read_quorum_unavailable: number;
  unavailable: number;
}
/**
 * Background work is a phase of the original lifecycle, not a duplicate ingress request.
 *
 * This interface was referenced by `SimulationResponse`'s JSON-Schema
 * via the `definition` "AsyncHandoffMetrics".
 */
export interface AsyncHandoffMetrics1 {
  /**
   * Queue or write-back cache acceptances that acknowledged the producer.
   */
  accepted: number;
  broker_restarts?: BrokerRestartMetrics1;
  /**
   * Actual accepted broker messages still retained, independent of active delivery attempts.
   * Absent for cache acceptance or older reports; this does not imply crash durability.
   */
  broker_retained?: number;
  /**
   * Accepted work that completed its final background stage.
   */
  completed: number;
  consumer_ack?: ConsumerAckMetrics;
  /**
   * Accepted work whose background stage remains active.
   */
  in_system: number;
  /**
   * Ingress-to-acceptance latency; excludes later background processing.
   */
  producer_ack_latency:
    | {
        status: "unavailable";
      }
    | {
        /**
         * Number of samples.
         */
        count: number;
        /**
         * Largest observed latency.
         */
        max_ms: number;
        /**
         * Nearest-rank median.
         */
        median_ms: number;
        /**
         * Smallest observed latency.
         */
        min_ms: number;
        /**
         * Nearest-rank 95th percentile.
         */
        p95_ms: number;
        /**
         * Nearest-rank 99.9th percentile: one request in a thousand is slower.
         */
        p999_ms: number;
        /**
         * Nearest-rank 99th percentile: one request in a hundred is slower.
         */
        p99_ms: number;
        status: "available";
      };
  /**
   * Accepted work that subsequently failed, including workflow deadlines.
   */
  rejected: number;
}
/**
 * What an autoscaling policy did at one component.
 *
 * This interface was referenced by `SimulationResponse`'s JSON-Schema
 * via the `definition` "AutoscaleMetrics".
 */
export interface AutoscaleMetrics1 {
  /**
   * Instances serving when the run stopped.
   */
  final_servers: number;
  /**
   * Most instances the policy allowed.
   */
  max_servers: number;
  /**
   * Mean instances serving over the covered window, in thousandths.
   */
  mean_servers_milli: number;
  /**
   * Fewest instances the policy allowed.
   */
  min_servers: number;
  /**
   * Most instances serving at once.
   */
  peak_servers: number;
  /**
   * Decisions that retired idle instances.
   */
  scale_downs: number;
  /**
   * Decisions that added instances and took effect.
   */
  scale_ups: number;
  /**
   * Instances serving at time zero.
   */
  start_servers: number;
  /**
   * Every count in force, starting with the count at time zero.
   */
  timeline: ScalePoint[];
}
/**
 * Physical broker restart counters, independent of request trace retention.
 *
 * This interface was referenced by `SimulationResponse`'s JSON-Schema
 * via the `definition` "BrokerRestartMetrics".
 */
export interface BrokerRestartMetrics2 {
  /**
   * Crash events processed by the engine.
   */
  crashes: number;
  /**
   * Acknowledgements actually ignored after volatile record loss.
   */
  ignored_acks: number;
  /**
   * Unaccepted broker visits interrupted by crashes.
   */
  interrupted_visits: number;
  /**
   * Retained broker records lost in volatile crashes, not unique processing visits.
   */
  message_losses: number;
  /**
   * Retained messages at each crash, summed across restarts, not unique jobs.
   */
  message_survivals: number;
  /**
   * Delivered visits that completed processing after their broker record was lost.
   */
  orphaned_completions: number;
  /**
   * Restart-end events processed; another declared outage can still block admission.
   */
  recoveries: number;
}
/**
 * Full-state evidence for a declared logical read-through cache.
 *
 * This interface was referenced by `SimulationResponse`'s JSON-Schema
 * via the `definition` "CacheMetrics".
 */
export interface CacheMetrics1 {
  /**
   * Misses abandoned by failed or hop-limited downstream journeys.
   */
  abandoned_fills: number;
  /**
   * Maximum resident logical keys.
   */
  capacity_entries: number;
  /**
   * Fills discarded because a participating write intervened or the cache was unavailable.
   */
  discarded_fills: number;
  /**
   * Resident keys at the observation boundary.
   */
  entries: number;
  /**
   * Resident keys removed by LRU replacement.
   */
  evictions: number;
  /**
   * Keys whose fixed fill lifetime ended by the observation boundary.
   */
  expired: number;
  /**
   * Successful downstream read-miss journeys that installed or refreshed a key.
   */
  fills: number;
  /**
   * Read lookups served from resident contents.
   */
  hits: number;
  /**
   * Cached keys actually removed by participating writes.
   */
  invalidations: number;
  /**
   * Read lookups forwarded to the declared origin.
   */
  misses: number;
  /**
   * Misses whose journey has not ended successfully or failed at the observation boundary.
   */
  pending_fills: number;
  /**
   * Fixed lifetime from successful fill; absent means no expiration.
   */
  ttl_ms?: number;
  write_back?: WriteBackMetrics;
  write_through?: WriteThroughMetrics;
  /**
   * Participating write lookups, including writes to a key not currently cached.
   */
  writes: number;
}
/**
 * Logical broker acknowledgement outcomes, independent of worker occupancy.
 *
 * This interface was referenced by `SimulationResponse`'s JSON-Schema
 * via the `definition` "ConsumerAckMetrics".
 */
export interface ConsumerAckMetrics1 {
  /**
   * Logical acknowledgements recorded before the workflow deadline.
   */
  acknowledged: number;
  /**
   * Pending acknowledgements cancelled by workflow expiration.
   */
  expired: number;
  /**
   * Pending ACK waits closed when volatile broker records were lost.
   */
  lost: number;
  /**
   * Consumer processing completed but acknowledgement has not been recorded.
   */
  pending: number;
  /**
   * Additional broker deliveries scheduled for retained messages, not new ingress jobs.
   */
  redeliveries: number;
  /**
   * Acknowledgements that missed their separate post-processing budget.
   */
  timed_out: number;
}
/**
 * Retry a retained broker message after acknowledgement timeout, under the original job deadline.
 *
 * This interface was referenced by `SimulationResponse`'s JSON-Schema
 * via the `definition` "ConsumerRedeliveryPolicy".
 */
export interface ConsumerRedeliveryPolicy1 {
  /**
   * Delay before another delivery can leave the broker.
   */
  backoff_ms: number;
  /**
   * Additional deliveries after the first attempt, capped at eight.
   */
  max_redeliveries: number;
}
/**
 * Receipt-lease outcomes, separate from original jobs and post-processing ACK budgets.
 *
 * This interface was referenced by `SimulationResponse`'s JSON-Schema
 * via the `definition` "ConsumerVisibilityMetrics".
 */
export interface ConsumerVisibilityMetrics1 {
  /**
   * Post-processing ACK waits invalidated by receipt-lease expiry.
   */
  ack_waits_expired: number;
  /**
   * Valid leases acknowledged successfully.
   */
  acknowledged: number;
  /**
   * Delivered attempts retaining valid acknowledgement rights.
   */
  active: number;
  /**
   * Valid leases cancelled by the overall workflow outcome.
   */
  cancelled: number;
  /**
   * Expired attempts that physically finished processing.
   */
  completed_after_expiry: number;
  /**
   * Receipt leases that expired.
   */
  expired: number;
  /**
   * Old acknowledgements actually ignored at the broker.
   */
  ignored_acks: number;
  /**
   * Queued visits closed when their lease expired.
   */
  queued_expired: number;
  /**
   * Old attempts still occupying workers at the observation boundary.
   */
  running_expired: number;
}
/**
 * The derived model: stations, servers, service times, routes and ingress.
 *
 * The structure of this value is published in the response beside the metrics, so a caller can see
 * exactly what was simulated.
 *
 * This interface was referenced by `SimulationResponse`'s JSON-Schema
 * via the `definition` "Network".
 */
export interface Network1 {
  /**
   * Every assumption the mapping makes, stated for the caller.
   */
  assumptions: string[];
  /**
   * Contract version of the document that produced the model.
   */
  contract_version: string;
  /**
   * Number of edge pairs collapsed by deduplication.
   */
  deduplicated_edges: number;
  /**
   * Graph identifier, echoed for provenance.
   */
  graph_id: string;
  /**
   * Ingress station indices, in station order.
   */
  ingress: number[];
  /**
   * Whether ingress was derived from in-degree zero rather than named.
   */
  ingress_derived: boolean;
  /**
   * Model version that will execute it.
   */
  model_version: string;
  /**
   * Whether an unbounded queue was declared rather than a bounded one.
   */
  queue_unbounded: boolean;
  /**
   * Graph revision, echoed for provenance.
   */
  revision: string;
  /**
   * Routes in `(from, to)` order.
   */
  routes: Route[];
  run: RunInputs;
  /**
   * Stations in station order.
   */
  stations: Station[];
}
/**
 * Network totals and end-to-end metrics.
 *
 * This interface was referenced by `SimulationResponse`'s JSON-Schema
 * via the `definition` "NetworkMetrics".
 */
export interface NetworkMetrics1 {
  /**
   * Request-arrivals summed over every station.
   */
  arrivals: number;
  /**
   * Server time occupied across the network.
   */
  busy_ms: number;
  /**
   * Server time available across the network: `sum(servers) * covered_ms`.
   */
  capacity_ms: number;
  /**
   * Requests that finished their journey.
   */
  completed: number;
  /**
   * End-to-end latency from ingress arrival to journey end.
   */
  end_to_end_latency:
    | {
        status: "unavailable";
      }
    | {
        /**
         * Number of samples.
         */
        count: number;
        /**
         * Largest observed latency.
         */
        max_ms: number;
        /**
         * Nearest-rank median.
         */
        median_ms: number;
        /**
         * Smallest observed latency.
         */
        min_ms: number;
        /**
         * Nearest-rank 95th percentile.
         */
        p95_ms: number;
        /**
         * Nearest-rank 99.9th percentile: one request in a thousand is slower.
         */
        p999_ms: number;
        /**
         * Nearest-rank 99th percentile: one request in a hundred is slower.
         */
        p99_ms: number;
        status: "available";
      };
  /**
   * Requests still in the system when the run stopped.
   */
  in_system: number;
  /**
   * Requests that entered at an ingress.
   */
  ingress_arrivals: number;
  /**
   * Requests refused at a full queue.
   */
  rejected: number;
  /**
   * Journeys ended at the declared hop bound rather than by reaching a terminal station.
   */
  truncated_journeys: number;
  /**
   * Busy time over capacity in whole per-mille, or `None` when capacity is zero.
   */
  utilisation_permille: number | null;
}
/**
 * Observed physical query protocol counters, independent of retained trace coverage.
 *
 * This interface was referenced by `SimulationResponse`'s JSON-Schema
 * via the `definition` "PhysicalReadMetrics".
 */
export interface PhysicalReadMetrics1 {
  /**
   * Groups cancelled by their original workflow deadline.
   */
  deadline: number;
  /**
   * Replies received after the logical journey ended.
   */
  late_replies: number;
  /**
   * Received rejection replies.
   */
  negative_replies: number;
  /**
   * Logical groups still awaiting a result.
   */
  pending: number;
  /**
   * Queries cancelled by workflow expiration before a reply was sent.
   */
  queries_cancelled: number;
  /**
   * Queries still awaiting replies, excluding explicit deadline cancellations.
   */
  queries_pending: number;
  /**
   * Query packets actually sent, not new ingress journeys.
   */
  queries_sent: number;
  /**
   * Reply packets actually received, including late and negative replies.
   */
  replies_received: number;
  /**
   * Groups satisfied by actual successful replies.
   */
  satisfied: number;
  /**
   * Successful results older than their primary version captured at fan-out start.
   */
  stale_at_start: number;
  /**
   * Logical fan-out groups actually started.
   */
  started: number;
  /**
   * Groups whose reply threshold became impossible.
   */
  unavailable: number;
}
/**
 * Physical parallel query policy for the final database dependency.
 *
 * This interface was referenced by `SimulationResponse`'s JSON-Schema
 * via the `definition` "PhysicalReadQuorum".
 */
export interface PhysicalReadQuorum1 {
  /**
   * Successful replies required to complete the logical read, between one and target count.
   */
  required_replies: number;
  /**
   * Payload size of each successful or negative response; reverse channels use the read wire's timing.
   */
  response_payload_bytes: number;
  /**
   * Distinct databases in one declared copy group, each directly wired from the caller.
   */
  targets: string[];
}
/**
 * Protocol evidence accompanying query/response trace events.
 *
 * This interface was referenced by `SimulationResponse`'s JSON-Schema
 * via the `definition` "QueryTrace".
 */
export interface QueryTrace1 {
  /**
   * Scheduled packet arrival, distinct from a reported receipt.
   */
  arrival_due_ms: number | null;
  /**
   * Physical branch identity, absent for group-level events.
   */
  branch: number | null;
  /**
   * Other endpoint of a packet or reply, absent for group-level events.
   */
  peer: string | null;
  /**
   * Required successful replies.
   */
  required_replies: number;
  /**
   * Whether this reply or group succeeded.
   */
  success: boolean | null;
  /**
   * Successful replies observed at this event.
   */
  successful_replies: number;
  /**
   * Scheduled serialization end, absent without a packet.
   */
  transmission_end_ms: number | null;
  /**
   * Scheduled serialization start, absent without a packet.
   */
  transmission_start_ms: number | null;
  /**
   * Actual sampled or selected logical register version; not a stored value.
   */
  version: number | null;
}
/**
 * A typed refusal. It never carries metrics.
 *
 * This interface was referenced by `SimulationResponse`'s JSON-Schema
 * via the `definition` "Refusal".
 */
export interface Refusal1 {
  /**
   * Name of the transport cap that applied, when one did.
   */
  cap?: string;
  /**
   * Stable discriminator.
   */
  code:
    | "validator_rejected"
    | "no_nodes"
    | "no_ingress"
    | "unknown_ingress"
    | "ingress_without_route"
    | "too_many_stations"
    | "too_many_routes"
    | "unresolvable_route"
    | "zero_servers"
    | "too_many_servers"
    | "too_much_ingress"
    | "run_input_out_of_bounds"
    | "duration_over_limit"
    | "arrivals_over_limit"
    | "trace_events_over_limit"
    | "buckets_over_limit"
    | "engine_refused"
    | "unparseable"
    | "sweep_empty"
    | "sweep_over_limit"
    | "sweep_arrivals_over_limit"
    | "zero_rate"
    | "zero_step"
    | "rate_out_of_bounds"
    | "sweep_not_increasing"
    | "threshold_out_of_bounds"
    | "tolerance_out_of_bounds"
    | "no_budget_declared";
  /**
   * Offending run input, when a run input is at fault.
   */
  field?: string;
  /**
   * Value the cap allows.
   */
  limit?: number;
  /**
   * Human-readable reason.
   */
  message: string;
  /**
   * Value the request asked for.
   */
  observed?: number;
  /**
   * Validator failures, when the validator is what refused the document.
   */
  validator_errors?: ValidatorFailure[];
}
/**
 * Rejection causes accumulated independently of retained trace. Scope is the containing metric.
 *
 * This interface was referenced by `SimulationResponse`'s JSON-Schema
 * via the `definition` "RejectionCounts".
 */
export interface RejectionCounts2 {
  /**
   * Accepted jobs whose volatile broker record was lost.
   */
  broker_message_lost: number;
  /**
   * Calls abandoned at a timed edge with no edge retries left.
   */
  call_timeout: number;
  /**
   * Calls skipped by open or occupied half-open circuits.
   */
  circuit_open: number;
  /**
   * Post-processing consumer acknowledgement deadline failures.
   */
  consumer_ack_timeout: number;
  /**
   * Terminal visibility-lease exhaustion or expired queued component visits.
   */
  consumer_visibility_timeout: number;
  /**
   * End-to-end deadline failures.
   */
  deadline: number;
  queue_full: number;
  queue_timeout: number;
  /**
   * Logical reads whose successful-reply threshold became impossible.
   */
  read_quorum_unavailable: number;
  unavailable: number;
}
/**
 * Additional read attempts shared across the whole journey.
 *
 * This interface was referenced by `SimulationResponse`'s JSON-Schema
 * via the `definition` "RetryPolicy".
 */
export interface RetryPolicy1 {
  /**
   * Fixed delay between failed and new attempts, in milliseconds.
   */
  backoff_ms: number;
  /**
   * Maximum additional attempts, from one to eight.
   */
  max_retries: number;
}
/**
 * Run inputs that change the model derived from a graph.
 *
 * Every field is explicit. The response echoes them beside the metrics they produced, so no number
 * is presented as a property of the architecture when it is a property of the run.
 *
 * The wire form uses these field names, so the inputs a caller sends are the inputs the response
 * echoes. `service_ms` is a list of `[kind, milliseconds]` pairs, which keeps the declared order and
 * lets a kind appear at most once.
 *
 * This interface was referenced by `SimulationResponse`'s JSON-Schema
 * via the `definition` "RunInputs".
 */
export interface RunInputs1 {
  /**
   * Milliseconds between successive arrivals at each ingress. Must be at least 1.
   */
  arrival_interval_ms: number;
  /**
   * How ingress arrivals are spaced. `even` (the default) keeps the fixed interval; `random` draws
   * exponential gaps with the interval as their mean, so arrivals bunch the way independent users do.
   */
  arrival_process?: "even" | "random";
  /**
   * Instance-count policies that add or remove servers at declared components while the run goes.
   */
  autoscaling?: AutoscalePolicy[];
  /**
   * Width of one declustered reporting bucket, in whole milliseconds.
   */
  bucket_ms: number;
  /**
   * Planned simulated window in whole milliseconds.
   */
  duration_ms: number;
  /**
   * Identifier echoed into the report so a run can be traced to its inputs.
   */
  id: string;
  /**
   * Ingress nodes named explicitly, or empty to derive them from in-degree zero.
   */
  ingress: string[];
  /**
   * Uniform jitter drawn per service, in whole milliseconds.
   */
  jitter_ms: number;
  /**
   * Hard budget on events processed.
   */
  max_events: number;
  /**
   * Most stations one request may traverse before its journey is truncated.
   */
  max_hops: number;
  /**
   * Hard budget on simulated time.
   */
  max_sim_time_ms: number;
  /**
   * Most trace events retained before the oldest are dropped.
   */
  max_trace_events: number;
  /**
   * Waiting-request bound applied to every non-pass-through station; `None` is unbounded.
   */
  queue_capacity: number | null;
  /**
   * Seed for every random draw. The same graph, inputs and seed replay exactly.
   */
  seed: number;
  /**
   * Service time per node kind. A kind that is absent falls back to [`DEFAULT_SERVICE_MS`].
   */
  service_ms: [NodeKind, number][];
  slow_tail?: SlowTail;
  /**
   * Concurrent directed request paths. Empty retains the default ingress streams.
   */
  workloads?: Workload[];
}
/**
 * Everything one run reports.
 *
 * This interface was referenced by `SimulationResponse`'s JSON-Schema
 * via the `definition` "SimulationReport".
 */
export interface SimulationReport1 {
  /**
   * Bucket count, echoed.
   */
  bucket_count: number;
  /**
   * Bucket width, in whole milliseconds, echoed.
   */
  bucket_width_ms: number;
  /**
   * Caller-boundary state sampled at the observation boundary.
   */
  circuits?: CircuitMetrics[];
  /**
   * The observation boundary in milliseconds. Utilisation and bucket capacity use this.
   */
  covered_ms: number;
  /**
   * Events processed, including any whose trace event was dropped.
   */
  events_processed: number;
  /**
   * Declared wire evidence, independent of retained trace coverage.
   */
  links?: LinkMetrics[];
  model: Network;
  network: NetworkMetrics;
  /**
   * Actual logical replication and replica-read observations.
   */
  replication?: ReplicationMetrics[];
  /**
   * Declared time buckets, one series per station in station order.
   */
  series: StationSeries[];
  /**
   * Per-lane database evidence for explicit shard studies.
   */
  shards?: ShardMetrics[];
  /**
   * Per-station metrics in station order.
   */
  stations: StationMetrics[];
  /**
   * Why the run stopped, or `None` while it is still running.
   */
  stop: StopReason | null;
  /**
   * The retained event trace.
   */
  trace: TraceEvent[];
  truncation: Truncation;
  /**
   * Named workload journey totals, including events dropped from the replay trace.
   */
  workloads?: WorkloadMetrics[];
}
/**
 * A share of services that run `factor` times longer than declared, drawn independently per service.
 *
 * It stands for the pauses, cold paths and slow queries that make a real p99 far worse than a median.
 *
 * This interface was referenced by `SimulationResponse`'s JSON-Schema
 * via the `definition` "SlowTail".
 */
export interface SlowTail1 {
  /**
   * How many times longer a slow service takes (2 to 100).
   */
  factor: number;
  /**
   * Share of services that are slow, in permille (1 to 500).
   */
  permille: number;
}
/**
 * The transport bounds this boundary declares, echoed so a caller can see them without reading code.
 *
 * This interface was referenced by `SimulationResponse`'s JSON-Schema
 * via the `definition` "TransportBounds".
 */
export interface TransportBounds1 {
  /**
   * Largest accepted request body, in bytes.
   */
  max_body_bytes: number;
  /**
   * Most declared time buckets.
   */
  max_buckets: number;
  /**
   * Longest declared simulated window, in milliseconds.
   */
  max_duration_ms: number;
  /**
   * Most trace events one request may ask the engine to retain.
   */
  max_retained_trace_events: number;
  /**
   * Most scheduled request-arrivals, summed over every ingress.
   */
  max_scheduled_arrivals: number;
}
/**
 * The truncation report. Truncation is never silent.
 *
 * This interface was referenced by `SimulationResponse`'s JSON-Schema
 * via the `definition` "Truncation".
 */
export interface Truncation1 {
  /**
   * Trace events dropped from the front of the retained window.
   */
  dropped: number;
  /**
   * Global sequence of the first retained event, when any were retained.
   */
  first_retained_sequence: number | null;
  /**
   * Trace events retained.
   */
  kept: number;
  /**
   * Global sequence of the last retained event, when any were retained.
   */
  last_retained_sequence: number | null;
  /**
   * Total trace events the engine generated.
   */
  total: number;
  /**
   * Whether any trace event was dropped.
   */
  truncated: boolean;
}
/**
 * Accepted cache writes and the independently observed downstream origin jobs.
 *
 * This interface was referenced by `SimulationResponse`'s JSON-Schema
 * via the `definition` "WriteBackMetrics".
 */
export interface WriteBackMetrics1 {
  /**
   * Writes installed and acknowledged at cache processing completion.
   */
  accepted: number;
  /**
   * Accepted writes whose downstream job completed successfully.
   */
  completed: number;
  /**
   * Accepted writes whose downstream job failed or was hop-limited.
   */
  failed: number;
  /**
   * Accepted writes whose downstream job has no terminal outcome.
   */
  pending: number;
}
/**
 * Logical write-through cache population, separate from terminal write outcomes and read misses.
 *
 * This interface was referenced by `SimulationResponse`'s JSON-Schema
 * via the `definition` "WriteThroughMetrics".
 */
export interface WriteThroughMetrics1 {
  /**
   * Cache fills abandoned by failed or hop-limited write journeys.
   */
  abandoned: number;
  /**
   * Successful writes whose cache fill was superseded or unavailable.
   */
  discarded: number;
  /**
   * Successful write journeys that populated or refreshed a key.
   */
  filled: number;
  /**
   * Write journeys whose fill awaits successful downstream completion.
   */
  pending: number;
}
