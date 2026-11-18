import { describe, expect, it } from "vitest";

import { parseNotation } from "../../graph/notation";
import { isoLayout, LAYER_GAP, ROW_GAP } from "./isoLayout";

const layout = (text: string) => isoLayout(parseNotation(text).graph);

describe("isoLayout", () => {
  it("puts a chain left to right in one row", () => {
    const { parts } = layout("users -> api -> db");
    expect([...parts.values()].map((part) => [part.id, part.layer, part.row])).toEqual([
      ["users", 0, 0],
      ["api", 1, 0],
      ["db", 2, 0],
    ]);
  });

  it("draws a consuming worker after its queue", () => {
    const { parts } = layout("users -> api -> jobs queue\nworker x2 -consumes-> jobs queue\nworker -> db");
    expect(parts.get("worker")!.layer).toBeGreaterThan(parts.get("jobs-queue")!.layer);
  });

  it("never overlaps two parts, up to twelve of them", () => {
    const text = [
      "users -> gateway -> api x3 -> cache -calls-> origin service -> db",
      "api -> jobs queue",
      "worker x2 -consumes-> jobs queue",
      "worker -> db",
      "api -> search (service)",
      "api -> billing (service)",
      "api -> profile (service)",
      "billing -> ledger (database)",
    ].join("\n");
    const { graph } = parseNotation(text);
    expect(graph.nodes.length).toBeGreaterThanOrEqual(10);
    const placed = [...isoLayout(graph).parts.values()];
    for (const a of placed) {
      for (const b of placed) {
        if (a === b) continue;
        const apart = Math.abs(a.x - b.x) >= LAYER_GAP || Math.abs(a.y - b.y) >= ROW_GAP;
        expect(apart, `${a.id} and ${b.id}`).toBe(true);
      }
    }
  });
});
