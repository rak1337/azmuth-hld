/** View-only card collision detection. A shared edge is not an overlap. */
import type { NodeId } from "@azmuth-hld/contracts";

import { NODE_HEIGHT, NODE_WIDTH } from "./layout";
import type { Point } from "./model";

/** Number of distinct card pairs whose painted rectangles intersect. */
export function overlappingCardPairs(
  ids: readonly NodeId[],
  layout: Readonly<Record<NodeId, Point>>,
): number {
  let pairs = 0;
  for (let i = 0; i < ids.length; i += 1) {
    const first = layout[ids[i]!];
    if (first === undefined) continue;
    for (let j = i + 1; j < ids.length; j += 1) {
      const second = layout[ids[j]!];
      if (second === undefined) continue;
      if (
        first.x < second.x + NODE_WIDTH &&
        second.x < first.x + NODE_WIDTH &&
        first.y < second.y + NODE_HEIGHT &&
        second.y < first.y + NODE_HEIGHT
      ) pairs += 1;
    }
  }
  return pairs;
}
