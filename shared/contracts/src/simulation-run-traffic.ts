/** GENERATED FILE - DO NOT EDIT. Source: backend/simulation (Rust). Regenerate with cargo run -p azmuth-hld-simulation --example export_trace_schema and pnpm contracts:gen. */

/**
 * How arrivals are spaced at each ingress and in each workload segment.
 *
 * This interface was referenced by `RunTraffic`'s JSON-Schema
 * via the `definition` "ArrivalProcess".
 */
export type ArrivalProcess = "even" | "random";

/**
 * The traffic and scaling run inputs, exported together so the browser types come from Rust.
 */
export interface RunTraffic {
  arrival_process: ArrivalProcess;
  autoscaling: AutoscalePolicy[];
  slow_tail?: SlowTail | null;
}
/**
 * A target-tracking instance policy for one component.
 *
 * Every `interval_ms` the engine measures the component's utilisation over the last interval and asks
 * for `ceil(active * utilisation / target)` instances, bounded by `min` and `max`. New instances take
 * `warmup_ms` before they serve; surplus instances retire as soon as they are idle.
 *
 * This interface was referenced by `RunTraffic`'s JSON-Schema
 * via the `definition` "AutoscalePolicy".
 */
export interface AutoscalePolicy {
  /**
   * How often the policy measures and decides, in milliseconds.
   */
  interval_ms: number;
  /**
   * Most instances allowed.
   */
  max_servers: number;
  /**
   * Fewest instances kept running.
   */
  min_servers: number;
  /**
   * Component that scales; a service, worker or other non-database queueing component.
   */
  node_id: string;
  /**
   * Utilisation the policy aims for, in permille (100 to 1000).
   */
  target_utilisation_permille: number;
  /**
   * Time from deciding to add an instance until it serves, in milliseconds.
   */
  warmup_ms: number;
}
/**
 * A share of services that run `factor` times longer than declared, drawn independently per service.
 *
 * It stands for the pauses, cold paths and slow queries that make a real p99 far worse than a median.
 *
 * This interface was referenced by `RunTraffic`'s JSON-Schema
 * via the `definition` "SlowTail".
 */
export interface SlowTail {
  /**
   * How many times longer a slow service takes (2 to 100).
   */
  factor: number;
  /**
   * Share of services that are slow, in permille (1 to 500).
   */
  permille: number;
}
