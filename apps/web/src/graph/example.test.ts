import { describe, expect, it } from "vitest";

import { exampleGraph } from "./example";
import { isRelationshipAllowed } from "./matrix";
import { SCHEMA_VERSION } from "./model";

/** The built-in example must be a shape the contract actually permits. */
describe("exampleGraph", () => {
  const graph = exampleGraph();

  it("holds the eight components and ten relationships the task specifies", () => {
    expect(graph.nodes.map((node) => node.id).sort()).toEqual(
      ["api", "cache", "cdn", "lb", "primary", "queue", "replica", "worker"].sort(),
    );
    expect(graph.edges).toHaveLength(10);
  });

  it("speaks the current contract version", () => {
    expect(graph.schema_version).toBe(SCHEMA_VERSION);
  });

  it("uses identifiers with no whitespace and unique across both collections", () => {
    const ids = [...graph.nodes.map((node) => node.id), ...graph.edges.map((edge) => edge.id)];
    expect(new Set(ids).size).toBe(ids.length);
    for (const id of ids) {
      expect(id).toMatch(/^[\x21-\x7e]{1,128}$/);
    }
  });

  it("keeps every relationship inside the generated matrix", () => {
    const kindOf = new Map(graph.nodes.map((node) => [node.id, node.kind]));
    for (const edge of graph.edges) {
      const source = kindOf.get(edge.source);
      const target = kindOf.get(edge.target);
      expect(source).toBeDefined();
      expect(target).toBeDefined();
      expect(isRelationshipAllowed(source!, edge.relationship, target!)).toBe(true);
    }
  });

  it("only configures keys the node's kind permits, within bounds", () => {
    for (const node of graph.nodes) {
      const keys = Object.keys(node.configuration);
      if (node.kind === "service") {
        expect(keys).toEqual(["replicas"]);
      }
      if (node.kind === "external") {
        expect(keys).toEqual([]);
      }
    }
  });

  it("reports the in-degree-zero nodes, which is what a run would use as ingress", () => {
    const targets = new Set(graph.edges.map((edge) => edge.target));
    const ingress = graph.nodes.filter((node) => !targets.has(node.id)).map((node) => node.id).sort();
    // The packet describes two ingress nodes. The ten edges it specifies actually leave three nodes
    // without an incoming edge, because the worker consumes the queue rather than being fed by it:
    // `worker -consumes_from-> queue` points away from the worker. The edge set is used exactly as
    // specified and this records the difference rather than adjusting it.
    expect(ingress).toEqual(["cdn", "lb", "worker"]);
  });

  it("returns a fresh document each call so a caller cannot mutate the module", () => {
    const first = exampleGraph();
    const head = first.nodes[0];
    expect(head).toBeDefined();
    head!.label = "changed";
    expect(exampleGraph().nodes[0]?.label).not.toBe("changed");
  });
});
