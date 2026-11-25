/** GENERATED FILE - DO NOT EDIT. Source: backend/simulation (Rust). Regenerate with cargo run -p azmuth-hld-simulation --example export_trace_schema and pnpm contracts:gen. */

/**
 * Latency statistics over completed requests.
 *
 * This interface was referenced by `WorkloadMetrics`'s JSON-Schema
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
 * Journey totals for one named workload, independent of retained trace coverage.
 */
export interface WorkloadMetrics {
  /**
   * Producer acceptance and subsequent background outcomes, when async handoff was declared.
   */
  async_handoff?: AsyncHandoffMetrics | null;
  /**
   * Timed-out calls re-sent under declared edge retries.
   */
  call_retries?: number;
  /**
   * Calls over timed edges whose timeout passed before the journey returned.
   */
  call_timeouts?: number;
  /**
   * Journeys completed at their path destination.
   */
  completed: number;
  /**
   * Receipt-lease evidence when enabled.
   */
  consumer_visibility?: ConsumerVisibilityMetrics | null;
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
        p999_ms?: number;
        /**
         * Nearest-rank 99th percentile: one request in a hundred is slower.
         */
        p99_ms?: number;
        status: "available";
      };
  /**
   * Route decisions that selected a healthy wired backup.
   */
  failovers?: number;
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
  /**
   * Physical query protocol evidence, independent of logical visibility barriers.
   */
  physical_reads?: PhysicalReadMetrics | null;
  /**
   * Journeys rejected by queue limits, deadlines, unavailability or call timeouts.
   */
  rejected: number;
  rejection_counts?: RejectionCounts;
  /**
   * Additional read attempts actually scheduled, independent of retained trace.
   */
  retries_scheduled?: number;
  /**
   * Pending copy thresholds cancelled by terminal failures other than the workflow deadline.
   */
  write_acks_cancelled?: number;
  /**
   * Pending copy thresholds cancelled by the original journey deadline.
   */
  write_acks_expired?: number;
  /**
   * Locally committed writes whose copy threshold is still pending.
   */
  write_acks_pending?: number;
  /**
   * Locally committed writes that reached the declared threshold, independently of later journey outcome.
   */
  write_acks_satisfied?: number;
}
/**
 * Background work is a phase of the original lifecycle, not a duplicate ingress request.
 *
 * This interface was referenced by `WorkloadMetrics`'s JSON-Schema
 * via the `definition` "AsyncHandoffMetrics".
 */
export interface AsyncHandoffMetrics {
  /**
   * Queue or write-back cache acceptances that acknowledged the producer.
   */
  accepted: number;
  /**
   * Executed restart evidence for the physical broker, shared across its workloads.
   */
  broker_restarts?: BrokerRestartMetrics | null;
  /**
   * Actual accepted broker messages still retained, independent of active delivery attempts.
   * Absent for cache acceptance or older reports; this does not imply crash durability.
   */
  broker_retained?: number | null;
  /**
   * Accepted work that completed its final background stage.
   */
  completed: number;
  /**
   * Acknowledgement stages are independent of processing and producer acceptance.
   */
  consumer_ack?: ConsumerAckMetrics | null;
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
        p999_ms?: number;
        /**
         * Nearest-rank 99th percentile: one request in a hundred is slower.
         */
        p99_ms?: number;
        status: "available";
      };
  /**
   * Accepted work that subsequently failed, including workflow deadlines.
   */
  rejected: number;
}
/**
 * Physical broker restart counters, independent of request trace retention.
 *
 * This interface was referenced by `WorkloadMetrics`'s JSON-Schema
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
 * Logical broker acknowledgement outcomes, independent of worker occupancy.
 *
 * This interface was referenced by `WorkloadMetrics`'s JSON-Schema
 * via the `definition` "ConsumerAckMetrics".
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
  lost?: number;
  /**
   * Consumer processing completed but acknowledgement has not been recorded.
   */
  pending: number;
  /**
   * Additional broker deliveries scheduled for retained messages, not new ingress jobs.
   */
  redeliveries?: number;
  /**
   * Acknowledgements that missed their separate post-processing budget.
   */
  timed_out?: number;
}
/**
 * Receipt-lease outcomes, separate from original jobs and post-processing ACK budgets.
 *
 * This interface was referenced by `WorkloadMetrics`'s JSON-Schema
 * via the `definition` "ConsumerVisibilityMetrics".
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
 * Observed physical query protocol counters, independent of retained trace coverage.
 *
 * This interface was referenced by `WorkloadMetrics`'s JSON-Schema
 * via the `definition` "PhysicalReadMetrics".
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
 * This interface was referenced by `WorkloadMetrics`'s JSON-Schema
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
