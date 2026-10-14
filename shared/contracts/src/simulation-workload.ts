/** GENERATED FILE - DO NOT EDIT. Source: backend/simulation Rust TraceEvent. Regenerate with cargo run -p azmuth-hld-simulation --example export_trace_schema and pnpm contracts:gen. */

/**
 * One workload shares station capacity with every other workload in the same run.
 */
export interface Workload {
  /**
   * Milliseconds between arrivals, at least one.
   */
  arrival_interval_ms: number;
  /**
   * Explicit CDN cache lookups along this workload path.
   */
  cache_rules?: CacheRule[];
  /**
   * Window during which this workload generates arrivals, within the run duration.
   */
  duration_ms: number;
  /**
   * Unique name for trace attribution.
   */
  id: string;
  /**
   * Ordered node IDs; every adjacent pair must be an existing directed route.
   */
  path: string[];
  /**
   * Ordered, non-overlapping rate overrides; omitted means steady traffic.
   */
  traffic_windows?: TrafficWindow[];
}
/**
 * Declared CDN hit probability; hits finish locally, misses follow the wired origin path.
 *
 * This interface was referenced by `Workload`'s JSON-Schema
 * via the `definition` "CacheRule".
 */
export interface CacheRule {
  /**
   * Hit probability in per-mille, from zero to one thousand.
   */
  hit_permille: number;
  /**
   * CDN node on the workload path before its destination.
   */
  node_id: string;
}
/**
 * A half-open traffic interval with an explicit offered rate.
 *
 * This interface was referenced by `Workload`'s JSON-Schema
 * via the `definition` "TrafficWindow".
 */
export interface TrafficWindow {
  /**
   * Milliseconds between arrivals in this window, at least one.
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
