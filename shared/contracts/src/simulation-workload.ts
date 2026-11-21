/** GENERATED FILE - DO NOT EDIT. Source: backend/simulation (Rust). Regenerate with cargo run -p azmuth-hld-simulation --example export_trace_schema and pnpm contracts:gen. */

/**
 * How participating writes affect a logical content cache.
 *
 * This interface was referenced by `Workload`'s JSON-Schema
 * via the `definition` "CacheWritePolicy".
 */
export type CacheWritePolicy = "invalidate" | "write_through" | "write_back";
/**
 * Read freshness requirement within a declared replication group for the request’s logical key.
 *
 * This interface was referenced by `Workload`'s JSON-Schema
 * via the `definition` "ReadConsistency".
 */
export type ReadConsistency = "eventual" | "primary_at_arrival";
/**
 * Request class used for explicit cache routing semantics.
 *
 * This interface was referenced by `Workload`'s JSON-Schema
 * via the `definition` "RequestOperation".
 */
export type RequestOperation = "read" | "write";

/**
 * One workload shares station capacity with every other workload in the same run.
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
  async_handoff?: string | null;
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
  consumer_ack_delay_ms?: number | null;
  /**
   * Acknowledgement budget after consumer processing ends, separate from the workflow deadline.
   */
  consumer_ack_timeout_ms?: number | null;
  /**
   * Bounded redelivery after acknowledgement-budget or receipt-lease expiry; processing can repeat.
   */
  consumer_redelivery?: ConsumerRedeliveryPolicy | null;
  /**
   * Receipt-based visibility lease covering consumer queueing, processing and acknowledgement.
   */
  consumer_visibility_ms?: number | null;
  /**
   * End-to-end budget from ingress arrival; expiration cancels the active visit.
   */
  deadline_ms?: number | null;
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
  operation?: "read" | "write";
  /**
   * Physical dependency outages contributed to the shared run.
   */
  outages?: DependencyOutage[];
  /**
   * Share of synthetic-key requests targeting key-0, in permille; remaining demand uses other keys.
   */
  partition_hot_key_permille?: number | null;
  /**
   * Optional stable request key selecting cache contents, shard affinity and the logical replicated register.
   */
  partition_key?: string | null;
  /**
   * Deterministic synthetic keys for cache contents and shard/register selection, mutually exclusive with a fixed key.
   */
  partition_key_space?: number | null;
  /**
   * Ordered node IDs; every adjacent pair must be an existing directed route.
   */
  path: string[];
  /**
   * Parallel physical reads with replies on existing read connections; distinct from visibility barriers.
   */
  physical_read_quorum?: PhysicalReadQuorum | null;
  /**
   * Maximum waiting time at each component queue; service time is excluded.
   */
  queue_timeout_ms?: number | null;
  /**
   * Replica read visibility policy, independent of physical replication lag.
   */
  read_consistency?: "eventual" | "primary_at_arrival";
  /**
   * Available copies exposing the primary version captured at the selected member’s read arrival.
   * Logical visibility barrier; no physical quorum query traffic is modelled.
   */
  read_quorum_copies?: number | null;
  /**
   * Explicit asynchronous visibility delays between wired databases.
   */
  replication?: ReplicationRule[];
  /**
   * Bounded same-component retries for read failures, under the original journey deadline.
   */
  retry?: RetryPolicy | null;
  /**
   * Explicitly enable configured database shard lanes, including unkeyed demand.
   */
  sharded?: boolean;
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
  write_ack_copies?: number | null;
}
/**
 * A broker crash/recovery window with an explicit message-persistence assumption.
 *
 * This interface was referenced by `Workload`'s JSON-Schema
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
 * This interface was referenced by `Workload`'s JSON-Schema
 * via the `definition` "CacheRule".
 */
export interface CacheRule {
  /**
   * Optional initially empty read-through LRU contents; zero assumed hit probability is required.
   */
  capacity_entries?: number | null;
  /**
   * Assumed hit probability in permille; must be zero when capacity_entries enables contents.
   */
  hit_permille: number;
  /**
   * Optional wired hit return to the final response component.
   */
  hit_return_to?: string | null;
  /**
   * CDN or application cache on the workload path before its destination.
   */
  node_id: string;
  /**
   * Optional fixed lifetime from each successful fill, in milliseconds; hits do not extend it.
   */
  ttl_ms?: number | null;
  /**
   * Participating-write policy; write-through and write-back require content mode.
   */
  write_policy?: "invalidate" | "write_through" | "write_back";
}
/**
 * Consecutive-failure circuit guard at a caller/dependency boundary.
 *
 * This interface was referenced by `Workload`'s JSON-Schema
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
 * Retry a retained broker message after acknowledgement timeout, under the original job deadline.
 *
 * This interface was referenced by `Workload`'s JSON-Schema
 * via the `definition` "ConsumerRedeliveryPolicy".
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
 * This interface was referenced by `Workload`'s JSON-Schema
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
 * This interface was referenced by `Workload`'s JSON-Schema
 * via the `definition` "LinkDelay".
 */
export interface LinkDelay {
  /**
   * Shared wire capacity in bytes per second; omitted means unlimited transmission.
   */
  bandwidth_bytes_per_sec?: number | null;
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
 * This interface was referenced by `Workload`'s JSON-Schema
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
 * Physical parallel query policy for the final database dependency.
 *
 * This interface was referenced by `Workload`'s JSON-Schema
 * via the `definition` "PhysicalReadQuorum".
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
 * This interface was referenced by `Workload`'s JSON-Schema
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
 * Additional read attempts shared across the whole journey.
 *
 * This interface was referenced by `Workload`'s JSON-Schema
 * via the `definition` "RetryPolicy".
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
 * This interface was referenced by `Workload`'s JSON-Schema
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
