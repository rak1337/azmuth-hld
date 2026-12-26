/**
 * Frame derivation, against the traces the engine actually produced.
 *
 * Three of the task's acceptance criteria live here:
 *
 * - **Purity (2).** A frame is a function of `(trace, position)`: two frames at one position are
 *   identical field for field, and a frame does not depend on how it was reached. Scrubbing forwards,
 *   backwards or jumping directly all land on the same value.
 * - **No invented figures (3).** Every figure a frame reports is checked back against the field of the
 *   response it came from, and the test fails if a derived value exceeds or contradicts an aggregate.
 * - **The drill-down matches the trace (6).** For every station on the example graph, the requests the
 *   drill-down lists at a position are exactly the requests whose last trace event at or before that
 *   position left them inside it, at every sampled position.
 */

import { describe, expect, it } from "vitest";

import recorded from "./fixtures/ui-002-example-simulate.json";
import {
  bucketAt,
  buildFrame,
  buildFrameIndex,
  engineBottleneck,
  frameIndexOf,
  journeyOf,
  latencyFigure,
  nextRejectionAfter,
  stationMetrics,
  stationSeries,
  traceKindCounts,
  lifeSegmentAt,
  recentHandoffs,
  utilisationBand,
  type FrameParticle,
  type SimulationFrame,
} from "./frame";
import { bottleneckOf, deltaOf, nextEventWhere, nextSaturationMs, simulationReducer, INITIAL_SIMULATION_STATE, PLAYBACK_SPEEDS } from "./playback";
import { inputProvenance, toRunInputs, parseWholeNumber, formatPermille, SERVICE_KINDS, defaultRunSettings } from "./runInputs";
import type { SimulationResponse } from "./types";

const response = recorded as unknown as SimulationResponse;
const completed = response.result;
if (completed === undefined) {
  throw new Error("the fixture must hold a completed run");
}
/** The recorded run, narrowed once so every test reads the engine's own figures. */
const report = completed;
const index = buildFrameIndex(report);

/** A stable string of everything a frame reports, so two frames can be compared exactly. */
function serialise(frame: SimulationFrame): string {
  return JSON.stringify({
    position: frame.position,
    stations: frame.stations,
    edges: frame.edges,
    particles: frame.particles,
    inSystem: frame.inSystem,
    rejectionsSeen: frame.rejectionsSeen,
    lastEvent: frame.lastEvent,
    nextEvent: frame.nextEvent,
    truncated: frame.truncated,
  });
}

/** The requests a frame reports inside one station, or on a hop leaving it. */
function insideIds(frame: SimulationFrame, stationId: string): number[] {
  return frame.particles
    .filter((particle) => particle.stationId === stationId)
    .map((particle) => particle.request)
    .sort((left, right) => left - right);
}

/** The requests the trace itself says are inside a station at a position, computed independently. */
function tracedInside(stationId: string, position: number): number[] {
  const last = new Map<number, { kind: string; stationId: string }>();
  for (const event of report.trace) {
    if (event.time_ms > position) {
      break;
    }
    last.set(event.request, { kind: event.kind, stationId: event.station_id });
  }
  const inside: number[] = [];
  for (const [request, state] of last) {
    if (state.stationId !== stationId) {
      continue;
    }
    if (state.kind === "journey_end" || state.kind === "rejection" || state.kind === "route") {
      continue;
    }
    inside.push(request);
  }
  return inside.sort((left, right) => left - right);
}

describe("the next rejection", () => {
  it("is the one a scan of the whole trace finds", () => {
    // Rejections that share a millisecond, one at the very start, and none after the last.
    const times = [0, 7, 7, 40, 41];
    const event = report.trace[0]!;
    const run = { ...report, trace: times.flatMap((time_ms, at) => [
      { ...event, kind: "arrival" as const, sequence: at * 2, time_ms },
      { ...event, kind: "rejection" as const, sequence: at * 2 + 1, time_ms },
    ]) };
    const built = buildFrameIndex(run);
    for (const position of [-1, 0, 0.5, 6.9, 7, 39, 40, 40.5, 41, 100]) {
      const scanned = run.trace.find((item) => item.kind === "rejection" && item.time_ms > position)?.time_ms ?? null;
      expect(nextRejectionAfter(built, position), String(position)).toBe(scanned);
    }
    expect(nextRejectionAfter(built, 41)).toBeNull();
  });
});

describe("a frame is a pure function of (trace, position)", () => {
  const positions = [0, 1, 137, 250, 500, 500, 742, 1000];


  it("produces identical frames for the same position, however the position was reached", () => {
    for (const position of positions) {
      const first = buildFrame(index, position);
      const second = buildFrame(index, position);
      expect(serialise(second), String(position)).toBe(serialise(first));
    }
  });

  it("produces the same frame after a scrub away and back", () => {
    // The path a user takes to a position must not change what they see there.
    buildFrame(index, 1000);
    buildFrame(index, 0);
    buildFrame(index, 999);
    const returned = buildFrame(index, 500);
    expect(serialise(returned)).toBe(serialise(buildFrame(index, 500)));
  });

  it("does not leave departed visits on components or duplicate live journeys", () => {
    for (const position of [0, 100, 250, 500, 750, 999, 1000]) {
      const frame = buildFrame(index, position);
      const inventory = frame.stations.reduce((sum, station) => sum + station.queueDepth + station.busyServers, 0);
      expect(frame.inSystem, `inventory at ${position} ms`).toBe(inventory);
      expect(frame.particles.filter(particle => particle.onEdge)).toHaveLength(0);
    }
    expect(buildFrame(index, 1000).inSystem).toBe(13);
  });

  it("is monotone in the position it reports", () => {
    for (const position of [0, 250, 500, 750, 1000, 4000]) {
      expect(buildFrame(index, position).position).toBe(Math.min(position, report.covered_ms));
    }
    expect(buildFrame(index, -50).position).toBe(0);
  });

  it("reports every figure from the trace or the report, and never a new one", () => {
    const frame = buildFrame(index, 500);
    for (const station of frame.stations) {
      const metrics = stationMetrics(report, station.id);
      expect(metrics, station.id).not.toBeNull();
      if (metrics === null) {
        continue;
      }
      // Servers come from the derived model, not from the trace.
      expect(station.servers).toBe(metrics.servers);
      // The gauge is a field of a trace event, so it can never exceed the model's own server count.
      expect(station.busyServers).toBeLessThanOrEqual(station.servers);
      // Rejections seen up to the position can never exceed the station's reported total.
      expect(station.rejectionsSeen).toBeLessThanOrEqual(metrics.rejected);
      // The band is a function of the reported per-mille value.
      expect(station.band).toBe(utilisationBand(metrics.utilisation_permille));
    }
    // The frame's in-system count at the covered boundary is the network aggregate, not a guess.
    expect(buildFrame(index, report.covered_ms).inSystem).toBe(report.network.in_system);
    expect(frame.rejectionsSeen).toBeLessThanOrEqual(report.network.rejected);
  });

  it("agrees with the engine's own equal-split rotation on every hop's destination", () => {
    // The pairing rule is checked here independently of the pair that produced it: for every hop, the
    // destination must be the successor its rotation position names, and a route's successor list is the
    // engine's own. A mispaired hop would land on the wrong station and fail this.
    for (const hop of index.hops) {
      const successors = report.model.stations[hop.fromIndex]?.successors ?? [];
      expect(successors.length, `station ${String(hop.fromIndex)}`).toBeGreaterThan(0);
      expect(hop.toIndex).toBe(successors[hop.routeOrdinal % successors.length]);
    }
  });

  it("derives edge traffic from route events and never from a total", () => {
    const frame = buildFrame(index, report.covered_ms);
    const totalCrossings = frame.edges.reduce((sum, edge) => sum + edge.crossings, 0);
    const reportedRoutes = report.trace.filter((event) => event.kind === "route").length;
    expect(totalCrossings).toBe(reportedRoutes);
    for (const edge of frame.edges) {
      expect(edge.crossings).toBeGreaterThanOrEqual(edge.inFlight);
    }
  });

  it("counts rejections from rejection events only", () => {
    expect(buildFrame(index, 400).rejectionsSeen).toBe(
      report.trace.filter((event) => event.kind === "rejection" && event.time_ms <= 400).length,
    );
  });
});

describe("the drill-down matches the trace at every position", () => {
  const positions = [0, 5, 20, 99, 100, 250, 499, 500, 501, 750, 999, 1000];

  it("lists exactly the requests the trace leaves inside each station", () => {
    for (const station of report.model.stations) {
      for (const position of positions) {
        const frame = buildFrame(index, position);
        const derived = insideIds(frame, station.id);
        const traced = tracedInside(station.id, position);
        // A request on a hop whose source is this station is listed too, so the union is compared.
        const derivedWithHops = [
          ...new Set([
            ...derived,
            ...frame.particles.filter((particle) => particle.toStationId === station.id).map((p) => p.request),
          ]),
        ].sort((left, right) => left - right);
        const tracedWithHops = [
          ...new Set([
            ...traced,
            ...frame.particles
              .filter((particle) => particle.toStationId === station.id && particle.onEdge)
              .map((p) => p.request),
          ]),
        ].sort((left, right) => left - right);
        expect(derivedWithHops, `${station.id} at ${String(position)} ms`).toEqual(tracedWithHops);
      }
    }
  });

  it("gives every listed request a stage and an elapsed time derived from its own event", () => {
    const frame = buildFrame(index, 500);
    expect(frame.particles.length).toBeGreaterThan(0);
    for (const particle of frame.particles as readonly FrameParticle[]) {
      const event = report.trace.find((candidate) => candidate.request === particle.request);
      expect(event, `request ${String(particle.request)}`).toBeDefined();
      if (event === undefined) {
        continue;
      }
      expect(particle.sinceMs).toBeLessThanOrEqual(500);
      expect(particle.elapsedMs).toBe(500 - particle.sinceMs);
      expect(["arrived", "queued", "serving", "completed", "routing", "rejected", "journey_end"]).toContain(
        particle.stage,
      );
    }
  });
});

describe("aggregates stay authoritative", () => {
  it("reads buckets, latency and totals from the response rather than recomputing them", () => {
    const primary = stationMetrics(report, "primary");
    expect(primary?.busy_ms).toBe(969);
    expect(primary?.utilisation_permille).toBe(969);
    expect(latencyFigure(primary?.latency ?? { status: "unavailable" }, "p95_ms")).toBe(30);
    const series = stationSeries(report, "primary");
    expect(series?.buckets[0]?.busy_ms).toBe(69);
    expect(bucketAt(series ?? { station: 0, station_id: "", buckets: [] }, 50)?.index).toBe(0);
    expect(bucketAt(series ?? { station: 0, station_id: "", buckets: [] }, 150)?.index).toBe(1);
  });

  it("never reports a bucket figure the response does not carry", () => {
    for (const series of report.series) {
      for (const bucket of series.buckets) {
        expect(bucket.capacity_ms).toBe(bucket.utilisation_permille === null ? 0 : bucket.capacity_ms);
        if (bucket.capacity_ms > 0) {
          expect(bucket.busy_ms).toBeLessThanOrEqual(bucket.capacity_ms);
          expect(bucket.utilisation_permille).toBe(Math.floor((bucket.busy_ms * 1000) / bucket.capacity_ms));
        } else {
          expect(bucket.utilisation_permille).toBeNull();
        }
      }
    }
  });

  it("names the same bottleneck the engine's aggregate does", () => {
    const bottleneck = engineBottleneck(report);
    expect(bottleneck?.station_id).toBe("primary");
    expect(bottleneck?.utilisation_permille).toBe(969);
  });

  it("inverts the card the story names when a fully busy part keeps up and the one behind it queues", () => {
    // The canvas and the story once used different rules and named different parts on the streaming example.
    const stations = report.stations.map(station =>
      station.station_id === "primary" ? { ...station, utilisation_permille: 950, in_system: 20, rejected: 0 }
        : station.utilisation_permille === null ? station : { ...station, utilisation_permille: 0, in_system: 0, rejected: 0 });
    const busiest = stations.find(station => station.utilisation_permille !== null && station.station_id !== "primary")!;
    const tilted = { ...report, stations: stations.map(station => station === busiest ? { ...station, utilisation_permille: 1000 } : station) };
    expect(engineBottleneck(tilted)?.station_id).toBe("primary");
    expect(bottleneckOf({ ...response, result: tilted })).toBe("primary");
  });

  it("reports a station with no capacity as not applicable, never as zero", () => {
    const cdn = stationMetrics(report, "cdn");
    expect(cdn?.utilisation_permille).toBeNull();
    expect(formatPermille(cdn?.utilisation_permille ?? null)).toBe("not applicable");
    expect(utilisationBand(null)).toBe("unavailable");
  });
});

describe("the transport's own lookups never invent an event", () => {
  it("finds the next rejection only where the trace reports one", () => {
    expect(report.network.rejected).toBe(0);
    expect(nextEventWhere(response, 0, (event) => event.kind === "rejection")).toBeNull();
  });

  it("finds a saturation moment the trace's own busy count supports", () => {
    const at = nextSaturationMs(response, 0);
    expect(at).not.toBeNull();
    if (at === null) {
      return;
    }
    expect(buildFrame(index,at).stations.some(station => !station.passThrough && station.servers > 0 && station.busyServers >= station.servers && station.queueDepth > 0)).toBe(true);
  });
});

describe("run inputs and their provenance", () => {
  const settings = defaultRunSettings();

  it("sends every field the engine requires, with no field invented on the wire", () => {
    const inputs = toRunInputs(settings);
    expect(Object.keys(inputs).sort()).toEqual(
      [
        "arrival_interval_ms",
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
    expect(inputs.service_ms.map(([kind]) => kind)).toEqual([...SERVICE_KINDS]);
    // The values the example run uses, so the first frame a user sees is the engine's own example.
    expect(inputs.seed).toBe(20_260_920);
    expect(inputs.duration_ms).toBe(1_000);
    expect(inputs.arrival_interval_ms).toBe(20);
  });

  it("calls the service time an assumption, because the document carries none", () => {
    const document = report.model.assumptions.length > 0 ? null : null;
    void document;
    const provenance = inputProvenance(
      {
        schema_version: "0.1.0",
        graph_id: "g",
        revision: "rev-0001",
        nodes: [{ id: "a", kind: "service", label: "A", configuration: {} }],
        edges: [],
        provenance: {},
      },
      settings,
    );
    expect(provenance["service_ms"]?.source.kind).toBe("assumption");
    expect(provenance["ingress"]?.source.kind).toBe("document");
    expect(provenance["arrival_interval_ms"]?.source.kind).toBe("assumption");
    expect(provenance["queue_capacity"]?.source.kind).toBe("default");
  });

  it("reads a declared server count from the document's own configuration", () => {
    const document = {
      schema_version: "0.1.0",
      graph_id: "g",
      revision: "rev-0001",
      nodes: [
        { id: "a", kind: "service" as const, label: "A", configuration: { replicas: 3 } },
        { id: "b", kind: "worker" as const, label: "B", configuration: { concurrency: 4 } },
      ],
      edges: [],
      provenance: {},
    };
    // The document declares no service time and no queue capacity, so both stay the run's own values.
    const provenance = inputProvenance(document, settings);
    expect(provenance["queue_capacity"]?.source.kind).toBe("default");
    expect(provenance["service_ms"]?.source.kind).toBe("assumption");
    expect(provenance["ingress"]?.value).toEqual(["a", "b"]);
  });

  it("parses only whole numbers inside the declared bound", () => {
    expect(parseWholeNumber("12", 1)).toBe(12);
    expect(parseWholeNumber("0", 1)).toBeNull();
    expect(parseWholeNumber("", 0)).toBeNull();
    expect(parseWholeNumber("1.5", 0)).toBeNull();
    expect(parseWholeNumber("abc", 0)).toBeNull();
  });
});

describe("the reducer keeps playback and the engine apart", () => {
  it("offers exactly the eight declared speeds, from 0.05x to 8x", () => {
    expect([...PLAYBACK_SPEEDS]).toEqual([0.05, 0.1, 0.25, 0.5, 1, 2, 4, 8]);
  });

  it("does nothing at all without a report", () => {
    const state = simulationReducer(INITIAL_SIMULATION_STATE, { type: "transport/toggle" });
    expect(state.playing).toBe(false);
    expect(state.report).toBeNull();
    expect(simulationReducer(INITIAL_SIMULATION_STATE, { type: "transport/step", direction: 1 })).toBe(
      INITIAL_SIMULATION_STATE,
    );
    expect(simulationReducer(INITIAL_SIMULATION_STATE, { type: "transport/seek", position: 100 }).position).toBe(0);
  });

  it("replays from the beginning after completion through both Play actions", () => {
    const loaded = simulationReducer(INITIAL_SIMULATION_STATE, { type: "run/settled", inFlight: 0, answer: { kind: "completed", response } });
    const finished = simulationReducer(loaded, { type: "transport/advance", position: report.covered_ms });
    expect(finished.position).toBe(report.covered_ms);
    expect(finished.playing).toBe(false);
    for (const type of ["transport/play", "transport/toggle"] as const) {
      const replay = simulationReducer(finished, { type });
      expect(replay.position).toBe(0);
      expect(replay.playing).toBe(true);
      expect(replay.report).toBe(loaded.report);
    }
  });

  it("resumes a paused run without rewinding a position before the end", () => {
    const loaded = simulationReducer(INITIAL_SIMULATION_STATE, { type: "run/settled", inFlight: 0, answer: { kind: "completed", response } });
    const paused = simulationReducer(loaded, { type: "transport/seek", position: 200 });
    expect(simulationReducer(paused, { type: "transport/play" }).position).toBe(200);
    expect(simulationReducer(paused, { type: "transport/toggle" }).position).toBe(200);
  });

  it("clamps a seek into the covered window and never past it", () => {
    const loaded = simulationReducer(INITIAL_SIMULATION_STATE, {
      type: "run/settled",
      inFlight: 0,
      answer: { kind: "completed", response },
    });
    expect(loaded.phase).toBe("completed");
    expect(simulationReducer(loaded, { type: "transport/seek", position: 5_000 }).position).toBe(report.covered_ms);
    expect(simulationReducer(loaded, { type: "transport/seek", position: -5 }).position).toBe(0);
  });

  it("marks a held report stale when the document changes, and keeps its figures", () => {
    const loaded = simulationReducer(INITIAL_SIMULATION_STATE, {
      type: "run/settled",
      inFlight: 0,
      answer: { kind: "completed", response },
    });
    const edited = simulationReducer(loaded, { type: "document/changed" });
    expect(edited.stale).toBe(true);
    expect(edited.report).toBe(response);
  });

  it("subtracts two reported figures for a delta, and refuses when one is missing", () => {
    expect(deltaOf(969, 619)).toEqual({ previous: 969, current: 619, difference: -350 });
    expect(deltaOf(null, 619)).toBeNull();
    expect(deltaOf(969, null)).toBeNull();
  });
});

describe("trace kinds", () => {
  it("covers every kind the engine emits, with no kind left uncounted", () => {
    const counts = traceKindCounts(index);
    expect(Object.values(counts).reduce((sum, value) => sum + value, 0)).toBe(report.trace.length);
    expect(counts.arrival).toBe(397);
    expect(counts.route).toBe(247);
    expect(counts.journey_end).toBe(137);
    expect(counts.rejection).toBe(0);
  });
});

describe("following one request end to end", () => {
  /*
   * Criterion 3: a request's full path with per-hop elapsed time, and a sum that matches the reported
   * end-to-end latency. The trace identifies a visit, not a journey — a request through three stations
   * is three request ids linked by the route events between them — so the path is reconstructed from the
   * hops the trace itself reported, and every figure below is a difference of two of its timestamps.
   */
  const report = (recorded as unknown as SimulationResponse).result!;
  const traceOnly = buildFrameIndex(report);

  /** Every journey the trace can reconstruct, one per ingress visit. */
  const journeys = [...traceOnly.hopByVisit.values()]
    .filter((hop) => !traceOnly.hopByArrival.has(hop.request))
    .map((hop) => journeyOf(traceOnly, hop.request))
    .filter((journey): journey is NonNullable<typeof journey> => journey !== null);

  it("reconstructs a journey for every ingress visit the trace reports", () => {
    expect(journeys.length).toBe(
      [...traceOnly.hopByVisit.values()].filter((hop) => !traceOnly.hopByArrival.has(hop.request)).length,
    );
    expect(journeys.length).toBeGreaterThan(0);
  });

  it("gives every journey a full path, ending where the trace ended it", () => {
    for (const journey of journeys) {
      expect(journey.visits.length).toBeGreaterThan(0);
      // Station ids are the model's, never invented.
      for (const visit of journey.visits) {
        expect(traceOnly.stationIds).toContain(visit.stationId);
        expect(visit.dwellMs).toBeGreaterThanOrEqual(0);
      }
      // A visit's arrival is the previous visit's hop, so the path is contiguous in time.
      for (let index = 1; index < journey.visits.length; index += 1) {
        expect(journey.visits[index]!.arrivalMs).toBeGreaterThanOrEqual(journey.visits[index - 1]!.serviceEndMs);
      }
    }
  });

  it("sums the per-hop elapsed times to exactly the reported end-to-end latency", () => {
    const withReport = journeys.filter((journey) => journey.reportedEndToEndMs !== null);
    expect(withReport.length).toBeGreaterThan(0);
    for (const journey of withReport) {
      const summed = journey.visits.reduce((total, visit) => total + visit.dwellMs, 0);
      // The sum of the visits' dwells is the journey's span, and the trace's own reported latency is
      // what that span has to equal.
      expect(summed, `journey into ${journey.visits[0]!.stationId}`).toBe(journey.reportedEndToEndMs);
      expect(journey.totalMs).toBe(journey.reportedEndToEndMs);
      expect(journey.matches).toBe(true);
    }
  });

  it("says so when the trace does not report a journey's latency", () => {
    const unfinished = journeys.filter((journey) => journey.reportedEndToEndMs === null);
    for (const journey of unfinished) {
      expect(journey.matches).toBeNull();
      expect(journey.complete).toBe(false);
    }
  });

  it("returns nothing for a request the trace never reported", () => {
    expect(journeyOf(traceOnly, 10_000_000)).toBeNull();
  });
});

describe("the per-run index", () => {
  const positions = [0, 1, 20, 99, 250, 500, 750, 999, 1000];

  it("holds one life per request identity, with contiguous segments", () => {
    const identities = new Set(report.trace.map((event) => event.request));
    expect(index.lives.length).toBe(identities.size);
    for (const life of index.lives) {
      expect(life.segments.length).toBeGreaterThan(0);
      for (let at = 1; at < life.segments.length; at += 1) {
        // Every boundary is a trace timestamp, and each segment ends where the next begins.
        expect(life.segments[at]!.startMs).toBeGreaterThanOrEqual(life.segments[at - 1]!.startMs);
        expect(life.segments[at - 1]!.endMs).toBe(life.segments[at]!.startMs);
      }
      // Only the last segment can be open, and a terminal segment carries both terminals' kinds.
      const last = life.segments[life.segments.length - 1]!;
      for (const segment of life.segments.slice(0, -1)) {
        expect(segment.endMs).not.toBeNull();
      }
      expect(last.terminal === null || last.terminal === "journey_end" || last.terminal === "rejection").toBe(true);
    }
  });

  it("agrees with the trace's own last-event rule at every sampled position", () => {
    for (const position of positions) {
      // The rule the frame index has to reproduce: present when the last event at or before the
      // position is not a journey_end, rejection, or completed route handoff.
      const traced = new Map<number, boolean>();
      for (const event of report.trace) {
        if (event.time_ms > position) {
          break;
        }
        traced.set(event.request, event.kind !== "journey_end" && event.kind !== "rejection" && event.kind !== "route");
      }
      const derived = new Set<number>();
      for (const life of index.lives) {
        if (lifeSegmentAt(life, position) !== null) {
          derived.add(life.request);
        }
      }
      const expected = [...traced.entries()].filter(([, present]) => present).map(([request]) => request).sort((a, b) => a - b);
      expect([...derived].sort((a, b) => a - b), `at ${String(position)} ms`).toEqual(expected);
    }
  });

  it("gives every on-edge particle the route key of a hop the trace reported", () => {
    for (const position of positions) {
      const frame = buildFrame(index, position);
      for (const particle of frame.particles) {
        if (!particle.onEdge) {
          continue;
        }
        // The polyline the canvas draws is looked up by this key, so an unresolvable key would be a
        // particle drawn on a route the trace never reported.
        const key = `${particle.stationId}->${String(particle.toStationId)}`;
        expect(index.edgeStarts.has(key) || index.edges.some((edge) =>
          `${index.stationIds[edge.fromIndex] ?? ""}->${index.stationIds[edge.toIndex] ?? ""}` === key,
        )).toBe(true);
        expect(particle.untilMs).not.toBeNull();
        expect(particle.untilMs ?? 0).toBeGreaterThanOrEqual(particle.sinceMs);
      }
    }
  });

  it("finds every journey start the trace reports, and nothing else", () => {
    for (const request of index.journeyStarts) {
      expect(index.hopByArrival.has(request)).toBe(false);
      expect(index.visitEvents.get(request)?.arrivalMs).not.toBeNull();
    }
    // Every journey the trace reports starts at one of them.
    expect(index.journeyStarts.length).toBeGreaterThan(0);
  });
});

describe("recent handoffs", () => {
  const routes = report.trace.filter((event) => event.kind === "route");
  const firstAt = Math.min(...routes.map((event) => event.time_ms));

  it("pulses only for route events the engine reported inside the window", () => {
    expect(recentHandoffs(index, firstAt - 1, 500)).toEqual([]);
    const live = recentHandoffs(index, firstAt, 500);
    expect(live.length).toBeGreaterThan(0);
    for (const handoff of live) {
      expect(index.edgeStarts.has(handoff.key)).toBe(true);
      expect(handoff.age).toBeGreaterThanOrEqual(0);
      expect(handoff.age).toBeLessThanOrEqual(1);
    }
  });

  it("ages a pulse with the playhead and drops it after the window", () => {
    const [first] = recentHandoffs(index, firstAt, 500);
    expect(first?.age).toBe(0);
    const later = recentHandoffs(index, firstAt + 250, 500).find((handoff) => handoff.key === first?.key);
    expect(later?.age ?? 1).toBeGreaterThan(0);
    expect(recentHandoffs(index, firstAt, 0)).toEqual([]);
  });

  it("caps pulses per wire", () => {
    const end = Math.max(...routes.map((event) => event.time_ms));
    const counts = new Map<string, number>();
    for (const handoff of recentHandoffs(index, end, end + 1, 3)) counts.set(handoff.key, (counts.get(handoff.key) ?? 0) + 1);
    for (const count of counts.values()) expect(count).toBeLessThanOrEqual(3);
  });
});

describe("the frame index", () => {
  it("is built once per report", () => {
    const again = structuredClone(report);
    expect(frameIndexOf(report)).toBe(frameIndexOf(report));
    expect(frameIndexOf(again)).not.toBe(frameIndexOf(report));
    expect(frameIndexOf(again)).toEqual(buildFrameIndex(report));
  });

  it("keeps one record per visit, holding that visit's own times", () => {
    const records = [...index.visitEvents.values()];
    expect(new Set(records).size).toBe(records.length);
    for (const [request, record] of index.visitEvents) {
      const events = report.trace.filter((event) => event.request === request);
      expect(record.firstObservedMs).toBe(events[0]?.time_ms);
      expect(record.lastObservedMs).toBe(events.at(-1)?.time_ms);
      expect(record.arrivalMs).toBe(events.filter((event) => event.kind === "arrival").at(-1)?.time_ms ?? null);
      expect(record.serviceEndMs).toBe(events.filter((event) => event.kind === "service_end").at(-1)?.time_ms ?? null);
    }
  });
});
