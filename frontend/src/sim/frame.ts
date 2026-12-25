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
 * 1. **Nothing is animated that the engine did not report.** Ordinary traffic uses a `route` event joined to
 *    the `arrival` event it caused, so its edge and its time window are the trace's own. Every gauge
 *    value is a `queue_depth` or `busy_servers` field the engine published on an event. Parallel
 *    query packets use their explicit send/receipt evidence and remain separate from logical jobs.
 * 2. **Aggregates are authoritative.** A station's totals, its bucketed series and its latency
 *    distribution are read from the report and never recomputed here. Frame-derived values are labelled
 *    as frame state wherever they could be mistaken for a total.
 * 3. **Truncation is stated, not hidden.** When the trace is a retained suffix, anything derived from it
 *    is reported as a lower bound.
 *
 * Routed handoffs use the engine's departure and arrival timestamps. Explicit route destinations
 * and scheduled arrival times also preserve requests still in transit at the observation boundary.
 * A scheduled arrival is not an observed destination visit; zero-delay legs gain no invented time.
 */

import type { Graph, NodeId } from "@azmuth-hld/contracts";
import { flowEndpoints, isRequestRelationship } from "./flowWiring";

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
  | "admission_wait"
  | "awaiting_consumer_ack"
  | "awaiting_ack"
  | "awaiting_read_quorum"
  | "redelivery_backoff"
  | "backoff"
  | "arrived"
  | "queued"
  | "serving"
  | "completed"
  | "routing"
  | "rejected"
  | "journey_end";

/** A request present on an edge or at the position the playhead sits on. */
export interface FrameParticle {
  readonly queryBranch?: boolean;
  readonly queryReply?: boolean;
  /** Delivered physical work continuing after volatile broker record loss. */
  readonly orphanedDelivery?:boolean;
  /** Physical processing whose delivery lease expired; excluded from live-job inventory. */
  readonly expiredDelivery?: boolean;
  readonly waitingForLink?: boolean;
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

/** Occupancy comes from trace fields; declared outage windows come from the report's run inputs. */
export interface FrameStation {
  /** Declared admission-outage window, independent of retained occupancy observations. */
  readonly outageDeclared?: boolean;
  /** Retained caller workers, or null until a missing trace prefix is resolved by zero occupancy. */
  readonly dependencyWaiters?: number | null;
  readonly passThrough?: boolean;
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
  /** Reverse channel of an existing read wire, not another graph edge. */
  readonly queryReply?: boolean;
  readonly waitingForLink?: number;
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
  readonly inventoryKnown?: boolean;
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
  readonly readQuorumPhase?: {startMs:number;endMs:number | null;required:number | null};
  readonly visibilityExpiredMs?:number;
  readonly physicalServiceEndMs?:number | null;
  readonly processingReported?:boolean;
  readonly hopLimited?:boolean;
  readonly attemptFailed?:boolean;
  readonly consumerRedelivery?:boolean;
  readonly redeliveryBrokerId?:string;
  readonly retainedBroker?:boolean;
  readonly retryPhase?: { startMs:number;endMs:number };
  readonly cancelledTransfer?: { toStationId:string; startMs:number; endMs:number; progress:number };
  readonly arrivalKnown?: boolean;
  readonly completionKnown?: boolean;
  readonly rejected?: boolean;
  /**
   * The trace's own identity for this visit.
   *
   * The engine allocates one per leg, so this is what a ribbon segment is clickable by: the frame index's
   * lives, and the hop in and out of this visit, are all keyed by it.
   */
  readonly request: number;
  readonly stationId: string;
  readonly stationIndex: number;
  /** When the request arrived at this station, from the trace. */
  readonly arrivalMs: number;
  /** When its service started, or `null` when the trace reports no start for this visit. */
  readonly serviceStartMs: number | null;
  /** When its service ended: the route out, or the journey end at the last station. */
  readonly serviceEndMs: number;
  readonly consumerAckPhase?:{ startMs:number;endMs:number | null };
  readonly admissionPhase?:{ startMs:number;endMs:number | null };
  readonly asyncAcceptedMs?:number;
  readonly writeAckPhase?: { startMs:number;endMs:number | null;requiredCopies:number | null;version:number | null };
  /** Time spent waiting before service, or `null` when the trace reports no service start. */
  readonly waitedMs: number | null;
  /** Time in service, or `null` when the trace reports no service start. */
  readonly servedMs: number | null;
  /** Time at the station: arrival to service end. */
  readonly dwellMs: number;
}

/** One request's path through the network, end to end. */
export interface RequestJourney {
  readonly hopLimited?:boolean;
  readonly outcome?: "completed" | "rejected" | "incomplete" | "hop_limited";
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
  readonly queryCoordinator: ReadonlyMap<number,number>;
  readonly queryBranches: ReadonlySet<number>;
  readonly queryPackets: readonly { branch:number;from:string;to:string;startMs:number;movementStartMs:number;dueMs:number;receivedMs:number | null;reply:boolean }[];
  readonly orphanedProcessing: readonly { request:number;stationId:string;stationIndex:number;startMs:number;serviceStartMs:number | null;endMs:number | null;queuedSinceMs:number | null }[];
  readonly expiredProcessing: readonly { request:number; stationId:string; stationIndex:number; startMs:number; endMs:number | null; serviceStartMs:number }[];
  /** Physical outage assumptions from the run, merged once rather than scanned every frame. */
  readonly outageWindows: ReadonlyMap<string, readonly { startMs:number; endMs:number }[]>;
  readonly unmatchedRoutes: readonly { startMs: number; known?: boolean }[];
  readonly report: SimulationReport;
  /** The trace in sequence order, which is the order the engine produced it. */
  readonly trace: readonly TraceEvent[];
  readonly rejectionTimes?: readonly number[];
  readonly retryByVisit?:ReadonlyMap<number,{ request:number;arrivalMs:number }>;
  readonly retryByArrival?:ReadonlyMap<number,number>;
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
  /**
   * Every request identity's life, folded once from the trace and sorted by identity.
   *
   * This is the per-run index the packet asks for: a frame reads a request's position from its own
   * segments by binary search, so a particle costs O(log segments) and nothing walks the trace. Each
   * segment carries the station it belongs to and, while the request is between two stations, the
   * `from->to` key whose polyline the canvas already holds — so `(request, hop) -> polyline, t_start,
   * t_end` is a map lookup and a lerp rather than a search.
   */
  readonly lives: readonly RequestLife[];
  /** The same lives by request identity. */
  readonly lifeByRequest: ReadonlyMap<number, RequestLife>;
  /** Per station index, that station's reported state over time, in sequence order. */
  readonly stationRecords: readonly (readonly StationRecord[])[];
  /** Per `from->to` key, the departure millisecond of every hop the trace reports, ascending. */
  readonly edgeStarts: ReadonlyMap<string, readonly number[]>;
  /** Identity of every request the trace reports arriving with no reported hop into it. */
  readonly journeyStarts: readonly number[];
  readonly truncated: boolean;
  readonly coveredMs: number;
}

/** One reported state of one station, as a trace event carried it. */
export interface StationRecord {
  readonly dependencyWaiters?: number | null;
  readonly stationRejection?:boolean;
  readonly timeMs: number;
  readonly sequence: number;
  readonly queueDepth: number;
  readonly busyServers: number;
  readonly kind: TraceKind;
  /** Rejections this station has reported at or before this record, cumulative. */
  readonly rejections: number;
}

/** One contiguous stretch of one request's life, between two of the trace's own timestamps. */
export interface LifeSegment {
  readonly movementStartMs?: number;
  readonly pendingArrival?: boolean;
  readonly stage: RequestStage;
  readonly stationIndex: number;
  readonly stationId: string;
  /** Where the request was heading, or `null` while it sits at a station. */
  readonly toStationIndex: number | null;
  readonly toStationId: string | null;
  /** The canvas route key `from->to` while the request is on the wire, else `null`. */
  readonly routeKey: string | null;
  readonly startMs: number;
  /** Millisecond the segment ended, or `null` while the trace has not reported its end. */
  readonly endMs: number | null;
  /** Whether the request left the system at the end of this segment. */
  readonly terminal: "journey_end" | "rejection" | null;
}

/**
 * One request identity's whole life, as the trace reported it.
 *
 * The engine allocates a new identity for every routed leg, so one identity is one visit: it arrives,
 * queues, is served, and either routes on (ending that identity's life) or finishes. The segments are
 * contiguous by construction — each ends where the next begins — and every boundary is a timestamp the
 * trace carried.
 */
export interface RequestLife {
  readonly request: number;
  readonly segments: readonly LifeSegment[];
  /** Millisecond of the first event, or the covered boundary when the trace holds none. */
  readonly firstMs: number;
  /** Millisecond the identity left the system, or `null` while it is still there. */
  readonly lastMs: number | null;
  /** Where the identity was last reported, or `null` when the trace holds no station for it. */
  readonly stationId: string | null;
}

/**
 * The segment a request is in at a position, or `null` when the trace has already ended its life.
 *
 * Presence follows the trace's own last-event rule, which is also the engine's own in-system
 * arithmetic: an identity is in the system from its first event until a `journey_end` or a `rejection`,
 * A matched route retires the source visit when its destination arrival occurs. The newly allocated
 * destination visit then represents the same live journey; departed visits are not active requests.
 * An unmatched route is retained as a partial trace observation, not invented destination activity.
 */
export function lifeSegmentAt(life: RequestLife, position: number): LifeSegment | null {
  const segments = life.segments;
  let low = 0;
  let high = segments.length;
  while (low < high) {
    const middle = (low + high) >>> 1;
    if ((segments[middle]?.startMs ?? Number.POSITIVE_INFINITY) <= position) {
      low = middle + 1;
    } else {
      high = middle;
    }
  }
  const segment = low > 0 ? (segments[low - 1] ?? null) : null;
  if (segment === null || segment.terminal !== null || ((segment.stage === "backoff" || segment.stage === "redelivery_backoff") && segment.endMs !== null && position >= segment.endMs) || (segment.stage === "routing" && segment.toStationId === null) || (segment.stage === "routing" && segment.toStationId !== null && segment.endMs !== null && position >= segment.endMs && !segment.pendingArrival)) {
    return null;
  }
  return segment;
}

/** The trace's own timestamps for one visit id. */
export interface VisitEvents {
  readonly readQuorumStartMs?:number;
  readonly readQuorumEndMs?:number;
  readonly readQuorumRequired?:number;
  readonly visibilityExpiredMs?:number;
  readonly asyncAcceptedMs?:number;
  readonly consumerAckStartMs?:number;
  readonly consumerAckEndMs?:number;
  readonly admissionWaitStartMs?:number;
  readonly admissionAcceptedMs?:number;
  readonly writeAckStartMs?:number;
  readonly writeAckEndMs?:number;
  readonly writeAckCopies?:number;
  readonly writeVersion?:number;
  readonly cacheOutcome?: TraceEvent["cache_outcome"];
  readonly routeCircuitProbe?: boolean;
  readonly arrivalCircuitProbe?: boolean;
  readonly failoverFrom?: string;
  readonly rejectionReason?: TraceEvent["rejection_reason"];
  readonly requiredReadCopies?:number;
  readonly visibleReadCopiesAtArrival?:number;
  readonly requiredReplicaVersion?: number;
  readonly consumerRedelivery?:boolean;
  readonly redeliveryBrokerId?:string;
  readonly retainedBroker?:boolean;
  readonly retryAtMs?:number;
  readonly retryDueMs?:number;
  readonly routeMovementStartMs?: number;
  readonly routeTo?:string;
  readonly routeDueMs?:number;
  readonly routeStartMs?:number;
  readonly enqueueMs: number | null;
  readonly stationId: string;
  readonly stationIndex: number;
  readonly firstObservedMs: number;
  readonly lastObservedMs: number;
  readonly rejectionMs: number | null;
  readonly parentRequest: number | null | undefined;
  readonly arrivalMs: number | null;
  readonly serviceStartMs: number | null;
  readonly serviceEndMs: number | null;
  readonly hopLimited?:boolean;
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

/** Busy at least this share of the run (per-mille), a part has no slack left. */
export const SATURATED_PERMILLE = 900;

/** Work a station did not finish: turned away, or still queued or in service when the run stopped. */
function unfinishedAt(station: StationMetrics): number {
  return station.rejected + station.in_system;
}

/**
 * Stations with capacity that were overloaded (busy {@link SATURATED_PERMILLE} or more, or turning work
 * away), the one holding the most unfinished work first, then the busiest, then in engine order.
 */
export function overloadedStations(report: SimulationReport): StationMetrics[] {
  return report.stations
    .filter((station) => station.utilisation_permille !== null && (station.rejected > 0 || station.utilisation_permille >= SATURATED_PERMILLE))
    .sort((a, b) => unfinishedAt(b) - unfinishedAt(a) || (b.utilisation_permille ?? 0) - (a.utilisation_permille ?? 0) || a.station - b.station);
}

/**
 * The part that limited the run, or `null` when no station has capacity.
 *
 * Among overloaded stations it is the one where work piled up, not merely the busiest: a part can be 100%
 * busy and still finish everything that reached it while the part behind it is buried in a queue. When
 * nothing is overloaded it is the most utilised station, which says how close the run came.
 */
export function engineBottleneck(report: SimulationReport): StationMetrics | null {
  const limit = overloadedStations(report)[0];
  if (limit !== undefined) {
    return limit;
  }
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

/** Nodes without incoming flow or infrastructure wires, in document order. */
export function derivedIngress(document: Graph): readonly NodeId[] {
  const incoming = new Set<NodeId>();
  for (const edge of document.edges) {
    incoming.add(flowEndpoints(edge).to);
  }
  return document.nodes.filter((node) => !incoming.has(node.id)).map((node) => node.id);
}

/**
 * Builds every derived structure one report needs.
 *
 * Routing emits a source `route` and schedules the destination's `arrival` under a new visit ID.
 * Other events can interleave at the same timestamp, so adjacency and timing do not prove lineage.
 *
 * Explicit `parent_request` IDs join destination arrivals to their source route events. Ingress
 * arrivals have no parent. Missing source/destination records remain unknown, including retained
 * suffixes and legacy traces; neither successor rotation nor timestamp coincidence is lineage.
 */
export function buildFrameIndex(report: SimulationReport): FrameIndex {
  const trace = report.trace;
  const queryCoordinator=new Map(trace.filter(event => event.query_coordinator!=null).map(event => [event.request,event.query_coordinator!]));
  const queryBranches=new Set(trace.filter(event => event.query_coordinator!=null).map(event => event.request));
  const queryReceipts=new Map<number,number>(),replyReceipts=new Map<number,number>();
  for (const event of trace) {
    if (event.kind==='read_query_received' && event.query?.branch!=null) queryReceipts.set(event.query.branch,event.time_ms);
    if (event.kind==='read_reply_received' && event.query?.branch!=null) replyReceipts.set(event.query.branch,event.time_ms);
  }
  const queryPackets:FrameIndex['queryPackets'][number][]=[];
  for (const event of trace) {
    if (event.kind!=="read_query_send" && event.kind!=="read_reply_send") continue;
    const query=event.query;
    if (query?.branch==null || query.peer==null || query.arrival_due_ms==null) continue;
    queryBranches.add(query.branch);
    if (event.kind==='read_query_send') queryCoordinator.set(query.branch,event.request);
    const reply=event.kind==="read_reply_send";
    const receivedMs=(reply?replyReceipts:queryReceipts).get(query.branch) ?? null;
    queryPackets.push({branch:query.branch,from:event.station_id,to:query.peer,startMs:event.time_ms,movementStartMs:query.transmission_start_ms ?? event.time_ms,dueMs:query.arrival_due_ms,receivedMs,reply});
  }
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

  const retryByVisit=new Map<number,{ request:number;arrivalMs:number }>();
  const retryByArrival=new Map<number,number>();
  const retryDeclarations=new Map(trace.filter(event => event.kind==='retry' || event.kind==='consumer_redelivery').map(event => [event.request,event]));
  const hops: RequestHop[] = [];
  const hopsByStation: RequestHop[][] = report.model.stations.map(() => []);
  const pending: { request: number; fromIndex: number; startMs: number; routeOrdinal: number; known: boolean }[] = [];
  /** Routes taken per station so far, which is the engine's own equal-split rotation position. */
  const routedSoFar = new Map<number, number>();
  /** Identities the trace has already shown, so a first sighting is a birth. */
  const seenRequests = new Set<number>();

  trace.forEach((event, order) => {
    // Receipt metadata is emitted immediately before arrival; it does not consume that arrival.
    if (event.kind === "consumer_lease_start") return;
    if (event.kind === "route") {
      const routeOrdinal = routedSoFar.get(event.station) ?? 0;
      routedSoFar.set(event.station, routeOrdinal + 1);
      seenRequests.add(event.request);
      pending.push({ request: event.request, fromIndex: event.station, startMs: event.time_ms, routeOrdinal, known: event.route_to != null && event.arrival_due_ms != null && stationIndexById.has(event.route_to) });
      return;
    }
    if (event.kind==='consumer_redelivery_ready' || event.kind==='rejection') {
      const declaration=event.parent_request==null ? undefined : retryDeclarations.get(event.parent_request);
      if (declaration?.kind==='consumer_redelivery' && declaration.retry_request===event.request) {
        retryByVisit.set(declaration.request,{ request:event.request,arrivalMs:event.time_ms });
        retryByArrival.set(event.request,declaration.request);
        seenRequests.add(event.request);return;
      }
    }
    if (event.kind !== "arrival") {
      seenRequests.add(event.request);
      return;
    }
    const retry=event.parent_request == null ? undefined : retryDeclarations.get(event.parent_request);
    if (retry?.retry_request===event.request) {
      retryByVisit.set(retry.request,{ request:event.request,arrivalMs:event.time_ms });
      retryByArrival.set(event.request,retry.request);seenRequests.add(event.request);return;
    }
    const fresh = !seenRequests.has(event.request);
    seenRequests.add(event.request);
    if (!fresh) {
      // A request returning to a station it has already been seen at is a cycle, not a new leg.
      return;
    }
    // Match the explicit engine lineage. Ingress and legacy arrivals without a parent are never
    // guessed into a pending route, even when timestamps and destinations happen to coincide.
    const match = event.parent_request == null ? -1 : pending.findIndex(candidate => candidate.request === event.parent_request);
    if (match === -1) {
      // The retained trace does not establish a source route for this arrival.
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

  // Unobserved destinations remain unknown. Never infer an open hop from rotation counters:
  // a retained suffix does not reveal how many routes preceded it.

  const edges: IndexedEdge[] = [];
  for (const route of report.model.routes) {
    if (!isRequestRelationship(route.relationship)) continue;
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
  // One record per visit, updated in place: this runs several times per trace event, and copying the
  // record each time was a large share of the time an index takes to build.
  const put = (request: number, change: Partial<VisitEvents>): void => {
    const existing = visitEvents.get(request);
    if (existing !== undefined) {
      Object.assign(existing, change);
      return;
    }
    const first: VisitEvents = {
      stationId: "", stationIndex: -1, firstObservedMs: 0, lastObservedMs: 0, rejectionMs: null, parentRequest: undefined,
      arrivalMs: null,
      enqueueMs: null,
      serviceStartMs: null,
      serviceEndMs: null,
      journeyEndMs: null,
      reportedEndToEndMs: null,
    };
    visitEvents.set(request, Object.assign(first, change));
  };
  const byRequest = new Map<number, TraceEvent[]>();
  for (const event of trace) {
    if (event.kind==='read_quorum_start') put(event.request,{readQuorumStartMs:event.time_ms,readQuorumRequired:event.query?.required_replies});
    if (event.kind==='read_quorum_complete') put(event.request,{readQuorumEndMs:event.time_ms});
    put(event.request, { stationId: event.station_id, stationIndex: event.station, parentRequest: event.parent_request, firstObservedMs: visitEvents.get(event.request)?.firstObservedMs ?? event.time_ms, lastObservedMs: event.time_ms });
    if (event.kind === "service_end" && event.cache_outcome != null) put(event.request,{ cacheOutcome:event.cache_outcome });
    if (event.kind === "route") put(event.request,{ routeCircuitProbe:event.circuit_probe === true,failoverFrom:event.failover_from ?? undefined });
    if (event.kind === "arrival") put(event.request,{ arrivalCircuitProbe:event.circuit_probe === true });
    if (event.kind === "rejection") put(event.request,{ rejectionReason:event.rejection_reason });
    if (event.kind === "arrival") put(event.request,{ requiredReadCopies:event.required_read_copies ?? undefined,visibleReadCopiesAtArrival:event.visible_read_copies ?? undefined });
    if (event.required_replica_version != null) put(event.request,{ requiredReplicaVersion:event.required_replica_version });
    if (event.kind === 'consumer_lease_expired') put(event.request,{ visibilityExpiredMs:event.time_ms });
    if (event.kind === 'consumer_ack_wait') put(event.request,{ consumerAckStartMs:event.time_ms });
    if (event.kind === 'consumer_ack') put(event.request,{ consumerAckEndMs:event.time_ms });
    if (event.kind === 'admission_wait') put(event.request,{ admissionWaitStartMs:event.time_ms });
    if ((event.kind === 'enqueue' || event.kind === 'service_start') && visitEvents.get(event.request)?.admissionWaitStartMs != null && visitEvents.get(event.request)?.admissionAcceptedMs == null) put(event.request,{ admissionAcceptedMs:event.time_ms });
    if (event.kind === 'async_handoff') put(event.request,{ asyncAcceptedMs:event.time_ms });
    if (event.kind === 'write_ack_wait') put(event.request,{ writeAckStartMs:event.time_ms,writeAckCopies:event.required_write_copies ?? undefined,writeVersion:event.write_version ?? undefined });
    if (event.kind === 'write_ack') put(event.request,{ writeAckEndMs:event.time_ms });
    if (event.kind==='consumer_redelivery') put(event.request,{ consumerRedelivery:true,redeliveryBrokerId:event.redelivery_broker ?? undefined,retryAtMs:event.time_ms,retryDueMs:event.retry_due_ms ?? undefined,consumerAckEndMs:event.time_ms });
    const redelivery=event.parent_request==null ? undefined : retryDeclarations.get(event.parent_request);
    if (redelivery?.kind==='consumer_redelivery' && redelivery.retry_request===event.request) put(event.request,{ retainedBroker:true });
    if (event.kind==='consumer_redelivery_ready') put(event.request,{ arrivalMs:event.time_ms });
    if (event.kind === "retry") put(event.request,{ retryAtMs:event.time_ms,retryDueMs:event.retry_due_ms ?? undefined });
    if (event.kind === "route") put(event.request,{ routeMovementStartMs:event.transmission_start_ms ?? event.time_ms,routeTo:event.route_to ?? undefined,routeDueMs:event.arrival_due_ms ?? undefined,routeStartMs:event.time_ms });
    if (event.kind === "enqueue") put(event.request, { enqueueMs: event.time_ms });
    if (event.kind === "rejection") put(event.request, { rejectionMs: event.time_ms });
    if (event.kind === "arrival") {
      put(event.request, { arrivalMs: event.time_ms });
    } else if (event.kind === "service_start") {
      put(event.request, { serviceStartMs: event.time_ms });
    } else if (event.kind === "service_end") {
      put(event.request, { serviceEndMs: event.time_ms });
    } else if (event.kind === "journey_end") {
      put(event.request, { journeyEndMs: event.time_ms,hopLimited:event.hop_limited ?? undefined });
    }
    if (event.end_to_end_latency_ms !== null) {
      put(event.request, { reportedEndToEndMs: event.end_to_end_latency_ms });
    }
    const bucket = byRequest.get(event.request);
    if (bucket === undefined) {
      byRequest.set(event.request, [event]);
    } else {
      bucket.push(event);
    }
  }

  // The per-run lives. One identity is one visit, folded from its own events; nothing here searches the
  // trace again, so a frame can place every particle from the index alone.
  const orphanedProcessing: { request:number;stationId:string;stationIndex:number;startMs:number;serviceStartMs:number | null;endMs:number | null;queuedSinceMs:number | null }[]=[];
  const expiredProcessing: { request:number; stationId:string; stationIndex:number; startMs:number; endMs:number | null; serviceStartMs:number }[] = [];
  const lives: RequestLife[] = [];
  const lifeByRequest = new Map<number, RequestLife>();
  for (const [request, events] of byRequest) {
    const loss=events.find(event => event.kind==='rejection' && event.rejection_reason==='broker_message_lost' && event.delivery_orphaned===true);
    if (loss) {
      const start=events.find(event => event.kind==='service_start');
      const end=events.find(event => event.kind==='service_end' || event.kind==='consumer_delivery_rejected' && event.time_ms>=loss.time_ms);
      const queued=events.find(event => event.kind==='enqueue' && event.sequence<loss.sequence);
      if ((!end || end.time_ms>loss.time_ms) && (start || queued)) orphanedProcessing.push({ request,stationId:loss.station_id,stationIndex:loss.station,startMs:queued ? loss.time_ms : Math.max(loss.time_ms,start!.time_ms),serviceStartMs:start?.time_ms ?? null,endMs:end?.time_ms ?? null,queuedSinceMs:queued?.time_ms ?? null });
    }
    const expiry=events.find(event => event.kind==='consumer_lease_expired');
    const start=events.find(event => event.kind==='service_start');
    const end=events.find(event => event.kind==='service_end');
    // Only actual reported processing can establish detached occupancy. A clipped trace does not
    // justify inventing a service start, nor does an expired queued delivery imply processing.
    if (expiry && start && start.sequence < expiry.sequence && (!end || end.sequence > expiry.sequence)) {
      expiredProcessing.push({ request,stationId:expiry.station_id,stationIndex:expiry.station,startMs:expiry.time_ms,endMs:end?.time_ms ?? null,serviceStartMs:start.time_ms });
    }
    const life = foldLife(request, events, hopByVisit, report.covered_ms, stationIndexById,retryByVisit);
    lives.push(life);
    lifeByRequest.set(request, life);
  }
  lives.sort((left, right) => left.request - right.request);

  // One station's reported state over time, in sequence order, so a frame's gauges come from a binary
  // search rather than a walk of the trace.
  const stationRecords: StationRecord[][] = report.model.stations.map(() => []);
  const rejectionTotals = new Map<number, number>();
  const callerCounts = new Map<number, number | null>();
  for (const event of trace) {
    const bucket = stationRecords[event.station];
    if (bucket === undefined) {
      continue;
    }
    const rejections =
      (rejectionTotals.get(event.station) ?? 0) + ((event.kind === "read_query_rejected" || event.kind === "rejection" || event.kind === "retry" || event.kind === "consumer_delivery_rejected" || event.kind === "consumer_lease_expired") && event.counts_as_station_rejection !== false || (event.kind === "abandoned_end" && event.counts_as_station_rejection === true) ? 1 : 0);
    rejectionTotals.set(event.station, rejections);
    let dependencyWaiters=callerCounts.has(event.station) ? callerCounts.get(event.station)! : report.truncation.dropped === 0 ? 0 : null;
    if (dependencyWaiters !== null) {
      if (event.kind === 'caller_wait') dependencyWaiters+=1;
      if (event.kind === 'caller_release') dependencyWaiters=Math.max(0,dependencyWaiters-1);
    }
    // No worker can be retained if the engine reports zero occupied workers.
    if (event.busy_servers === 0) dependencyWaiters=0;
    callerCounts.set(event.station,dependencyWaiters);
    bucket.push({
      dependencyWaiters,
      timeMs: event.time_ms,
      sequence: event.sequence,
      queueDepth: event.queue_depth,
      busyServers: event.busy_servers,
      kind: event.kind,
      stationRejection:event.kind === "abandoned_end" ? event.counts_as_station_rejection === true : event.counts_as_station_rejection !== false,
      rejections,
    });
  }
  for (const bucket of stationRecords) {
    bucket.sort((left, right) => left.timeMs - right.timeMs || left.sequence - right.sequence);
  }

  // Departure milliseconds per drawn edge, so the crossings figure is a binary search too.
  const edgeStarts = new Map<string, number[]>();
  for (const event of trace) {
    if (event.kind !== "route") continue;
    const target = event.route_to ?? hopByVisit.get(event.request)?.toStationId;
    if (target == null) continue;
    const key = `${event.station_id}->${target}`;
    const starts = edgeStarts.get(key);
    if (starts === undefined) edgeStarts.set(key, [event.time_ms]);
    else starts.push(event.time_ms);
  }
  for (const packet of queryPackets) {
    const key=`${packet.from}->${packet.to}`,starts=edgeStarts.get(key) ?? [];
    starts.push(packet.startMs);edgeStarts.set(key,starts);
  }
  for (const starts of edgeStarts.values()) {
    starts.sort((left, right) => left - right);
  }

  const journeyStarts: number[] = [];
  for (const [request, events] of visitEvents) {
    if (events.arrivalMs !== null && !hopByArrival.has(request) && events.parentRequest === null) {
      journeyStarts.push(request);
    }
  }
  journeyStarts.sort((left, right) => left - right);

  const outageWindows=new Map<string,{ startMs:number;endMs:number }[]>();
  for (const workload of report.model.run.workloads ?? []) for (const outage of [...(workload.outages ?? []),...(workload.broker_restarts ?? [])]) {
    const windows=outageWindows.get(outage.node_id) ?? [];
    windows.push({ startMs:outage.start_ms,endMs:outage.end_ms });
    outageWindows.set(outage.node_id,windows);
  }
  for (const [id,windows] of outageWindows) {
    windows.sort((a,b) => a.startMs-b.startMs || a.endMs-b.endMs);
    const merged:typeof windows=[];
    for (const window of windows) {
      const previous=merged.at(-1);
      if (previous && window.startMs <= previous.endMs) previous.endMs=Math.max(previous.endMs,window.endMs);
      else merged.push({ ...window });
    }
    outageWindows.set(id,merged);
  }

  return {
    report,
    trace,
    queryCoordinator,queryBranches,queryPackets,
    outageWindows,
    rejectionTimes:trace.filter(event => event.kind === "rejection").map(event => event.time_ms),
    retryByVisit,retryByArrival,
    unmatchedRoutes: pending,
    timeline,
    hopsByStation,
    hops,
    edges,
    stationIds,
    stationIndexById,
    hopByVisit,
    hopByArrival,
    visitEvents,
    lives,
    expiredProcessing,
    orphanedProcessing,
    lifeByRequest,
    stationRecords,
    edgeStarts,
    journeyStarts,
    truncated: report.truncation.truncated,
    coveredMs: report.covered_ms,
  };
}

const frameIndexes = new WeakMap<SimulationReport, FrameIndex>();

/**
 * The index of a report, built once however often it is asked for.
 *
 * A re-run turns the report on screen into the previous report, whose index already exists. Entries go
 * away with their report.
 */
export function frameIndexOf(report: SimulationReport): FrameIndex {
  let index = frameIndexes.get(report);
  if (index === undefined) {
    index = buildFrameIndex(report);
    frameIndexes.set(report, index);
  }
  return index;
}

/** A segment being folded, before its end is known. */
interface SegmentDraft {
  movementStartMs?: number;
  pendingArrival?: boolean;
  stage: RequestStage;
  stationIndex: number;
  stationId: string;
  toStationIndex: number | null;
  toStationId: string | null;
  routeKey: string | null;
  startMs: number;
  endMs: number | null;
  terminal: "journey_end" | "rejection" | null;
}

/**
 * Folds one request identity's events into contiguous segments.
 *
 * Every boundary is a timestamp the trace carried, and each segment ends exactly where the next begins,
 * so a position between two events is inside exactly one segment. A `route` event ends the identity: the
 * engine allocates a new one for the destination, and the leg's own reported interval comes from the hop
 * the route was matched to. A life whose last event is a route or a terminal event is over; one whose
 * last event is an arrival, an enqueue, a service start or a service end is still in the system at the
 * observation boundary, and says so with a `null` end.
 */
function foldLife(
  request: number,
  events: readonly TraceEvent[],
  hopByVisit: ReadonlyMap<number, RequestHop>,
  coveredMs: number,
  stationIndexes: ReadonlyMap<string, number>,
  retries:ReadonlyMap<number,{ request:number;arrivalMs:number }>,
): RequestLife {
  const segments: SegmentDraft[] = [];
  let open: SegmentDraft | null = null;

  /** Closes whatever is open where the next segment begins, and returns the new one. */
  const begin = (draft: SegmentDraft): SegmentDraft => {
    if (open !== null && open.endMs === null) {
      open.endMs = Math.max(draft.startMs, open.startMs);
    }
    open = draft;
    segments.push(draft);
    return draft;
  };
  const at = (event: TraceEvent): Pick<SegmentDraft, "stationIndex" | "stationId"> => ({
    stationIndex: event.station,
    stationId: event.station_id,
  });
  /** A segment at a station: no destination and no route, which is what a particle's position needs. */
  const place = (): Pick<SegmentDraft, "toStationIndex" | "toStationId" | "routeKey"> => ({
    toStationIndex: null,
    toStationId: null,
    routeKey: null,
  });

  for (const event of events) {
    // Expired processing remains physical work, not a resurrected logical job. Its independent
    // interval is indexed separately, while redelivery/backoff continues the retained job here.
    if (event.delivery_orphaned && (event.kind==='service_start' || event.kind==='service_end' || event.kind==='consumer_ack_ignored')) continue;
    if (event.delivery_expired && (event.kind==='service_end' || event.kind==='consumer_ack_ignored')) continue;
    switch (event.kind) {
      case "read_quorum_start":
        begin({stage:"awaiting_read_quorum",...at(event),...place(),startMs:event.time_ms,endMs:null,terminal:null});
        break;
      case "read_query_rejected":
      case "read_reply_send":
        begin({stage:"completed",...at(event),...place(),startMs:event.time_ms,endMs:event.time_ms,terminal:"journey_end"});
        break;
      case "consumer_redelivery": {
        const broker=event.redelivery_broker ?? '';
        begin({ stage:'redelivery_backoff',stationId:broker,stationIndex:stationIndexes.get(broker) ?? -1,...place(),startMs:event.time_ms,endMs:retries.get(request)?.arrivalMs ?? null,terminal:null });
        break;
      }
      case "consumer_redelivery_ready":
        begin({ stage:'arrived',...at(event),...place(),startMs:event.time_ms,endMs:null,terminal:null });
        break;
      case "call_timeout":
        // A timed-out call with retries left waits at the caller for the backoff; the re-send is a new
        // identity that routes when the backoff ends. Without retries the rejection that follows ends it.
        if (event.retry_request != null && event.retry_due_ms != null) {
          begin({ stage:'backoff',...at(event),...place(),startMs:event.time_ms,endMs:event.retry_due_ms,terminal:null });
        }
        break;
      case "abandoned_end":
        // Work the caller stopped waiting for: it leaves the system here and is never a journey outcome.
        begin({ stage:"journey_end",...at(event),...place(),startMs:event.time_ms,endMs:event.time_ms,terminal:"journey_end" });
        break;
      case "retry":
        begin({ stage:'backoff',...at(event),...place(),startMs:event.time_ms,endMs:retries.get(request)?.arrivalMs ?? null,terminal:null });
        break;
      case "arrival":
        begin({ stage: "arrived", ...at(event), ...place(), startMs: event.time_ms, endMs: null, terminal: null });
        break;
      case "enqueue":
        begin({ stage: "queued", ...at(event), ...place(), startMs: event.time_ms, endMs: null, terminal: null });
        break;
      case "service_start":
        begin({ stage: "serving", ...at(event), ...place(), startMs: event.time_ms, endMs: null, terminal: null });
        break;
      case "consumer_ack_wait":
        begin({ stage:"awaiting_consumer_ack",...at(event),...place(),startMs:event.time_ms,endMs:null,terminal:null });
        break;
      case "consumer_ack":
        begin({ stage:"completed",...at(event),...place(),startMs:event.time_ms,endMs:null,terminal:null });
        break;
      case "admission_wait":
        begin({ stage:"admission_wait",...at(event),...place(),startMs:event.time_ms,endMs:null,terminal:null });
        break;
      case "write_ack_wait":
        begin({ stage:"awaiting_ack",...at(event),...place(),startMs:event.time_ms,endMs:null,terminal:null });
        break;
      case "write_ack":
      case "service_end":
        begin({ stage: "completed", ...at(event), ...place(), startMs: event.time_ms, endMs: null, terminal: null });
        break;
      case "rejection": {
        const draft = begin({ stage: "rejected", ...at(event), ...place(), startMs: event.time_ms, endMs: null, terminal: "rejection" });
        draft.endMs = event.time_ms;
        break;
      }
      case "journey_end": {
        // A terminal event is its own segment, because presence follows the trace's last-event rule: at
        // or after a journey_end or a rejection the request is not in the system, and before it the
        // segment the trace last reported still stands.
        begin({
          stage: "journey_end",
          ...at(event),
          ...place(),
          startMs: event.time_ms,
          endMs: event.time_ms,
          terminal: "journey_end",
        });
        break;
      }
      case "route": {
        const hop = hopByVisit.get(request);
        const toStationId = hop?.toStationId ?? (event.route_to && stationIndexes.has(event.route_to) ? event.route_to : null);
        begin({
          stage: "routing",
          ...at(event),
          toStationIndex: hop?.toIndex ?? (toStationId === null ? null : stationIndexes.get(toStationId) ?? null),
          toStationId,
          routeKey: toStationId === null ? null : `${event.station_id}->${toStationId}`,
          startMs: event.time_ms,
          endMs: hop?.endMs ?? event.arrival_due_ms ?? Math.max(event.time_ms, coveredMs),
          pendingArrival: hop === undefined && toStationId !== null && event.arrival_due_ms != null,
          movementStartMs: event.transmission_start_ms ?? event.time_ms,
          terminal: null,
        });
        break;
      }
    }
  }

  const firstMs = events[0]?.time_ms ?? 0;
  const last = segments[segments.length - 1] ?? null;
  const lastMs =
    last === null
      ? null
      : last.terminal !== null || ((last.stage === "routing" && !last.pendingArrival) || ((last.stage === "backoff" || last.stage === "redelivery_backoff") && last.endMs !== null))
        ? (last.endMs ?? firstMs)
        : null;
  return {
    request,
    segments: segments.map((draft) => ({
      stage: draft.stage,
      stationIndex: draft.stationIndex,
      stationId: draft.stationId,
      toStationIndex: draft.toStationIndex,
      toStationId: draft.toStationId,
      routeKey: draft.routeKey,
      startMs: draft.startMs,
      endMs: draft.endMs,
      terminal: draft.terminal,
      pendingArrival: draft.pendingArrival,
      movementStartMs: draft.movementStartMs,
    })),
    firstMs,
    lastMs,
    stationId: last?.stationId ?? null,
  };
}

/** The last station record at or before a position, by binary search. */
function recordAtOrBefore(records: readonly StationRecord[], position: number): StationRecord | null {
  let low = 0;
  let high = records.length;
  while (low < high) {
    const middle = (low + high) >>> 1;
    if ((records[middle]?.timeMs ?? Number.POSITIVE_INFINITY) <= position) {
      low = middle + 1;
    } else {
      high = middle;
    }
  }
  return low > 0 ? (records[low - 1] ?? null) : null;
}

/** How many of a sorted millisecond list fall at or before a position. */
function countAtOrBefore(sorted: readonly number[], position: number): number {
  let low = 0;
  let high = sorted.length;
  while (low < high) {
    const middle = (low + high) >>> 1;
    if ((sorted[middle] ?? Number.POSITIVE_INFINITY) <= position) {
      low = middle + 1;
    } else {
      high = middle;
    }
  }
  return low;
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
  visitId=index.queryCoordinator.get(visitId) ?? visitId;
  if (!index.visitEvents.has(visitId) && !index.hopByArrival.has(visitId) && !index.hopByVisit.has(visitId)) {
    return null;
  }
  const seen = new Set<number>();
  let first = visitId;
  while (true) {
    const incoming = index.hopByArrival.get(first);
    const parent=incoming?.request ?? index.retryByArrival?.get(first);
    if (parent === undefined || seen.has(parent)) {
      break;
    }
    seen.add(parent);
    first = parent;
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
    const retry:{ request:number;arrivalMs:number } | undefined=events?.rejectionMs == null ? index.retryByVisit?.get(current) : undefined;
    const originalHop = index.hopByVisit.get(current);
    const outgoing = events?.rejectionMs != null ? undefined : originalHop;
    const stationId = outgoing?.fromStationId ?? incoming?.toStationId ?? events?.stationId ?? "";
    const stationIndex = outgoing?.fromIndex ?? incoming?.toIndex ?? events?.stationIndex ?? -1;
    const arrivalMs = events?.arrivalMs ?? incoming?.endMs ?? events?.firstObservedMs ?? 0;
    const serviceEndMs = events?.rejectionMs ?? events?.retryAtMs ?? outgoing?.startMs ?? events?.journeyEndMs ?? events?.consumerAckEndMs ?? (events?.consumerAckStartMs != null ? index.coveredMs : undefined) ?? events?.writeAckEndMs ?? (events?.writeAckStartMs != null ? index.coveredMs : undefined) ?? (events?.readQuorumStartMs!=null ? events.readQuorumEndMs ?? index.coveredMs : undefined) ?? events?.serviceEndMs ?? events?.rejectionMs ?? events?.lastObservedMs ?? arrivalMs;
    const serviceStartMs = events?.serviceStartMs!=null && (events.rejectionMs==null || events.serviceStartMs<=events.rejectionMs) ? events.serviceStartMs : null;
    const cancelledRoute=originalHop ? { to:originalHop.toStationId,start:originalHop.startMs,due:originalHop.endMs } : events?.routeTo != null && events.routeDueMs != null && events.routeStartMs != null ? { to:events.routeTo,start:events.routeStartMs,due:events.routeDueMs } : null;
    visits.push({
      readQuorumPhase:events?.readQuorumStartMs!=null ? {startMs:events.readQuorumStartMs,endMs:events.readQuorumEndMs ?? events.rejectionMs ?? null,required:events.readQuorumRequired ?? null} : undefined,
      visibilityExpiredMs:events?.visibilityExpiredMs,
      physicalServiceEndMs:events?.serviceEndMs,
      processingReported:events?.serviceStartMs!=null || events?.serviceEndMs!=null,
      hopLimited:events?.hopLimited,
      consumerRedelivery:events?.consumerRedelivery,
      redeliveryBrokerId:events?.redeliveryBrokerId,
      retainedBroker:events?.retainedBroker,
      attemptFailed:events?.retryAtMs != null,
      retryPhase:events?.retryAtMs != null ? { startMs:events.retryAtMs,endMs:events.rejectionMs ?? retry?.arrivalMs ?? Math.min(index.coveredMs,events.retryDueMs ?? index.coveredMs) } : undefined,
      cancelledTransfer:events?.rejectionMs != null && cancelledRoute ? { toStationId:cancelledRoute.to,startMs:cancelledRoute.start,endMs:events.rejectionMs,progress:Math.max(0,Math.min(1,(events.rejectionMs-(events.routeMovementStartMs ?? cancelledRoute.start))/Math.max(1,cancelledRoute.due-(events.routeMovementStartMs ?? cancelledRoute.start)))) } : undefined,
      consumerAckPhase:events?.consumerAckStartMs != null ? { startMs:events.consumerAckStartMs,endMs:events.consumerAckEndMs ?? events.rejectionMs ?? null } : undefined,
      admissionPhase:events?.admissionWaitStartMs != null ? { startMs:events.admissionWaitStartMs,endMs:events.admissionAcceptedMs ?? events.rejectionMs ?? events.retryAtMs ?? null } : undefined,
      asyncAcceptedMs:events?.asyncAcceptedMs,
      writeAckPhase:events?.writeAckStartMs != null ? { startMs:events.writeAckStartMs,endMs:events.writeAckEndMs ?? events.rejectionMs ?? null,requiredCopies:events.writeAckCopies ?? null,version:events.writeVersion ?? null } : undefined,
      request: current,
      arrivalKnown: events?.arrivalMs !== null && events?.arrivalMs !== undefined || incoming !== undefined,
      completionKnown: events?.readQuorumStartMs!=null && events.readQuorumEndMs==null && events.rejectionMs==null ? false : events?.consumerAckStartMs != null && events.consumerAckEndMs == null && events.rejectionMs == null ? false : events?.writeAckStartMs != null && events.writeAckEndMs == null && events.rejectionMs == null ? false : events?.retryAtMs != null || outgoing !== undefined || events?.serviceEndMs != null || events?.journeyEndMs != null,
      rejected: events?.rejectionMs != null,
      stationId,
      stationIndex,
      arrivalMs,
      serviceStartMs,
      serviceEndMs,
      waitedMs: serviceStartMs === null && events?.enqueueMs != null && (events.rejectionMs != null || events.retryAtMs != null) ? (events.retryAtMs ?? events.rejectionMs!) - events.enqueueMs : serviceStartMs === null || (events?.arrivalMs == null && incoming === undefined) ? null : serviceStartMs - arrivalMs,
      servedMs: serviceStartMs === null ? null : events?.serviceEndMs != null ? Math.min(events.serviceEndMs,events.rejectionMs ?? events.serviceEndMs)-serviceStartMs : events?.rejectionMs != null ? events.rejectionMs-serviceStartMs : outgoing === undefined ? null : serviceEndMs - serviceStartMs,
      dwellMs: serviceEndMs - arrivalMs,
    });
    if (retry) { current=retry.request;continue; }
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
  const hopLimited=index.visitEvents.get(lastVisitId)?.hopLimited ?? (index.report.network.truncated_journeys===0 ? false : undefined);
  return {
    hopLimited,
    visits,
    totalMs,
    reportedEndToEndMs: reported,
    matches: reported === null ? null : totalMs === reported,
    outcome: hopLimited ? "hop_limited" : complete && hopLimited!==undefined ? "completed" : lastVisit.rejected ? "rejected" : "incomplete",
    complete: complete && hopLimited===false && index.visitEvents.get(firstVisit.request)?.parentRequest === null && visits.every(visit => visit.arrivalKnown !== false && visit.completionKnown !== false),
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

/** Builds the station gauges at a position from the trace's own reported state fields. */
function buildStations(index: FrameIndex, position: number): FrameStation[] {
  const report = index.report;
  const stations: FrameStation[] = [];
  for (const [index_, station] of report.model.stations.entries()) {
    const last = recordAtOrBefore(index.stationRecords[index_] ?? [], position);
    stations.push({
      id: station.id,
      passThrough: station.role === "pass_through",
      outageDeclared:(index.outageWindows.get(station.id) ?? []).some(window => window.startMs <= position && position < window.endMs),
      index: index_,
      dependencyWaiters: last ? last.dependencyWaiters ?? null : report.truncation.dropped === 0 ? 0 : null,
      queueDepth: last?.queueDepth ?? 0,
      busyServers: last?.busyServers ?? 0,
      servers: station.servers,
      stateAtMs: last?.timeMs ?? 0,
      stateSequence: last?.sequence ?? -1,
      lowerBound: index.truncated && last === null,
      rejectionsSeen: last?.rejections ?? 0,
      rejecting: ((last?.kind === "read_query_rejected" || last?.kind === "rejection" || last?.kind === "consumer_delivery_rejected" || last?.kind === "consumer_lease_expired") && last.stationRejection !== false) || (last?.kind === "abandoned_end" && last.stationRejection === true),
      band: utilisationBand(stationMetrics(report, station.id)?.utilisation_permille ?? null),
    });
  }
  return stations;
}

/** Builds the edge traffic picture at a position from the trace's own route events. */
function buildEdges(index: FrameIndex, position: number): FrameEdge[] {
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
      crossings: countAtOrBefore(index.edgeStarts.get(key) ?? [], position),
      inFlight: 0,
      relationship: edge.relationship,
    });
  }

  for (const packet of index.queryPackets) {
    const key=`${packet.from}->${packet.to}`;
    if (!packet.reply || seen.has(key)) continue;
    const from=index.stationIndexById.get(packet.from),to=index.stationIndexById.get(packet.to);
    if (from===undefined || to===undefined) continue;
    seen.add(key);
    edges.push({id:key,fromStationId:packet.from,toStationId:packet.to,fromIndex:from,toIndex:to,crossings:countAtOrBefore(index.edgeStarts.get(key) ?? [],position),inFlight:0,relationship:null,queryReply:true});
  }
  return edges;
}

/**
 * Builds one frame. Pure: the result depends only on `index` and `position`.
 *
 * `index` holds the report, so a frame cannot be built from a report the index does not describe. Every
 * particle is one binary search in the index's own lives plus one arithmetic step: the polyline it is
 * drawn along is the `routeKey` its segment carries, resolved by the canvas in one map lookup. No frame
 * walks the trace, and no frame allocates a DOM node per event.
 */
export function buildFrame(index: FrameIndex, position: number): SimulationFrame {
  const clamped = Math.max(0, Math.min(position, Math.max(0, index.coveredMs)));
  const stations = buildStations(index, clamped);
  const edges = buildEdges(index, clamped);

  const particles: FrameParticle[] = [];
  const inFlightByEdge = new Map<string, number>();
  const waitingByEdge = new Map<string, number>();
  let inSystem = 0;

  for (const life of index.lives) {
    const segment = lifeSegmentAt(life, clamped);
    if (segment === null) {
      // The trace ended this request's life before the position: journey_end or rejection.
      continue;
    }
    const queryBranch=index.queryBranches.has(life.request);
    if (!queryBranch) inSystem += 1;
    // Where the trace last reported the request, which is where the card's own figures are reported.
    if (segment.stage !== "routing") {
    particles.push({
      queryBranch,
      request: life.request,
      stationId: segment.stationId,
      stationIndex: segment.stationIndex,
      toStationId: null,
      toStationIndex: null,
      dwellMs: 0,
      sinceMs: segment.startMs,
      untilMs: null,
      progress: null,
      stage: segment.stage,
      elapsedMs: Math.max(0, clamped - segment.startMs),
      onEdge: false,
    });
    }

    // A route leg is also a request on the wire, drawn along the leg's own reported interval. Its window
    // is the hop's two timestamps; a zero-length leg sits at the source, where the engine reported it.
    if (segment.stage === "routing" && segment.routeKey !== null && segment.endMs !== null) {
      if (clamped <= segment.endMs || segment.pendingArrival) {
        const movementStart = Math.max(segment.startMs, segment.movementStartMs ?? segment.startMs);
        const waitingForLink = clamped < movementStart;
        const dwell = Math.max(0, segment.endMs - movementStart);
        const counts = waitingForLink ? waitingByEdge : inFlightByEdge;
        counts.set(segment.routeKey, (counts.get(segment.routeKey) ?? 0) + 1);
        particles.push({
          request: life.request,
          stationId: segment.stationId,
          stationIndex: segment.stationIndex,
          toStationId: segment.toStationId,
          toStationIndex: segment.toStationIndex,
          dwellMs: dwell,
          sinceMs: segment.startMs,
          untilMs: segment.endMs,
          progress: waitingForLink ? 0 : dwell > 0 ? Math.min(1, Math.max(0, (clamped - movementStart) / dwell)) : null,
          waitingForLink,
          stage: "routing",
          elapsedMs: Math.max(0, clamped - segment.startMs),
          onEdge: true,
        });
      }
    }
  }

  for (const packet of index.queryPackets) {
    if (clamped<packet.startMs || packet.receivedMs!==null && clamped>=packet.receivedMs) continue;
    const from=index.stationIndexById.get(packet.from),to=index.stationIndexById.get(packet.to);
    if (from===undefined || to===undefined) continue;
    const waitingForLink=clamped<packet.movementStartMs;
    const dwell=Math.max(0,packet.dueMs-packet.movementStartMs);
    const key=`${packet.from}->${packet.to}`,counts=waitingForLink?waitingByEdge:inFlightByEdge;
    counts.set(key,(counts.get(key) ?? 0)+1);
    particles.push({request:packet.branch,stationId:packet.from,stationIndex:from,toStationId:packet.to,toStationIndex:to,dwellMs:dwell,sinceMs:packet.startMs,untilMs:packet.receivedMs,progress:waitingForLink?0:dwell>0?Math.min(1,Math.max(0,(clamped-packet.movementStartMs)/dwell)):null,waitingForLink,stage:"routing",elapsedMs:Math.max(0,clamped-packet.startMs),onEdge:true,queryBranch:true,queryReply:packet.reply});
  }

  for (const attempt of index.expiredProcessing) {
    if (clamped < attempt.startMs || (attempt.endMs !== null && clamped >= attempt.endMs)) continue;
    particles.push({ request:attempt.request,stationId:attempt.stationId,stationIndex:attempt.stationIndex,toStationId:null,toStationIndex:null,dwellMs:0,sinceMs:attempt.serviceStartMs,untilMs:attempt.endMs,progress:null,stage:'serving',elapsedMs:Math.max(0,clamped-attempt.serviceStartMs),onEdge:false,expiredDelivery:true });
  }

  for (const attempt of index.orphanedProcessing) {
    if (clamped<attempt.startMs || attempt.endMs!==null && clamped>=attempt.endMs) continue;
    const serving=attempt.serviceStartMs!==null && clamped>=attempt.serviceStartMs;
    const since=serving ? attempt.serviceStartMs! : attempt.queuedSinceMs ?? attempt.startMs;
    particles.push({ request:attempt.request,stationId:attempt.stationId,stationIndex:attempt.stationIndex,toStationId:null,toStationIndex:null,dwellMs:0,sinceMs:since,untilMs:attempt.endMs,progress:null,stage:serving ? 'serving' : 'queued',elapsedMs:Math.max(0,clamped-since),onEdge:false,orphanedDelivery:true });
  }

  const withTraffic = edges.map((edge) => ({
    ...edge,
    inFlight: inFlightByEdge.get(edge.id) ?? 0,
    waitingForLink: waitingByEdge.get(edge.id) ?? 0,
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
    inventoryKnown: !index.truncated && index.unmatchedRoutes.every(route => route.known || route.startMs > clamped),
    rejectionsSeen: countThrough(index.rejectionTimes ?? [],position),
    lastEvent: before,
    nextEvent: after,
    truncated: index.truncated,
    firstRetainedSequence: index.report.truncation.first_retained_sequence,
  };
}

/** The bucket one station's series holds at a timestamp, or `null` when the timestamp is outside it. */
export function bucketAt(series: StationSeries, timeMs: number): Bucket | null {
  return (
    series.buckets.find((bucket) => timeMs >= bucket.start_ms && timeMs <= bucket.end_ms) ?? null
  );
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
    read_query_received:0,read_quorum_start:0,read_query_send:0,read_query_rejected:0,read_reply_send:0,read_reply_received:0,read_quorum_complete:0,
    consumer_lease_start:0,consumer_lease_expired:0,consumer_delivery_rejected:0,consumer_ack_ignored:0,
    call_timeout:0,call_retry:0,abandoned_end:0,
    write_ack_wait:0,
    consumer_redelivery:0,
    consumer_redelivery_ready:0,
    consumer_ack_wait:0,
    consumer_ack:0,
    admission_wait:0,
    async_handoff:0,
    write_ack:0,
    retry:0,
    arrival: 0,
    enqueue: 0,
    service_start: 0,
    service_end: 0,
    caller_wait: 0,
    caller_release: 0,
    rejection: 0,
    route: 0,
    journey_end: 0,
  };
  for (const event of index.trace) {
    counts[event.kind] += 1;
  }
  return counts;
}

function countThrough(times: readonly number[],position:number):number {
  let low=0,high=times.length;
  while (low<high) { const mid=(low+high)>>>1;if (times[mid]!<=position) low=mid+1;else high=mid; }
  return low;
}

/** Milliseconds of the first rejection after a position, or `null` when none follows. */
export function nextRejectionAfter(index: FrameIndex, position: number): number | null {
  const times = index.rejectionTimes ?? [];
  return times[countThrough(times, position)] ?? null;
}

/** One reported handoff still inside the pulse window: which wire, and how far through the window it is. */
export interface RecentHandoff {
  readonly key: string;
  /** 0 at the reported `route` instant, rising to 1 when the handoff leaves the window. */
  readonly age: number;
}

/**
 * Handoffs the trace reported in the `windowMs` before `position`, newest last, at most `perEdge` per wire.
 *
 * A hop with no configured link delay takes no engine time, so its request is never on the wire at any
 * position and the wires would read as idle on a busy run. This keeps each reported `route` event visible
 * for a short presentation window instead. It adds no event: every pulse is one `route` the engine
 * reported, at the wire it reported it on, and its age is measured from the reported instant.
 */
export function recentHandoffs(index: FrameIndex, position: number, windowMs: number, perEdge = 4): RecentHandoff[] {
  if (!(windowMs > 0)) return [];
  const handoffs: RecentHandoff[] = [];
  for (const [key, times] of index.edgeStarts) {
    const end = countAtOrBefore(times, position);
    const start = countAtOrBefore(times, position - windowMs);
    for (let at = Math.max(start, end - perEdge); at < end; at += 1) {
      const time = times[at];
      if (time === undefined || time <= position - windowMs) continue;
      handoffs.push({ key, age: Math.min(1, Math.max(0, (position - time) / windowMs)) });
    }
  }
  return handoffs;
}
