/** Verify current pressure separately from whole-run metrics and re-simulated trials. */

import { describe, expect, it } from "vitest";

import capacityRecorded from "./fixtures/ui-004-example-capacity.json";
import recorded from "./fixtures/ui-002-example-simulate.json";
import type { CapacityResponse } from "./capacityTypes";
import { buildFrameIndex } from "./frame";
import { lowerPriorityScaleTarget, pressureConstraint, queueGrowthAt } from "./pressure";
import type { SimulationResponse } from "./types";

const response = recorded as unknown as SimulationResponse;
const report = response.result;
const capacityResponse = capacityRecorded as unknown as CapacityResponse;
const capacity = capacityResponse.result;
if (report === undefined || capacity === undefined) {
  throw new Error("the fixtures must hold a completed run and a completed sweep");
}
const index = buildFrameIndex(report);
const POSITION = 500;

describe("the binding constraint", () => {
  const constraint = pressureConstraint({ report, index, capacity, position: POSITION });

  it("names the station the capacity response names as binding", () => {
    expect(constraint).not.toBeNull();
    const derived = capacity.guidance.status === "derived" ? capacity.guidance.binding_station : null;
    const saturated = capacity.saturation.status === "reached" ? capacity.saturation.binding_station : null;
    expect(derived).toBe("primary");
    // Criterion 4, first half: the two names agree, and the sentence carries that station.
    expect(constraint?.stationId).toBe(derived);
    expect(constraint?.stationId).toBe(saturated);
    expect(constraint?.source).toBe("capacity");
    expect(constraint?.headline).toContain("primary");
    expect(constraint?.observedPermille).toBe(capacity.saturation.status === "reached" ? capacity.saturation.observed_permille : null);
  });

  it("reports a below-threshold comparison without claiming a tested scaling outcome", () => {
    const pick = lowerPriorityScaleTarget(capacity);
    expect(pick).not.toBeNull();
    // The pick is the response's own next-most-utilised station below the threshold.
    const threshold = capacity.saturation.status === "reached" ? capacity.saturation.threshold_permille : 0;
    const point = capacity.points.find((candidate) => candidate.index === (capacity.guidance.status === "derived" ? capacity.guidance.point_index : 0));
    const below = (point?.stations ?? [])
      .filter((station) => station.utilisation_permille !== null && station.utilisation_permille < threshold)
      .map((station) => station.station_id)
      .filter((id) => id !== "primary");
    expect(below).toContain(pick?.stationId);
    expect(pick?.permille).toBeLessThan(threshold);

    const line = constraint?.evidence.find((entry) => entry.id === "does-not-help");
    expect(line).toBeDefined();
    // Criterion 4, second half: the line names that station and its own reported figure.
    expect(line?.text).toContain(pick?.stationId ?? "");
    expect(line?.text).toContain(`${String(pick?.permille ?? 0)} ‰`);
    expect(line?.text).toContain(`${String(threshold)} ‰ threshold`);
    // And it is labelled what it is.
    expect(line?.projection).toBe(false);
    expect(line?.source).toBe("reported");
    expect(line?.text).toContain("effect has not been re-simulated");
  });

  it("states the queue's growth from the trace's own queue_depth events", () => {
    const line = constraint?.evidence.find((entry) => entry.id === "queue-growth");
    expect(line).toBeDefined();
    expect(line?.projection).toBe(false);
    const growth = queueGrowthAt(index, "primary", POSITION);
    expect(growth).not.toBeNull();
    expect(line?.text).toContain(String(growth?.minDepth));
    expect(line?.text).toContain(String(growth?.maxDepth));
    expect(line?.text).toContain(`${String(growth?.fromMs ?? 0)} ms`);
    expect(line?.text).toContain(`${String(growth?.toMs ?? 0)} ms`);
    // The growth is recomputed here from the raw trace, not read back from the module's own output.
    const depths = report.trace.filter((event) => event.station_id === "primary" && event.time_ms <= POSITION).map((event) => event.queue_depth);
    expect(growth?.maxDepth).toBe(Math.max(...depths));
    expect(growth?.minDepth).toBe(Math.min(...depths));
  });

  it("names the projection the capacity response re-simulated, and calls it a projection", () => {
    const line = constraint?.evidence.find((entry) => entry.id === "projection");
    expect(line).toBeDefined();
    expect(line?.projection).toBe(true);
    const guidance = capacity.guidance;
    if (guidance.status !== "derived") {
      throw new Error("the fixture must derive guidance");
    }
    const candidate = (guidance.recommended === null ? undefined : guidance.candidates[guidance.recommended]) ?? guidance.candidates.find((entry) => entry.projection !== null);
    expect(candidate?.projection?.observed_utilisation_permille).toBeGreaterThan(0);
    expect(line?.text).toContain(`${String(candidate?.projection?.observed_utilisation_permille ?? 0)} ‰`);
    expect(line?.text).toContain(`engine verdict: ${candidate?.projection?.verdict}`);
    expect(line?.text).not.toContain("would drain");
    expect(line?.text).toContain("not a promise");
  });

  it("puts exactly three pieces of evidence under the sentence, each one line", () => {
    expect(constraint?.evidence.length).toBe(3);
    for (const entry of constraint?.evidence ?? []) {
      expect(entry.text.length).toBeGreaterThan(0);
      expect(entry.text).not.toContain("\n");
    }
  });

  it("does not infer blocked upstream workers from incoming traffic", () => {
    expect(constraint?.headline).not.toContain("is waiting on");
    expect(constraint?.headline).toContain("workers busy");
  });
});

describe("with no capacity response", () => {
  const constraint = pressureConstraint({ report, index, capacity: null, position: POSITION });

  it("falls back to the run's own aggregate, and says which source it used", () => {
    expect(constraint).not.toBeNull();
    expect(constraint?.source).toBe("run");
    // The engine's own aggregate bottleneck is the fallback name.
    expect(constraint?.stationId).toBe("primary");
    expect(constraint?.headline).toContain("no capacity sweep has answered");
  });

  it("never states a projection it does not have", () => {
    for (const entry of constraint?.evidence ?? []) {
      expect(entry.projection).toBe(false);
    }
    // Missing capacity evidence stays unavailable rather than borrowing a reported badge.
    const byId = new Map((constraint?.evidence ?? []).map((entry) => [entry.id, entry]));
    expect(byId.get("queue-growth")?.source).toBe("reported");
    expect(byId.get("projection")?.source).toBe("unavailable");
    expect(byId.get("does-not-help")?.source).toBe("unavailable");
    expect(constraint?.evidence.find((entry) => entry.id === "does-not-help")?.text).toContain("No capacity comparison");
  });
});

describe("the pressure figures are the engine's", () => {
  it("reports the same per-mille figures the sweep reported", () => {
    const growth = queueGrowthAt(index, "primary", 999);
    expect(growth?.depthAtPosition).toBe(
      report.trace
        .filter((event) => event.station_id === "primary" && event.time_ms <= 999)
        .reduce((_depth, event) => event.queue_depth, 0),
    );
  });

  it("reports no queue for a station the trace never placed a request at", () => {
    // `cdn` reports no capacity and no waiting; the module says so rather than drawing a zero.
    const growth = queueGrowthAt(index, "primary", 0);
    expect(growth).not.toBeNull();
    expect(queueGrowthAt(index, "not-a-station", 0)).toBeNull();
  });
});
