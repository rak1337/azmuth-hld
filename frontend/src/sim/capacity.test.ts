/**
 * The capacity wire contract, held against the engine's own bytes.
 *
 * `fixtures/ui-004-example-capacity.json` is a response recorded from a live `POST /graphs/capacity` on
 * the UI-002 example topology, with the sweep and budgets `CapacityPanel` sends by default. Nothing here
 * invents a value: it walks the recorded response and asserts that this surface's mirror covers every
 * key the engine sent, and that no field exists on the surface that the engine never sends — a figure
 * displayed that does not exist is the failure mode this whole surface exists to avoid.
 */

import { describe, expect, it } from "vitest";

import recorded from "./fixtures/ui-004-example-capacity.json";
import { capacity, type CapacityAttempt } from "./capacityClient";
import {
  CAPACITY_ENDPOINT,
  CAPACITY_REPORT_VERSION,
  type CapacityRequest,
  type CapacityResponse,
} from "./capacityTypes";
import { analysisOf, DEFAULT_CAPACITY_SETTINGS, sweepOf, LOAD_UNITS } from "./capacity/CapacityPanel";
import { defaultRunSettings, toCapacityRunInputs } from "./runInputs";
import { exampleGraph } from "../graph/example";

const response = recorded as unknown as CapacityResponse;

/** Field lists of every shape the response carries, taken from the recorded engine bytes. */
function keysOf(value: object): string[] {
  return Object.keys(value).sort();
}

describe("the recorded capacity response", () => {
  it("is a completed sweep at the report version this surface mirrors", () => {
    expect(response.outcome).toBe("completed");
    expect(response.report_version).toBe(CAPACITY_REPORT_VERSION);
    expect(response.model_version).toBe("sim-0.4.0");
    expect(response.result).toBeDefined();
  });

  it("carries exactly the top-level fields the surface reads, and no more", () => {
    expect(keysOf(response)).toEqual(
      [
        "bounds",
        "caps_applied",
        "contract_version",
        "contract_version_seen",
        "model_version",
        "not_modelled",
        "outcome",
        "report_version",
        "result",
      ].sort(),
    );
  });

  it("carries exactly the bounds the surface reads, and no more", () => {
    expect(keysOf(response.bounds)).toEqual(
      [
        "max_body_bytes",
        "max_buckets",
        "max_duration_ms",
        "max_retained_trace_events",
        "max_scheduled_arrivals",
        "max_sweep_points",
        "max_sweep_scheduled_arrivals",
      ].sort(),
    );
  });

  it("carries exactly the report fields the surface reads, and no more", () => {
    const report = response.result;
    expect(report).toBeDefined();
    if (report === undefined) {
      return;
    }
    expect(keysOf(report)).toEqual(
      [
        "analysis",
        "assumptions",
        "contract_version",
        "graph_id",
        "guidance",
        "headroom",
        "model",
        "model_version",
        "not_modelled",
        "points",
        "revision",
        "run",
        "saturation",
        "seed",
        "summary",
        "sweep",
        "throughput_saturation",
      ].sort(),
    );
  });

  it("carries exactly the per-point and per-station fields the surface reads, and no more", () => {
    const point = response.result?.points[0];
    expect(point).toBeDefined();
    if (point === undefined) {
      return;
    }
    expect(keysOf(point)).toEqual(
      [
        "aggregate_effective_per_hour",
        "complete",
        "conservation_holds",
        "conversion",
        "covered_ms",
        "end_to_end_latency",
        "events_processed",
        "index",
        "ingress_count",
        "load",
        "network",
        "stations",
        "stop",
      ].sort(),
    );
    expect(keysOf(point.conversion)).toEqual(
      ["effective_per_hour", "interval_ms", "requested", "rounding", "unit_ms"].sort(),
    );
    expect(keysOf(point.network)).toEqual(
      ["arrivals", "completed", "ingress_arrivals", "in_system", "rejected", "utilisation_permille"].sort(),
    );
    const station = point.stations[0];
    expect(station).toBeDefined();
    if (station === undefined) {
      return;
    }
    expect(keysOf(station)).toEqual(
      ["arrivals", "completed", "in_system", "max_queue_depth", "rejected", "station", "station_id", "utilisation_permille"].sort(),
    );
  });

  it("carries exactly the analysis and guidance fields the surface reads, and no more", () => {
    const report = response.result;
    expect(report).toBeDefined();
    if (report === undefined) {
      return;
    }
    expect(keysOf(report.analysis)).toEqual(
      ["latency_budget_ms", "rejection_budget", "tolerance_permille", "utilisation_threshold_permille"].sort(),
    );
    expect(keysOf(report.summary)).toEqual(
      ["complete_points", "incomplete_points", "points", "total_scheduled_arrivals"].sort(),
    );
    expect(keysOf(report.model)).toEqual(
      ["assumptions", "ingress", "ingress_ids", "kind_parameters", "not_modelled", "stations"].sort(),
    );
    const station = report.model.stations[0];
    expect(station).toBeDefined();
    if (station === undefined) {
      return;
    }
    expect(keysOf(station)).toEqual(
      ["kind", "parameters", "role", "servers", "service_ms", "station", "station_id"].sort(),
    );
    expect(keysOf(station.parameters)).toEqual(
      ["expressed_as", "kind", "role", "scale_field", "scalable"].sort(),
    );
  });

  it("carries exactly the analysis-result fields the surface reads, and no more", () => {
    const report = response.result;
    expect(report).toBeDefined();
    if (report === undefined) {
      return;
    }
    expect(keysOf(report.saturation)).toEqual(
      [
        "binding_metric",
        "binding_station",
        "definition",
        "interval_ms",
        "load",
        "observed_permille",
        "point_index",
        "status",
        "threshold_permille",
      ].sort(),
    );
    expect(keysOf(report.throughput_saturation)).toEqual(
      [
        "binding_metric",
        "binding_station",
        "definition",
        "interval_ms",
        "load",
        "observed_completed",
        "point_index",
        "previous_completed",
        "status",
      ].sort(),
    );
    expect(keysOf(report.headroom)).toEqual(
      ["definition", "interval_ms", "load", "p95_ms", "point_index", "rejected", "status"].sort(),
    );
    expect(keysOf(report.run)).toEqual(
      [
        "bucket_ms",
        "duration_ms",
        "id",
        "ingress",
        "jitter_ms",
        "max_events",
        "max_hops",
        "max_sim_time_ms",
        "max_trace_events",
        "queue_capacity",
        "seed",
        "service_ms",
      ].sort(),
    );
  });

  it("carries exactly the candidate and projection fields the surface reads, and no more", () => {
    const guidance = response.result?.guidance;
    expect(guidance?.status).toBe("derived");
    if (guidance === undefined || guidance.status !== "derived") {
      return;
    }
    expect(keysOf(guidance)).toEqual(
      [
        "before_permille",
        "binding_kind",
        "binding_metric",
        "binding_station",
        "candidates",
        "definition",
        "inputs",
        "interval_ms",
        "load",
        "point_index",
        "recommended",
        "recommended_reason",
        "status",
        "threshold_permille",
      ].sort(),
    );
    const candidate = guidance.candidates[0];
    expect(candidate).toBeDefined();
    if (candidate === undefined) {
      return;
    }
    expect(keysOf(candidate)).toEqual(
      [
        "change",
        "derivation",
        "expressed_as",
        "expressible_in_contract",
        "from_servers",
        "from_service_ms",
        "note",
        "predicted_utilisation_permille",
        "projection",
        "to_servers",
        "to_service_ms",
      ].sort(),
    );
    expect(keysOf(guidance.inputs)).toEqual(
      ["covered_ms", "offered_work_permille", "parameters", "servers", "service_ms", "station_arrivals"].sort(),
    );
    expect(keysOf(guidance.inputs.parameters)).toEqual(
      ["expressed_as", "kind", "role", "scalable", "scale_field"].sort(),
    );
    const projection = candidate.projection;
    expect(projection).not.toBeNull();
    if (projection === null) {
      return;
    }
    expect(keysOf(projection)).toEqual(
      [
        "clears_threshold",
        "conservation_holds",
        "explanation",
        "improved",
        "observed_completed",
        "observed_p95_ms",
        "observed_rejected",
        "observed_utilisation_permille",
        "verdict",
        "within_tolerance",
      ].sort(),
    );
  });
});

describe("the sweep the panel asks for", () => {
  it("converts to the request shape the route takes, with no arrival interval", () => {
    const request: CapacityRequest = {
      graph: exampleGraph(),
      run: toCapacityRunInputs(defaultRunSettings()),
      sweep: sweepOf(DEFAULT_CAPACITY_SETTINGS),
      analysis: analysisOf(DEFAULT_CAPACITY_SETTINGS),
    };
    expect(Object.keys(request.run).sort()).toEqual(
      [
        "bucket_ms",
        "duration_ms",
        "id",
        "ingress",
        "jitter_ms",
        "max_events",
        "max_hops",
        "max_sim_time_ms",
        "max_trace_events",
        "queue_capacity",
        "seed",
        "service_ms",
      ].sort(),
    );
    // The one deliberate request-shape difference from /graphs/simulate.
    expect(Object.keys(request.run)).not.toContain("arrival_interval_ms");
    expect(request.sweep).toEqual({
      kind: "range",
      start: { value: 10, unit: "per_second" },
      step: { value: 10, unit: "per_second" },
      count: 10,
    });
    expect(request.analysis.utilisation_threshold_permille).toBe(800);
  });

  it("offers exactly the three units the route accepts", () => {
    expect(LOAD_UNITS.map((unit) => unit.value)).toEqual(["per_second", "per_minute", "per_hour"]);
  });

  it("reads a refusal as a refusal and an unreachable service as neither", async () => {
    const refusal = {
      report_version: CAPACITY_REPORT_VERSION,
      outcome: "refused",
      model_version: "sim-0.4.0",
      contract_version: "0.2.0",
      contract_version_seen: "0.2.0",
      bounds: response.bounds,
      caps_applied: [],
      not_modelled: [],
      refusal: { code: "run_input_out_of_bounds", message: "the sweep is empty" },
    };
    const original = globalThis.fetch;
    globalThis.fetch = (() =>
      Promise.resolve(new Response(JSON.stringify(refusal), { status: 200 }))) as typeof fetch;
    const answered = (await capacity({
      graph: exampleGraph(),
      run: toCapacityRunInputs(defaultRunSettings()),
      sweep: sweepOf(DEFAULT_CAPACITY_SETTINGS),
      analysis: analysisOf(DEFAULT_CAPACITY_SETTINGS),
    })) as CapacityAttempt;
    expect(answered.outcome).toBe("refused");
    if (answered.outcome === "refused") {
      expect(answered.refusal.code).toBe("run_input_out_of_bounds");
    }

    globalThis.fetch = (() => Promise.reject(new Error("connection refused"))) as typeof fetch;
    const failed = await capacity({
      graph: exampleGraph(),
      run: toCapacityRunInputs(defaultRunSettings()),
      sweep: sweepOf(DEFAULT_CAPACITY_SETTINGS),
      analysis: analysisOf(DEFAULT_CAPACITY_SETTINGS),
    });
    expect(failed.outcome).toBe("unreachable");
    globalThis.fetch = original;
  });

  it("posts to the capacity route through the dev proxy", () => {
    expect(CAPACITY_ENDPOINT).toBe("/api/graphs/capacity");
  });
});
