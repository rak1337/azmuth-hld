/**
 * GENERATED FILE - DO NOT EDIT BY HAND.
 *
 * Source of truth: backend/domain (Rust). Regenerate with:
 *   cargo run -p azmuth-hld-domain --example export_schema
 *   pnpm --filter @azmuth-hld/contracts gen
 */

/**
 * Circuit state at the observation boundary.
 *
 * This interface was referenced by `CircuitMetrics`'s JSON-Schema
 * via the `definition` "CircuitPhase".
 */
export type CircuitPhase = "closed" | "open" | "half_open";

/**
 * Full-state evidence for one participating caller/dependency boundary.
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
  retry_after_ms?: number | null;
}
