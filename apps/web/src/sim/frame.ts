/**
 * Frame derivation: what the surface shows at one playback position.
 *
 * This module is the whole of the animation truth. A frame is a pure function of `(report, position)`:
 * it reads the run's typed trace and its aggregates and returns plain data. It never reads a clock, a
 * random source, a DOM node or React state, so the same position always yields the same frame
 * (DESIGN_STANDARD rule 2) and the surface is screenshottable at a fixed position.
 *
 * The three rules this module exists to obey:
 *
 * 1. **Nothing is animated that the engine did not report.** Every particle is a `route` event joined to
 *    the `arrival` event it caused, so its edge and its time window are the trace's own. Every gauge
 *    value is a `queue_depth` or `busy_servers` field the engine published on an event.
 * 2. **Aggregates are authoritative.** A station's totals, its bucketed series and its latency
 *    distribution are read from the report and never recomputed here. Frame-derived values are labelled
 *    as frame state wherever they could be mistaken for a total.
 * 3. **Truncation is stated, not hidden.** When the trace is a retained suffix, anything derived from it
 *    is reported as a lower bound.
 *
 * One engine fact shapes the edge animation, and it is worth stating plainly: routing a completed
 * request to its successor costs zero simulated time (the successor's arrival event carries the same
 * `time_ms`). A particle therefore travels over the interval between its last event at the source and
 * its arrival at the destination — the values those two events report. Where that interval is zero the
 * particle waits at the source instead of being given invented travel time.
 */

import type { Graph, NodeId } from "@azmuth-hld/contracts";

import type {
  Bucket,
  LatencyStats,
  ModelStation,
  SimulationReport,
  StationMetrics,
  StationSeries,
  TraceEvent,
  TraceKind,
} from "./types";

/** Playback position, in milliseconds of simulated time since the run began. */
export type PlaybackPosition = number;

/** How far through its hop a particle is. `null` when the hop has no reported duration. */
export type ParticleProgress = number | null;

/** Where a request is, as the trace last reported it. */
export type RequestStage =
  | "arrived"
  | "queued"
  | "serving"
  | "completed"
  | "routing"
  | "rejected"
  | "journey_end";

/** A request present on an edge or at the position the playhead sits on. */
export interface FrameParticle {
  /** Request identity. A routed request is a new identity, exactly as the engine allocates it. */
  readonly request: number;
  readonly stationId: string;
  readonly stationIndex: number;
  /** Destination of this hop, or `null` when the request is not between two stations. */
  readonly toStationId: string | null;
  readonly toStationIndex: number | null;
  /** Milliseconds the trace reports this request spent at this station, or on this hop. */
  readonly dwellMs: number;
  /** Millisecond the dwell interval began, as reported by the trace. */
  readonly sinceMs: number;
  /** Millisecond the dwell interval ended, or `null` while it is still open. */
  readonly untilMs: number | null;
  /** Fraction of the dwell interval already elapsed, or `null` when that interval is zero. */
  readonly progress: ParticleProgress;
  readonly stage: RequestStage;
  /** Elapsed milliseconds at the playback position. Derived from the trace's own timestamps. */
  readonly elapsedMs: number;
  /** Whether the request is on an edge at this position. */
  readonly onEdge: boolean;
}

/** One station's frame state, derived from the trace's own fields. */
export interface FrameStation {
  readonly id: string;
  /** Station index in the derived model. */
  readonly index: number;
  /** Waiting requests after the last event at or before the position. */
  readonly queueDepth: number;
  /** Occupied servers after the last event at or before the position. */
  readonly busyServers: number;
  /** Servers in the derived model. Read from the report, never inferred. */
  readonly servers: number;
  /** Millisecond of the event the gauge values come from. */
  readonly stateAtMs: number;
  /** Sequence of the event the gauge values come from, so a frame can be reproduced from the trace. */
  readonly stateSequence: number;
  /** Whether the gauge values are a lower bound, which they are when the trace is a retained suffix. */
  readonly lowerBound: boolean;
  /** Rejection events for this station at or before the position. Frame-derived. */
  readonly rejectionsSeen: number;
  /** Whether a rejection happened at this station inside the last reported event. */
  readonly rejecting: boolean;
  /** Occupancy band used for colour. Always shown beside the figure, never alone. */
  readonly band: UtilisationBand;
}

/** Colour band for a station gauge. Paired with a figure everywhere it is used. */
export type UtilisationBand = "idle" | "busy" | "hot" | "saturated" | "unavailable";

/** One edge's frame state: the traffic the trace reports crossing it. */
export interface FrameEdge {
  readonly id: string;
  readonly fromStationId: string;
  readonly toStationId: string;
  readonly fromIndex: number;
  readonly toIndex: number;
  /** Route events that crossed this edge at or before the position. Frame-derived. */
  readonly crossings: number;
  /** Requests on this edge at the position. Frame-derived. */
  readonly inFlight: number;
  /** The engine's route this edge corresponds to, when the model declares one. */
  readonly relationship: string | null;
}

/** One replayable item in the causal timeline. */
export interface TimelineItem {
  readonly sequence: number;
  readonly timeMs: number;
  readonly stationIndex: number;
  readonly stationId: string;
  readonly request: number;
  readonly kind: TraceKind;
  readonly stationLatencyMs: number | null;
  readonly endToEndLatencyMs: number | null;
}

/** The whole surface state at one playback position. */
export interface SimulationFrame {
  readonly position: PlaybackPosition;
  readonly coveredMs: number;
  readonly bucketWidthMs: number;
  readonly bucketCount: number;
  readonly stations: readonly FrameStation[];
  readonly edges: readonly FrameEdge[];
  readonly particles: readonly FrameParticle[];
  /** Particles the frame derived, before the drawing cap. */
  readonly particleCount: number;
  /** Particles the cap dropped from drawing. Never hidden: the caller states it. */
  readonly particlesNotDrawn: number;
  /** Requests in the system at the position: on an edge or at a station. Frame-derived, a lower bound. */
  readonly inSystem: number;
  /** Rejections at or before the position. Frame-derived. */
  readonly rejectionsSeen: number;
  /** The last timeline item at or before the position. */
  readonly lastEvent: TimelineItem | null;
  /** The next timeline item after the position, or `null` at the end of the trace. */
  readonly nextEvent: TimelineItem | null;
  /** Whether the trace is a retained suffix, so every frame-derived figure is a lower bound. */
  readonly truncated: boolean;
  /** First sequence the retained trace holds, or `null` when it holds nothing. */
  readonly firstRetainedSequence: number | null;
}

/** Everything the surface may draw from one report, precomputed once per report. */
/**
 * One station's visit inside one request's journey.
 *
 * The trace identifies a visit, not a journey: a request that passes through three stations is three
 * `request` ids linked by the route events between them. A journey is that chain, reconstructed from the
 * hops the trace itself reported, so `visits` is the request's full path and every elapsed time is the
 * difference between two of the trace's own timestamps.
 */
export interface JourneyVisit {
  readonly stationId: string;
  readonly stationIndex: number;
  /** When the request arrived at this station, from the trace. */
  readonly arrivalMs: number;
  /** When its service started, or `null` when the trace reports no start for this visit. */
  readonly serviceStartMs: number | null;
  /** When its service ended: the route out, or the journey end at the last station. */
  readonly serviceEndMs: number;
  /** Time spent waiting before service, or `null` when the trace reports no service start. */
  readonly waitedMs: number | null;
  /** Time in service, or `null` when the trace reports no service start. */
  readonly servedMs: number | null;
  /** Time at the station: arrival to service end. */
  readonly dwellMs: number;
}

/** One request's path through the network, end to end. */
export interface RequestJourney {
  readonly visits: readonly JourneyVisit[];
  /** The last visit's service end minus the first visit's arrival: the sum of every hop's cost. */
  readonly totalMs: number;
  /** The end-to-end latency the trace itself reported for this journey, when it reported one. */
  readonly reportedEndToEndMs: number | null;
  /** Whether `totalMs` and `reportedEndToEndMs` agree, or `null` when the trace reported neither. */
  readonly matches: boolean | null;
  /** Whether the journey reached a reported end rather than being cut off by the window. */
  readonly complete: boolean;
}

export interface FrameIndex {
  readonly report: SimulationReport;
  /** The trace in sequence order, which is the order the engine produced it. */
  readonly trace: readonly TraceEvent[];
  /** Timeline items in sequence order. One item per trace event, with no invented events. */
  readonly timeline: readonly TimelineItem[];
  /** Per station index, every hop the trace shows, in departure order. */
  readonly hopsByStation: readonly (readonly RequestHop[])[];
  /** All hops in departure order. */
  readonly hops: readonly RequestHop[];
  /** Arc weight from a station index to a successor index, for the colour bands. */
  readonly edges: readonly IndexedEdge[];
  /** Station index to station id. */
  readonly stationIds: readonly string[];
  /** Station id to station index. */
  readonly stationIndexById: ReadonlyMap<string, number>;
  /** Hop out of a visit, keyed by the visit's request id. */
  readonly hopByVisit: ReadonlyMap<number, RequestHop>;
  /** Hop into a visit, keyed by the arriving visit's request id. */
  readonly hopByArrival: ReadonlyMap<number, RequestHop>;
  /** The trace's own timestamps and reported latency for each visit id. */
  readonly visitEvents: ReadonlyMap<number, VisitEvents>;
  readonly truncated: boolean;
  readonly coveredMs: number;
}

/** The trace's own timestamps for one visit id. */
export interface VisitEvents {
  readonly arrivalMs: number | null;
  readonly serviceStartMs: number | null;
  readonly serviceEndMs: number | null;
  readonly journeyEndMs: number | null;
  /** `end_to_end_latency_ms` as the trace reported it, or `null` when it reported none. */
  readonly reportedEndToEndMs: number | null;
}

/** One reported hop: a `route` event joined to the `arrival` event it caused. */
export interface RequestHop {
  readonly request: number;
  readonly fromIndex: number;
  readonly fromStationId: string;
  readonly toIndex: number;
  readonly toStationId: string;
  readonly startMs: number;
  readonly endMs: number;
  /** Ordered position in the trace, used to compare two hops on one station. */
  readonly order: number;
  /**
   * Identity the destination's `arrival` event carries. It differs from `request` because the engine
   * allocates a new identity for each routed leg.
   */
  readonly arrivalRequest: number;
  /**
   * How many routes out of this station the engine had already taken when this one departed.
   *
   * The equal-split rule rotates a station's completions through its successor list in station order, so
   * this is the rotation position — and it is the only reason a hop with no retained arrival can still
   * name its destination.
   */
  readonly routeOrdinal: number;
}

/** One edge of the derived model, with the trace traffic the frame index saw cross it. */
export interface IndexedEdge {
  readonly fromIndex: number;
  readonly toIndex: number;
  readonly relationship: string | null;
}

/** Largest number of particles the canvas draws in one frame. Beyond it the frame states the shortfall. */
export const MAX_DRAWN_PARTICLES = 4000;

/** Millisecond of an event, never negative. */
function clampTime(value: number): number {
  return Number.isFinite(value) && value > 0 ? value : 0;
}

/** Returns the utilisation band for one per-mille value, or `unavailable` when there is no capacity. */
export function utilisationBand(permille: number | null): UtilisationBand {
  if (permille === null) {
    return "unavailable";
  }
  if (permille >= 900) {
    return "saturated";
  }
  if (permille >= 650) {
    return "hot";
  }
  if (permille >= 150) {
    return "busy";
  }
  return "idle";
}

/** The station the engine reports as the most utilised, or `null` when no station has capacity. */
export function engineBottleneck(report: SimulationReport): StationMetrics | null {
  let best: StationMetrics | null = null;
  for (const station of report.stations) {
    if (station.utilisation_permille === null) {
      continue;
    }
    if (
      best === null ||
      best.utilisation_permille === null ||
      station.utilisation_permille > best.utilisation_permille ||
      (station.utilisation_permille === best.utilisation_permille && station.station < best.station)
    ) {
      best = station;
    }
  }
  return best;
}

/** The station's declared bucket series, or `null` when the report has none for it. */
export function stationSeries(report: SimulationReport, stationId: string): StationSeries | null {
  return report.series.find((series) => series.station_id === stationId) ?? null;
}

/** The station's aggregate metrics, or `null` when the report has none for it. */
export function stationMetrics(report: SimulationReport, stationId: string): StationMetrics | null {
  return report.stations.find((station) => station.station_id === stationId) ?? null;
}

/** Reads a latency figure from a stats value, or `null` when the engine reported it unavailable. */
export function latencyFigure(
  stats: LatencyStats,
  field: "min_ms" | "median_ms" | "p95_ms" | "max_ms",
): number | null {
  return stats.status === "available" ? stats[field] : null;
}

/** One station lookup by model index, or `null` when the index is outside the model. */
function stationAt(report: SimulationReport, index: number): ModelStation | null {
  return report.model.stations[index] ?? null;
}

/** Station indices of nodes with no incoming edge, in the order the document declares them. */
export function derivedIngress(document: Graph): readonly NodeId[] {
  const incoming = new Set<NodeId>();
  for (const edge of document.edges) {
    incoming.add(edge.target);
  }
  return document.nodes.filter((node) => !incoming.has(node.id)).map((node) => node.id);
}

/**
 * Builds every derived structure one report needs.
 *
 * Hop reconstruction is the one genuinely subtle piece of this module, because the trace does not carry a
 * parent link and the engine interleaves. Its protocol, read from `NetworkEngine`:
 *
 * - Routing a completion emits a `route` event at the source and then schedules the destination's
 *   `arrival` at the same instant of simulated time, **under a newly allocated request identity**.
 * - Events in between are possible: dispatching the next waiting request at the source emits its
 *   `service_start` before the scheduled arrival runs, and other stations' events can be scheduled
 *   earlier in the same millisecond. A route is therefore *not* matched by adjacency in the trace.
 * - Identity is allocated once, monotonically, from one counter. So an `arrival` for an identity never
 *   seen before is the birth of a request: an ingress arrival if no route is outstanding, and otherwise
 *   the destination of the route that created it.
 *
 * That last rule is what this walk uses, with the model's own equal-split rotation as a check: a pending
 * route is matched to the first later arrival that (a) carries an identity the trace has not shown
 * before and (b) lands on the successor that route's rotation position names. Matching on both keeps the
 * reconstruction exact even when the two events are separated by another station's traffic.
 *
 * A route whose destination arrival the retained trace does not hold is kept as an open hop ending at
 * the observation boundary, so a request in flight at the boundary is drawn rather than dropped.
 */
export function buildFrameIndex(report: SimulationReport): FrameIndex {
  const trace = report.trace;
  const stationIds = report.model.stations.map((station) => station.id);
  const stationIndexById = new Map<string, number>();
  report.model.stations.forEach((station, index) => {
    stationIndexById.set(station.id, index);
  });

  const timeline: TimelineItem[] = trace.map((event) => ({
    sequence: event.sequence,
    timeMs: event.time_ms,
    stationIndex: event.station,
    stationId: event.station_id,
    request: event.request,
    kind: event.kind,
    stationLatencyMs: event.station_latency_ms,
    endToEndLatencyMs: event.end_to_end_latency_ms,
  }));

  const hops: RequestHop[] = [];
  const hopsByStation: RequestHop[][] = report.model.stations.map(() => []);
  const pending: { request: number; fromIndex: number; startMs: number; routeOrdinal: number }[] = [];
  /** Routes taken per station so far, which is the engine's own equal-split rotation position. */
  const routedSoFar = new Map<number, number>();
  /** Identities the trace has already shown, so a first sighting is a birth. */
  const seenRequests = new Set<number>();

  trace.forEach((event, order) => {
    if (event.kind === "route") {
      const routeOrdinal = routedSoFar.get(event.station) ?? 0;
      routedSoFar.set(event.station, routeOrdinal + 1);
      seenRequests.add(event.request);
      pending.push({ request: event.request, fromIndex: event.station, startMs: event.time_ms, routeOrdinal });
      return;
    }
    if (event.kind !== "arrival") {
      seenRequests.add(event.request);
      return;
    }
    const fresh = !seenRequests.has(event.request);
    seenRequests.add(event.request);
    if (!fresh) {
      // A request returning to a station it has already been seen at is a cycle, not a new leg.
      return;
    }
    const match = pending.findIndex((candidate) => {
      const successors = stationAt(report, candidate.fromIndex)?.successors ?? [];
      if (successors.length === 0) {
        return false;
      }
      return successors[candidate.routeOrdinal % successors.length] === event.station;
    });
    if (match === -1) {
      // No route is outstanding for this station, so this arrival is an ingress arrival.
      return;
    }
    const routed = pending.splice(match, 1)[0];
    if (routed === undefined) {
      return;
    }
    const hop: RequestHop = {
      request: routed.request,
      fromIndex: routed.fromIndex,
      fromStationId: stationIds[routed.fromIndex] ?? `station-${String(routed.fromIndex)}`,
      toIndex: event.station,
      toStationId: event.station_id,
      startMs: routed.startMs,
      endMs: event.time_ms,
      order,
      arrivalRequest: event.request,
      routeOrdinal: routed.routeOrdinal,
    };
    hops.push(hop);
    const bucket = hopsByStation[routed.fromIndex];
    if (bucket !== undefined) {
      bucket.push(hop);
    }
  });

  // A route whose destination arrival the retained trace does not hold is still a request that left a
  // station. It is kept as an open hop ending at the observation boundary, so a request in flight at the
  // boundary is drawn rather than silently dropped. Its destination is the route's own successor, read
  // from the derived model rather than guessed; the hop's own two timestamps remain the trace's.
  for (const routed of pending) {
    const successors = stationAt(report, routed.fromIndex)?.successors ?? [];
    if (successors.length === 0) {
      continue;
    }
    // The equal-split rule rotates a station's completions through its successors in station order, so
    // this request's destination is the successor at the rotation position the engine was holding.
    const successor = successors[routed.routeOrdinal % successors.length];
    if (successor === undefined) {
      continue;
    }
    const hop: RequestHop = {
      request: routed.request,
      fromIndex: routed.fromIndex,
      fromStationId: stationIds[routed.fromIndex] ?? `station-${String(routed.fromIndex)}`,
      toIndex: successor,
      toStationId: stationIds[successor] ?? "",
      startMs: routed.startMs,
      endMs: Math.max(routed.startMs, report.covered_ms),
      order: trace.length,
      arrivalRequest: routed.request,
      routeOrdinal: routed.routeOrdinal,
    };
    hops.push(hop);
    hopsByStation[routed.fromIndex]?.push(hop);
  }

  const edges: IndexedEdge[] = [];
  for (const route of report.model.routes) {
    edges.push({ fromIndex: route.from, toIndex: route.to, relationship: route.relationship });
  }
  for (const [index, station] of report.model.stations.entries()) {
    for (const successor of station.successors) {
      const known = edges.some((edge) => edge.fromIndex === index && edge.toIndex === successor);
      if (!known) {
        edges.push({ fromIndex: index, toIndex: successor, relationship: null });
      }
    }
  }

  const hopByVisit = new Map<number, RequestHop>();
  const hopByArrival = new Map<number, RequestHop>();
  for (const hop of hops) {
    // A visit has one hop in and one hop out; a visit seen twice (a cycle) keeps the first of each.
    if (!hopByVisit.has(hop.request)) {
      hopByVisit.set(hop.request, hop);
    }
    if (!hopByArrival.has(hop.arrivalRequest)) {
      hopByArrival.set(hop.arrivalRequest, hop);
    }
  }

  const visitEvents = new Map<number, VisitEvents>();
  const put = (request: number, change: Partial<VisitEvents>): void => {
    const existing = visitEvents.get(request) ?? {
      arrivalMs: null,
      serviceStartMs: null,
      serviceEndMs: null,
      journeyEndMs: null,
      reportedEndToEndMs: null,
    };
    visitEvents.set(request, { ...existing, ...change });
  };
  for (const event of trace) {
    if (event.kind === "arrival") {
      put(event.request, { arrivalMs: event.time_ms });
    } else if (event.kind === "service_start") {
      put(event.request, { serviceStartMs: event.time_ms });
    } else if (event.kind === "service_end") {
      put(event.request, { serviceEndMs: event.time_ms });
    } else if (event.kind === "journey_end") {
      put(event.request, { journeyEndMs: event.time_ms });
    }
    if (event.end_to_end_latency_ms !== null) {
      put(event.request, { reportedEndToEndMs: event.end_to_end_latency_ms });
    }
  }

  return {
    report,
    trace,
    timeline,
    hopsByStation,
    hops,
    edges,
    stationIds,
    stationIndexById,
    hopByVisit,
    hopByArrival,
    visitEvents,
    truncated: report.truncation.truncated,
    coveredMs: report.covered_ms,
  };
}

/**
 * One request's path end to end, reconstructed from the hops the trace reported.
 *
 * The chain is followed in both directions from `visitId`: back through the hops that arrived at it to
 * the ingress, then forward through the hop out of each visit. Every timestamp is the trace's own, so
 * the per-visit waiting, service and dwell times are differences of reported events and the total is the
 * last service end minus the first arrival. `reportedEndToEndMs` is what the trace said the journey
 * cost, which is what makes the total checkable rather than asserted.
 */
export function journeyOf(index: FrameIndex, visitId: number): RequestJourney | null {
  if (!index.visitEvents.has(visitId) && !index.hopByArrival.has(visitId) && !index.hopByVisit.has(visitId)) {
    return null;
  }
  const seen = new Set<number>();
  let first = visitId;
  while (true) {
    const incoming = index.hopByArrival.get(first);
    if (incoming === undefined || seen.has(incoming.request)) {
      break;
    }
    seen.add(incoming.request);
    first = incoming.request;
  }

  const visits: JourneyVisit[] = [];
  let current: number | null = first;
  let lastVisitId = first;
  let complete = false;
  const walked = new Set<number>();
  while (current !== null && !walked.has(current)) {
    walked.add(current);
    lastVisitId = current;
    const events = index.visitEvents.get(current);
    const incoming = index.hopByArrival.get(current);
    const outgoing = index.hopByVisit.get(current);
    const stationId = outgoing?.fromStationId ?? incoming?.toStationId ?? "";
    const stationIndex = outgoing?.fromIndex ?? incoming?.toIndex ?? -1;
    const arrivalMs = events?.arrivalMs ?? incoming?.endMs ?? 0;
    const serviceEndMs = outgoing?.startMs ?? events?.serviceEndMs ?? events?.journeyEndMs ?? arrivalMs;
    const serviceStartMs = events?.serviceStartMs ?? null;
    visits.push({
      stationId,
      stationIndex,
      arrivalMs,
      serviceStartMs,
      serviceEndMs,
      waitedMs: serviceStartMs === null ? null : serviceStartMs - arrivalMs,
      servedMs: serviceStartMs === null ? null : serviceEndMs - serviceStartMs,
      dwellMs: serviceEndMs - arrivalMs,
    });
    if (outgoing === undefined) {
      complete = events?.journeyEndMs !== null && events?.journeyEndMs !== undefined;
      current = null;
    } else {
      current = outgoing.arrivalRequest;
    }
  }

  if (visits.length === 0) {
    return null;
  }
  const firstVisit = visits[0]!;
  const lastVisit = visits[visits.length - 1]!;
  const totalMs = lastVisit.serviceEndMs - firstVisit.arrivalMs;
  const reported = index.visitEvents.get(lastVisitId)?.reportedEndToEndMs ?? null;
  return {
    visits,
    totalMs,
    reportedEndToEndMs: reported,
    matches: reported === null ? null : totalMs === reported,
    complete,
  };
}


/** The last timeline item at or before a position and the first one after it. */
function eventsAround(index: FrameIndex, position: number): { before: TimelineItem | null; after: TimelineItem | null } {
  const timeline = index.timeline;
  let low = 0;
  let high = timeline.length;
  while (low < high) {
    const middle = (low + high) >>> 1;
    if ((timeline[middle]?.timeMs ?? Number.POSITIVE_INFINITY) <= position) {
      low = middle + 1;
    } else {
      high = middle;
    }
  }
  return {
    before: low > 0 ? (timeline[low - 1] ?? null) : null,
    after: low < timeline.length ? (timeline[low] ?? null) : null,
  };
}

/** Stage a trace kind maps to for a request currently at a station. */
function stageOf(kind: TraceKind): RequestStage {
  switch (kind) {
    case "arrival":
      return "arrived";
    case "enqueue":
      return "queued";
    case "service_start":
      return "serving";
    case "service_end":
      return "completed";
    case "route":
      return "routing";
    case "rejection":
      return "rejected";
    case "journey_end":
      return "journey_end";
  }
}

/** Builds the station gauges at a position from the trace's own reported state fields. */
function buildStations(index: FrameIndex, position: number): FrameStation[] {
  const report = index.report;
  const rejectsByStation = new Map<string, number>();
  const lastByStation = new Map<string, TraceEvent>();

  for (const event of index.trace) {
    if (event.time_ms > position) {
      break;
    }
    if (event.kind === "rejection") {
      rejectsByStation.set(event.station_id, (rejectsByStation.get(event.station_id) ?? 0) + 1);
    }
    lastByStation.set(event.station_id, event);
  }

  const stations: FrameStation[] = [];
  for (const [index_, station] of report.model.stations.entries()) {
    const last = lastByStation.get(station.id) ?? null;
    stations.push({
      id: station.id,
      index: index_,
      queueDepth: last?.queue_depth ?? 0,
      busyServers: last?.busy_servers ?? 0,
      servers: station.servers,
      stateAtMs: last?.time_ms ?? 0,
      stateSequence: last?.sequence ?? -1,
      lowerBound: index.truncated,
      rejectionsSeen: rejectsByStation.get(station.id) ?? 0,
      rejecting: last?.kind === "rejection",
      band: utilisationBand(stationMetrics(report, station.id)?.utilisation_permille ?? null),
    });
  }
  return stations;
}

/** Builds the edge traffic picture at a position from the trace's own route events. */
function buildEdges(index: FrameIndex, position: number): FrameEdge[] {
  // Route events the trace reported crossing each edge, by departure station order and before the
  // position. The hop list is in departure order, so this is one pass with an early exit.
  const crossings = new Map<string, number>();
  for (const hop of index.hops) {
    if (hop.startMs > position) {
      break;
    }
    const key = `${hop.fromStationId}->${hop.toStationId}`;
    crossings.set(key, (crossings.get(key) ?? 0) + 1);
  }

  const edges: FrameEdge[] = [];
  const seen = new Set<string>();
  for (const edge of index.edges) {
    const from = index.stationIds[edge.fromIndex] ?? "";
    const to = index.stationIds[edge.toIndex] ?? "";
    if (from === "" || to === "") {
      continue;
    }
    const key = `${from}->${to}`;
    if (seen.has(key)) {
      continue;
    }
    seen.add(key);
    edges.push({
      id: key,
      fromStationId: from,
      toStationId: to,
      fromIndex: edge.fromIndex,
      toIndex: edge.toIndex,
      crossings: crossings.get(key) ?? 0,
      inFlight: 0,
      relationship: edge.relationship,
    });
  }

  return edges;
}

/**
 * Builds one frame. Pure: the result depends only on `index` and `position`.
 *
 * `index` holds the report, so a frame cannot be built from a report the index does not describe.
 */
export function buildFrame(index: FrameIndex, position: number): SimulationFrame {
  const clamped = Math.max(0, Math.min(position, Math.max(0, index.coveredMs)));
  const stations = buildStations(index, clamped);
  const edges = buildEdges(index, clamped);

  const particles: FrameParticle[] = [];
  let inSystem = 0;

  // A request is in the system at the position when the trace shows it at a station or on a hop, and it
  // has not been rejected or finished. Every value below is a trace field.
  const lastEventByRequest = new Map<number, TraceEvent>();
  for (const event of index.trace) {
    if (event.time_ms > clamped) {
      break;
    }
    lastEventByRequest.set(event.request, event);
  }

  for (const [request, event] of lastEventByRequest) {
    if (event.kind === "journey_end" || event.kind === "rejection") {
      // Finished inside the window: not in the system any more.
      continue;
    }
    inSystem += 1;
    const sinceMs = event.time_ms;
    particles.push({
      request,
      stationId: event.station_id,
      stationIndex: event.station,
      toStationId: null,
      toStationIndex: null,
      dwellMs: 0,
      sinceMs,
      untilMs: null,
      progress: null,
      stage: stageOf(event.kind),
      elapsedMs: Math.max(0, clamped - sinceMs),
      onEdge: false,
    });
  }

  // Every hop that spans the position is a request on that edge. The hop's own reported interval decides
  // where along the edge it is drawn; a zero-length interval puts it at the source, where the engine
  // reported it.
  const inFlightByEdge = new Map<string, number>();
  for (const hop of index.hops) {
    if (hop.startMs > clamped) {
      break;
    }
    if (hop.endMs < clamped) {
      continue;
    }
    const dwell = hop.endMs - hop.startMs;
    const progress = dwell > 0 ? Math.min(1, Math.max(0, (clamped - hop.startMs) / dwell)) : null;
    const edgeId = `${hop.fromStationId}->${hop.toStationId}`;
    inFlightByEdge.set(edgeId, (inFlightByEdge.get(edgeId) ?? 0) + 1);
    particles.push({
      request: hop.request,
      stationId: hop.fromStationId,
      stationIndex: hop.fromIndex,
      toStationId: hop.toStationId,
      toStationIndex: hop.toIndex,
      dwellMs: dwell,
      sinceMs: hop.startMs,
      untilMs: hop.endMs,
      progress,
      stage: "routing",
      elapsedMs: Math.max(0, clamped - hop.startMs),
      onEdge: true,
    });
  }

  const withTraffic = edges.map((edge) => ({
    ...edge,
    inFlight: inFlightByEdge.get(edge.id) ?? 0,
  }));

  // Deterministic order for the request list: by the millisecond the trace last reported the request,
  // then by identity (already sequence-ordered), so two frames at one position are identical.
  const ordered = [...particles].sort((left, right) => {
    if (left.onEdge !== right.onEdge) {
      return left.onEdge ? 1 : -1;
    }
    if (left.sinceMs !== right.sinceMs) {
      return left.sinceMs - right.sinceMs;
    }
    return left.request - right.request;
  });

  const { before, after } = eventsAround(index, clamped);

  return {
    position: clamped,
    coveredMs: index.coveredMs,
    bucketWidthMs: index.report.bucket_width_ms,
    bucketCount: index.report.bucket_count,
    stations,
    edges: withTraffic,
    particles: ordered,
    particleCount: particles.length,
    particlesNotDrawn: Math.max(0, particles.length - MAX_DRAWN_PARTICLES),
    inSystem,
    rejectionsSeen: stations.reduce((total, station) => total + station.rejectionsSeen, 0),
    lastEvent: before,
    nextEvent: after,
    truncated: index.truncated,
    firstRetainedSequence: index.report.truncation.first_retained_sequence,
  };
}

/** The station a request is reported inside at a position, or `null` when it is not in the system. */
export function particleAt(frame: SimulationFrame, request: number): FrameParticle | null {
  return frame.particles.find((particle) => particle.request === request) ?? null;
}

/** The bucket one station's series holds at a timestamp, or `null` when the timestamp is outside it. */
export function bucketAt(series: StationSeries, timeMs: number): Bucket | null {
  return (
    series.buckets.find((bucket) => timeMs >= bucket.start_ms && timeMs <= bucket.end_ms) ?? null
  );
}

/** Milliseconds of the last trace event, which is where playback can run to. */
export function traceEndMs(index: FrameIndex): number {
  const last = index.trace[index.trace.length - 1];
  return last === undefined ? index.coveredMs : Math.max(last.time_ms, index.coveredMs);
}

/** The next timeline item strictly after a position whose kind is one of `kinds`. */
export function nextEventOfKind(
  index: FrameIndex,
  position: number,
  kinds: readonly TraceKind[],
): TimelineItem | null {
  for (const item of index.timeline) {
    if (item.timeMs <= position) {
      continue;
    }
    if (kinds.includes(item.kind)) {
      return item;
    }
  }
  return null;
}

/**
 * The next moment a station's occupied servers reach its server count, or `null` when none does.
 *
 * Saturation is read from the trace's own `busy_servers` field; a station whose servers are never all
 * occupied has no saturation event to jump to, and the surface says so rather than inventing one.
 */
export function nextSaturation(index: FrameIndex, position: number): TimelineItem | null {
  for (const item of index.timeline) {
    if (item.timeMs <= position) {
      continue;
    }
    const station = stationAt(index.report, item.stationIndex);
    if (station === null || station.role === "pass_through") {
      continue;
    }
    const event = index.trace.find((candidate) => candidate.sequence === item.sequence);
    if (event !== undefined && event.busy_servers >= station.servers && station.servers > 0) {
      return item;
    }
  }
  return null;
}

/** Counts of trace events by kind, for the diagnostics drawer and the evidence record. */
export function traceKindCounts(index: FrameIndex): Readonly<Record<TraceKind, number>> {
  const counts: Record<TraceKind, number> = {
    arrival: 0,
    enqueue: 0,
    service_start: 0,
    service_end: 0,
    rejection: 0,
    route: 0,
    journey_end: 0,
  };
  for (const event of index.trace) {
    counts[event.kind] += 1;
  }
  return counts;
}

/** Clamps a raw millisecond value into the run's covered window. */
export function clampPosition(position: number, coveredMs: number): number {
  if (!Number.isFinite(position)) {
    return 0;
  }
  return clampTime(Math.min(Math.max(0, position), Math.max(0, coveredMs)));
}
