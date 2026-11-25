/** GENERATED FILE - DO NOT EDIT. Source: backend/simulation (Rust). Regenerate with cargo run -p azmuth-hld-simulation --example export_trace_schema and pnpm contracts:gen. */

/**
 * Latency statistics over completed requests.
 *
 * This interface was referenced by `StationMetrics`'s JSON-Schema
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
      p999_ms?: number;
      /**
       * Nearest-rank 99th percentile: one request in a hundred is slower.
       */
      p99_ms?: number;
      status: "available";
    };

/**
 * Per-station metrics. Every value derives from events the engine processed.
 */
export interface StationMetrics {
  /**
   * Arrivals here that were abandoned work, already counted in `arrivals`.
   */
  abandoned_arrivals?: number;
  /**
   * Arrived transfers blocked outside the bounded local queue; sender workers remain occupied.
   */
  admission_waiting?: number | null;
  /**
   * Requests that arrived at this station.
   */
  arrivals: number;
  /**
   * Instance changes an autoscaling policy made here; absent when the component does not scale.
   */
  autoscaling?: AutoscaleMetrics | null;
  /**
   * Executed physical broker restart evidence, available even without producer acceptance.
   */
  broker_restarts?: BrokerRestartMetrics | null;
  /**
   * Actual retained broker messages at the observation boundary; absent without queue acceptance.
   */
  broker_retained?: number | null;
  /**
   * Server time occupied, including service in progress at the boundary, clipped to it.
   */
  busy_ms: number;
  /**
   * Logical content-cache evidence, independent of retained trace.
   */
  cache?: CacheMetrics | null;
  /**
   * Timed-out calls this component re-sent under the edge's declared retries.
   */
  call_retries?: number;
  /**
   * Calls this component stopped waiting for because a timed edge's timeout passed.
   */
  call_timeouts?: number;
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
  hop_limited?: number;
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
        p999_ms?: number;
        /**
         * Nearest-rank 99th percentile: one request in a hundred is slower.
         */
        p99_ms?: number;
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
  rejection_counts?: RejectionCounts;
  /**
   * Additional attempts scheduled after failures at this component.
   */
  retries_scheduled?: number;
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
 * What an autoscaling policy did at one component.
 *
 * This interface was referenced by `StationMetrics`'s JSON-Schema
 * via the `definition` "AutoscaleMetrics".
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
 * This interface was referenced by `StationMetrics`'s JSON-Schema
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
 * Physical broker restart counters, independent of request trace retention.
 *
 * This interface was referenced by `StationMetrics`'s JSON-Schema
 * via the `definition` "BrokerRestartMetrics".
 */
export interface BrokerRestartMetrics {
  /**
   * Crash events processed by the engine.
   */
  crashes: number;
  /**
   * Acknowledgements actually ignored after volatile record loss.
   */
  ignored_acks?: number;
  /**
   * Unaccepted broker visits interrupted by crashes.
   */
  interrupted_visits: number;
  /**
   * Retained broker records lost in volatile crashes, not unique processing visits.
   */
  message_losses?: number;
  /**
   * Retained messages at each crash, summed across restarts, not unique jobs.
   */
  message_survivals: number;
  /**
   * Delivered visits that completed processing after their broker record was lost.
   */
  orphaned_completions?: number;
  /**
   * Restart-end events processed; another declared outage can still block admission.
   */
  recoveries: number;
}
/**
 * Full-state evidence for a declared logical read-through cache.
 *
 * This interface was referenced by `StationMetrics`'s JSON-Schema
 * via the `definition` "CacheMetrics".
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
  expired?: number;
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
  ttl_ms?: number | null;
  /**
   * Write-back origin jobs; acceptance is not a durability guarantee.
   */
  write_back?: WriteBackMetrics | null;
  /**
   * Logical write-through population when configured, independent of read-miss accounting.
   */
  write_through?: WriteThroughMetrics | null;
  /**
   * Participating write lookups, including writes to a key not currently cached.
   */
  writes: number;
}
/**
 * Accepted cache writes and the independently observed downstream origin jobs.
 *
 * This interface was referenced by `StationMetrics`'s JSON-Schema
 * via the `definition` "WriteBackMetrics".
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
 * Logical write-through cache population, separate from terminal write outcomes and read misses.
 *
 * This interface was referenced by `StationMetrics`'s JSON-Schema
 * via the `definition` "WriteThroughMetrics".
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
  broker_message_lost?: number;
  /**
   * Calls abandoned at a timed edge with no edge retries left.
   */
  call_timeout?: number;
  /**
   * Calls skipped by open or occupied half-open circuits.
   */
  circuit_open?: number;
  /**
   * Post-processing consumer acknowledgement deadline failures.
   */
  consumer_ack_timeout?: number;
  /**
   * Terminal visibility-lease exhaustion or expired queued component visits.
   */
  consumer_visibility_timeout?: number;
  /**
   * End-to-end deadline failures.
   */
  deadline?: number;
  queue_full: number;
  queue_timeout: number;
  /**
   * Logical reads whose successful-reply threshold became impossible.
   */
  read_quorum_unavailable?: number;
  unavailable: number;
}
/**
 * Rejection causes accumulated independently of retained trace. Scope is the containing metric.
 *
 * This interface was referenced by `StationMetrics`'s JSON-Schema
 * via the `definition` "RejectionCounts".
 */
export interface RejectionCounts1 {
  /**
   * Accepted jobs whose volatile broker record was lost.
   */
  broker_message_lost?: number;
  /**
   * Calls abandoned at a timed edge with no edge retries left.
   */
  call_timeout?: number;
  /**
   * Calls skipped by open or occupied half-open circuits.
   */
  circuit_open?: number;
  /**
   * Post-processing consumer acknowledgement deadline failures.
   */
  consumer_ack_timeout?: number;
  /**
   * Terminal visibility-lease exhaustion or expired queued component visits.
   */
  consumer_visibility_timeout?: number;
  /**
   * End-to-end deadline failures.
   */
  deadline?: number;
  queue_full: number;
  queue_timeout: number;
  /**
   * Logical reads whose successful-reply threshold became impossible.
   */
  read_quorum_unavailable?: number;
  unavailable: number;
}
