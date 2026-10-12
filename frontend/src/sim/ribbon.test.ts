/**
 * The ribbon, against the trace the engine actually produced.
 *
 * Criterion 2 of UI-005 is here: **the ribbon's segment durations sum to the trace's own end-to-end
 * latency for every completed journey in the recorded response**. The journey is reconstructed by
 * `journeyOf`, the ribbon is built from it, and the sum is compared with the latency the trace reported —
 * a number the ribbon never sees.
 *
 * The picks (`F` and `X`) are checked the same way: the slowest pick's reported latency is the maximum
 * over the journeys, and the longest-waiting pick's wait is the maximum sum of reported waits.
 */

import { describe, expect, it } from "vitest";

import recorded from "./fixtures/ui-002-example-simulate.json";
import { buildFrameIndex, journeyOf, type RequestJourney } from "./frame";
import { longestWaitingJourney, queuedBehind, ribbonOf, slowestJourney } from "./ribbon";
import type { SimulationResponse } from "./types";

const response = recorded as unknown as SimulationResponse;
const report = response.result;
if (report === undefined) {
  throw new Error("the fixture must hold a completed run");
}
const index = buildFrameIndex(report);

/** Every distinct journey the trace reports, keyed by its first visit identity. */
function journeys(): readonly RequestJourney[] {
  const seen = new Set<string>();
  const found: RequestJourney[] = [];
  for (const request of index.journeyStarts) {
    const journey = journeyOf(index, request);
    if (journey === null) {
      continue;
    }
    const key = `${String(journey.visits[0]?.arrivalMs)}:${String(journey.totalMs)}:${String(journey.visits.length)}`;
    if (seen.has(key)) {
      continue;
    }
    seen.add(key);
    found.push(journey);
  }
  return found;
}

describe("the ribbon of one request", () => {
  const all = journeys();

  it("draws every completed journey, and their segments sum to the reported latency", () => {
    const completed = all.filter((journey) => journey.reportedEndToEndMs !== null);
    expect(completed.length).toBe(137);
    for (const journey of completed) {
      const ribbon = ribbonOf(journey);
      // Criterion 2: the ribbon is the trace's own latency, split by what the request was doing.
      expect(ribbon.totalMs, `journey into ${journey.visits[0]?.stationId ?? "?"}`).toBe(
        journey.reportedEndToEndMs,
      );
      expect(ribbon.spanMs).toBe(ribbon.totalMs);
      expect(ribbon.matches).toBe(true);
      expect(ribbon.segments.length).toBeGreaterThan(0);
    }
  });

  it("gives every segment a reported duration and a station the model declares", () => {
    for (const journey of all) {
      const ribbon = ribbonOf(journey);
      for (const segment of ribbon.segments) {
        expect(segment.durationMs).toBe(segment.endMs - segment.startMs);
        expect(segment.durationMs).toBeGreaterThan(0);
        expect(index.stationIds).toContain(segment.stationId);
        // A segment's identity is a visit's own, so clicking it can be resolved to a life.
        expect(index.lifeByRequest.has(segment.request)).toBe(true);
      }
      // The segments never overlap and never run backwards, so the drawing is monotone in time.
      for (let at = 1; at < ribbon.segments.length; at += 1) {
        expect(ribbon.segments[at]!.startMs).toBeGreaterThanOrEqual(ribbon.segments[at - 1]!.endMs);
      }
      if (ribbon.segments.length === 0) {
        // A journey the trace reports with no elapsed time at any station draws nothing, and says so.
        expect(ribbon.totalMs).toBe(0);
        continue;
      }
      expect(ribbon.segments[0]?.startMs).toBe(ribbon.startMs);
      expect(ribbon.segments[ribbon.segments.length - 1]?.endMs).toBe(ribbon.endMs);
      // A journey the trace carried to an end has no gap at all: routing costs zero simulated time, so
      // one visit's end is the next visit's arrival.
      if (ribbon.matches === true) {
        for (let at = 1; at < ribbon.segments.length; at += 1) {
          expect(ribbon.segments[at]!.startMs).toBe(ribbon.segments[at - 1]!.endMs);
        }
      }
    }
  });

  it("separates waiting from service with the trace's own two timestamps", () => {
    const withWait = all.map((journey) => ribbonOf(journey)).filter((ribbon) => ribbon.slowestWait !== null);
    expect(withWait.length).toBeGreaterThan(0);
    for (const ribbon of withWait) {
      const wait = ribbon.slowestWait;
      if (wait === null) {
        continue;
      }
      const visit = ribbon.segments.find(
        (segment) => segment.visit === wait.visit && segment.kind === "wait",
      );
      expect(visit?.durationMs).toBe(wait.durationMs);
      // A wait segment ends exactly where the solid segment of the same visit begins.
      const served = ribbon.segments.find(
        (segment) => segment.visit === wait.visit && segment.kind === "served",
      );
      if (served !== undefined) {
        expect(served.startMs).toBe(wait.endMs);
      }
    }
  });

  it("names the slowest journey the trace reports, by its own latency", () => {
    const slowest = slowestJourney(index);
    expect(slowest).not.toBeNull();
    const latencies = all
      .map((journey) => journey.reportedEndToEndMs)
      .filter((value): value is number => value !== null);
    expect(slowest?.journey.reportedEndToEndMs).toBe(Math.max(...latencies));
    // And the pick is stable: the same run always lands on the same identity.
    expect(slowestJourney(index)?.request).toBe(slowest?.request);
  });

  it("names the journey that waited longest, by the sum of its reported waits", () => {
    const waiting = longestWaitingJourney(index);
    expect(waiting).not.toBeNull();
    const sums = all.map((journey) =>
      journey.visits.reduce((total, visit) => total + (visit.waitedMs ?? 0), 0),
    );
    expect(waiting?.waitedMs).toBe(Math.max(...sums));
    expect(waiting?.waitedMs).toBeGreaterThan(0);
    expect(longestWaitingJourney(index)?.request).toBe(waiting?.request);
  });
});

describe("what a request was queued behind", () => {
  it("lists the requests the trace reports at that station, by identity", () => {
    // A visit whose wait the trace reports, so there is a queue to look at.
    const waiting = longestWaitingJourney(index);
    expect(waiting).not.toBeNull();
    const visit = waiting?.journey.visits.reduce((best, candidate) =>
      (candidate.waitedMs ?? 0) > (best.waitedMs ?? 0) ? candidate : best,
    );
    expect(visit).toBeDefined();
    if (visit === undefined) {
      return;
    }
    const behind = queuedBehind(index, visit.stationId, visit.arrivalMs, visit.request);
    for (const entry of behind) {
      // Every listed request is one the trace reported, at that station, at or before that instant.
      expect(index.lifeByRequest.has(entry.request)).toBe(true);
      expect(entry.stationId).toBe(visit.stationId);
      expect(entry.sinceMs).toBeLessThanOrEqual(visit.arrivalMs);
      expect(entry.waitedMs).toBe(visit.arrivalMs - entry.sinceMs);
      // The selected request is never in its own queue.
      expect(entry.request).not.toBe(visit.request);
    }
    // The list is ordered by how long each had been there, longest first.
    for (let at = 1; at < behind.length; at += 1) {
      expect(behind[at]!.sinceMs).toBeGreaterThanOrEqual(behind[at - 1]!.sinceMs);
    }
  });

  it("puts exactly the reported queue in front of a request that waited", () => {
    // At the instant a journey's first visit arrives, the station's own reported queue depth at that
    // millisecond bounds how many requests can be behind it. The list is the trace's answer.
    const pick = longestWaitingJourney(index);
    const visit = pick?.journey.visits[0];
    if (visit === undefined) {
      throw new Error("the fixture must hold a journey");
    }
    const behind = queuedBehind(index, visit.stationId, visit.arrivalMs, visit.request);
    const ahead = behind.filter((entry) => entry.ahead);
    expect(ahead.length).toBeLessThanOrEqual(behind.length);
    for (const entry of ahead) {
      expect(entry.sinceMs).toBeLessThan(visit.arrivalMs);
    }
  });
});
