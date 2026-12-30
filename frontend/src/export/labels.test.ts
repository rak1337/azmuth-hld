import { expect, it } from "vitest";

import { exampleGraph } from "../graph/example";
import { placeAnnotations } from "./svg";

it("moves a crowded label past the nearest card, not to the far side of the drawing", () => {
  const edge = exampleGraph().edges[0]!;
  const card = (left: number) => ({ left, top: 0, right: left + 200, bottom: 264 });
  // The anchor is inside the right-hand card, too deep for a small nudge to clear it.
  const [placed] = placeAnnotations([{ edge, anchor: { x: 900, y: 132 }, text: "reads from" }], [card(200), card(800)], 12);
  expect(placed!.at.x).toBeGreaterThan(700);
  expect(placed!.box.right).toBeLessThanOrEqual(800);
});
