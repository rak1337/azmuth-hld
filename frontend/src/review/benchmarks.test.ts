import { describe, expect, it } from "vitest";

import { useRealEngine } from "../learn/testEngine";
import { FIXTURES, md1WaitCdf, runFixture, theoreticalTime } from "./benchmarks";

useRealEngine();

const fixture = (id: string) => FIXTURES.find((candidate) => candidate.id === id)!;

describe("queueing theory", () => {
  it("gives the M/D/1 queue its known share of requests that never wait", () => {
    // P(W = 0) = 1 − ρ.
    expect(md1WaitCdf(0, 1 / 20, 10)).toBeCloseTo(0.5);
    expect(md1WaitCdf(0, 1 / 20, 16)).toBeCloseTo(0.2);
    expect(md1WaitCdf(390, 1 / 20, 16)).toBeCloseTo(1, 3);
    expect(() => md1WaitCdf(600, 1 / 20, 16)).toThrow(RangeError);
  });

  it("matches the M/D/1 mean wait, ρD / 2(1 − ρ), when the CDF is integrated", () => {
    const rate = 1 / 20;
    const service = 16;
    let mean = 0;
    for (let t = 0; t < 390; t += 0.05) mean += (1 - md1WaitCdf(t + 0.025, rate, service)) * 0.05;
    expect(mean).toBeCloseTo((0.8 * service) / (2 * 0.2), 0);
  });

  it("puts no wait on even arrivals", () => {
    expect(theoreticalTime(fixture("dd1"), 0.99)).toBe(10);
  });
});

describe("benchmark fixtures on the real engine", () => {
  for (const candidate of FIXTURES) {
    it(`agrees with theory: ${candidate.title}`, async () => {
      const result = await runFixture(candidate);
      if ("error" in result) throw new Error(result.error);
      expect(result.samples).toBeGreaterThan(25_000);
      for (const comparison of result.comparisons) expect({ quantity: comparison.quantity, agrees: comparison.agrees }).toEqual({ quantity: comparison.quantity, agrees: true });
    });
  }
});
