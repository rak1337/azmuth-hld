import { NODE_HEIGHT, NODE_WIDTH, COLUMN_GAP, ROW_GAP } from "./layout";
import type { Point } from "./model";

export interface PlacementBounds { readonly left: number; readonly top: number; readonly right: number; readonly bottom: number }

export type PlacementAnchor = Point & { readonly bounds?: PlacementBounds };

/** Prefer a vacant visible slot; explicit drag/context placement never uses this search. */
export function vacantCardPosition(origin: Point, occupied: readonly Point[], bounds?: PlacementBounds): Point {
  const anchor = bounds === undefined ? origin : {
    x: Math.max(bounds.left, Math.min(origin.x, Math.max(bounds.left, bounds.right - NODE_WIDTH))),
    y: Math.max(bounds.top, Math.min(origin.y, Math.max(bounds.top, bounds.bottom - NODE_HEIGHT))),
  };
  let fallback: Point | undefined;
  for (let ring = 0; ring < 12; ring++) {
    const rows = [0, ...Array.from({ length: ring }, (_, index) => [index + 1, -index - 1]).flat()];
    for (let column = ring; column >= -ring; column--) for (const row of rows) {
      if (Math.max(Math.abs(row), Math.abs(column)) !== ring) continue;
      const at = { x: anchor.x + column * (NODE_WIDTH + COLUMN_GAP), y: anchor.y + row * (NODE_HEIGHT + ROW_GAP) };
      if (!occupied.every(point => Math.abs(point.x - at.x) >= NODE_WIDTH + 16 || Math.abs(point.y - at.y) >= NODE_HEIGHT + 16)) continue;
      fallback ??= at;
      if (bounds === undefined || (at.x >= bounds.left && at.y >= bounds.top && at.x + NODE_WIDTH <= bounds.right && at.y + NODE_HEIGHT <= bounds.bottom)) return at;
    }
  }
  return fallback ?? anchor;
}
