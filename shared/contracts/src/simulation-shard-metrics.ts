/** GENERATED FILE - DO NOT EDIT. Source: backend/simulation (Rust). Regenerate with cargo run -p azmuth-hld-simulation --example export_trace_schema and pnpm contracts:gen. */

/**
 * Full-state evidence for one database processing lane.
 */
export interface ShardMetrics {
  /**
   * Actual service occupancy clipped to observation.
   */
  busy_ms: number;
  /**
   * Key-bound requests ready for service but held by an occupied lane, outside an outage.
   */
  capacity_waiting?: number;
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
  utilisation_permille?: number | null;
}
