import { describe, expect, it } from "vitest";

import { useRealEngine } from "./testEngine";
import { runScenario } from "./useLessonRun";
import { diffReadings, type Change } from "./whatChanged";

useRealEngine();

async function diff(before: Parameters<typeof runScenario>[0], after: Parameters<typeof runScenario>[0]): Promise<Change[]> {
  const [a, b] = await Promise.all([runScenario(before), runScenario(after)]);
  if (a.kind !== "ran") throw new Error(a.message);
  if (b.kind !== "ran") throw new Error(b.message);
  return diffReadings({ reading: a.reading, graph: a.built.graph }, { reading: b.reading, graph: b.built.graph });
}

const byId = (changes: Change[], id: string) => changes.find((change) => change.id === id);

describe("what changed between two runs", () => {
  it("says nothing changed when the same run is compared with itself", async () => {
    const changes = await diff({ notation: "users -> api -> db", rate: 10 }, { notation: "users -> api -> db", rate: 10 });
    expect(changes.map((change) => change.id)).toEqual(["p95"]);
    expect(byId(changes, "p95")?.direction).toBe("same");
    expect(byId(changes, "p95")?.text).toContain("still");
  });

  it("names more traffic, slower requests and a part that stopped keeping up", async () => {
    const changes = await diff({ notation: "users -> api -> db", rate: 10 }, { notation: "users -> api -> db", rate: 100 });
    expect(byId(changes, "traffic")?.direction).toBe("note");
    expect(byId(changes, "p95")?.direction).toBe("worse");
    expect(byId(changes, "limit")?.direction).toBe("worse");
    expect(byId(changes, "limit")?.text).toContain("api");
  });

  it("says when the overloaded part keeps up again", async () => {
    const changes = await diff({ notation: "users -> api -> db", rate: 100 }, { notation: "users -> api -> db", rate: 10 });
    expect(byId(changes, "limit")?.direction).toBe("better");
    expect(byId(changes, "limit")?.text).toContain("keeps up now");
    expect(byId(changes, "p95")?.direction).toBe("better");
  });

  it("lists the parts a step removed", async () => {
    const changes = await diff({ notation: "users -> gateway -> api -> db", rate: 10 }, { notation: "users -> api -> db", rate: 10 });
    expect(byId(changes, "removed")?.text).toContain("gateway");
    expect(byId(changes, "added")).toBeUndefined();
  });
});
