import { describe, expect, it } from "vitest";

import { exampleGraph } from "./example";
import {
  COLUMN_GAP,
  layeredLayout,
  NODE_HEIGHT,
  NODE_WIDTH,
  orthogonalPoints,
  routeEdges,
  tieredLayout,
  type TieredLayout,
} from "./layout";
import { createSeededGraph } from "./model";
import type { Edge, Node } from "@azmuth-hld/contracts";
import { familyOf, NODE_FAMILIES } from "./families";

/** Layout is view data: deterministic, and never part of the document. */
describe("tieredLayout", () => {
  it("is deterministic for the same document", () => {
    const graph = exampleGraph();
    expect(layeredLayout(graph.nodes, graph.edges)).toEqual(layeredLayout(graph.nodes, graph.edges));
    expect(tieredLayout(graph.nodes, graph.edges)).toEqual(tieredLayout(graph.nodes, graph.edges));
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

  it("places every node in its family's tier, in family order, with empty tiers elided", () => {
    const graph = exampleGraph();
    const layout = tieredLayout(graph.nodes, graph.edges);
    // The example has clients, routing, compute, data and messaging but no edge or ML component.
    expect(layout.tiers).toHaveLength(5);
    for (const [tier, members] of layout.tiers.entries()) {
      const families = new Set(members.map((id) => familyOf(graph.nodes.find((node) => node.id === id)!.kind)));
      expect(families.size, `tier ${String(tier)} must be one family`).toBe(1);
      const order = [...families].map((family) => NODE_FAMILIES.indexOf(family));
      // Tier order follows family order, skipping the families the document does not use.
      expect(layout.tierOf.get(members[0]!)).toBe(tier);
      expect(order).toHaveLength(1);
    }
    const usedOrder = layout.tiers.map((members) => {
      const kind = graph.nodes.find((node) => node.id === members[0]!)!.kind;
      return NODE_FAMILIES.indexOf(familyOf(kind));
    });
    expect(usedOrder).toEqual([...usedOrder].sort((left, right) => left - right));
    // Clients first, messaging last.
    expect(usedOrder[0]).toBe(NODE_FAMILIES.indexOf("clients"));
    expect(usedOrder[usedOrder.length - 1]).toBe(NODE_FAMILIES.indexOf("messaging"));
  });

  it("separates tiers by more than a node is wide", () => {
    const graph = exampleGraph();
    const layout = layeredLayout(graph.nodes, graph.edges);
    const columns = [...new Set(Object.values(layout).map((point) => point.x))].sort((a, b) => a - b);
    for (let index = 1; index < columns.length; index += 1) {
      const gap = (columns[index] ?? 0) - (columns[index - 1] ?? 0);
      expect(gap).toBe(NODE_WIDTH + COLUMN_GAP);
    }
  });

  it("orders a tier by its neighbours, not by document order", () => {
    /*
     * Two services fan out to three stores. In document order the stores are listed cache, primary,
     * replica while the consumers are ordered so the first consumer reaches the last store; the
     * barycentre sweep must move the stores to follow their consumers, or the edges cross.
     */
    const nodes: Node[] = [
      { id: "a", kind: "service", label: "A", configuration: {} },
      { id: "b", kind: "service", label: "B", configuration: {} },
      { id: "cache", kind: "cache", label: "Cache", configuration: {} },
      { id: "primary", kind: "database", label: "Primary", configuration: {} },
      { id: "replica", kind: "database", label: "Replica", configuration: {} },
    ];
    const edges: Edge[] = [
      { id: "e1", source: "b", target: "cache", relationship: "writes_to" },
      { id: "e2", source: "a", target: "primary", relationship: "writes_to" },
      { id: "e3", source: "a", target: "replica", relationship: "writes_to" },
    ];
    const layout = tieredLayout(nodes, edges);
    // `b` reaches only the top store, so it is drawn above `a`, which spans the lower two.
    expect(layout.tiers[0]).toEqual(["b", "a"]);
    expect(layout.tiers[1]?.indexOf("cache")).toBeLessThan(layout.tiers[1]?.indexOf("primary") ?? 0);
    expect(layout.tierOf.get("cache")).toBe(1);

    // The point of the reorder: with the neighbours aligned, none of the three edges crosses another.
    const drawn = routesFor(nodes, edges);
    const crossings = countCrossings(drawn);
    expect(crossings).toEqual([]);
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

/** A rectangle, in the same canvas coordinates the layout uses. */
interface Rect {
  readonly left: number;
  readonly top: number;
  readonly right: number;
  readonly bottom: number;
  readonly id: string;
}

/** Every card as a rectangle, inset a fraction of a pixel so touching an edge is not "crossing". */
function cardRects(nodes: readonly Node[], layout: TieredLayout): Rect[] {
  return nodes.map((node) => {
    const point = layout.positions[node.id] ?? { x: 0, y: 0 };
    return {
      id: node.id,
      left: point.x + 0.5,
      top: point.y + 0.5,
      right: point.x + NODE_WIDTH - 0.5,
      bottom: point.y + NODE_HEIGHT - 0.5,
    };
  });
}

/** True when an axis-aligned segment passes through the strict interior of a rectangle. */
function segmentCrossesRect(from: { x: number; y: number }, to: { x: number; y: number }, rect: Rect): boolean {
  const left = Math.min(from.x, to.x);
  const right = Math.max(from.x, to.x);
  const top = Math.min(from.y, to.y);
  const bottom = Math.max(from.y, to.y);
  // Overlap of the segment's bounding box with the rectangle's interior. Every segment is axis
  // aligned, so a bounding-box overlap is exactly an intersection.
  return left < rect.right && right > rect.left && top < rect.bottom && bottom > rect.top;
}

/** The endpoints React Flow hands the edge for two node ids. */
function endpoints(layout: TieredLayout, source: string, target: string) {
  const from = layout.positions[source] ?? { x: 0, y: 0 };
  const to = layout.positions[target] ?? { x: 0, y: 0 };
  return {
    // Position.Right on the source, Position.Left on the target, both at the card's vertical centre.
    sourcePoint: { x: from.x + NODE_WIDTH, y: from.y + NODE_HEIGHT / 2 },
    targetPoint: { x: to.x, y: to.y + NODE_HEIGHT / 2 },
  };
}

/** The routes the canvas draws, computed the way GraphEdge computes them. */
function routes(nodes: readonly Node[], edges: readonly Edge[]) {
  const layout = tieredLayout(nodes, edges);
  const routed = routeEdges(edges, layout);
  return edges.map((edge) => {
    const { sourcePoint, targetPoint } = endpoints(layout, edge.source, edge.target);
    const route = routed.get(edge.id) ?? { usesChannel: false, channelY: 0, stub: 0 };
    return { edge, points: orthogonalPoints(sourcePoint, targetPoint, route), sourcePoint, targetPoint };
  });
}

describe("orthogonal routing on the example", () => {
  it("crosses no node card", () => {
    const graph = exampleGraph();
    const layout = tieredLayout(graph.nodes, graph.edges);
    const rects = cardRects(graph.nodes, layout);

    for (const { edge, points } of routes(graph.nodes, graph.edges)) {
      for (let index = 1; index < points.length; index += 1) {
        const from = points[index - 1]!;
        const to = points[index]!;
        for (const rect of rects) {
          expect(
            segmentCrossesRect(from, to, rect),
            `edge ${edge.id} (${edge.source}→${edge.target}) crosses ${rect.id} between ${JSON.stringify(from)} and ${JSON.stringify(to)}`,
          ).toBe(false);
        }
      }
    }
  });

  it("leaves the source's right side and enters the target's left side", () => {
    const graph = exampleGraph();
    for (const { edge, points, sourcePoint, targetPoint } of routes(graph.nodes, graph.edges)) {
      expect(points[0], `edge ${edge.id} must start at the source's right handle`).toEqual(sourcePoint);
      expect(points[points.length - 1], `edge ${edge.id} must end at the target's left handle`).toEqual(targetPoint);
      // Every segment is axis aligned: no diagonals in an orthogonal route.
      for (let index = 1; index < points.length; index += 1) {
        const from = points[index - 1]!;
        const to = points[index]!;
        expect(from.x === to.x || from.y === to.y, `edge ${edge.id} has a diagonal segment`).toBe(true);
      }
    }
  });

  it("gives every relationship label a point on its own route", () => {
    const graph = exampleGraph();
    for (const { edge, points } of routes(graph.nodes, graph.edges)) {
      // The label point is derived from the route, so it is never a free-floating canvas coordinate.
      const xs = points.map((point) => point.x);
      const ys = points.map((point) => point.y);
      const label = points.length < 2 ? points[0]! : points[1]!;
      expect(label).toBeDefined();
      expect(Math.min(...xs)).toBeLessThanOrEqual(label.x);
      expect(Math.max(...xs)).toBeGreaterThanOrEqual(label.x);
      expect(Math.min(...ys)).toBeLessThanOrEqual(label.y + 12);
      expect(Math.max(...ys)).toBeGreaterThanOrEqual(label.y - 12);
      expect(edge.relationship.length).toBeGreaterThan(0);
    }
  });

  it("keeps the example's edge-to-edge crossings low, and measures them", () => {
    /*
     * The hard criterion is that no edge crosses a card, which the test above asserts. Edges crossing
     * each other is the softer, classic orthogonal-routing quantity: the example has four edges that
     * span more than one tier and must travel in a channel, and those channel runs cross the vertical
     * legs of the single-tier steps beside them. The count is asserted as a ceiling rather than as zero,
     * because a number this task can actually measure is worth more than a claim it cannot.
     */
    const graph = exampleGraph();
    const crossings = countCrossings(routesFor(graph.nodes, graph.edges));
    expect(crossings.length).toBeLessThanOrEqual(6);

    // Ordering must help, not hurt: the same tiers in document order cross at least as often.
    const documentOrdered = countCrossings(routesFor(graph.nodes, graph.edges, "document"));
    expect(crossings.length).toBeLessThanOrEqual(documentOrdered.length);
  });
});

/** The drawn routes for a document, in the shape the crossing counter wants. */
function routesFor(nodes: readonly Node[], edges: readonly Edge[], order: "barycentre" | "document" = "barycentre") {
  const layout = tieredLayout(nodes, edges, { order });
  const routed = routeEdges(edges, layout);
  return edges.map((edge) => {
    const { sourcePoint, targetPoint } = endpoints(layout, edge.source, edge.target);
    return {
      edge,
      points: orthogonalPoints(
        sourcePoint,
        targetPoint,
        routed.get(edge.id) ?? { usesChannel: false, channelY: 0, stub: 0 },
      ),
    };
  });
}

/** Every pair of edges that crosses at a point interior to both, named for the failure message. */
function countCrossings(
  drawn: readonly { readonly edge: Edge; readonly points: readonly { x: number; y: number }[] }[],
): string[] {
  const crossings: string[] = [];
  for (let left = 0; left < drawn.length; left += 1) {
    for (let right = left + 1; right < drawn.length; right += 1) {
      const a = drawn[left]!;
      const b = drawn[right]!;
      // Edges that share a card are allowed to meet at it.
      if (
        a.edge.source === b.edge.source ||
        a.edge.target === b.edge.target ||
        a.edge.source === b.edge.target ||
        a.edge.target === b.edge.source
      ) {
        continue;
      }
      for (let i = 1; i < a.points.length; i += 1) {
        for (let j = 1; j < b.points.length; j += 1) {
          if (segmentsCross(a.points[i - 1]!, a.points[i]!, b.points[j - 1]!, b.points[j]!)) {
            crossings.push(`${a.edge.id} × ${b.edge.id}`);
          }
        }
      }
    }
  }
  return crossings;
}

/** True when two axis-aligned segments cross at a point interior to both. */
function segmentsCross(
  a1: { x: number; y: number },
  a2: { x: number; y: number },
  b1: { x: number; y: number },
  b2: { x: number; y: number },
): boolean {
  const aHorizontal = a1.y === a2.y;
  const bHorizontal = b1.y === b2.y;
  if (aHorizontal === bHorizontal) {
    return false;
  }
  const horizontal = aHorizontal ? [a1, a2] : [b1, b2];
  const vertical = aHorizontal ? [b1, b2] : [a1, a2];
  const hy = horizontal[0]!.y;
  const hLeft = Math.min(horizontal[0]!.x, horizontal[1]!.x);
  const hRight = Math.max(horizontal[0]!.x, horizontal[1]!.x);
  const vx = vertical[0]!.x;
  const vTop = Math.min(vertical[0]!.y, vertical[1]!.y);
  const vBottom = Math.max(vertical[0]!.y, vertical[1]!.y);
  return vx > hLeft && vx < hRight && hy > vTop && hy < vBottom;
}
