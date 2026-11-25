/** GENERATED FILE - DO NOT EDIT. Source: backend/simulation (Rust). Regenerate with cargo run -p azmuth-hld-simulation --example export_trace_schema and pnpm contracts:gen. */

/**
 * Outcome of an actual engine cache lookup.
 *
 * This interface was referenced by `TraceEvent`'s JSON-Schema
 * via the `definition` "CacheOutcome".
 */
export type CacheOutcome = "hit" | "bypass" | "miss";
/**
 * Reason an attempt or its post-processing acknowledgement failed.
 *
 * This interface was referenced by `TraceEvent`'s JSON-Schema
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
 * What a trace event records.
 *
 * The serde names are the same strings [`TraceKind::as_str`] returns; a unit test keeps the two from
 * diverging, so a client can key on either.
 *
 * This interface was referenced by `TraceEvent`'s JSON-Schema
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
 * One entry of the bounded event trace.
 *
 * Every field derives from an event the engine processed. `queue_depth` and `busy_servers` are the
 * state **after** the event's action, so a frame rendered between two consecutive events is exact
 * without the client inferring anything.
 */
export interface TraceEvent {
  /**
   * True when this visit is abandoned work: its caller timed out but the work keeps running.
   */
  abandoned?: boolean | null;
  /**
   * First visit of the work the caller abandoned when this call timed out.
   */
  abandoned_request?: number | null;
  /**
   * Scheduled destination arrival, not an observed completion.
   */
  arrival_due_ms?: number | null;
  /**
   * Occupied servers at this station after the event.
   */
  busy_servers: number;
  /**
   * Cache outcome, present only after a declared lookup was executed.
   */
  cache_outcome?: CacheOutcome | null;
  /**
   * One-based send number of a timed edge call; 2 and above are edge retries.
   */
  call_attempt?: number | null;
  /**
   * When the caller gives up on this call: on a route over a timed edge and on its timeout.
   */
  call_timeout_due_ms?: number | null;
  /**
   * True when this reported call was admitted as the circuit recovery probe.
   */
  circuit_probe?: boolean | null;
  /**
   * False for a transit deadline: the emitting station had already completed its visit.
   */
  counts_as_station_rejection?: boolean | null;
  /**
   * This delivered attempt has lost acknowledgement rights.
   */
  delivery_expired?: boolean | null;
  /**
   * Delivered consumer work that remains physical after its broker record was lost.
   */
  delivery_orphaned?: boolean | null;
  /**
   * For a service completion or a journey end: how long this request has been in the system.
   */
  end_to_end_latency_ms?: number | null;
  /**
   * Original unavailable dependency replaced by the actual route destination.
   */
  failover_from?: string | null;
  /**
   * True when this journey-end is a hop-limit closure, not completion of remaining processing.
   */
  hop_limited?: boolean | null;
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
  parent_request?: number | null;
  /**
   * Actual query protocol event/packet evidence.
   */
  query?: QueryTrace | null;
  /**
   * Coordinator identity for a physical query branch; not another ingress journey.
   */
  query_coordinator?: number | null;
  /**
   * Waiting requests at this station after the event.
   */
  queue_depth: number;
  /**
   * Broker retaining this message during a declared redelivery backoff, not a return-wire target.
   */
  redelivery_broker?: string | null;
  /**
   * Present on a rejection event, distinguishing overload from outage failure.
   */
  rejection_reason?: RejectionReason | null;
  /**
   * Request identity.
   */
  request: number;
  /**
   * Available copies required by the logical read visibility barrier.
   */
  required_read_copies?: number | null;
  /**
   * Group primary version captured at this read arrival, when a freshness barrier was requested.
   */
  required_replica_version?: number | null;
  /**
   * Logical copy requirement for a locally committed write, including its primary.
   */
  required_write_copies?: number | null;
  /**
   * Earliest retry or redelivery readiness time; broker outages can defer redelivery.
   */
  retry_due_ms?: number | null;
  /**
   * Identity of a scheduled same-component retry or retained-broker redelivery stage.
   */
  retry_request?: number | null;
  /**
   * Destination selected by the engine for a route event.
   */
  route_to?: string | null;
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
  station_latency_ms?: number | null;
  /**
   * Actual database register key for this visit; absent denotes the default unkeyed register.
   */
  storage_key?: string | null;
  /**
   * Simulated time in whole milliseconds.
   */
  time_ms: number;
  /**
   * Scheduled serialization end; propagation follows without occupying the wire.
   */
  transmission_end_ms?: number | null;
  /**
   * Scheduled serialization start after waiting for shared wire capacity.
   */
  transmission_start_ms?: number | null;
  /**
   * Actual consumer receipt lease deadline, when this visit has one.
   */
  visibility_deadline_ms?: number | null;
  /**
   * Available copies exposing the captured key version at this event, not a future count.
   */
  visible_read_copies?: number | null;
  /**
   * Copies observed at or beyond this key's committed write sequence.
   */
  visible_write_copies?: number | null;
  /**
   * Named workload responsible for this visit, when running a concurrent mix.
   */
  workload_id?: string | null;
  /**
   * Primary commit sequence whose visibility this write is awaiting.
   */
  write_version?: number | null;
}
/**
 * Protocol evidence accompanying query/response trace events.
 *
 * This interface was referenced by `TraceEvent`'s JSON-Schema
 * via the `definition` "QueryTrace".
 */
export interface QueryTrace {
  /**
   * Scheduled packet arrival, distinct from a reported receipt.
   */
  arrival_due_ms?: number | null;
  /**
   * Physical branch identity, absent for group-level events.
   */
  branch?: number | null;
  /**
   * Other endpoint of a packet or reply, absent for group-level events.
   */
  peer?: string | null;
  /**
   * Required successful replies.
   */
  required_replies: number;
  /**
   * Whether this reply or group succeeded.
   */
  success?: boolean | null;
  /**
   * Successful replies observed at this event.
   */
  successful_replies: number;
  /**
   * Scheduled serialization end, absent without a packet.
   */
  transmission_end_ms?: number | null;
  /**
   * Scheduled serialization start, absent without a packet.
   */
  transmission_start_ms?: number | null;
  /**
   * Actual sampled or selected logical register version; not a stored value.
   */
  version?: number | null;
}
