import { describe, expect, it } from "vitest";

import { ATLAS_SYSTEMS } from "../atlas/journeys";
import { inferKind, notationFor, parseNotation } from "./notation";

const NAPKIN = `users -> cdn -> api x3 -> primary db
api -> session cache, jobs queue
worker x4 -consumes-> jobs queue
worker -writes-> primary db   # results land in the same database`;

describe("parseNotation", () => {
  it("turns a few lines into parts and wires", () => {
    const { graph, problems } = parseNotation(NAPKIN);
    expect(problems).toEqual([]);
    expect(graph.nodes.map((node) => [node.label, node.kind])).toEqual([
      ["users", "web_client"],
      ["cdn", "cdn"],
      ["api", "service"],
      ["primary db", "database"],
      ["session cache", "cache"],
      ["jobs queue", "queue"],
      ["worker", "worker"],
    ]);
    expect(graph.nodes.find((node) => node.label === "api")?.configuration).toEqual({ replicas: 3 });
    expect(graph.nodes.find((node) => node.label === "worker")?.configuration).toEqual({ concurrency: 4 });
    expect(graph.edges.map((edge) => `${edge.source} ${edge.relationship} ${edge.target}`)).toContain("worker consumes_from jobs-queue");
    expect(graph.edges).toHaveLength(7);
  });

  it("treats the same name as the same part, whatever its case", () => {
    const { graph } = parseNotation("API -> db\napi -> cache");
    expect(graph.nodes).toHaveLength(3);
  });

  it("restating a wire does not add a second one", () => {
    expect(parseNotation("api -> db\napi -> db").graph.edges).toHaveLength(1);
  });

  it("lets an explicit kind win over the guess", () => {
    const { graph, problems } = parseNotation("api -> orders (queue)");
    expect(problems).toEqual([]);
    expect(graph.nodes[1]?.kind).toBe("queue");
  });

  it("does not read a hyphenated name as a relationship", () => {
    const { graph, problems } = parseNotation("api -> release-asset store (object storage)");
    expect(problems).toEqual([]);
    expect(graph.nodes[1]?.label).toBe("release-asset store");
  });

  it("reports each line it cannot use and keeps the rest", () => {
    const { graph, problems } = parseNotation(["api -> db", "api ->", "api (spaceship)", "api -flies-> db", "db -> db", "cache x3"].join("\n"));
    expect(graph.nodes.length).toBeGreaterThanOrEqual(2);
    expect(graph.edges).toHaveLength(1);
    const lines = problems.map((problem) => problem.line);
    expect(lines).toEqual(expect.arrayContaining([2, 3, 4, 5]));
    expect(problems.some((problem) => problem.message.includes("copy count"))).toBe(true);
  });

  it("refuses a relationship the contract does not allow between two kinds", () => {
    const { graph, problems } = parseNotation("users -writes-> db");
    expect(graph.edges).toHaveLength(0);
    expect(problems[0]?.line).toBe(1);
  });

  it("never throws on noise", () => {
    for (const text of ["", "->", "-> -> ->", ",,,", "()", "x3", "a -> b -> ", "#only a comment", "a ->-> b"]) {
      expect(() => parseNotation(text)).not.toThrow();
    }
  });

  it("produces ids the contract accepts", () => {
    const { graph } = parseNotation("Ünïcode Sérvice -> 東京 db\n!!! -> ???");
    for (const id of [...graph.nodes.map((node) => node.id), ...graph.edges.map((edge) => edge.id)]) {
      expect(id).toMatch(/^[!-~]{1,128}$/);
    }
    expect(new Set(graph.nodes.map((node) => node.id)).size).toBe(graph.nodes.length);
  });
});

describe("inferKind", () => {
  it("guesses from common words and falls back to a service", () => {
    expect(inferKind("redis")).toBe("cache");
    expect(inferKind("orders db")).toBe("database");
    expect(inferKind("kafka")).toBe("event_stream");
    expect(inferKind("checkout")).toBe("service");
  });
});

describe("notationFor", () => {
  it.each(ATLAS_SYSTEMS.map((system) => [system.label, system] as const))("writes %s so it reads back the same", (_label, system) => {
    const { graph, problems } = parseNotation(notationFor(system.graph));
    expect(problems).toEqual([]);
    const describe = (g: typeof graph) => {
      const label = new Map(g.nodes.map((node) => [node.id, node.label.toLowerCase()]));
      return {
        parts: g.nodes.map((node) => `${node.label.toLowerCase()}:${node.kind}:${JSON.stringify(node.configuration.replicas ?? node.configuration.concurrency ?? null)}`).sort(),
        wires: g.edges.map((edge) => `${String(label.get(edge.source))} ${edge.relationship} ${String(label.get(edge.target))}`).sort(),
      };
    };
    expect(describe(graph)).toEqual(describe(system.graph));
  });
});

it("names a refused wire with a whole verb", () => {
  const refusal = (line: string) => parseNotation(line).problems[0]?.message;
  expect(refusal("users -writes-> db")).toContain("A web client can't write to a database");
  expect(refusal("users -consumes-> db")).toContain("can't consume from");
  expect(refusal("users -publishes-> db")).toContain("can't publish to");
});

it("cuts a long name to the contract's bytes, not its characters", () => {
  const label = parseNotation("東".repeat(200)).graph.nodes[0]!.label;
  expect(label).toBe("東".repeat(85));
});
