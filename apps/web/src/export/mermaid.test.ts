import { describe, expect, it } from "vitest";

import type { Graph, Node } from "@azmuth-hld/contracts";

import { exampleGraph } from "../graph/example";
import { NODE_KINDS } from "../graph/model";
import { documentToMermaid, mermaidIds } from "./mermaid";

/**
 * Mermaid is the one export another tool ingests, so the claims are about fidelity and safety rather than
 * about looks: identifiers unique and inside the language's alphabet, every node and relationship present
 * exactly once, and a label that cannot break the document however strange the text in it is.
 */

/** Every identifier Mermaid would read out of the diagram: subgraph ids and bare statement starts. */
function identifiers(mermaid: string): string[] {
  const found: string[] = [];
  for (const line of mermaid.split("\n")) {
    const subgraph = /^\s*subgraph\s+(\S+)\[/.exec(line);
    if (subgraph?.[1] !== undefined) {
      found.push(subgraph[1]);
    }
    const node = /^\s{4}([A-Za-z0-9_]+)\[/.exec(line);
    if (node?.[1] !== undefined) {
      found.push(node[1]);
    }
    const edge = /^\s{2}([A-Za-z0-9_]+)\s+-->/.exec(line);
    if (edge?.[1] !== undefined) {
      found.push(edge[1]);
    }
  }
  return found;
}

describe("the Mermaid export", () => {
  it("declares every node once, inside its family's subgraph", () => {
    const graph = exampleGraph();
    const mermaid = documentToMermaid(graph);
    const ids = mermaidIds(graph);

    expect(ids.size).toBe(graph.nodes.length);
    expect(new Set(ids.values()).size).toBe(graph.nodes.length);
    for (const node of graph.nodes) {
      const identifier = ids.get(node.id);
      expect(identifier, node.id).toBeDefined();
      expect(mermaid.split(`${identifier ?? ""}["`).length - 1, node.id).toBe(1);
    }
  });

  it("draws every relationship with the label the surface shows", () => {
    const graph = exampleGraph();
    const mermaid = documentToMermaid(graph);
    const ids = mermaidIds(graph);
    for (const edge of graph.edges) {
      const line = `  ${ids.get(edge.source) ?? ""} -->|${edge.relationship.replace(/_/g, " ")}| ${ids.get(edge.target) ?? ""}`;
      expect(mermaid.split(line).length - 1, edge.id).toBe(1);
    }
    expect(mermaid.match(/-->/g) ?? []).toHaveLength(graph.edges.length);
  });

  it("uses only identifiers the diagram language accepts", () => {
    const nodes: Node[] = [
      { id: "9lives", kind: "service", label: "Starts with a digit", configuration: {} },
      { id: "has space", kind: "cache", label: "Has a space", configuration: {} },
      { id: "a.b:c/d", kind: "queue", label: "Has punctuation", configuration: {} },
      { id: "a-b_c", kind: "worker", label: "Collides after sanitising", configuration: {} },
    ];
    const graph: Graph = {
      schema_version: "0.2.0",
      graph_id: "graph-ids",
      revision: "rev-0001",
      nodes,
      edges: [
        { id: "e1", source: "9lives", target: "has space", relationship: "calls" },
        { id: "e2", source: "a.b:c/d", target: "a-b_c", relationship: "reads_from" },
      ],
      provenance: {},
    };
    const mermaid = documentToMermaid(graph);
    for (const identifier of identifiers(mermaid)) {
      expect(identifier, identifier).toMatch(/^[A-Za-z0-9_]+$/);
    }
    // `9lives` is prefixed so it cannot read as a number, and the two identifiers that sanitise alike are
    // still two identifiers.
    const ids = [...mermaidIds(graph).values()];
    expect(new Set(ids).size).toBe(nodes.length);
  });

  it("escapes contract text so a label cannot break the document", () => {
    const graph: Graph = {
      schema_version: "0.2.0",
      graph_id: "graph-hostile",
      revision: "rev-0001",
      nodes: [
        { id: "n1", kind: "service", label: 'a "quoted" <b>label</b> & more', configuration: {} },
        { id: "n2", kind: "cache", label: "ordinary", configuration: {} },
      ],
      edges: [{ id: "e1", source: "n1", target: "n2", relationship: "calls" }],
      provenance: {},
    };
    const mermaid = documentToMermaid(graph);
    const labelLine = mermaid.split("\n").find((line) => line.includes('n1["'));
    expect(labelLine).toBeDefined();
    expect(labelLine).toContain("#quot;quoted#quot;");
    expect(labelLine).toContain("#lt;b#gt;label#lt;/b#gt;");
    expect(labelLine).toContain("#amp; more");
    // No raw angle bracket survives outside the `<br/>` this module adds itself.
    expect(labelLine?.replace(/<br\/>/g, "")).not.toMatch(/[<>]/);
  });

  it("emits a diagram header and one subgraph per family the document uses", () => {
    const graph = exampleGraph();
    const mermaid = documentToMermaid(graph);
    const lines = mermaid.split("\n");
    expect(lines.find((line) => line === "flowchart LR")).toBeDefined();
    // clients, routing, compute, data and messaging: the five families the example uses.
    expect(lines.filter((line) => line.trimStart().startsWith("subgraph "))).toHaveLength(5);
    expect(lines.filter((line) => line.trim() === "end")).toHaveLength(5);
    expect(lines[0]).toBe(`%% ${graph.graph_id} @ ${graph.revision}`);
    expect(mermaid.endsWith("\n")).toBe(true);
  });

  it("produces a diagram for a document with every kind and no relationships", () => {
    const nodes = NODE_KINDS.map(
      (kind, index): Node => ({ id: `n-${String(index)}`, kind, label: `${kind} component`, configuration: {} }),
    );
    const mermaid = documentToMermaid({
      schema_version: "0.2.0",
      graph_id: "graph-all-kinds",
      revision: "rev-0001",
      nodes,
      edges: [],
      provenance: {},
    });
    expect(mermaid.split("\n").filter((line) => /^\s{4}[A-Za-z0-9_]+\["/.test(line))).toHaveLength(NODE_KINDS.length);
    expect(mermaid.match(/-->/g)).toBeNull();
    expect(mermaid).toContain("flowchart LR");
  });

  it("names an edge whose endpoint the document does not declare, rather than dropping it silently", () => {
    const graph: Graph = {
      schema_version: "0.2.0",
      graph_id: "graph-dangling",
      revision: "rev-0001",
      nodes: [{ id: "n1", kind: "service", label: "Only node", configuration: {} }],
      edges: [{ id: "e1", source: "n1", target: "n2", relationship: "calls" }],
      provenance: {},
    };
    const mermaid = documentToMermaid(graph);
    expect(mermaid).toContain("%% e1 references a node the document does not declare");
    expect(mermaid.match(/-->/g)).toBeNull();
  });
});
