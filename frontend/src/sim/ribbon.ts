/**
 * The ribbon: one request's life, drawn to scale in time.
 *
 * This is the surface's answer to *what happened to this one request*. It is not a timeline of all
 * events and not a dashboard: it is one row, and every segment on it is the difference between two
 * timestamps the trace itself carried.
 *
 * - A **hollow** segment is time spent waiting for someone else: the request arrived at a station and its
 *   service had not started.
 * - A **solid** segment is time being served: the trace reported a `service_start` and then the event
 *   that ended it.
 * - A **hatched** segment is time whose split the trace does not report: the visit ended, but no
 *   `service_start` for it was retained, so calling it waiting or serving would be inventing a fact.
 *
 * The segment durations therefore sum to the journey's own span, and `frame.test.ts` and `ribbon.test.ts`
 * check that span against the end-to-end latency the trace reported for every completed journey. Nothing
 * here is a projection: a ribbon segment is a subtraction of two reported milliseconds.
 */

import {
  journeyOf,
  lifeSegmentAt,
  type FrameIndex,
  type JourneyVisit,
  type RequestJourney,
  type RequestStage,
} from "./frame";

/** What one stretch of a request's life was spent doing, as the trace reports it. */
export type RibbonSegmentKind = "wait" | "served" | "unreported";

/** One clickable stretch of the ribbon. */
export interface RibbonSegment {
  /** Position in the ribbon, from arrival. */
  readonly index: number;
  readonly kind: RibbonSegmentKind;
  /** The trace's identity for the visit this segment belongs to. */
  readonly request: number;
  readonly stationId: string;
  readonly stationIndex: number;
  readonly startMs: number;
  readonly endMs: number;
  readonly durationMs: number;
  /** Ordinal of the visit inside the journey, so a reader can say "hop 2 of 3". */
  readonly visit: number;
}

/** One request's life as a chain of segments. */
export interface Ribbon {
  readonly segments: readonly RibbonSegment[];
  /** When the journey began: the first visit's reported arrival. */
  readonly startMs: number;
  /** When it ended: the last visit's service end. */
  readonly endMs: number;
  /** `endMs - startMs`, which is what the segments sum to. */
  readonly spanMs: number;
  /** The sum of the segment durations. Equal to `spanMs` by construction, and asserted. */
  readonly totalMs: number;
  /** The end-to-end latency the trace reported, or `null` when it reported none. */
  readonly reportedEndToEndMs: number | null;
  readonly matches: boolean | null;
  readonly complete: boolean;
  /** Visits in the journey. */
  readonly hopCount: number;
  /** The hop whose wait was the longest, or `null` when nothing waited. */
  readonly slowestWait: RibbonSegment | null;
}

/** The station and visit a ribbon segment belongs to, in words, for a label or a tooltip. */
export function segmentLabel(segment: RibbonSegment): string {
  const what =
    segment.kind === "wait" ? "waiting" : segment.kind === "served" ? "in service" : "unreported split";
  return `${segment.stationId} · ${what} ${String(segment.durationMs)} ms`;
}

/** Builds the ribbon for one journey. Pure: the result is a function of the journey alone. */
export function ribbonOf(journey: RequestJourney): Ribbon {
  const segments: RibbonSegment[] = [];
  journey.visits.forEach((visit: JourneyVisit, visitIndex: number) => {
    const start = visit.arrivalMs;
    const end = visit.serviceEndMs;
    if (visit.serviceStartMs === null) {
      if (end > start) {
        segments.push(segment(segments.length, "unreported", visit, visitIndex, start, end));
      }
      return;
    }
    const servedStart = visit.serviceStartMs;
    if (servedStart > start) {
      segments.push(segment(segments.length, "wait", visit, visitIndex, start, servedStart));
    }
    if (end > servedStart) {
      segments.push(segment(segments.length, "served", visit, visitIndex, servedStart, end));
    }
  });

  // A journey the window cut off mid-flight can hold a visit whose reported end is later than the last
  // visit's; sorting by the trace's own milliseconds keeps the drawing monotone in time whatever the
  // chain looks like, and changes nothing for a completed journey, whose visits are already in order.
  const ordered = [...segments].sort((left, right) => left.startMs - right.startMs || left.request - right.request);
  const indexed = ordered.map((entry, at) => ({ ...entry, index: at }));
  const first = journey.visits[0];
  const last = journey.visits[journey.visits.length - 1];
  const startMs = indexed[0]?.startMs ?? first?.arrivalMs ?? 0;
  const endMs = indexed[indexed.length - 1]?.endMs ?? last?.serviceEndMs ?? startMs;
  const totalMs = indexed.reduce((sum, entry) => sum + entry.durationMs, 0);
  const slowestWait = indexed
    .filter((entry) => entry.kind === "wait")
    .reduce<RibbonSegment | null>(
      (best, entry) => (best === null || entry.durationMs > best.durationMs ? entry : best),
      null,
    );
  return {
    segments: indexed,
    startMs,
    endMs,
    spanMs: endMs - startMs,
    totalMs,
    reportedEndToEndMs: journey.reportedEndToEndMs,
    matches: journey.matches,
    complete: journey.complete,
    hopCount: journey.visits.length,
    slowestWait,
  };
}

function segment(
  index: number,
  kind: RibbonSegmentKind,
  visit: JourneyVisit,
  visitIndex: number,
  startMs: number,
  endMs: number,
): RibbonSegment {
  return {
    index,
    kind,
    request: visit.request,
    stationId: visit.stationId,
    stationIndex: visit.stationIndex,
    startMs,
    endMs,
    durationMs: Math.max(0, endMs - startMs),
    visit: visitIndex,
  };
}

/** One request on the ribbon's own hop, with the journey it belongs to. */
export interface JourneyPick {
  /** The visit identity a selection is keyed by. */
  readonly request: number;
  readonly journey: RequestJourney;
}

/**
 * The journey the trace reports as the slowest, by its own end-to-end latency.
 *
 * Ties are broken by identity, so `F` on the same run always lands on the same request. A journey the
 * trace did not carry to an end reports no latency and cannot win: `F` follows what the trace measured,
 * not what it was still doing when the window closed.
 */
export function slowestJourney(index: FrameIndex): JourneyPick | null {
  let best: { request: number; journey: RequestJourney } | null = null;
  for (const request of index.journeyStarts) {
    const journey = journeyOf(index, request);
    if (journey === null || journey.reportedEndToEndMs === null) {
      continue;
    }
    if (
      best === null ||
      journey.reportedEndToEndMs > (best.journey.reportedEndToEndMs ?? 0) ||
      (journey.reportedEndToEndMs === (best.journey.reportedEndToEndMs ?? 0) && request < best.request)
    ) {
      best = { request, journey };
    }
  }
  return best;
}

/** A journey that waited, with how long it waited in total. */
export interface WaitingPick extends JourneyPick {
  /** Sum of the journey's reported waiting, in milliseconds. */
  readonly waitedMs: number;
}

/**
 * The journey that spent the most time waiting for someone else, summed over its visits.
 *
 * This is the trace's own `service_start - arrival` difference at every visit, so `X` follows a request
 * whose delay is a queue's rather than one whose service was long. A journey with no reported wait
 * cannot win.
 */
export function longestWaitingJourney(index: FrameIndex): WaitingPick | null {
  let best: WaitingPick | null = null;
  for (const request of index.journeyStarts) {
    const journey = journeyOf(index, request);
    if (journey === null) {
      continue;
    }
    const waited = journey.visits.reduce((sum, visit) => sum + (visit.waitedMs ?? 0), 0);
    if (waited <= 0) {
      continue;
    }
    if (best === null || waited > best.waitedMs || (waited === best.waitedMs && request < best.request)) {
      best = { request, journey, waitedMs: waited };
    }
  }
  return best;
}

/** One request that was already at a station when the selected one arrived. */
export interface QueuedBehind {
  readonly request: number;
  readonly stationId: string;
  /** The stage the trace reports for it at that instant. */
  readonly stage: RequestStage;
  /** Millisecond its current state began, from the trace. */
  readonly sinceMs: number;
  /** How long it had been in that state when the selected request arrived. */
  readonly waitedMs: number;
  /** Whether it was there strictly before the selected request, which is what "behind" means. */
  readonly ahead: boolean;
}

/**
 * What a request was queued behind, at the station and instant it arrived.
 *
 * Reconstructed from the per-run lives: every other request the trace reports at that station at that
 * instant, with the millisecond its current state began. A request there strictly earlier was in front of
 * it; one that arrived at the same millisecond was beside it, and is reported as such rather than being
 * counted as an obstacle the trace does not support. A request on the wire is not at the station, so a
 * route segment is excluded.
 */
export function queuedBehind(
  index: FrameIndex,
  stationId: string,
  atMs: number,
  excludeRequest: number,
): readonly QueuedBehind[] {
  const behind: QueuedBehind[] = [];
  for (const life of index.lives) {
    if (life.request === excludeRequest) {
      continue;
    }
    const segment = lifeSegmentAt(life, atMs);
    if (segment === null || segment.stationId !== stationId || segment.routeKey !== null) {
      continue;
    }
    if (segment.startMs > atMs) {
      continue;
    }
    behind.push({
      request: life.request,
      stationId,
      stage: segment.stage,
      sinceMs: segment.startMs,
      waitedMs: Math.max(0, atMs - segment.startMs),
      ahead: segment.startMs < atMs,
    });
  }
  return behind.sort((left, right) => left.sinceMs - right.sinceMs || left.request - right.request);
}
