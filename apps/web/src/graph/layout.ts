/**
 * Deterministic layered layout.
 *
 * Nodes are placed in columns by longest-path depth from the graph's roots and spread vertically inside
 * each column. Nothing is random and no clock is read, so tidying the same graph twice produces the same
 * coordinates, and a test can assert them.
 *
 * This is layout, not semantics: the result is view data that never enters the contract document.
 */

import type { Edge, Node, NodeId } from "@azmuth-hld/contracts";

import type { Point } from "./model";

/** Node card width, matching the CSS. */
export const NODE_WIDTH = 184;
/** Node card height, matching the CSS. */
export const NODE_HEIGHT = 64;

const COLUMN_GAP = 96;
const ROW_GAP = 40;
const ORIGIN_X = 64;
const ORIGIN_Y = 48;

/** Maximum relaxation passes when a cycle stops a clean topological order from existing. */
const MAX_PASSES = 64;

/**
 * Assigns every node a column.
 *
 * A depth-first longest-path relaxation is used rather than a strict topological sort, because contract
 * v0 explicitly allows dependency cycles (`calls` may form a loop) and a strict sort would leave those
 * nodes unplaced. Iteration is capped, so a pathological document cannot spin.
 */
function assignColumns(nodes: readonly Node[], edges: readonly Edge[]): Map<NodeId, number> {
  const column = new Map<NodeId, number>();
  for (const node of nodes) {
    column.set(node.id, 0);
  }

  const incoming = new Map<NodeId, NodeId[]>();
  for (const node of nodes) {
    incoming.set(node.id, []);
  }
  for (const edge of edges) {
    if (incoming.has(edge.target) && column.has(edge.source)) {
      incoming.get(edge.target)?.push(edge.source);
    }
  }

  for (let pass = 0; pass < MAX_PASSES; pass += 1) {
    let changed = false;
    for (const node of nodes) {
      const sources = incoming.get(node.id) ?? [];
      let next = 0;
      for (const source of sources) {
        next = Math.max(next, (column.get(source) ?? 0) + 1);
      }
      if (next !== (column.get(node.id) ?? 0)) {
        column.set(node.id, next);
        changed = true;
      }
    }
    if (!changed) {
      break;
    }
  }

  return column;
}

/** A layered layout for `nodes` and `edges`. Deterministic for a given document. */
export function layeredLayout(nodes: readonly Node[], edges: readonly Edge[]): Record<NodeId, Point> {
  const column = assignColumns(nodes, edges);

  const byColumn = new Map<number, NodeId[]>();
  // Document order decides the order inside a column, so the result stays stable across renders.
  for (const node of nodes) {
    const index = column.get(node.id) ?? 0;
    const bucket = byColumn.get(index);
    if (bucket === undefined) {
      byColumn.set(index, [node.id]);
    } else {
      bucket.push(node.id);
    }
  }

  const layout: Record<NodeId, Point> = {};
  const tallest = Math.max(1, ...[...byColumn.values()].map((bucket) => bucket.length));
  for (const [index, bucket] of byColumn) {
    const height = bucket.length * NODE_HEIGHT + Math.max(0, bucket.length - 1) * ROW_GAP;
    const top = ORIGIN_Y + ((tallest * NODE_HEIGHT + (tallest - 1) * ROW_GAP) - height) / 2;
    bucket.forEach((id, position) => {
      layout[id] = {
        x: ORIGIN_X + index * (NODE_WIDTH + COLUMN_GAP),
        y: Math.round(top + position * (NODE_HEIGHT + ROW_GAP)),
      };
    });
  }

  return layout;
}
