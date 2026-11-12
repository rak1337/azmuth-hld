/**
 * The geometry of a system sketch: the canvas's own layout, reduced to boxes and straight wires.
 *
 * Pure, so it runs in the sketch worker and, where workers are missing, on the page.
 */

import type { Graph, NodeKind } from "@azmuth-hld/contracts";

import { layeredLayout, NODE_HEIGHT, NODE_WIDTH } from "../graph/layout";

export interface Sketch {
  readonly points: readonly { readonly id: string; readonly kind: NodeKind; readonly x: number; readonly y: number }[];
  readonly lines: readonly { readonly id: string; readonly x1: number; readonly y1: number; readonly x2: number; readonly y2: number }[];
  /** The drawing's bounds with a margin, in layout units. */
  readonly frame: { readonly x: number; readonly y: number; readonly width: number; readonly height: number };
}

const MARGIN = 24;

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
  return {
    points,
    lines,
    frame: { x: minX - MARGIN, y: minY - MARGIN, width: maxX - minX + 2 * MARGIN, height: maxY - minY + 2 * MARGIN },
  };
}
