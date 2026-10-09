import { NODE_HEIGHT, NODE_WIDTH, COLUMN_GAP, ROW_GAP } from "./layout";
import type { Point } from "./model";

export interface PlacementBounds { readonly left: number; readonly top: number; readonly right: number; readonly bottom: number }

/** Prefer a vacant visible slot; explicit drag/context placement never uses this search. */
export type PlacementAnchor = Point & { readonly bounds?: PlacementBounds };

export function vacantCardPosition(origin: Point, occupied: readonly Point[], bounds?: PlacementBounds): Point {
  let fallback: Point | undefined;
  for (let ring = 0; ring < 12; ring++) {
    const rows = [0, ...Array.from({ length: ring }, (_, index) => [index + 1, -index - 1]).flat()];
    for (let column = ring; column >= -ring; column--) for (const row of rows) {
      if (Math.max(Math.abs(row), Math.abs(column)) !== ring) continue;
      const at = { x: origin.x + column * (NODE_WIDTH + COLUMN_GAP), y: origin.y + row * (NODE_HEIGHT + ROW_GAP) };
      if (!occupied.every(point => Math.abs(point.x - at.x) >= NODE_WIDTH + 16 || Math.abs(point.y - at.y) >= NODE_HEIGHT + 16)) continue;
      fallback ??= at;
      if (bounds === undefined || (at.x >= bounds.left && at.y >= bounds.top && at.x + NODE_WIDTH <= bounds.right && at.y + NODE_HEIGHT <= bounds.bottom)) return at;
    }
  }
  return fallback ?? origin;
}
