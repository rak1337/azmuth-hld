/** GENERATED FILE - DO NOT EDIT. Source: backend/simulation (Rust). Regenerate with cargo run -p azmuth-hld-simulation --example export_trace_schema and pnpm contracts:gen. */

/**
 * Full-state evidence for a declared physical wire at the observation boundary.
 */
export interface LinkMetrics {
  /**
   * Transfer time elapsed but destination arrival is not yet processed at this boundary.
   */
  arrival_pending: number;
  /**
   * Declared finite wire capacity; null means unlimited.
   */
  bandwidth_bytes_per_sec?: number | null;
  /**
   * Serialization slot time occupied inside the observed window.
   */
  busy_ms: number;
  /**
   * Bytes in fully serialized payloads, excluding partial transmissions.
   */
  completed_payload_bytes: number;
  /**
   * Destination arrivals actually processed, including arrivals rejected there.
   */
  deliveries: number;
  /**
   * Requests handed to this wire.
   */
  departures: number;
  /**
   * Source node.
   */
  from: string;
  /**
   * Serialized requests still propagating to the destination.
   */
  propagating: number;
  /**
   * Reverse response channel of a declared caller reads_from connection.
   */
  reply?: boolean | null;
  /**
   * Destination node.
   */
  to: string;
  /**
   * Payload serializations completed, including requests still propagating afterward.
   */
  transmissions_completed: number;
  /**
   * Requests currently serializing.
   */
  transmitting: number;
  /**
   * Serialization occupancy over the observed window; null for unlimited wires.
   */
  utilisation_permille?: number | null;
  /**
   * Requests waiting for a serialization slot at the observation boundary.
   */
  waiting: number;
}
