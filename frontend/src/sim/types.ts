/**
 * Simulation report mirrors, with TraceEvent generated from the Rust contract.
 *
 * Rust is canonical (ADR-0003). `backend/api/src/simulate.rs` owns the transport shape,
 * `backend/simulation/src/network.rs` owns the report shape and `backend/simulation/src/model.rs` owns the
 * model and run-input shapes; this module mirrors those names and nothing else. It is deliberately
 * written out rather than inferred, because a wrong field type here becomes a figure the surface
 * displays that the engine never sent.
 *
 * The mirror is held to the real engine by `sim/contract.test.ts`, which asserts this module's field
 * lists against a response recorded from a live `POST /graphs/simulate` on the UI-002 example topology.
 * A field added to the engine without being added here fails that test; a field added here that the
 * engine does not send fails it too.
 *
 * Every optional field below is optional for one reason only: the engine omits it for that event or
 * that station. Nothing here is optional because the surface might not have a value.
 */

import type { TraceEvent as EngineTraceEvent } from "@azmuth-hld/contracts";
import type { NodeKind } from "@azmuth-hld/contracts";

import type { Graph } from "@azmuth-hld/contracts";

/** Version of the response contract this module mirrors. */
export const SIMULATION_REPORT_VERSION = "0.1.0";

/** Simulation model version this module was mirrored from. */
export const SIMULATION_MODEL_VERSION = "sim-0.3.0";

/** Path of the simulate route, reached through the dev-server proxy as `/api/...`. */
export const SIMULATE_ENDPOINT = "/api/graphs/simulate";

/** What the boundary decided about a simulate request. */
export type SimulationOutcome = "completed" | "refused" | "unparseable";

/** Stable discriminator for one typed refusal. Mirrors `RefusalCode`. */
export type RefusalCode =
  | "validator_rejected"
  | "no_nodes"
  | "no_ingress"
  | "unknown_ingress"
  | "ingress_without_route"
  | "too_many_stations"
  | "too_many_routes"
  | "unresolvable_route"
  | "zero_servers"
  | "too_many_servers"
  | "too_much_ingress"
  | "run_input_out_of_bounds"
  | "duration_over_limit"
  | "arrivals_over_limit"
  | "trace_events_over_limit"
  | "buckets_over_limit"
  | "engine_refused"
  | "unparseable";

/** One validator failure carried through a refusal. */
export interface ValidatorFailure {
  readonly code: string;
  readonly path: string;
}

/** A typed refusal. It never carries metrics. */
export interface Refusal {
  readonly code: RefusalCode;
  readonly message: string;
  readonly field?: string;
  readonly cap?: string;
  readonly limit?: number;
  readonly observed?: number;
  readonly validator_errors?: readonly ValidatorFailure[];
}

/** The transport bounds the service declares, echoed so a run control can state them. */
export interface TransportBounds {
  readonly max_body_bytes: number;
  readonly max_duration_ms: number;
  readonly max_scheduled_arrivals: number;
  readonly max_retained_trace_events: number;
  readonly max_buckets: number;
}

/** One transport cap that actually bound this request. */
export interface AppliedCap {
  readonly cap: string;
  readonly limit: number;
  readonly observed: number;
}

/** How the model treats one node kind. */
export type StationRole = "queueing" | "pass_through";

/** One station: one graph node as the engine modelled it. */
export interface ModelStation {
  readonly id: string;
  readonly kind: string;
  readonly role: StationRole;
  readonly servers: number;
  readonly service_ms: number;
  readonly timeout_ms: number | null;
  readonly retries: number | null;
  readonly backoff_ms: number | null;
  /** Distinct successor station indices, in station order. */
  readonly successors: readonly number[];
  readonly deduplicated_edges: number;
}

/** One route out of a station, with the edge that declared it. */
export interface ModelRoute {
  readonly from: number;
  readonly to: number;
  readonly edge_id: string;
  readonly relationship: string;
  readonly timeout_ms: number | null;
  readonly retries: number | null;
  readonly backoff_ms: number | null;
}

/** Run inputs as the engine echoes them. A kind absent from `service_ms` falls back to the default. */
export interface RunInputs {
  readonly workloads?: readonly import("@azmuth-hld/contracts").Workload[];
  readonly id: string;
  readonly seed: number;
  readonly duration_ms: number;
  readonly arrival_interval_ms: number;
  readonly service_ms: readonly (readonly [NodeKind, number])[];
  readonly jitter_ms: number;
  readonly queue_capacity: number | null;
  readonly ingress: readonly string[];
  readonly bucket_ms: number;
  readonly max_hops: number;
  readonly max_events: number;
  readonly max_sim_time_ms: number;
  readonly max_trace_events: number;
}

/** The derived model the run executed. */
export interface SimulationModel {
  readonly graph_id: string;
  readonly revision: string;
  readonly contract_version: string;
  readonly model_version: string;
  readonly stations: readonly ModelStation[];
  readonly routes: readonly ModelRoute[];
  readonly ingress: readonly number[];
  readonly run: RunInputs;
  readonly deduplicated_edges: number;
  readonly queue_unbounded: boolean;
  readonly ingress_derived: boolean;
  readonly assumptions: readonly string[];
}

/** Latency statistics over completed requests. An empty sample set is unavailable, never zero. */
export type LatencyStats =
  | { readonly status: "unavailable" }
  | {
      readonly status: "available";
      readonly count: number;
      readonly min_ms: number;
      readonly median_ms: number;
      readonly p95_ms: number;
      readonly max_ms: number;
    };

/** Why a run stopped. */
export type StopReason =
  | "duration_reached"
  | "drained"
  | "event_budget_exhausted"
  | "time_budget_exhausted"
  | "cancelled"
  | "bounded";

/** Per-station metrics. Every value derives from events the engine processed. */
export interface StationMetrics {
  readonly station: number;
  readonly station_id: string;
  readonly kind: string;
  readonly servers: number;
  readonly pass_through: boolean;
  readonly arrivals: number;
  readonly completed: number;
  readonly rejected: number;
  readonly in_system: number;
  readonly busy_ms: number;
  readonly capacity_ms: number;
  /** `null` when capacity is zero, which is the case for a pass-through station. */
  readonly utilisation_permille: number | null;
  readonly latency: LatencyStats;
}

/** Network totals and end-to-end metrics. */
export interface NetworkMetrics {
  readonly ingress_arrivals: number;
  readonly arrivals: number;
  readonly completed: number;
  readonly rejected: number;
  readonly in_system: number;
  readonly truncated_journeys: number;
  readonly busy_ms: number;
  readonly capacity_ms: number;
  readonly utilisation_permille: number | null;
  readonly end_to_end_latency: LatencyStats;
}

/** One declared time bucket. A bucket is a reduction of real events, not a curve. */
export interface Bucket {
  readonly index: number;
  readonly start_ms: number;
  readonly end_ms: number;
  readonly mean_queue_depth: number;
  readonly max_queue_depth: number;
  readonly busy_ms: number;
  readonly capacity_ms: number;
  readonly utilisation_permille: number | null;
  readonly arrivals: number;
  readonly completions: number;
  readonly rejections: number;
}

/** Declared time buckets for one station. */
export interface StationSeries {
  readonly station: number;
  readonly station_id: string;
  readonly buckets: readonly Bucket[];
}

/** What a trace event records. */
export type TraceKind =
  | "retry"
  | "arrival"
  | "enqueue"
  | "service_start"
  | "service_end"
  | "rejection"
  | "route"
  | "journey_end";

/** One entry of the bounded event trace. State fields are the values **after** the event's action. */
export type TraceEvent = Omit<Required<EngineTraceEvent>, "parent_request" | "workload_id" | "cache_outcome" | "route_to" | "arrival_due_ms" | "transmission_start_ms" | "transmission_end_ms" | "rejection_reason" | "required_replica_version" | "counts_as_station_rejection" | "retry_request" | "retry_due_ms" | "failover_from" | "circuit_probe"> & Pick<EngineTraceEvent, "parent_request" | "workload_id" | "cache_outcome" | "route_to" | "arrival_due_ms" | "transmission_start_ms" | "transmission_end_ms" | "rejection_reason" | "required_replica_version" | "counts_as_station_rejection" | "retry_request" | "retry_due_ms" | "failover_from" | "circuit_probe">;

/** The truncation report. Truncation is never silent. */
export interface Truncation {
  readonly truncated: boolean;
  readonly kept: number;
  readonly dropped: number;
  readonly total: number;
  readonly first_retained_sequence: number | null;
  readonly last_retained_sequence: number | null;
}

/** Everything one run reports. */
export interface SimulationReport {
  readonly model: SimulationModel;
  readonly stations: readonly StationMetrics[];
  readonly network: NetworkMetrics;
  readonly circuits?: readonly import("@azmuth-hld/contracts").CircuitMetrics[];
  readonly replication?: readonly import("@azmuth-hld/contracts").ReplicationMetrics[];
  readonly shards?: readonly import("@azmuth-hld/contracts").ShardMetrics[];
  readonly links?: readonly import("@azmuth-hld/contracts").LinkMetrics[];
  readonly workloads?: readonly import("@azmuth-hld/contracts").WorkloadMetrics[];
  readonly series: readonly StationSeries[];
  readonly bucket_width_ms: number;
  readonly bucket_count: number;
  readonly trace: readonly TraceEvent[];
  readonly truncation: Truncation;
  readonly stop: StopReason | null;
  readonly covered_ms: number;
  readonly events_processed: number;
}

/**
 * The single response shape every answered simulate request carries.
 *
 * `result` is present exactly when `outcome` is `completed`; `refusal` exactly when it is not. The union
 * below states that, so a surface cannot render metrics from a refusal.
 */
export interface SimulationResponse {
  readonly report_version: string;
  readonly outcome: SimulationOutcome;
  readonly model_version: string;
  readonly contract_version: string;
  readonly contract_version_seen: string | null;
  readonly bounds: TransportBounds;
  readonly caps_applied: readonly AppliedCap[];
  readonly not_modelled: readonly string[];
  readonly refusal?: Refusal;
  readonly result?: SimulationReport;
}

/** One request body: the graph to simulate plus the explicit run inputs. */
export interface SimulateRequest {
  readonly graph: Graph;
  readonly run: RunInputs;
}

/** A completed run, narrowed so its report is never optional. */
export interface CompletedSimulation {
  readonly outcome: "completed";
  readonly response: SimulationResponse;
  readonly report: SimulationReport;
}

/** A request the engine answered without a report. */
export interface RefusedSimulation {
  readonly outcome: "refused" | "unparseable";
  readonly response: SimulationResponse;
  readonly refusal: Refusal;
}

/** The two shapes an answered simulate request can take. */
export type SimulationAnswer = CompletedSimulation | RefusedSimulation;
