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
}
