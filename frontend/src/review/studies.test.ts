import { describe, expect, it } from "vitest";

import { parseNotation } from "../graph/notation";
import { useRealEngine } from "../learn/testEngine";
import { defaultRunSettings, type RunSettings } from "../sim/runInputs";
import { compareRows, compareWarnings } from "./compare";
import { estimateCost, HOURS_PER_MONTH } from "./cost";
import { endpointMix, evenShares, failureDrills, mainFlow, mixRoutes, mixWorkloads, offeredRates, scheduledArrivals, sharesFromWorkloads, planDrills, runStudy, rateIsRounded, sensitivity, shapeWindows, solveCapacity, trafficFactor, trafficShapes, withInstances, withWorkloads } from "./studies";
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

  it("solves at the typed load even when the run sends its own workloads", async () => {
    const system = graph("users -> api -> orders db");
    // A trickle the run would otherwise send instead of the typed 200 a second.
    const trickle = withWorkloads(settings(), [{ id: "trickle", path: ["users", "api", "orders-db"], arrival_interval_ms: 1_000, duration_ms: 10_000 }]);
    const result = await solveCapacity(system, trickle, "api", 200, 100);
    expect(result.status).toBe("solved");
    if (result.status !== "solved") return;
    expect(result.instances).toBeGreaterThanOrEqual(4);
    expect(result.summary.arrivals).toBe(2_000);
    expect(result.load).toEqual({ intervalMs: 5, requestedPerSecond: 200, ratePerSecond: 200, setAsideWorkloads: 1 });
  }, 30_000);

  it("says when whole-millisecond spacing moves the typed rate", () => {
    expect(rateIsRounded(200, 1000 / 5)).toBe(false);
    expect(rateIsRounded(300, 1000 / 3)).toBe(true);
    expect(rateIsRounded(600, 1000 / 2)).toBe(true);
    expect(rateIsRounded(2_000, 1000 / 1)).toBe(true);
  });

  it("lets workloads that arrive in the same millisecond take turns at a full queue", async () => {
    const system = graph("users -> api");
    const both = ["a", "b"].map((id) => ({ id, path: ["users", "api"], arrival_interval_ms: 10, duration_ms: 10_000 }));
    // One api copy at 20 ms of work and room for one waiting: about one of each pair can be served.
    const run = await ok(runStudy(withInstances(system, "api", 1), settings({ durationMs: 10_000, queueCapacity: 1, workloads: both })));
    const completed = Object.fromEntries((run.report.workloads ?? []).map((workload) => [workload.id, workload.completed]));
    expect(completed.a! + completed.b!).toBeGreaterThan(400);
    // Who wins each tie is drawn from the seed, so the split is a coin toss per slot: near half each.
    expect(completed.a! / (completed.a! + completed.b!)).toBeGreaterThan(0.4);
    expect(completed.a! / (completed.a! + completed.b!)).toBeLessThan(0.6);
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

  it("runs the retry storm against the timeout declared on the dependency's wire", async () => {
    const system = graph("users -> api -> orders db");
    const wire = system.edges.find((edge) => edge.target === "orders-db")!;
    const timed = { ...system, edges: system.edges.map((edge) => (edge === wire ? { ...edge, behavior: { timeout_ms: 100, retries: 2, backoff_ms: 10 } } : edge)) };
    const plan = planDrills(timed, settings());
    expect(plan?.wire).toEqual({ timeoutMs: 100, retries: 2, backoffMs: 10 });
    const drills = await failureDrills(timed, settings({ arrivalIntervalMs: 50 }), plan!);
    const byId = Object.fromEntries(drills.map((drill) => [drill.id, drill]));
    for (const drill of drills) expect(drill.run.ok, `${drill.id}: ${drill.run.ok ? "" : drill.run.message}`).toBe(true);
    const storm = byId["retry-storm"]!;
    expect(storm.workload.outages ?? []).toEqual([]);
    expect(storm.timedOut).toBeGreaterThan(0);
    expect(storm.retries).toBeGreaterThan(0);
    expect(byId.healthy!.timedOut).toBe(0);
    if (!storm.run.ok) return;
    const db = storm.run.report.stations.find((station) => station.station_id === "orders-db")!;
    // Every journey's calls time out, and the abandoned ones keep the database busy.
    expect(db.arrivals).toBeGreaterThan(storm.run.report.network.ingress_arrivals);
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

  it("splits the traffic across routes and reads each route on its own", async () => {
    const system = graph("users -> api -> orders db\napi -> search\napi -> cache");
    const routes = mixRoutes(system);
    expect(routes.map((route) => route.id)).toEqual(["orders-db", "search", "cache"]);
    expect(routes[0]?.path).toEqual(["users", "api", "orders-db"]);
    const even = evenShares(routes);
    expect(Object.values(even).reduce((sum, share) => sum + share, 0)).toBe(100);

    // 100 a second split 80/20, with the cache route left out.
    const run = settings({ arrivalIntervalMs: 10 });
    const workloads = mixWorkloads(routes, { "orders-db": 80, search: 20, cache: 0 }, run);
    expect(workloads.map((workload) => [workload.id, workload.arrival_interval_ms])).toEqual([["orders-db", 13], ["search", 50]]);

    expect(sharesFromWorkloads(routes, workloads)).toEqual({ "orders-db": 79, search: 21, cache: 0 });
    expect(sharesFromWorkloads(routes, undefined)).toBeNull();
    expect(sharesFromWorkloads(routes, [{ ...workloads[0]!, path: ["users", "api"] }])).toBeNull();

    const result = await endpointMix(system, run, workloads);
    if (!result.run.ok) throw new Error(result.run.message);
    const orders = result.routes.find((route) => route.id === "orders-db");
    const search = result.routes.find((route) => route.id === "search");
    expect(result.routes).toHaveLength(2);
    expect(orders!.arrivals).toBeGreaterThan(search!.arrivals * 3);
    expect(orders!.completed + orders!.rejected).toBeLessThanOrEqual(orders!.arrivals);
  }, 30_000);

  it("has no mix to make with a single route", () => {
    expect(mixRoutes(graph("users -> api -> orders db"))).toHaveLength(1);
  });

  it("moves p99 when the assumptions move", async () => {
    const rows = await sensitivity(graph("users -> api -> orders db"), settings({ arrivalIntervalMs: 25 }));
    const p99 = Object.fromEntries(rows.map((row) => [row.label, row.run.ok ? row.run.summary.p99 : null]));
    expect(p99["Service times ×1.5"]!).toBeGreaterThan(p99["As stated"]!);
    expect(p99["Service times ×0.5"]!).toBeLessThan(p99["As stated"]!);
    expect(p99["Traffic +50%"]!).toBeGreaterThanOrEqual(p99["As stated"]!);
  }, 30_000);

  it("moves a shaped workload's windows with the traffic, and reports the factor that really ran", async () => {
    const system = graph("users -> api -> orders db");
    const shaped = settings({ durationMs: 10_000, workloads: [{ id: "burst", path: ["users", "api", "orders-db"], arrival_interval_ms: 40, duration_ms: 10_000, traffic_windows: [{ start_ms: 2_000, end_ms: 8_000, arrival_interval_ms: 10 }] }] });
    const rows = await sensitivity(system, shaped);
    for (const row of rows) expect(row.run.ok, row.run.ok ? "" : row.run.message).toBe(true);
    const factor = (label: string) => trafficFactor(rows[0]!.run, rows.find((row) => row.label === label)!.run);
    expect(factor("Traffic +50%")!).toBeGreaterThan(1.35);
    expect(factor("Traffic −50%")!).toBeLessThan(0.6);
    // At a 1 ms interval the run cannot go faster, and the table says so rather than claim +50%.
    const fast = await sensitivity(system, settings({ arrivalIntervalMs: 1, serviceMs: { service: 0, database: 0 } }));
    expect(trafficFactor(fast[0]!.run, fast.find((row) => row.label === "Traffic +50%")!.run)).toBe(1);
  }, 60_000);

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

describe("the load a run's workloads offer", () => {
  const path = ["users", "api", "orders-db"];
  // A gap before, a busy window, a gap, a quiet window, a tail: 100 ms base, 10 ms busy, 50 ms quiet.
  const shaped = {
    id: "shaped",
    path,
    arrival_interval_ms: 100,
    duration_ms: 1_000,
    traffic_windows: [
      { start_ms: 200, end_ms: 400, arrival_interval_ms: 10 },
      { start_ms: 600, end_ms: 700, arrival_interval_ms: 50 },
    ],
  };

  it("counts arrivals as the engine schedules them, and the engine agrees", async () => {
    // [0,200) 2 · [200,400) 20 · [400,600) 2 · [600,700) 2 · [700,1000) 3
    expect(scheduledArrivals(shaped)).toBe(29);
    // Each stretch starts its own clock, so a 1 ms stretch still makes an arrival.
    expect(scheduledArrivals({ ...shaped, traffic_windows: [{ start_ms: 0, end_ms: 1, arrival_interval_ms: 1_000 }] })).toBe(1 + 10);
    const system = graph("users -> api -> orders db");
    const run = await ok(runStudy(system, settings({ workloads: [shaped], durationMs: 1_000 })));
    expect(run.report.workloads?.[0]?.ingress_arrivals).toBe(29);
  });

  it("spreads those arrivals over the run, so the preview shows the burst where it falls", () => {
    const rates = offeredRates(shaped, 10);
    expect(rates).toHaveLength(10);
    // Each slice is 100 ms; arrivals per slice × 10 is the rate per second.
    expect(rates).toEqual([10, 10, 100, 100, 10, 10, 20, 10, 10, 10]);
    expect(rates.reduce((sum, rate) => sum + rate / 10, 0)).toBe(29);
  });
});
