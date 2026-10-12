/**
 * The capacity response, as a hand-written mirror of the Rust contract.
 *
 * Rust is canonical (ADR-0003). `backend/api/src/capacity.rs` owns the transport shape and
 * `backend/simulation/src/capacity.rs` owns the report; this module mirrors those names and nothing else.
 * It is written out rather than inferred, because a wrong field type here becomes a figure the surface
 * displays that the engine never sent.
 *
 * The mirror is held to the real engine by `sim/capacity.test.ts`, which asserts this module's field
 * lists against a response recorded from a live `POST /graphs/capacity` on the UI-002 example.
 */

import type { Graph, NodeKind } from "@azmuth-hld/contracts";

import type { AppliedCap, LatencyStats, Refusal, SimulationOutcome, StopReason } from "./types";

/** Version of the capacity report this module mirrors. */
export const CAPACITY_REPORT_VERSION = "0.1.0";

/** Path of the capacity route, reached through the dev-server proxy as `/api/...`. */
export const CAPACITY_ENDPOINT = "/api/graphs/capacity";

/** Unit an offered load is declared in. */
export type LoadUnit = "per_second" | "per_minute" | "per_hour";

/** One offered load: a value and the unit it is expressed in. */
export interface LoadRate {
  readonly value: number;
  readonly unit: LoadUnit;
}

/** The conversion of one offered rate into the arrival interval the engine takes. */
export interface RateConversion {
  readonly requested: LoadRate;
  readonly unit_ms: number;
  readonly interval_ms: number;
  readonly effective_per_hour: number;
  readonly rounding: string;
}

/** A declared range of loads, or an explicit list. */
export type LoadSweep =
  | { readonly kind: "range"; readonly start: LoadRate; readonly step: LoadRate; readonly count: number }
  | { readonly kind: "explicit"; readonly loads: readonly LoadRate[] };

/** Which capacity knob a node kind offers, and what changing it means. */
export interface KindCapacity {
  readonly kind: NodeKind;
  readonly role: string;
  readonly scalable: boolean;
  readonly scale_field: string | null;
  readonly expressed_as: string;
}

/** Run inputs a sweep takes: a run without an arrival interval, which each point supplies. */
export interface CapacityRunInputs {
  readonly id: string;
  readonly seed: number;
  readonly duration_ms: number;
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

/** Budgets and thresholds the sweep is judged against. */
export interface AnalysisInputs {
  readonly utilisation_threshold_permille: number;
  readonly latency_budget_ms: number | null;
  readonly rejection_budget: number | null;
  readonly tolerance_permille: number;
}

/** Per-station summary of one swept load. */
export interface PointStation {
  readonly station: number;
  readonly station_id: string;
  readonly utilisation_permille: number | null;
  readonly max_queue_depth: number;
  readonly arrivals: number;
  readonly completed: number;
  readonly rejected: number;
  readonly in_system: number;
}

/** Network totals for one swept load. */
export interface PointNetwork {
  readonly ingress_arrivals: number;
  readonly arrivals: number;
  readonly completed: number;
  readonly rejected: number;
  readonly in_system: number;
  readonly utilisation_permille: number | null;
}

/** Everything one swept load reported. */
export interface LoadPoint {
  readonly index: number;
  readonly load: LoadRate;
  readonly conversion: RateConversion;
  readonly ingress_count: number;
  readonly aggregate_effective_per_hour: number;
  readonly network: PointNetwork;
  readonly stations: readonly PointStation[];
  readonly end_to_end_latency: LatencyStats;
  readonly conservation_holds: boolean;
  readonly complete: boolean;
  readonly stop: StopReason | null;
  readonly covered_ms: number;
  readonly events_processed: number;
}

/** Where a station first exceeds the declared threshold. */
export type Saturation =
  | {
      readonly status: "reached";
      readonly point_index: number;
      readonly load: LoadRate;
      readonly interval_ms: number;
      readonly binding_station: string;
      readonly binding_metric: string;
      readonly observed_permille: number;
      readonly threshold_permille: number;
      readonly definition: string;
    }
  | {
      readonly status: "not_reached";
      readonly threshold_permille: number;
      readonly highest_observed_permille: number;
      readonly definition: string;
    };

/** Where the network stops completing more work as load rises. */
export type ThroughputSaturation =
  | {
      readonly status: "reached";
      readonly point_index: number;
      readonly load: LoadRate;
      readonly interval_ms: number;
      readonly binding_station: string | null;
      readonly binding_metric: string;
      readonly observed_completed: number;
      readonly previous_completed: number;
      readonly definition: string;
    }
  | {
      readonly status: "not_reached";
      readonly highest_observed_completed: number;
      readonly definition: string;
    };

/** The highest swept load inside the declared budgets. */
export type Headroom =
  | {
      readonly status: "found" | "sweep_exhausted";
      readonly point_index: number;
      readonly load: LoadRate;
      readonly interval_ms: number;
      readonly p95_ms: number | null;
      readonly rejected: number;
      readonly definition: string;
    }
  | {
      readonly status: "none_qualified";
      readonly qualifying_points: number;
      readonly definition: string;
    };

/** The re-simulated result of applying one candidate at the binding load. */
export interface Projection {
  readonly observed_utilisation_permille: number | null;
  readonly observed_p95_ms: number | null;
  readonly observed_completed: number;
  readonly observed_rejected: number;
  readonly conservation_holds: boolean;
  readonly improved: boolean;
  readonly clears_threshold: boolean;
  readonly within_tolerance: boolean;
  readonly verdict: string;
  readonly explanation: string;
}

/** One scaling candidate: the smallest change of its kind that clears the threshold. */
export interface Candidate {
  readonly change: string;
  readonly from_servers: number | null;
  readonly to_servers: number | null;
  readonly from_service_ms: number | null;
  readonly to_service_ms: number | null;
  readonly derivation: string;
  readonly predicted_utilisation_permille: number;
  readonly expressible_in_contract: boolean;
  readonly expressed_as: string;
  readonly projection: Projection | null;
  readonly note: string | null;
}

/** Inputs the guidance derived each candidate from. */
export interface GuidanceInputs {
  readonly station_arrivals: number;
  readonly covered_ms: number;
  readonly service_ms: number;
  readonly servers: number;
  readonly offered_work_permille: number;
  readonly parameters: KindCapacity;
}

/** The derived scaling guidance. */
export type Guidance =
  | { readonly status: "not_applicable"; readonly reason: string; readonly definition: string }
  | {
      readonly status: "derived";
      readonly point_index: number;
      readonly load: LoadRate;
      readonly interval_ms: number;
      readonly binding_station: string;
      readonly binding_kind: string;
      readonly binding_metric: string;
      readonly before_permille: number;
      readonly threshold_permille: number;
      readonly inputs: GuidanceInputs;
      readonly candidates: readonly Candidate[];
      readonly recommended: number | null;
      readonly recommended_reason: string;
      readonly definition: string;
    };

/** One station as the capacity report describes the model. */
export interface CapacityStation {
  readonly station: number;
  readonly station_id: string;
  readonly kind: string;
  readonly role: string;
  readonly servers: number;
  readonly service_ms: number;
  readonly parameters: KindCapacity;
}

/** The derived model the sweep executed, as the report echoes it. */
export interface CapacityModel {
  readonly stations: readonly CapacityStation[];
  readonly ingress: readonly number[];
  readonly ingress_ids: readonly string[];
  readonly kind_parameters: readonly KindCapacity[];
  readonly assumptions: readonly string[];
  readonly not_modelled: readonly string[];
}

/** Counts over the sweep, so a caller can see how many points the analysis used. */
export interface SweepSummary {
  readonly points: number;
  readonly complete_points: number;
  readonly incomplete_points: readonly number[];
  readonly total_scheduled_arrivals: number;
}

/** Everything one capacity sweep reports. */
export interface CapacityReport {
  readonly graph_id: string;
  readonly revision: string;
  readonly contract_version: string;
  readonly model_version: string;
  readonly seed: number;
  readonly run: CapacityRunInputs;
  readonly sweep: LoadSweep;
  readonly analysis: AnalysisInputs;
  readonly model: CapacityModel;
  readonly summary: SweepSummary;
  readonly points: readonly LoadPoint[];
  readonly saturation: Saturation;
  readonly throughput_saturation: ThroughputSaturation;
  readonly headroom: Headroom;
  readonly guidance: Guidance;
  readonly assumptions: readonly string[];
  readonly not_modelled: readonly string[];
}

/** The transport bounds the capacity route declares, echoed. */
export interface CapacityBounds {
  readonly max_body_bytes: number;
  readonly max_duration_ms: number;
  readonly max_scheduled_arrivals: number;
  readonly max_sweep_scheduled_arrivals: number;
  readonly max_retained_trace_events: number;
  readonly max_buckets: number;
  readonly max_sweep_points: number;
}

/** The single response shape every answered capacity request carries. */
export interface CapacityResponse {
  readonly report_version: string;
  readonly outcome: SimulationOutcome;
  readonly model_version: string;
  readonly contract_version: string;
  readonly contract_version_seen: string | null;
  readonly bounds: CapacityBounds;
  readonly caps_applied: readonly AppliedCap[];
  readonly not_modelled: readonly string[];
  readonly refusal?: Refusal;
  readonly result?: CapacityReport;
}

/** One request body: the graph to sweep, the run inputs, the sweep and the analysis budgets. */
export interface CapacityRequest {
  readonly graph: Graph;
  readonly run: CapacityRunInputs;
  readonly sweep: LoadSweep;
  readonly analysis: AnalysisInputs;
}
