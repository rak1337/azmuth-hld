import { describe, expect, it } from "vitest";

import { phaseOf, durationOf } from "./reading";
import { runScenario } from "./useLessonRun";
import { diffReadings } from "./whatChanged";
import { useRealEngine } from "./testEngine";

useRealEngine();

async function ran(scenario: Parameters<typeof runScenario>[0]) {
  const run = await runScenario(scenario);
  if (run.kind !== "ran") throw new Error(run.message);
  return run;
}

describe("reading a lesson run", () => {
  it("splits a finished request into the time the engine reported", async () => {
    const { reading } = await ran({ notation: "users -> api -> db", rate: 10 });
    expect(reading.finished).toBe(reading.arrivals);
    const typical = reading.typical;
    expect(typical?.outcome).toBe("finished");
    expect(typical?.hops.map((hop) => hop.stationId)).toEqual(["users", "api", "db"]);
    // api 20 ms + db 5 ms, nobody waiting at 10 a second.
    expect(phaseOf(typical!)).toEqual({ network: 0, waiting: 0, working: 25 });
    expect(durationOf(typical!)).toBe(25);
  });

  it("counts wire time from a declared link delay", async () => {
    const { reading } = await ran({
      notation: "users -> api -> db",
      rate: 10,
      path: ["users", "api", "db"],
      workload: { link_delays: [{ from: "users", to: "api", latency_ms: 40 }] },
    });
    expect(phaseOf(reading.typical!).network).toBe(40);
  });

  it("shows waiting once the api is past what it can serve", async () => {
    const { reading } = await ran({ notation: "users -> api -> db", rate: 100 });
    expect(reading.diagnosis.limit?.id).toBe("api");
    expect(reading.phases!.waiting).toBeGreaterThan(reading.phases!.working);
  });

  it("says what changed when copies are added", async () => {
    const one = await ran({ notation: "users -> api -> db", rate: 100 });
    const three = await ran({ notation: "users -> gateway -> api x3 -> db", rate: 100 });
    const changes = diffReadings({ reading: one.reading, graph: one.built.graph }, { reading: three.reading, graph: three.built.graph });
    expect(changes.find((change) => change.id === "p95")?.direction).toBe("better");
    expect(changes.find((change) => change.id === "added")?.text).toContain("gateway");
  });
});
