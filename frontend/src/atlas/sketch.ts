/**
 * The geometry of a system sketch: the canvas's own layout, reduced to boxes and straight wires.
 *
 * Pure, so it runs in the sketch worker and, where workers are missing, on the page.
 */

import type { Graph, NodeKind } from "@azmuth-hld/contracts";

import { familyOf, type NodeFamily } from "../graph/families";
import { layeredLayout, NODE_HEIGHT, NODE_WIDTH } from "../graph/layout";

export interface Sketch {
  readonly points: readonly { readonly id: string; readonly kind: NodeKind; readonly x: number; readonly y: number }[];
  readonly lines: readonly { readonly id: string; readonly x1: number; readonly y1: number; readonly x2: number; readonly y2: number }[];
  readonly box: string;
  /** A still card draws every wire as one path and every family's boxes as another, not an element apiece. */
  readonly wires: string;
  readonly boxes: readonly { readonly family: NodeFamily; readonly d: string }[];
}

const CORNER = Math.min(18, NODE_WIDTH / 2, NODE_HEIGHT / 2);

function roundedBox(x: number, y: number): string {
  const r = CORNER;
  const w = NODE_WIDTH - 2 * r;
  const h = NODE_HEIGHT - 2 * r;
  return `M${x + r} ${y}h${w}a${r} ${r} 0 0 1 ${r} ${r}v${h}a${r} ${r} 0 0 1 ${-r} ${r}h${-w}a${r} ${r} 0 0 1 ${-r} ${-r}v${-h}a${r} ${r} 0 0 1 ${r} ${-r}z`;
}

export function drawSketch(graph: Graph): Sketch {
  const layout = layeredLayout(graph.nodes, graph.edges);
  const points = graph.nodes.flatMap((node) => {
    const point = layout[node.id];
    return point === undefined ? [] : [{ id: node.id, kind: node.kind, x: point.x, y: point.y }];
  });
  const minX = Math.min(...points.map((point) => point.x));
  const minY = Math.min(...points.map((point) => point.y));
  const maxX = Math.max(...points.map((point) => point.x + NODE_WIDTH));
  const maxY = Math.max(...points.map((point) => point.y + NODE_HEIGHT));
  const byId = new Map(points.map((point) => [point.id, point]));
  const lines = graph.edges.flatMap((edge) => {
    const from = byId.get(edge.source);
    const to = byId.get(edge.target);
    return from === undefined || to === undefined
      ? []
      : [{ id: edge.id, x1: from.x + NODE_WIDTH, y1: from.y + NODE_HEIGHT / 2, x2: to.x, y2: to.y + NODE_HEIGHT / 2 }];
  });
  const families = new Map<NodeFamily, string>();
  for (const point of points) {
    const family = familyOf(point.kind);
    families.set(family, (families.get(family) ?? "") + roundedBox(point.x, point.y));
  }
  return {
    points,
    lines,
    wires: lines.map((line) => `M${line.x1} ${line.y1}L${line.x2} ${line.y2}`).join(""),
    boxes: [...families].map(([family, d]) => ({ family, d })),
    box: `${minX - 24} ${minY - 24} ${maxX - minX + 48} ${maxY - minY + 48}`,
  };
}
