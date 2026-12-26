/**
 * The design checks, against the documents this repository actually ships.
 *
 * The regression this file exists for is a false positive: a check that fires on a document the
 * authoritative validator accepts teaches the reader to ignore checks. The six reference architectures
 * under `examples` are validated by the repository's own checks, so **none of them may fail a
 * design check**, and the rule set has to earn that rather than being silently widened.
 *
 * The example is checked the other way: it does fail exactly one rule, and that one is true — its load
 * balancer has a single successor, so it cannot spread load however it is configured.
 */

import { describe, expect, it } from "vitest";

import { ARCHITECTURE_TEMPLATES } from "./architectures";
import { exampleGraph } from "./example";
import { lintDocument } from "./lint";

describe("the checks against the reference architectures", () => {
  it("loads all six, as documents the workbench can open", () => {
    expect(ARCHITECTURE_TEMPLATES.length).toBe(6);
    for (const template of ARCHITECTURE_TEMPLATES) {
      expect(template.components).toBeGreaterThanOrEqual(24);
      expect(template.relationships).toBeGreaterThanOrEqual(43);
      expect(template.note.length).toBeGreaterThan(0);
      // The document's own id, not one this surface made up.
      expect(template.graph.graph_id).toBe(template.id);
    }
  });

  it("fails no check on any of them", () => {
    for (const template of ARCHITECTURE_TEMPLATES) {
      const checks = lintDocument(template.graph);
      expect(checks.checks.map((check) => `${check.nodeId}:${check.message}`)).toEqual([]);
      expect(checks.documentChecks).toEqual([]);
    }
  });
});

describe("the checks against the example", () => {
  it("names the one rule the example really fails, and no other", () => {
    const checks = lintDocument(exampleGraph());
    expect(checks.checks.map((check) => check.rule)).toEqual(["balancer-with-one-successor"]);
    const check = checks.checks[0];
    expect(check?.nodeId).toBe("lb");
    // The message names the rule it implements, so a reader can go and read the rule.
    expect(check?.message.startsWith("balancer-with-one-successor:")).toBe(true);
  });

  it("names a component whose configuration its kind does not permit, in the keys it knows", () => {
    const graph = exampleGraph();
    const cache = graph.nodes.find((node) => node.kind === "cache");
    expect(cache).toBeDefined();
    const broken = {
      ...graph,
      nodes: graph.nodes.map((node) =>
        node.id === cache?.id ? { ...node, configuration: { replicas: 2 } } : node,
      ),
    };
    const checks = lintDocument(broken);
    const rule = checks.checks.find((check) => check.rule === "configuration-not-permitted");
    expect(rule?.message).toContain("replicas is not a configuration key the contract permits for cache");
    expect(checks.byNode.get(cache?.id ?? "")).toContain(rule?.message);
  });

  it("names an isolated component, and a numeric configuration outside its declared bounds", () => {
    const graph = exampleGraph();
    const isolated = {
      ...graph,
      nodes: [...graph.nodes, { id: "lonely", kind: "service" as const, label: "Lonely", configuration: {} }],
    };
    const isolatedChecks = lintDocument(isolated);
    expect(isolatedChecks.checks.some((check) => check.rule === "isolated-component" && check.nodeId === "lonely")).toBe(
      true,
    );

    const service = graph.nodes.find((node) => node.kind === "service");
    const outOfRange = {
      ...graph,
      nodes: graph.nodes.map((node) =>
        node.id === service?.id ? { ...node, configuration: { replicas: 0 } } : node,
      ),
    };
    const rangeChecks = lintDocument(outOfRange);
    expect(rangeChecks.checks.some((check) => check.rule === "configuration-out-of-range")).toBe(true);
  });
});

it("checks a database's shard count against the contract's bounds", () => {
  const rules = (shards: number) => lintDocument({ schema_version: "0.2.0", graph_id: "g", revision: "r", nodes: [{ id: "d", kind: "database", label: "d", configuration: { shards } }], edges: [], provenance: {} }).checks.map((check) => check.rule);
  expect(rules(0)).toContain("configuration-out-of-range");
  expect(rules(1_025)).toContain("configuration-out-of-range");
  expect(rules(4)).not.toContain("configuration-out-of-range");
});
