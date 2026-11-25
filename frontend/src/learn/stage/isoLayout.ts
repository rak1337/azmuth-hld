/**
 * Where each part sits on the lesson stage. A view concern only: nothing here is written to a document.
 *
 * Parts are layered by the longest flow path into them, so traffic always reads left to right. A worker
 * that consumes from a queue is drawn after the queue, because that is the way work flows even though
 * the wire points the other way. Inside a layer, parts are ordered by where their feeders sit, which
 * keeps wires from crossing for every system a lesson draws.
 */

import type { Edge, Graph } from "@azmuth-hld/contracts";

export interface Placed {
  readonly id: string;
  readonly layer: number;
  readonly row: number;
  /** Floor centre in stage units. */
  readonly x: number;
  readonly y: number;
}

export interface StageLayout {
  readonly parts: ReadonlyMap<string, Placed>;
  readonly layers: number;
  readonly rows: number;
  readonly width: number;
  readonly height: number;
}

/** Horizontal distance between layers and vertical distance between rows, in stage units. */
export const LAYER_GAP = 172;
export const ROW_GAP = 150;
/** Room around the outermost blocks for the block's height and pill above, and its floor tile below. */
export const MARGIN_X = 84;
export const MARGIN_TOP = 128;
export const MARGIN_BOTTOM = 64;

/** The direction work moves along an edge. */
export function flowOf(edge: Edge): readonly [string, string] {
  return edge.relationship === "consumes_from" ? [edge.target, edge.source] : [edge.source, edge.target];
}

export function isoLayout(graph: Graph): StageLayout {
  const ids = graph.nodes.map((node) => node.id);
  const known = new Set(ids);
  const incoming = new Map<string, string[]>(ids.map((id) => [id, []]));
  const outgoing = new Map<string, string[]>(ids.map((id) => [id, []]));
  for (const edge of graph.edges) {
    const [from, to] = flowOf(edge);
    if (!known.has(from) || !known.has(to) || from === to) continue;
    outgoing.get(from)?.push(to);
    incoming.get(to)?.push(from);
  }

  // Longest-path layering over a DFS that ignores back edges, so a cycle cannot loop forever.
  const layer = new Map<string, number>();
  const visiting = new Set<string>();
  const depth = (id: string): number => {
    const known = layer.get(id);
    if (known !== undefined) return known;
    if (visiting.has(id)) return 0;
    visiting.add(id);
    const feeders = incoming.get(id) ?? [];
    const value = feeders.length === 0 ? 0 : Math.max(...feeders.map((feeder) => depth(feeder) + 1));
    visiting.delete(id);
    layer.set(id, value);
    return value;
  };
  ids.forEach(depth);

  const layers: string[][] = [];
  for (const id of ids) (layers[layer.get(id) ?? 0] ??= []).push(id);
  const filled = layers.filter((column) => column !== undefined && column.length > 0);

  // Order each layer by the mean row of its feeders; declaration order breaks ties.
  const rowOf = new Map<string, number>();
  filled.forEach((column, index) => {
    const ordered =
      index === 0
        ? column
        : [...column].sort((a, b) => {
            const mean = (id: string) => {
              const rows = (incoming.get(id) ?? []).map((feeder) => rowOf.get(feeder)).filter((row): row is number => row !== undefined);
              return rows.length === 0 ? Infinity : rows.reduce((sum, row) => sum + row, 0) / rows.length;
            };
            return mean(a) - mean(b) || ids.indexOf(a) - ids.indexOf(b);
          });
    ordered.forEach((id, row) => rowOf.set(id, row - (ordered.length - 1) / 2));
  });

  const rows = Math.max(1, ...filled.map((column) => column.length));
  const width = MARGIN_X * 2 + LAYER_GAP * Math.max(0, filled.length - 1);
  const height = MARGIN_TOP + MARGIN_BOTTOM + ROW_GAP * (rows - 1);
  const midY = MARGIN_TOP + (ROW_GAP * (rows - 1)) / 2;
  const parts = new Map<string, Placed>();
  filled.forEach((column, index) => {
    for (const id of column) {
      const row = rowOf.get(id) ?? 0;
      parts.set(id, { id, layer: index, row, x: MARGIN_X + index * LAYER_GAP, y: midY + row * ROW_GAP });
    }
  });
  return { parts, layers: filled.length, rows, width, height };
}
