import { describe, expect, it } from "vitest";

import { parseNotation } from "../graph/notation";
import { useRealEngine } from "../learn/testEngine";
import { defaultRunSettings } from "../sim/runInputs";
import { defaultSessionPlan, sessionLoad } from "./sessions";
import { mixRoutes, offeredRates, runStudy, scheduledArrivals, withWorkloads } from "./studies";

useRealEngine();

function shop() {
  const parsed = parseNotation("users -> gateway -> api\napi -> search\napi -> orders db\napi -> payments");
  expect(parsed.problems).toEqual([]);
  return parsed.graph;
}

const funnel = (cold: boolean) => ({
  sessionsPerSecond: 20,
  cold,
  steps: [
    { routeId: "search", continuePercent: 100, thinkMs: 0 },
    { routeId: "orders-db", continuePercent: 50, thinkMs: 2_000 },
    { routeId: "payments", continuePercent: 20, thinkMs: 3_000 },
  ],
});

describe("user sessions", () => {
  it("sends each step at the rate of the sessions that reach it", () => {
    const load = sessionLoad(mixRoutes(shop()), funnel(false));
    expect(load.steps.map((step) => [step.routeId, step.reach])).toEqual([["search", 1], ["orders-db", 0.5], ["payments", 0.1]]);
    expect(load.workloads.map((workload) => [workload.id, workload.arrival_interval_ms, workload.traffic_windows])).toEqual([
      ["session-1-search", 50, undefined],
      ["session-2-orders-db", 100, undefined],
      ["session-3-payments", 500, undefined],
    ]);
    expect(load.workloads[2]!.path).toEqual(["users", "gateway", "api", "payments"]);
    expect(load.requestsPerSession).toBeCloseTo(1.6);
    // Half wait 2 s, a tenth wait 3 s more: 1.3 s a session, so 26 at once at 20 a second.
    expect(load.sessionMs).toBeCloseTo(1_300);
    expect(load.concurrent).toBeCloseTo(26);
    expect(load.notes).toEqual([]);
  });

  it("starts later steps of a cold start only once their pauses have passed", () => {
    const load = sessionLoad(mixRoutes(shop()), funnel(true));
    expect(load.steps.map((step) => step.startsAtMs)).toEqual([0, 2_000, 5_000]);
    const orders = load.workloads[1]!;
    expect(orders.traffic_windows).toEqual([{ start_ms: 2_000, end_ms: 10_000, arrival_interval_ms: 100 }]);
    // One request at 0 s (the engine's quiet stretch), then 80 over the last 8 s.
    expect(scheduledArrivals(orders)).toBe(81);
    const rates = offeredRates(orders, 10);
    expect(rates.slice(2)).toEqual(Array.from({ length: 8 }, () => 10));
    expect(load.notes.join(" ")).toContain("each of the 2 later steps also sends one request at 0 s");
  });

  it("drops a step no session reaches inside the run", () => {
    const plan = { ...funnel(true), steps: [...funnel(true).steps.slice(0, 2), { routeId: "payments", continuePercent: 20, thinkMs: 9_000 }] };
    const load = sessionLoad(mixRoutes(shop()), plan);
    expect(load.workloads.map((workload) => workload.id)).toEqual(["session-1-search", "session-2-orders-db"]);
    expect(load.notes[0]).toBe("Step 3 starts after the 10 s run ends, so it sends nothing.");
  });

  it("starts from the first two routes", () => {
    expect(defaultSessionPlan(mixRoutes(shop())).steps.map((step) => step.routeId)).toEqual(["search", "orders-db"]);
  });

  it("runs on the real engine with one workload per step", async () => {
    const graph = shop();
    const load = sessionLoad(mixRoutes(graph), funnel(true));
    const run = await runStudy(graph, withWorkloads(defaultRunSettings(), load.workloads));
    if (!run.ok) throw new Error(run.message);
    const arrivals = Object.fromEntries((run.report.workloads ?? []).map((workload) => [workload.id, workload.ingress_arrivals]));
    expect(arrivals).toEqual(Object.fromEntries(load.workloads.map((workload) => [workload.id, scheduledArrivals(workload)])));
  });
});
