/**
 * The simulate response, generated from the Rust contract, plus the narrowings only the surface needs.
 *
 * Rust is canonical (ADR-0003). `backend/engine/examples/export_response_schema.rs` writes the whole
 * response as the engine serializes it, and `pnpm contracts:gen` turns that schema into
 * `@azmuth-hld/contracts`' `SimulationContract`. This module only renames those types, makes what the
 * engine echoes read-only, and keeps what a whole-response schema cannot state: reports made before
 * sim-0.4.0 lack the p99 and p99.9 figures, and a completed run always carries its report. Run inputs,
 * station metrics, the trace and the per-feature metrics keep their own generated types, which read the
 * older reports a saved run or study may hold.
 *
 * `sim/contract.test.ts` still checks the field lists against a response recorded from a live
 * `POST /graphs/simulate`, so a recorded fixture that drifts from the engine fails too.
 */

import type * as Contracts from "@azmuth-hld/contracts";
import type { Graph, SimulationContract as Engine } from "@azmuth-hld/contracts";

/** Version of the response contract this module mirrors. */
export const SIMULATION_REPORT_VERSION = "0.1.0";

/** Simulation model version this module was mirrored from. */
export const SIMULATION_MODEL_VERSION = "sim-0.4.0";

/** Path of the simulate route, reached through the dev-server proxy as `/api/...`. */
export const SIMULATE_ENDPOINT = "/api/graphs/simulate";

/** What the boundary decided about a simulate request. */
export type SimulationOutcome = Engine.SimulationOutcome;

/** Stable discriminator for one typed refusal, shared by the simulate and capacity routes. */
export type RefusalCode = Engine.RefusalCode;

/** One validator failure carried through a refusal. */
export type ValidatorFailure = Frozen<Engine.ValidatorFailure>;

/** A typed refusal. It never carries metrics. */
export type Refusal = Frozen<Engine.Refusal>;

/** The transport bounds the service declares, echoed so a run control can state them. */
export type TransportBounds = Frozen<Engine.TransportBounds>;

/** One transport cap that actually bound this request. */
export type AppliedCap = Frozen<Engine.AppliedCap>;

/** How the model treats one node kind. */
export type StationRole = Engine.StationRole;

/** One station: one graph node as the engine modelled it. */
export type ModelStation = Frozen<Engine.Station>;

/** One route out of a station, with the edge that declared it. */
export type ModelRoute = Frozen<Engine.Route>;

/** Run inputs as the engine echoes them. A kind absent from `service_ms` falls back to the default. */
export type RunInputs = Frozen<Contracts.RunInputs>;

/** What the engine echoes is read, never changed, so a generated type's fields and lists are read-only here. */
export type Frozen<T> = { readonly [K in keyof T]: ReadList<T[K]> };
type ReadList<V> = V extends readonly (infer U)[] ? readonly U[] : V;

/** The derived model the run executed. */
export type SimulationModel = Frozen<Omit<Engine.Network, "run">> & { readonly run: RunInputs };

type Available = Extract<Engine.LatencyStats, { status: "available" }>;

/** Latency statistics over completed requests. An empty sample set is unavailable, never zero. */
export type LatencyStats =
  | Extract<Engine.LatencyStats, { status: "unavailable" }>
  // Absent from reports made before sim-0.4.0, which a saved run or study may still hold.
  | Frozen<Omit<Available, "p99_ms" | "p999_ms"> & Partial<Pick<Available, "p99_ms" | "p999_ms">>>;

/** Why a run stopped. */
export type StopReason = Engine.StopReason;

/** Per-station metrics. Every value derives from events the engine processed. */
export type StationMetrics = Readonly<Contracts.StationMetrics>;

/** Network totals and end-to-end metrics. */
export type NetworkMetrics = Frozen<Omit<Engine.NetworkMetrics, "end_to_end_latency">> & { readonly end_to_end_latency: LatencyStats };

/** One declared time bucket. A bucket is a reduction of real events, not a curve. */
export type Bucket = Frozen<Engine.Bucket>;

/** Declared time buckets for one station. */
export type StationSeries = Frozen<Engine.StationSeries>;

/** What a trace event records. */
export type TraceKind = Engine.TraceKind;

/** One entry of the bounded event trace. State fields are the values **after** the event's action. */
// Preserve generated optional metadata; only these always-emitted nullable fields are required.
export type TraceEvent = Contracts.TraceEvent & Required<Pick<Contracts.TraceEvent, "station_latency_ms" | "end_to_end_latency_ms">>;

/** The truncation report. Truncation is never silent. */
export type Truncation = Frozen<Engine.Truncation>;

/** Everything one run reports. */
export type SimulationReport = Frozen<Omit<Engine.SimulationReport, OwnTyped>> & {
  readonly model: SimulationModel;
  readonly stations: readonly StationMetrics[];
  readonly network: NetworkMetrics;
  readonly trace: readonly TraceEvent[];
  readonly circuits?: readonly Contracts.CircuitMetrics[];
  readonly replication?: readonly Contracts.ReplicationMetrics[];
  readonly shards?: readonly Contracts.ShardMetrics[];
  readonly links?: readonly Contracts.LinkMetrics[];
  readonly workloads?: readonly Contracts.WorkloadMetrics[];
};

type OwnTyped = "model" | "stations" | "network" | "trace" | "circuits" | "replication" | "shards" | "links" | "workloads";

/**
 * The single response shape every answered simulate request carries.
 *
 * `result` is present exactly when `outcome` is `completed`; `refusal` exactly when it is not. The
 * answer types below state that, so a surface cannot render metrics from a refusal.
 */
export type SimulationResponse = Frozen<Omit<Engine.SimulationResponse, "refusal" | "result">> & {
  readonly refusal?: Refusal;
  readonly result?: SimulationReport;
};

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
