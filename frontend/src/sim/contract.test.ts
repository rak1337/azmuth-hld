/**
 * The wire contract, held against the engine's own bytes.
 *
 * `fixtures/ui-002-example-simulate.json` is a response recorded from a live
 * `POST /graphs/simulate` on the UI-002 example topology (`backend/api/tests/fixtures/ui-002-example.json`)
 * with the run inputs the API's own end-to-end test uses. Nothing in this test invents a value: it walks
 * the recorded response and asserts that this surface's view of the shape covers every key the engine
 * sent, and that the figures the surface relies on are the engine's figures.
 *
 * Two failures this test exists to catch:
 *
 * - the engine gains a field and the surface silently drops it (a hole in observation completeness);
 * - the surface gains a field the engine never sends (a figure displayed that does not exist).
 */

import { describe, expect, it } from "vitest";

import recorded from "./fixtures/ui-002-example-simulate.json";
import {
  engineBottleneck,
  MAX_DRAWN_PARTICLES,
  buildFrame,
  buildFrameIndex,
  derivedIngress,
  stationMetrics,
  stationSeries,
  traceKindCounts,
  utilisationBand,
} from "./frame";
import { RUN_INPUT_FIELD_LABELS } from "./client";
import { SIMULATION_REPORT_VERSION, type SimulationResponse } from "./types";

const response = recorded as unknown as SimulationResponse;

/** Field lists of every shape the response carries, taken from the recorded engine bytes. */
function keysOf(value: object): string[] {
  return Object.keys(value).sort();
}

describe("the recorded response", () => {
  it("is a completed run at the contract version this surface mirrors", () => {
    expect(response.outcome).toBe("completed");
    expect(response.report_version).toBe(SIMULATION_REPORT_VERSION);
    expect(response.model_version).toBe("sim-0.3.0");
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

  it("carries exactly the result fields the surface reads, and no more", () => {
    const result = response.result;
    expect(result).toBeDefined();
    if (result === undefined) {
      return;
    }
    expect(keysOf(result)).toEqual(
      [
        "bucket_count",
        "bucket_width_ms",
        "covered_ms",
        "events_processed",
        "model",
        "network",
        "series",
        "stations",
        "stop",
        "trace",
        "truncation",
      ].sort(),
    );
  });

  it("carries exactly the model fields the surface reads, and no more", () => {
    const model = response.result?.model;
    expect(model).toBeDefined();
    if (model === undefined) {
      return;
    }
    expect(keysOf(model)).toEqual(
      [
        "assumptions",
        "contract_version",
        "deduplicated_edges",
        "graph_id",
        "ingress",
        "ingress_derived",
        "model_version",
        "queue_unbounded",
        "revision",
        "routes",
        "run",
        "stations",
      ].sort(),
    );
  });

  it("carries exactly the per-station and per-event fields the surface reads, and no more", () => {
    const result = response.result;
    expect(result).toBeDefined();
    if (result === undefined) {
      return;
    }
    const station = result.stations[0];
    const bucket = result.series[0]?.buckets[0];
    const event = result.trace[0];
    expect(station).toBeDefined();
    expect(bucket).toBeDefined();
    expect(event).toBeDefined();
    if (station === undefined || bucket === undefined || event === undefined) {
      return;
    }
    expect(keysOf(station)).toEqual(
      [
        "arrivals",
        "busy_ms",
        "capacity_ms",
        "completed",
        "in_system",
        "kind",
        "latency",
        "pass_through",
        "rejected",
        "servers",
        "station",
        "station_id",
        "utilisation_permille",
      ].sort(),
    );
    expect(keysOf(bucket)).toEqual(
      [
        "arrivals",
        "busy_ms",
        "capacity_ms",
        "completions",
        "end_ms",
        "index",
        "max_queue_depth",
        "mean_queue_depth",
        "rejections",
        "start_ms",
        "utilisation_permille",
      ].sort(),
    );
    expect(keysOf(event)).toEqual(
      [
        "busy_servers",
        "end_to_end_latency_ms",
        "kind",
        "queue_depth",
        "parent_request",
        "request",
        "sequence",
        "station",
        "station_id",
        "station_latency_ms",
        "time_ms",
      ].sort(),
    );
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

  it("reports the run the packet describes: primary is the bottleneck at 969 per-mille", () => {
    const result = response.result;
    expect(result).toBeDefined();
    if (result === undefined) {
      return;
    }
    const bottleneck = engineBottleneck(result);
    expect(bottleneck?.station_id).toBe("primary");
    expect(bottleneck?.utilisation_permille).toBe(969);
    // The pass-through station has no capacity, so its utilisation is unavailable rather than zero.
    const cdn = stationMetrics(result, "cdn");
    expect(cdn?.utilisation_permille).toBeNull();
    expect(utilisationBand(cdn?.utilisation_permille ?? null)).toBe("unavailable");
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

  it("reconstructs a hop's departure from the source's own last event", () => {
    for (const hop of index.hops) {
      const departure = result.trace.find(
        (event) =>
          event.kind === "route" &&
          event.request === hop.request &&
          event.station === hop.fromIndex &&
          event.time_ms === hop.startMs,
      );
      expect(departure, `departure of request ${String(hop.request)}`).toBeDefined();
    }
  });

  it("derives the same in-system count at the covered boundary as the network aggregate", () => {
    const frame = buildFrame(index, result.covered_ms);
    expect(frame.inSystem).toBe(result.network.in_system);
    expect(frame.rejectionsSeen).toBe(result.network.rejected);
  });

  it("derives per-station arrivals from the trace that match the per-station aggregate", () => {
    for (const station of result.stations) {
      const derived = result.trace.filter(
        (event) => event.kind === "arrival" && event.station_id === station.station_id,
      ).length;
      expect(derived, station.station_id).toBe(station.arrivals);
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

  it("reads the station's own series and metrics rather than recomputing them", () => {
    const series = stationSeries(result, "primary");
    expect(series?.buckets.length).toBe(result.bucket_count);
    expect(series?.buckets[0]?.capacity_ms).toBe(100);
    const metrics = stationMetrics(result, "primary");
    expect(metrics?.latency).toMatchObject({ status: "available", count: 32 });
  });

  it("counts every trace kind the engine emits", () => {
    const counts = traceKindCounts(index);
    const total = Object.values(counts).reduce((sum, value) => sum + value, 0);
    expect(total).toBe(result.trace.length);
    // Counts are read from the trace, not from aggregates: the two are different quantities.
    const passThroughCompletions = result.trace.filter((event) => event.kind === "service_end").length;
    expect(passThroughCompletions).toBeGreaterThan(
      result.stations.reduce((sum, station) => sum + station.completed, 0) - passThroughCompletions,
    );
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
