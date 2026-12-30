/**
 * The capacity request this surface sends, and the version of the response it reads.
 *
 * `fixtures/ui-004-example-capacity.json` is a response recorded from a live `POST /graphs/capacity`.
 * Its field lists are not checked here: the types come from the Rust contract, and CI's schema and
 * contract gates fail when the two part ways.
 */

import { describe, expect, it } from "vitest";

import recorded from "./fixtures/ui-004-example-capacity.json";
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

describe("the recorded capacity response", () => {
  it("is a completed sweep at the report version this surface mirrors", () => {
    expect(response.outcome).toBe("completed");
    expect(response.report_version).toBe(CAPACITY_REPORT_VERSION);
    expect(response.model_version).toBe("sim-0.4.0");
    expect(response.result).toBeDefined();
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
  });

  it("offers exactly the three units the route accepts", () => {
    expect(LOAD_UNITS.map((unit) => unit.value)).toEqual(["per_second", "per_minute", "per_hour"]);
  });

  it("posts to the capacity route through the dev proxy", () => {
    expect(CAPACITY_ENDPOINT).toBe("/api/graphs/capacity");
  });
});
