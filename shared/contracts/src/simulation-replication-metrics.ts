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
   * At most twenty keys in lexical order. Whole-replica read totals cover all keys.
   */
  keys?: KeyVisibility[];
  /**
   * Distinct keys with committed versions or sampled replica reads, when keyed studies participate.
   */
  keys_total?: number | null;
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
 * This interface was referenced by `ReplicationMetrics`'s JSON-Schema
 * via the `definition` "KeyVisibility".
 */
export interface KeyVisibility {
  /**
   * Null denotes the default register used by workloads without a database key.
   */
  key?: string | null;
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
