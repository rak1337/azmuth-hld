/** Counts crossings without the layout code's own check, so the tests do not trust what they are testing. */

import type { Edge } from "@azmuth-hld/contracts";

/** Every pair of edges that crosses at a point interior to both, named for the failure message. */
export function countCrossings(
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
