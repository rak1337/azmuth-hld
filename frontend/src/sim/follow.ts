/**
 * Following one request when playback is slowed down.
 *
 * The user's complaint was specific: *slowing down isn't working*. It did not work because nothing
 * followed a request — longer per frame revealed the same blur, more slowly. This module is the answer.
 *
 * At or below {@link FOLLOW_MAX_SPEED} the playhead stops being a clock and becomes a **plan over the
 * selected request's own hop chain**: it lands on the end of one reported segment, holds there for long
 * enough to read it, then lands on the end of the next. The ribbon fills segment by segment because the
 * playhead visits exactly the boundaries the ribbon was built from, and the canvas can hold its camera on
 * the station the segment belongs to.
 *
 * Three properties make it checkable rather than a feeling:
 *
 * 1. **Every advance is one reported segment.** The step from one stop to the next is the difference of
 *    two trace timestamps, so the simulated milliseconds advanced per hop is a number the trace carried.
 * 2. **Every stop is held.** A hop cannot be left before {@link followDwellMs} of wall time has passed,
 *    and slowing down lengthens that hold rather than shrinking it.
 * 3. **The plan is finite and derived.** It ends at the journey's own reported end; nothing here invents
 *    a hop, and a journey the trace did not carry to an end stops where the trace stopped.
 *
 * The clock is pure: {@link followStep} takes the position, the wall clock and the hold deadline and
 * returns where the playhead goes next. The animation frame loop in `SimulationProvider` is the only
 * caller, and it dispatches UI state and nothing else.
 */

import type { Ribbon } from "./ribbon";

/** The fastest speed at which playback follows the selected request and dwells at each hop. */
export const FOLLOW_MAX_SPEED = 0.5;

/** Wall-clock milliseconds a hop is held at 1x. Slower speeds hold it for longer. */
export const FOLLOW_DWELL_MS = 700;

/** Longest a single hop is ever held, so 0.05x is slow to read rather than slow to use. */
export const FOLLOW_DWELL_MAX_MS = 6_000;

/** Where the playhead lands, and which part of the request is on screen when it does. */
export interface FollowStop {
  /** Position in the plan, from arrival. */
  readonly index: number;
  /** The trace's own millisecond: a segment boundary of the selected request. */
  readonly positionMs: number;
  /** How far through the journey this stop is, from 0 to 1. */
  readonly fraction: number;
  readonly stationId: string;
  readonly stationIndex: number;
  /** Ordinal of the visit this stop belongs to. */
  readonly visit: number;
  /** What is complete when the playhead is here. */
  readonly completes: "arrival" | "wait" | "served" | "unreported";
  /** The ribbon segment this stop ends, or `null` for the arrival stop. */
  readonly segmentIndex: number | null;
}

/** Whether a speed follows the selected request rather than running the whole graph. */
export function isFollowSpeed(speed: number): boolean {
  return speed <= FOLLOW_MAX_SPEED;
}

/**
 * How long one hop is held at a speed.
 *
 * Slower speeds hold longer, which is the whole point of slowing down. The hold is bounded so the
 * slowest speed stays usable: at 0.05x a hop is held for six seconds, not fourteen.
 */
export function followDwellMs(speed: number): number {
  if (!Number.isFinite(speed) || speed <= 0) {
    return FOLLOW_DWELL_MAX_MS;
  }
  return Math.min(FOLLOW_DWELL_MAX_MS, Math.max(FOLLOW_DWELL_MS, FOLLOW_DWELL_MS / speed));
}

/**
 * The plan: the selected request's own segment boundaries, in the trace's own order.
 *
 * The first stop is the arrival, then one stop per ribbon segment end. A repeated boundary — a zero-length
 * segment, or a wait that ends where service ends — is kept once, so the camera never lands twice on the
 * same instant.
 */
export function followStops(ribbon: Ribbon): readonly FollowStop[] {
  const stops: FollowStop[] = [];
  const push = (stop: Omit<FollowStop, "index" | "fraction">): void => {
    const last = stops[stops.length - 1];
    if (last !== undefined && last.positionMs === stop.positionMs && last.stationId === stop.stationId) {
      return;
    }
    const span = Math.max(1, ribbon.endMs - ribbon.startMs);
    stops.push({
      ...stop,
      index: stops.length,
      fraction: Math.min(1, Math.max(0, (stop.positionMs - ribbon.startMs) / span)),
    });
  };

  const first = ribbon.segments[0];
  if (first !== undefined) {
    push({
      positionMs: first.startMs,
      stationId: first.stationId,
      stationIndex: first.stationIndex,
      visit: first.visit,
      completes: "arrival",
      segmentIndex: null,
    });
  }
  for (const segment of ribbon.segments) {
    push({
      positionMs: segment.endMs,
      stationId: segment.stationId,
      stationIndex: segment.stationIndex,
      visit: segment.visit,
      completes: segment.kind,
      segmentIndex: segment.index,
    });
  }
  return stops;
}

/** The next stop strictly after a position, or `null` when the plan is finished. */
export function nextFollowStop(stops: readonly FollowStop[], positionMs: number): FollowStop | null {
  for (const stop of stops) {
    if (stop.positionMs > positionMs) {
      return stop;
    }
  }
  return null;
}

/** The stop the playhead is sitting on, or `null` when it is between stops. */
export function stopAt(stops: readonly FollowStop[], positionMs: number): FollowStop | null {
  for (const stop of stops) {
    if (stop.positionMs >= positionMs) {
      return stop.positionMs === positionMs ? stop : null;
    }
  }
  return null;
}

/** What the clock knows when it decides what to do this frame. */
export interface FollowClock {
  readonly positionMs: number;
  /** The animation frame's own timestamp. */
  readonly nowMs: number;
  /** Wall-clock millisecond before which the current hop must not be left. */
  readonly holdUntilMs: number;
  readonly speed: number;
  readonly stops: readonly FollowStop[];
}

/** What the clock decided. */
export interface FollowStep {
  /** Where the playhead should be after this frame. Equal to the input while holding. */
  readonly positionMs: number;
  /** The deadline to carry into the next frame. */
  readonly holdUntilMs: number;
  /** Whether the playhead moved this frame. */
  readonly moved: boolean;
  /** Whether the plan has no further stop: playback is over. */
  readonly atEnd: boolean;
  /** The stop the playhead arrives at this frame, or `null` while it holds. */
  readonly arrivedAt: FollowStop | null;
}

/**
 * One frame of follow playback.
 *
 * Pure and total: the same clock always produces the same step. The playhead either holds where it is —
 * because the current hop's dwell has not expired — or lands on the next reported boundary and starts a
 * new dwell. It never moves by an arbitrary amount, which is what makes "the simulated time advanced per
 * hop" a reported segment rather than a frame rate.
 */
export function followStep(clock: FollowClock): FollowStep {
  const next = nextFollowStop(clock.stops, clock.positionMs);
  if (next === null) {
    return { positionMs: clock.positionMs, holdUntilMs: clock.holdUntilMs, moved: false, atEnd: true, arrivedAt: null };
  }
  if (clock.nowMs < clock.holdUntilMs) {
    return { positionMs: clock.positionMs, holdUntilMs: clock.holdUntilMs, moved: false, atEnd: false, arrivedAt: null };
  }
  return {
    positionMs: next.positionMs,
    holdUntilMs: clock.nowMs + followDwellMs(clock.speed),
    moved: true,
    atEnd: false,
    arrivedAt: next,
  };
}
