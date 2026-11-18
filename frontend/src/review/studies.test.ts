import { describe, expect, it } from "vitest";

import { parseNotation } from "../graph/notation";
import { useRealEngine } from "../learn/testEngine";
import { defaultRunSettings, type RunSettings } from "../sim/runInputs";
import { compareRows, compareWarnings } from "./compare";
import { estimateCost, HOURS_PER_MONTH } from "./cost";
import { failureDrills, mainFlow, planDrills, runStudy, sensitivity, shapeWindows, solveCapacity, trafficShapes, withInstances } from "./studies";
import { allPass, checkTargets } from "./targets";

useRealEngine();

function graph(notation: string) {
  const parsed = parseNotation(notation);
  expect(parsed.problems).toEqual([]);
  return parsed.graph;
}

const settings = (change: Partial<RunSettings> = {}): RunSettings => ({
  ...defaultRunSettings(),
  serviceMs: { ...defaultRunSettings().serviceMs, database: 5 },
  queueCapacity: 50,
  ...change,
});

async function ok(promise: ReturnType<typeof runStudy>) {
  const run = await promise;
  if (!run.ok) throw new Error(run.message);
  return run;
}

describe("review studies on the real engine", () => {
  it("finds the main flow from the entry and the dependency at its end", () => {
    const system = graph("users -> gateway -> api -> orders db");
    expect(mainFlow(system)).toEqual(["users", "gateway", "api", "orders-db"]);
    const plan = planDrills(system, settings());
    expect(plan?.dependency).toBe("orders-db");
    expect(plan?.caller).toBe("api");
    expect(plan?.backup).toBeNull();
  });

  it("solves for the fewest api copies that meet the target and turn nothing away", async () => {
    const system = graph("users -> api -> orders db");
    // 20 ms of api work at 200 a second needs at least four copies.
    const result = await solveCapacity(system, settings(), "api", 200, 100);
    expect(result.status).toBe("solved");
    if (result.status !== "solved") return;
    expect(result.instances).toBeGreaterThanOrEqual(4);
    expect(result.summary.rejected).toBe(0);
    const below = result.trials.find((trial) => trial.instances === result.instances - 1);
    expect(below?.pass).toBe(false);
  }, 30_000);

  it("reports when even the most copies cannot meet the target", async () => {
    const result = await solveCapacity(graph("users -> api -> orders db"), settings(), "api", 50, 1);
    expect(result.status).toBe("unreachable");
  }, 30_000);

  it("runs the failure drills and shows what each protection did", async () => {
    const system = graph("users -> api -> orders db\napi -> backup db");
    const plan = planDrills(system, settings());
    expect(plan).not.toBeNull();
    expect(plan!.backup).toBe("backup-db");
    const drills = await failureDrills(system, settings({ arrivalIntervalMs: 20 }), plan!);
    const byId = Object.fromEntries(drills.map((drill) => [drill.id, drill]));
    for (const drill of drills) expect(drill.run.ok, `${drill.id}: ${drill.run.ok ? "" : drill.run.message}`).toBe(true);
    const summary = (id: string) => (byId[id]!.run.ok ? byId[id]!.run.summary : null)!;
    expect(summary("healthy").rejected).toBe(0);
    expect(summary("outage").rejected).toBeGreaterThan(0);
    expect(summary("slow").p50!).toBeGreaterThanOrEqual(summary("healthy").p50! + 200);
    expect(byId["retry-storm"]!.retries).toBeGreaterThan(0);
    expect(byId.breaker!.circuitBlocked).toBeGreaterThan(0);
    expect(summary("deadline").rejected).toBeGreaterThan(0);
    expect(byId.failover!.failovers).toBeGreaterThan(0);
    expect(summary("failover").rejected).toBeLessThan(summary("outage").rejected);
  }, 30_000);

  it("shapes traffic into bursts and a daily curve", async () => {
    expect(shapeWindows("steady", 20, 10_000)).toEqual([]);
    expect(shapeWindows("burst", 30, 10_000)).toEqual([{ start_ms: 4_000, end_ms: 6_000, arrival_interval_ms: 10 }]);
    expect(shapeWindows("daily", 20, 10_000)?.map((window) => window.arrival_interval_ms)).toEqual([40, 20, 10, 20, 40]);
    const system = graph("users -> api -> orders db");
    const shapes = await trafficShapes(system, settings({ arrivalIntervalMs: 30 }), ["users", "api", "orders-db"]);
    const [steady, burst] = shapes;
    expect(steady!.run.ok && burst!.run.ok).toBe(true);
    expect(burst!.peakQueue).toBeGreaterThan(steady!.peakQueue);
  }, 30_000);

  it("moves p99 when the assumptions move", async () => {
    const rows = await sensitivity(graph("users -> api -> orders db"), settings({ arrivalIntervalMs: 25 }));
    const p99 = Object.fromEntries(rows.map((row) => [row.label, row.run.ok ? row.run.summary.p99 : null]));
    expect(p99["Service times ×1.5"]!).toBeGreaterThan(p99["As stated"]!);
    expect(p99["Service times ×0.5"]!).toBeLessThan(p99["As stated"]!);
    expect(p99["Traffic +50%"]!).toBeGreaterThanOrEqual(p99["As stated"]!);
  }, 30_000);

  it("checks targets, compares runs and estimates cost from engine instance counts", async () => {
    const system = graph("users -> api x2 -> orders db");
    const base = await ok(runStudy(system, settings()));
    const bigger = await ok(runStudy(withInstances(system, "api", 4), settings()));
    const checks = checkTargets(base.summary, { p99Ms: 1_000, maxErrorPermille: 0, minThroughputPerS: 1 });
    expect(allPass(checks)).toBe(true);
    expect(allPass(checkTargets(base.summary, { p99Ms: 1, maxErrorPermille: null, minThroughputPerS: null }))).toBe(false);

    const cost = estimateCost(base.report, {});
    const api = cost.rows.find((row) => row.stationId === "api")!;
    expect(api.instances).toBe(2);
    expect(api.monthly).toBeCloseTo(2 * 0.1 * HOURS_PER_MONTH);
    expect(cost.rows.find((row) => row.stationId === "users")!.monthly).toBe(0);
    const biggerCost = estimateCost(bigger.report, {});
    expect(biggerCost.monthly).toBeGreaterThan(cost.monthly);

    const rows = compareRows(base.summary, bigger.summary, { baseline: cost.monthly, current: biggerCost.monthly });
    expect(rows.find((row) => row.label === "Est. monthly cost")?.better).toBe(false);
    expect(compareWarnings(base.summary, bigger.summary)).toEqual([]);
    const other = await ok(runStudy(system, settings({ seed: 7, arrivalIntervalMs: 5 })));
    expect(compareWarnings(base.summary, other.summary)).toHaveLength(2);
  }, 30_000);
});
