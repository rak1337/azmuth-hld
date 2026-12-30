import { describe, expect, it } from "vitest";

import { exampleGraph } from "./example";
import { isRelationshipAllowed } from "./matrix";

/** The built-in example must be a shape the contract actually permits. */
describe("exampleGraph", () => {
  const graph = exampleGraph();

  it("holds the eight components and ten relationships the task specifies", () => {
    expect(graph.nodes.map((node) => node.id).sort()).toEqual(
      ["api", "cache", "cdn", "lb", "primary", "queue", "replica", "worker"].sort(),
    );
    expect(graph.edges).toHaveLength(10);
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


  it("keeps subscription arrows in the drawing without inventing consumer demand", () => {
    expect(graph.edges.find(edge => edge.relationship === "consumes_from")).toMatchObject({ source:"worker",target:"queue" });
  });

  it("returns a fresh document each call so a caller cannot mutate the module", () => {
    const first = exampleGraph();
    const head = first.nodes[0];
    expect(head).toBeDefined();
    head!.label = "changed";
    expect(exampleGraph().nodes[0]?.label).not.toBe("changed");
  });
});
