import { describe, expect, it } from "vitest";
import type { Edge } from "@azmuth-hld/contracts";
import { ARCHITECTURE_TEMPLATES } from "./architectures";
import { exampleGraph } from "./example";
import { NODE_HEIGHT, NODE_WIDTH, orthogonalPoints, routeEdges, routeLength, tieredLayout, layeredLayout } from "./layout";
import type { Point } from "./model";
import { readableRoutes } from "./readableRoutes";

function paths(edges: readonly Edge[], positions: Record<string, Point>, routes = readableRoutes(edges, positions)) {
  return edges.map(edge => orthogonalPoints(
    { x: positions[edge.source]!.x + NODE_WIDTH, y: positions[edge.source]!.y + NODE_HEIGHT / 2 },
    { x: positions[edge.target]!.x, y: positions[edge.target]!.y + NODE_HEIGHT / 2 }, routes.get(edge.id)!));
}
function assertClear(lines: readonly (readonly Point[])[], positions: Record<string, Point>) {
  for (const line of lines) for (let i = 1; i < line.length; i++) {
    const a = line[i - 1]!, b = line[i]!;
    expect(a.x === b.x || a.y === b.y).toBe(true);
    for (const [id, box] of Object.entries(positions)) {
      const intersects = a.y === b.y
        ? a.y > box.y && a.y < box.y + NODE_HEIGHT && Math.max(a.x, b.x) > box.x && Math.min(a.x, b.x) < box.x + NODE_WIDTH
        : a.x > box.x && a.x < box.x + NODE_WIDTH && Math.max(a.y, b.y) > box.y && Math.min(a.y, b.y) < box.y + NODE_HEIGHT;
      expect(intersects, `route ${JSON.stringify(line)} crosses ${id}`).toBe(false);
    }
  }
}

describe("readable relationship routes", () => {
  for (const { label, graph } of [{ label: "example", graph: exampleGraph() }, ...ARCHITECTURE_TEMPLATES]) {
    it(`clears every card and reduces detours in ${label}`, () => {
      const tiers = tieredLayout(graph.nodes, graph.edges);
      const drawn = paths(graph.edges, tiers.positions);
      assertClear(drawn, tiers.positions);
      const previous = paths(graph.edges, tiers.positions, routeEdges(graph.edges, tiers));
      const crossingCount = (lines: readonly (readonly Point[])[]) => countCrossings(lines.map((points, index) => ({edge: graph.edges[index]!, points}))).length;
      expect(crossingCount(drawn)).toBeLessThanOrEqual(crossingCount(previous));
      expect(drawn.reduce((sum, line) => sum + routeLength(line), 0)).toBeLessThan(previous.reduce((sum, line) => sum + routeLength(line), 0));
    });
  }
  it("keeps compact Design routes clear and shorter across the reference diagrams", () => {
    let compactLength = 0, crossingLength = 0;
    for (const { graph } of ARCHITECTURE_TEMPLATES) {
      const positions = layeredLayout(graph.nodes, graph.edges);
      const compact = paths(graph.edges, positions, readableRoutes(graph.edges, positions, undefined, "compact"));
      const original = paths(graph.edges, positions);
      assertClear(compact, positions);
      for (const [index, line] of compact.entries()) {
        expect(line[0]).toEqual(original[index]![0]);
        expect(line[line.length - 1]).toEqual(original[index]![original[index]!.length - 1]);
      }
      const shorter = compact.reduce((sum, line) => sum + routeLength(line), 0);
      const prior = original.reduce((sum, line) => sum + routeLength(line), 0);
      compactLength += shorter; crossingLength += prior;
    }
    expect(compactLength).toBeLessThan(crossingLength);
  });
  it("routes around a manually moved obstacle and distinguishes parallel relationships", () => {
    const edges: Edge[] = [{ id: "read", source: "a", target: "b", relationship: "reads_from" },
      { id: "write", source: "a", target: "b", relationship: "writes_to" }];
    const positions = { a: { x: 0, y: 0 }, b: { x: 700, y: 180 }, obstacle: { x: 260, y: 70 } };
    const drawn = paths(edges, positions);
    assertClear(drawn, positions);
    expect(drawn[0]).not.toEqual(drawn[1]);
    expect(readableRoutes(edges, positions)).toEqual(readableRoutes(edges, positions));
  });
  it("finds a multi-turn detour when a moved card blocks the usual vertical leg", () => {
    const edges: Edge[] = [{ id: "one", source: "a", target: "b", relationship: "calls" }];
    const positions = { a: { x: 0, y: 200 }, b: { x: 550, y: 420 }, obstacle: { x: 215, y: 275 }, other: { x: 325, y: 90 } };
    assertClear(paths(edges, positions), positions);
    assertClear(paths(edges, positions, readableRoutes(edges, positions, undefined, "compact")), positions);
  });
});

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
