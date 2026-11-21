/**
 * The capacity response, generated from the Rust contract.
 *
 * Rust is canonical (ADR-0003). `backend/engine/examples/export_response_schema.rs` writes the whole
 * response as the engine serializes it, and `pnpm contracts:gen` turns it into `@azmuth-hld/contracts`'
 * `CapacityContract`. This module renames those types and makes what the engine echoes read-only; the
 * latency figures share `sim/types.ts`' reading, which tolerates reports made before sim-0.4.0.
 *
 * `sim/capacity.test.ts` still checks the field lists against a response recorded from a live
 * `POST /graphs/capacity` on the UI-002 example.
 */

import type { CapacityContract as Engine, Graph } from "@azmuth-hld/contracts";

import type { Frozen, LatencyStats } from "./types";

/** Version of the capacity report this module mirrors. */
export const CAPACITY_REPORT_VERSION = "0.1.0";

/** Path of the capacity route, reached through the dev-server proxy as `/api/...`. */
export const CAPACITY_ENDPOINT = "/api/graphs/capacity";

/** Unit an offered load is declared in. */
export type LoadUnit = Engine.LoadUnit;

/** One offered load: a value and the unit it is expressed in. */
export type LoadRate = Frozen<Engine.LoadRate>;

/** The conversion of one offered rate into the arrival interval the engine takes. */
export type RateConversion = Frozen<Engine.RateConversion>;

/** A declared range of loads, or an explicit list. */
export type LoadSweep = Frozen<Engine.LoadSweep>;

/** Which capacity knob a node kind offers, and what changing it means. */
export type KindCapacity = Frozen<Engine.KindCapacity>;

/** Run inputs a sweep takes: a run without an arrival interval, which each point supplies. */
export type CapacityRunInputs = Frozen<Engine.CapacityRunInputs>;

/** Budgets and thresholds the sweep is judged against. */
export type AnalysisInputs = Frozen<Engine.AnalysisInputs>;

/** Per-station summary of one swept load. */
export type PointStation = Frozen<Engine.PointStation>;

/** Network totals for one swept load. */
export type PointNetwork = Frozen<Engine.PointNetwork>;

/** Everything one swept load reported. */
export type LoadPoint = Frozen<Omit<Engine.LoadPoint, "end_to_end_latency">> & { readonly end_to_end_latency: LatencyStats };

/** Where a station first exceeds the declared threshold. */
export type Saturation = Frozen<Engine.Saturation>;

/** Where the network stops completing more work as load rises. */
export type ThroughputSaturation = Frozen<Engine.ThroughputSaturation>;

/** The highest swept load inside the declared budgets. */
export type Headroom = Frozen<Engine.Headroom>;

/** The re-simulated result of applying one candidate at the binding load. */
export type Projection = Frozen<Engine.Projection>;

/** One scaling candidate: the smallest change of its kind that clears the threshold. */
export type Candidate = Frozen<Engine.Candidate>;

/** Inputs the guidance derived each candidate from. */
export type GuidanceInputs = Frozen<Engine.GuidanceInputs>;

/** The derived scaling guidance. */
export type Guidance = Frozen<Engine.Guidance>;

/** One station as the capacity report describes the model. */
export type CapacityStation = Frozen<Engine.CapacityStation>;

/** The derived model the sweep executed, as the report echoes it. */
export type CapacityModel = Frozen<Engine.CapacityModel>;

/** Counts over the sweep, so a caller can see how many points the analysis used. */
export type SweepSummary = Frozen<Engine.SweepSummary>;

/** Everything one capacity sweep reports. */
export type CapacityReport = Frozen<Omit<Engine.CapacityReport, "points">> & { readonly points: readonly LoadPoint[] };

/** The transport bounds the capacity route declares, echoed. */
export type CapacityBounds = Frozen<Engine.CapacityBounds>;

/** The single response shape every answered capacity request carries. */
export type CapacityResponse = Frozen<Omit<Engine.CapacityResponse, "refusal" | "result">> & {
  readonly refusal?: import("./types").Refusal;
  readonly result?: CapacityReport;
};

/** One request body: the graph to sweep, the run inputs, the sweep and the analysis budgets. */
export interface CapacityRequest {
  readonly graph: Graph;
  readonly run: CapacityRunInputs;
  readonly sweep: LoadSweep;
  readonly analysis: AnalysisInputs;
}
