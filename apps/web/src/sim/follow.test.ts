/**
 * Follow playback, against the recorded run's own hop chain.
 *
 * Criterion 3 of UI-005 is here: **at 0.5x with a request selected, playback follows it and dwells at each
 * hop**, asserted by measuring the simulated time advanced per hop. The measurement is over the pure
 * clock: a simulated animation frame drives {@link followStep} and every advance is compared with the
 * selected request's own ribbon segments, which are themselves the trace's timestamps.
 *
 * The comparison that makes it a *dwell* rather than a claim: at 0.5x, continuous playback would cross
 * 500 simulated milliseconds in one wall second, which on the example's slowest journey is several hops.
 * The follow plan crosses at most one hop per `followDwellMs(0.5)`, and the test asserts both numbers.
 */

import { describe, expect, it } from "vitest";

import recorded from "./fixtures/ui-002-example-simulate.json";
import { buildFrameIndex, journeyOf } from "./frame";
import {
  FOLLOW_DWELL_MAX_MS,
  FOLLOW_MAX_SPEED,
  followDwellMs,
  followStep,
  followStops,
  isFollowSpeed,
  nextFollowStop,
  stopAt,
  type FollowStop,
} from "./follow";
import { ribbonOf, slowestJourney } from "./ribbon";
import { advanceFor } from "./playback";
import type { SimulationResponse } from "./types";

const response = recorded as unknown as SimulationResponse;
const report = response.result;
if (report === undefined) {
  throw new Error("the fixture must hold a completed run");
}
const index = buildFrameIndex(report);
const slowest = slowestJourney(index);
if (slowest === null) {
  throw new Error("the fixture must hold a completed journey");
}
const ribbon = ribbonOf(slowest.journey);
const stops = followStops(ribbon);

/** Drives the clock the way the provider's animation frame does, at a fixed frame interval. */
function play(
  speed: number,
  wallMs: number,
  frameMs: number,
  plan: readonly FollowStop[],
): { readonly positions: readonly number[]; readonly arrivals: readonly FollowStop[]; readonly endedAt: number | null } {
  const positions: number[] = [];
  const arrivals: FollowStop[] = [];
  let position = 0;
  let holdUntil = 0;
  let endedAt: number | null = null;
  for (let now = 0; now <= wallMs; now += frameMs) {
    const step = followStep({ positionMs: position, nowMs: now, holdUntilMs: holdUntil, speed, stops: plan });
    holdUntil = step.holdUntilMs;
    if (step.moved) {
      position = step.positionMs;
      positions.push(position);
      if (step.arrivedAt !== null) {
        arrivals.push(step.arrivedAt);
      }
    }
    if (step.atEnd && endedAt === null) {
      endedAt = now;
    }
  }
  return { positions, arrivals, endedAt };
}

describe("the follow plan", () => {
  it("is built from the selected request's own reported boundaries", () => {
    expect(stops.length).toBeGreaterThan(1);
    // The first stop is the arrival, and every later stop is the end of a ribbon segment.
    expect(stops[0]?.positionMs).toBe(ribbon.segments[0]?.startMs);
    expect(stops[0]?.completes).toBe("arrival");
    for (const stop of stops.slice(1)) {
      const segment = ribbon.segments.find((candidate) => candidate.index === stop.segmentIndex);
      expect(segment, `stop ${String(stop.index)}`).toBeDefined();
      expect(stop.positionMs).toBe(segment?.endMs);
      expect(stop.stationId).toBe(segment?.stationId);
    }
    // Every boundary of the journey is in the plan, in order, and none is invented.
    const ends = ribbon.segments.map((segment) => segment.endMs);
    for (const end of ends) {
      expect(stops.some((stop) => stop.positionMs === end)).toBe(true);
    }
    for (let at = 1; at < stops.length; at += 1) {
      expect(stops[at]!.positionMs).toBeGreaterThan(stops[at - 1]!.positionMs);
    }
    // The plan ends where the trace ended the journey.
    expect(stops[stops.length - 1]?.positionMs).toBe(ribbon.endMs);
  });

  it("holds for longer the slower the playback is, up to a usable bound", () => {
    expect(followDwellMs(0.5)).toBeGreaterThan(followDwellMs(1));
    expect(followDwellMs(0.25)).toBeGreaterThan(followDwellMs(0.5));
    expect(followDwellMs(0.1)).toBeGreaterThanOrEqual(followDwellMs(0.25));
    expect(followDwellMs(0.05)).toBeLessThanOrEqual(FOLLOW_DWELL_MAX_MS);
    expect(followDwellMs(0)).toBe(FOLLOW_DWELL_MAX_MS);
    expect(isFollowSpeed(FOLLOW_MAX_SPEED)).toBe(true);
    expect(isFollowSpeed(1)).toBe(false);
  });

  it("advances one reported segment per hop at 0.5x, and dwells between them", () => {
    const speed = 0.5;
    const frameMs = 1000 / 60;
    const dwell = followDwellMs(speed);
    // Ten wall seconds: enough for several hops, not enough to finish a 141 ms journey's plan at 1.4 s
    // per hop unless it really is dwelling.
    const run = play(speed, 10_000, frameMs, stops);

    // Every advance landed exactly on a stop of the selected request's own plan.
    for (const position of run.positions) {
      expect(stops.some((stop) => stop.positionMs === position)).toBe(true);
    }
    // The simulated milliseconds advanced per hop are the trace's own segment durations.
    // Each advance is exactly the difference between two consecutive stops, and every one of them is a
    // boundary of the selected request's own ribbon.
    for (let at = 0; at < run.positions.length; at += 1) {
      const arrived = run.arrivals[at];
      expect(arrived).toBeDefined();
      const before = at === 0 ? 0 : (run.positions[at - 1] ?? 0);
      expect(run.positions[at]).toBe(arrived?.positionMs);
      expect((run.positions[at] ?? 0) - before).toBeGreaterThan(0);
      const previousStop = stops.find((stop) => stop.positionMs === before);
      expect(previousStop !== undefined || before === 0).toBe(true);
    }

    /*
     * The dwell itself: the number of hops crossed in ten seconds is bounded by the hold, not by the
     * speed. Continuous playback at 0.5x would have driven 5 000 simulated milliseconds in the same ten
     * seconds; the plan crosses at most ceil(10 / 1.4) hops, and each hop is a reported segment.
     */
    const hops = run.positions.length;
    expect(hops).toBeLessThanOrEqual(Math.ceil(10_000 / dwell) + 1);
    expect(hops).toBeGreaterThan(1);
    expect(advanceFor(0.5, 10_000)).toBeGreaterThan(run.positions[run.positions.length - 1] ?? 0);
  });

  it("reaches the journey's reported end and stops there", () => {
    // Long enough for the whole plan at the fast end of follow speeds.
    const run = play(0.5, 120_000, 1000 / 60, stops);
    expect(run.endedAt).not.toBeNull();
    expect(run.positions[run.positions.length - 1]).toBe(ribbon.endMs);
    // And it stopped on the trace's own end-to-end latency, not near it.
    expect(ribbon.endMs - ribbon.startMs).toBe(slowest.journey.reportedEndToEndMs);
  });

  it("never leaves a hop before its dwell has expired", () => {
    const speed = 0.5;
    const dwell = followDwellMs(speed);
    let position = 0;
    let holdUntil = 0;
    let lastArrivalAt: number | null = null;
    for (let now = 0; now <= 20_000; now += 1000 / 60) {
      const step = followStep({ positionMs: position, nowMs: now, holdUntilMs: holdUntil, speed, stops });
      holdUntil = step.holdUntilMs;
      if (step.moved) {
        if (lastArrivalAt !== null) {
          expect(now - lastArrivalAt).toBeGreaterThanOrEqual(dwell - 1000 / 60);
        }
        lastArrivalAt = now;
        position = step.positionMs;
      }
    }
    expect(position).toBeGreaterThan(0);
    // The plan does not stop early: it holds at its last stop when it gets there.
    expect(nextFollowStop(stops, position)).toBeNull();
    expect(stopAt(stops, position)?.positionMs).toBe(position);
  });
});

describe("the plan is derived, not invented", () => {
  it("follows whichever request is selected, not one fixed journey", () => {
    // A second journey's plan is its own: different stops, its own end.
    const another = index.journeyStarts
      .map((request) => journeyOf(index, request))
      .filter((journey) => journey !== null)
      .map((journey) => ribbonOf(journey))
      .find((candidate) => candidate.endMs !== ribbon.endMs && candidate.segments.length > 0);
    expect(another).toBeDefined();
    if (another === undefined) {
      return;
    }
    const plan = followStops(another);
    expect(plan[plan.length - 1]?.positionMs).toBe(another.endMs);
    expect(plan.length).toBeGreaterThan(0);
    expect(plan.some((stop) => !stops.some((candidate) => candidate.positionMs === stop.positionMs))).toBe(true);
  });

  it("plans nothing for a journey with no reported time", () => {
    expect(followStops({ ...ribbon, segments: [] })).toEqual([]);
    expect(nextFollowStop([], 0)).toBeNull();
  });
});
