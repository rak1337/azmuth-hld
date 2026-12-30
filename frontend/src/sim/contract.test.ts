/**
 * The wire contract, held against the engine's own bytes.
 *
 * `fixtures/ui-002-example-simulate.json` is a response recorded from a live
 * `POST /graphs/simulate` on the UI-002 example topology (`backend/api/tests/fixtures/ui-002-example.json`)
 * with the run inputs the API's own end-to-end test uses. Nothing in this test invents a value: it checks
 * that the figures the surface derives from that response are the engine's figures. Which fields exist is
 * not checked here: the types come from the Rust contract, and CI's schema and contract gates hold them.
 */

import { describe, expect, it } from "vitest";

import recorded from "./fixtures/ui-002-example-simulate.json";
import {
  engineBottleneck,
  MAX_DRAWN_PARTICLES,
  buildFrame,
  buildFrameIndex,
  derivedIngress,
} from "./frame";
import { RUN_INPUT_FIELD_LABELS } from "./client";
import { SIMULATION_REPORT_VERSION, type SimulationResponse } from "./types";

const response = recorded as unknown as SimulationResponse;

describe("the recorded response", () => {
  it("is a completed run at the contract version this surface mirrors", () => {
    expect(response.outcome).toBe("completed");
    expect(response.report_version).toBe(SIMULATION_REPORT_VERSION);
    expect(response.model_version).toBe("sim-0.4.0");
    expect(response.result).toBeDefined();
  });

  it("names a field label for every refusal field the engine can name", () => {
    // The refusal panel renders the engine's `field`; a run input the engine can refuse must have a
    // human name here, or the panel would show a raw wire name.
    for (const field of [
      "duration_ms",
      "arrival_interval_ms",
      "seed",
      "jitter_ms",
      "queue_capacity",
      "bucket_ms",
      "max_hops",
      "max_events",
      "max_sim_time_ms",
      "max_trace_events",
    ]) {
      expect(RUN_INPUT_FIELD_LABELS[field], field).toBeDefined();
    }
  });
});

describe("the frame against the recorded trace", () => {
  const result = response.result;
  if (result === undefined) {
    throw new Error("the fixture must hold a completed run");
  }
  const index = buildFrameIndex(result);

  it("reconstructs every route as a hop whose destination the next arrival confirms", () => {
    // The engine routes a completion with a `route` event and schedules the destination's `arrival`
    // under a new identity. Every hop the frame derives must therefore be confirmed by an arrival the
    // trace itself reports, for the same request, with the same destination.
    const routes = result.trace.filter((event) => event.kind === "route");
    expect(routes.length).toBeGreaterThan(0);
    expect(index.hops.length).toBe(routes.length);
    for (const hop of index.hops) {
      // The arriving leg carries a new request identity: that is the engine's own behaviour, and the
      // hop records which identity the destination's arrival event carries.
      expect(hop.arrivalRequest).not.toBe(hop.request);
      const arrival = result.trace.find(
        (event) => event.kind === "arrival" && event.request === hop.arrivalRequest && event.time_ms === hop.endMs,
      );
      expect(arrival, `hop of request ${String(hop.request)}`).toBeDefined();
      if (arrival !== undefined) {
        expect(arrival.station_id).toBe(hop.toStationId);
        expect(arrival.station).toBe(hop.toIndex);
      }
    }
  });

  it("derives the bottleneck from aggregates and agrees with the engine's own rule", () => {
    // The engine breaks a tie on the lower station index. Reproducing that here would be a second rule,
    // so this asserts the property instead: no station beats the reported one on the reported metric.
    const bottleneck = engineBottleneck(result);
    expect(bottleneck).not.toBeNull();
    if (bottleneck === null) {
      return;
    }
    for (const station of result.stations) {
      if (station.utilisation_permille === null) {
        expect(station.pass_through).toBe(true);
        continue;
      }
      expect(station.utilisation_permille).toBeLessThanOrEqual(bottleneck.utilisation_permille ?? 0);
    }
  });

  it("never lets a frame-derived queue depth exceed the engine's own bucket maximum", () => {
    // The bucket maximum is an aggregate over the bucket; the frame reads one instant inside it. The
    // frame may therefore be lower, and must never be higher, or the frame would be inventing load.
    for (const series of result.series) {
      for (const bucket of series.buckets) {
        for (const time of [bucket.start_ms, bucket.end_ms]) {
          const frame = buildFrame(index, time);
          const station = frame.stations.find((candidate) => candidate.id === series.station_id);
          expect(station, series.station_id).toBeDefined();
          if (station !== undefined) {
            expect(station.queueDepth, `${series.station_id} at ${String(time)} ms`).toBeLessThanOrEqual(
              bucket.max_queue_depth,
            );
            expect(station.busyServers, `${series.station_id} at ${String(time)} ms`).toBeLessThanOrEqual(
              station.servers,
            );
          }
        }
      }
    }
  });

  it("caps the particles it hands to a drawing surface, and says how many it did not draw", () => {
    // On this fixture nothing is capped; the field is what keeps a larger run honest rather than quiet.
    const frame = buildFrame(index, 500);
    expect(frame.particleCount).toBeLessThan(MAX_DRAWN_PARTICLES);
    expect(frame.particlesNotDrawn).toBe(0);
  });
});

describe("derived ingress", () => {
  it("names the components no relationship targets, in document order", () => {
    const ingress = derivedIngress({
      schema_version: "0.1.0",
      graph_id: "graph-ingress-test",
      revision: "rev-0001",
      nodes: [
        { id: "a", kind: "service", label: "A", configuration: {} },
        { id: "b", kind: "service", label: "B", configuration: {} },
        { id: "c", kind: "database", label: "C", configuration: {} },
      ],
      edges: [
        { id: "e1", source: "a", target: "c", relationship: "reads_from" },
        { id: "e2", source: "b", target: "c", relationship: "reads_from" },
      ],
      provenance: {},
    });
    expect(ingress).toEqual(["a", "b"]);
  });
});
