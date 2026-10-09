import { expect, it } from "vitest";
import { vacantCardPosition } from "./placement";

it("keeps a requested free location", () => {
  expect(vacantCardPosition({ x: 100, y: 100 }, [{ x: 500, y: 500 }])).toEqual({ x: 100, y: 100 });
});
it("keeps quick-add visible on a narrow canvas without moving the existing card", () => {
  const occupied = [{ x: 100, y: 100 }];
  const at = vacantCardPosition(occupied[0]!, occupied, { left: 0, top: 0, right: 390, bottom: 500 });
  expect(at.x).toBeGreaterThanOrEqual(0);
  expect(at.x + 192).toBeLessThanOrEqual(390);
  expect(Math.abs(at.y - 100)).toBeGreaterThanOrEqual(108);
  expect(occupied).toEqual([{ x: 100, y: 100 }]);
});
it("finds another slot when the usual adjacent positions are occupied", () => {
  const occupied = [{ x: 0, y: 0 }, { x: 270, y: 0 }, { x: 270, y: 156 }, { x: 270, y: -156 }];
  const at = vacantCardPosition({ x: 0, y: 0 }, occupied);
  expect(occupied.every(p => Math.abs(p.x - at.x) >= 208 || Math.abs(p.y - at.y) >= 108)).toBe(true);
});

it("keeps a card fully visible when quick-add starts at either viewport corner", () => {
  const bounds = { left: 280, top: 16, right: 640, bottom: 500 };
  for (const origin of [{ x: 0, y: 0 }, { x: 639, y: 499 }]) {
    const at = vacantCardPosition(origin, [], bounds);
    expect(at.x).toBeGreaterThanOrEqual(bounds.left);
    expect(at.y).toBeGreaterThanOrEqual(bounds.top);
    expect(at.x + 192).toBeLessThanOrEqual(bounds.right);
    expect(at.y + 92).toBeLessThanOrEqual(bounds.bottom);
  }
});
