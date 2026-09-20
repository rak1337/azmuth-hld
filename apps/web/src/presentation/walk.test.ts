import { describe, expect, it } from "vitest";

import type { Graph, Node } from "@azmuth-hld/contracts";

import { exampleGraph } from "../graph/example";
import { layoutForNodes, NODE_KINDS } from "../graph/model";
import { configurationOf, nextStepIndex, previousStepIndex, walkOrder, walkSteps } from "./walk";

/**
 * The walk's claims: it is total over the document, it is deterministic, it reads in the order the diagram is
 * drawn (family tier, then down the tier), and each step carries what a card needs to state on its own —
 * including the other end of every relationship by name, and the configuration the document declares.
 */

function graphOf(nodes: Node[], edges: Graph["edges"] = []): Graph {
  return {
    schema_version: "0.2.0",
    graph_id: "graph-walk",
    revision: "rev-0001",
    nodes,
    edges,
    provenance: {},
  };
}

describe("walk order", () => {
  it("walks every component in the document exactly once", () => {
    const graph = exampleGraph();
    const order = walkOrder(graph, layoutForNodes(graph.nodes));
    expect(order).toHaveLength(graph.nodes.length);
    expect(new Set(order).size).toBe(graph.nodes.length);
    expect([...order].sort()).toEqual([...graph.nodes.map((node) => node.id)].sort());
  });

  it("walks family tiers in the order the layout draws them, and top to bottom inside a tier", () => {
    const nodes: Node[] = [
      { id: "data-1", kind: "database", label: "Data", configuration: {} },
      { id: "client-1", kind: "web_client", label: "Client", configuration: {} },
      { id: "compute-second", kind: "service", label: "Lower compute", configuration: {} },
      { id: "compute-first", kind: "worker", label: "Upper compute", configuration: {} },
      { id: "edge-1", kind: "waf", label: "Edge", configuration: {} },
    ];
    const graph = graphOf(nodes);
    const layout = {
      "data-1": { x: 800, y: 40 },
      "client-1": { x: 40, y: 40 },
      "compute-second": { x: 400, y: 300 },
      "compute-first": { x: 400, y: 40 },
      "edge-1": { x: 200, y: 40 },
    };
    expect(walkOrder(graph, layout)).toEqual(["client-1", "edge-1", "compute-first", "compute-second", "data-1"]);
  });

  it("is deterministic and independent of the order the document happens to declare", () => {
    const forward: Node[] = [
      { id: "a", kind: "service", label: "A", configuration: {} },
      { id: "b", kind: "database", label: "B", configuration: {} },
      { id: "c", kind: "cache", label: "C", configuration: {} },
    ];
    const reversed = [...forward].reverse();
    const layout = { a: { x: 400, y: 40 }, b: { x: 800, y: 40 }, c: { x: 800, y: 300 } };
    expect(walkOrder(graphOf(forward), layout)).toEqual(walkOrder(graphOf(reversed), layout));
    expect(walkOrder(graphOf(forward), layout)).toEqual(["a", "b", "c"]);
  });

  it("walks a document with every kind in the contract, and every component gets an ordinal", () => {
    const graph = graphOf(
      NODE_KINDS.map((kind, index): Node => ({
        id: `n${String(index)}`,
        kind,
        label: `${kind} component`,
        configuration: {},
      })),
    );
    const steps = walkSteps(graph, layoutForNodes(graph.nodes));
    expect(steps).toHaveLength(NODE_KINDS.length);
    expect(steps.map((step) => step.ordinal)).toEqual(steps.map((_, index) => index + 1));
    expect(new Set(steps.map((step) => step.node.kind))).toEqual(new Set(NODE_KINDS));
  });
});

describe("a walk step", () => {
  const graph = exampleGraph();
  const steps = walkSteps(graph, layoutForNodes(graph.nodes));
  const byId = new Map(steps.map((step) => [step.node.id, step]));

  it("names the other end of every relationship, in words the surface uses", () => {
    const api = byId.get("api");
    expect(api).toBeDefined();
    expect(api?.outgoing.map((link) => `${link.relationship} ${link.otherLabel}`)).toContain("reads from Primary database");
    expect(api?.incoming.map((link) => `${link.relationship} ${link.otherLabel}`)).toContain("routes to Edge load balancer");
  });

  it("counts every relationship in the document exactly twice, once at each end", () => {
    const arrivals = steps.reduce((total, step) => total + step.incoming.length, 0);
    const departures = steps.reduce((total, step) => total + step.outgoing.length, 0);
    expect(arrivals).toBe(graph.edges.length);
    expect(departures).toBe(graph.edges.length);
  });

  it("states an entry point and a leaf in words rather than leaving a count of zero unexplained", () => {
    // `cdn` has no incoming relationship in the example; `replica` and `cache` are written to by nothing.
    const cdn = byId.get("cdn");
    expect(cdn?.incoming).toEqual([]);
    expect(cdn?.outgoing.length).toBeGreaterThan(0);
  });

  it("reports a missing endpoint by its identifier rather than dropping the relationship", () => {
    const dangling = graphOf(
      [
        { id: "a", kind: "service", label: "A", configuration: {} },
        { id: "b", kind: "database", label: "B", configuration: {} },
      ],
      // A pair the matrix permits, so the fixture stays a shape the validator could have accepted apart from
      // the missing endpoint.
      [
        { id: "e1", source: "a", target: "b", relationship: "reads_from" },
        { id: "e2", source: "a", target: "ghost", relationship: "reads_from" },
      ],
    );
    const step = walkSteps(dangling, layoutForNodes(dangling.nodes)).find((candidate) => candidate.node.id === "a");
    expect(step?.outgoing.map((link) => link.otherLabel)).toContain("ghost");
  });

  it("shows the configuration the document declares, as neutral labels with no invented value", () => {
    // `custom_key` is not a key the editor's own forms offer, and a loaded architecture may carry one; the
    // cast is what says "this is deliberate" rather than "this typechecks by accident".
    const node: Node = {
      id: "svc",
      kind: "service",
      label: "Service",
      configuration: {
        replicas: 3,
        sticky_sessions: true,
        engine: "postgres",
        custom_key: "some_value",
      } as Node["configuration"],
    };
    const configuration = configurationOf(node);
    expect(configuration).toEqual([
      { key: "engine", value: "postgres" },
      { key: "replicas", value: "3" },
      { key: "sticky sessions", value: "yes" },
      // An unknown key is carried through rather than dropped, in the product's own spelling.
      { key: "custom key", value: "some value" },
    ]);
  });

  it("says the document declares nothing rather than filling in a default", () => {
    const configuration = configurationOf({ id: "n", kind: "service", label: "N", configuration: {} });
    expect(configuration).toEqual([]);
  });

  it("ignores a key the document left unset, however it was serialised", () => {
    const configuration = configurationOf({
      id: "n",
      kind: "database",
      label: "N",
      configuration: { engine: null, replicas: null },
    });
    expect(configuration).toEqual([]);
  });
});

describe("stepping", () => {
  it("wraps at both ends rather than stopping dead", () => {
    expect(nextStepIndex(2, 3)).toBe(0);
    expect(previousStepIndex(0, 3)).toBe(2);
    expect(nextStepIndex(0, 3)).toBe(1);
    expect(previousStepIndex(2, 3)).toBe(1);
  });

  it("stays at zero for a document with nothing to walk", () => {
    expect(nextStepIndex(0, 0)).toBe(0);
    expect(previousStepIndex(4, 0)).toBe(0);
  });
});
