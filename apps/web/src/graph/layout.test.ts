import { describe, expect, it } from "vitest";

import { exampleGraph } from "./example";
import { layeredLayout, NODE_WIDTH } from "./layout";
import { createSeededGraph } from "./model";

/** Layout is view data: deterministic, and never part of the document. */
describe("layeredLayout", () => {
  it("is deterministic for the same document", () => {
    const graph = exampleGraph();
    expect(layeredLayout(graph.nodes, graph.edges)).toEqual(layeredLayout(graph.nodes, graph.edges));
  });

  it("places a source to the left of everything it reaches", () => {
    const graph = exampleGraph();
    const layout = layeredLayout(graph.nodes, graph.edges);
    for (const edge of graph.edges) {
      const from = layout[edge.source];
      const to = layout[edge.target];
      expect(from).toBeDefined();
      expect(to).toBeDefined();
      expect(from!.x).toBeLessThan(to!.x);
    }
  });

  it("separates columns by more than a node is wide", () => {
    const graph = exampleGraph();
    const layout = layeredLayout(graph.nodes, graph.edges);
    const columns = [...new Set(Object.values(layout).map((point) => point.x))].sort((a, b) => a - b);
    for (let index = 1; index < columns.length; index += 1) {
      const gap = (columns[index] ?? 0) - (columns[index - 1] ?? 0);
      expect(gap).toBeGreaterThan(NODE_WIDTH);
    }
  });

  it("terminates on a cycle, which the contract permits", () => {
    // A depends on B depends on A: legitimate for `calls`, and it must still lay out.
    const graph = createSeededGraph(3);
    const cyclic = {
      ...graph,
      edges: [
        ...graph.edges,
        { id: "edge-cycle", source: "node-3", target: "node-1", relationship: "calls" as const },
      ],
    };
    const layout = layeredLayout(cyclic.nodes, cyclic.edges);
    expect(Object.keys(layout)).toHaveLength(3);
  });

  it("gives every node a position even with no edges", () => {
    const graph = createSeededGraph(4);
    const layout = layeredLayout(graph.nodes, []);
    for (const node of graph.nodes) {
      expect(layout[node.id]).toBeDefined();
    }
  });
});
