import { describe, expect, it } from "vitest";

import { NODE_HEIGHT, NODE_WIDTH } from "./layout";
import { overlappingCardPairs } from "./overlap";

describe("canvas card overlap", () => {
  it("detects only positive-area intersections, including diagonal ones", () => {
    const ids = ["a", "b", "c"];
    expect(overlappingCardPairs(ids, { a: { x: 0, y: 0 }, b: { x: NODE_WIDTH - 1, y: NODE_HEIGHT - 1 }, c: { x: 500, y: 500 } })).toBe(1);
    expect(overlappingCardPairs(ids, { a: { x: 0, y: 0 }, b: { x: NODE_WIDTH, y: NODE_HEIGHT }, c: { x: 500, y: 500 } })).toBe(0);
  });

  it("counts each pair once and ignores cards without a layout", () => {
    expect(overlappingCardPairs(["a", "b", "c", "missing"], {
      a: { x: 0, y: 0 }, b: { x: 0, y: 0 }, c: { x: 0, y: 0 },
    })).toBe(3);
  });
});
