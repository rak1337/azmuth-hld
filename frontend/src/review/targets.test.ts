import { describe, expect, it } from "vitest";

import { formatPercentile, formatShare, formatTargetShare, type RunSummary } from "./summary";
import { allPass, backlogLimit, checkTargets } from "./targets";

const summary = (change: Partial<RunSummary> = {}): RunSummary => ({
  seed: 1,
  durationMs: 10_000,
  arrivals: 3_000,
  completed: 2_999,
  rejected: 1,
  unfinished: 0,
  throughputPerS: 299.9,
  p50: 20,
  p95: 30,
  p99: 40,
  p999: 45,
  samples: 2_999,
  errorPermille: 1 / 3,
  stoppedEarly: null,
  ...change,
});

const pass = (checks: ReturnType<typeof checkTargets>, id: string) => checks.find((check) => check.id === id)?.pass;

describe("service-level targets", () => {
  it("misses a zero error target for one turned away in three thousand", () => {
    const checks = checkTargets(summary(), { p99Ms: null, maxErrorPermille: 0, minThroughputPerS: null });
    expect(pass(checks, "maxErrorPermille")).toBe(false);
    expect(checks[0]!.actual).toBe("0.033% (1 of 3,000)");
    expect(allPass(checks)).toBe(false);
  });

  it("keeps a hundredth of a percent as typed", () => {
    expect(formatTargetShare(0.1)).toBe("0.01%");
    expect(formatShare(0.1)).toBe("0.010%");
    expect(formatShare(0)).toBe("0%");
    expect(formatShare(25)).toBe("2.5%");
    expect(pass(checkTargets(summary(), { p99Ms: null, maxErrorPermille: 0.1, minThroughputPerS: null }), "maxErrorPermille")).toBe(false);
    expect(pass(checkTargets(summary(), { p99Ms: null, maxErrorPermille: 0.5, minThroughputPerS: null }), "maxErrorPermille")).toBe(true);
  });

  it("does not judge a p99 read from too few requests, and does not call that a pass", () => {
    const checks = checkTargets(summary({ samples: 50, rejected: 0, errorPermille: 0 }), { p99Ms: 1_000, maxErrorPermille: 0, minThroughputPerS: null });
    expect(pass(checks, "p99Ms")).toBeNull();
    expect(checks[0]!.actual).toContain("from only 50 requests");
    expect(allPass(checks)).toBeNull();
  });

  it("fails a design whose queue was still growing when the run ended", () => {
    const backlog = summary({ arrivals: 5_000, completed: 500, rejected: 0, errorPermille: 0, unfinished: 4_500, throughputPerS: 50, samples: 500 });
    expect(backlogLimit(backlog)).toBe(2);
    const checks = checkTargets(backlog, { p99Ms: 1_000, maxErrorPermille: 0, minThroughputPerS: null });
    expect(pass(checks, "p99Ms")).toBe(true);
    expect(pass(checks, "maxErrorPermille")).toBe(true);
    expect(pass(checks, "backlog")).toBe(false);
    expect(allPass(checks)).toBe(false);
  });

  it("does not judge a run the engine stopped before its end", () => {
    const cut = summary({ rejected: 0, errorPermille: 0, stoppedEarly: "stopped at 3.1 s of 10.0 s because the event budget ran out" });
    const checks = checkTargets(cut, { p99Ms: 1_000, maxErrorPermille: 10, minThroughputPerS: null });
    expect(pass(checks, "p99Ms")).toBe(true);
    expect(pass(checks, "complete")).toBeNull();
    expect(checks.find((check) => check.id === "complete")?.actual).toContain("event budget");
    expect(allPass(checks)).toBeNull();
  });

  it("reads a percentile with its sample and the requests it leaves out", () => {
    expect(formatPercentile(40, summary())).toBe("40 ms (n = 2,999)");
    expect(formatPercentile(40, summary({ unfinished: 120 }))).toBe("40 ms (n = 2,999; excludes 120 still queued at the end)");
    expect(formatPercentile(null, summary())).toBe("—");
  });
});
