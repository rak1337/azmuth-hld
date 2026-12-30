/**
 * The geometry of a system sketch: the canvas's own layout, reduced to where each box sits.
 *
 * Pure, so it runs in the sketch worker and, where workers are missing, on the page.
 */

import type { Graph, NodeKind } from "@azmuth-hld/contracts";

import { layeredLayout } from "../graph/layout";

export interface Sketch {
  readonly points: readonly { readonly id: string; readonly kind: NodeKind; readonly x: number; readonly y: number }[];
}

export function drawSketch(graph: Graph): Sketch {
  const layout = layeredLayout(graph.nodes, graph.edges);
  const points = graph.nodes.flatMap((node) => {
    const point = layout[node.id];
    return point === undefined ? [] : [{ id: node.id, kind: node.kind, x: point.x, y: point.y }];
  });
  return { points };
}
