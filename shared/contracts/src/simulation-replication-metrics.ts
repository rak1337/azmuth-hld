/** GENERATED FILE - DO NOT EDIT. Source: backend/simulation (Rust). Regenerate with cargo run -p azmuth-hld-simulation --example export_trace_schema and pnpm contracts:gen. */

/**
 * Visibility and read observations for one declared logical replica.
 */
export interface ReplicationMetrics {
  /**
   * Update events actually applied, including superseded versions.
   */
  applied_updates: number;
  /**
   * Declared fixed visibility delay.
   */
  lag_ms: number;
  /**
   * Primary component.
   */
  primary: string;
  /**
   * Latest committed version at the observation boundary.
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
   * Latest applied replica version at the observation boundary.
   */
  replica_version: number;
  /**
   * Reads whose replica version was behind the primary at service completion.
   */
  stale_reads: number;
}
