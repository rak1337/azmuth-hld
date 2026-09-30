import { describe, expect, it } from "vitest";
import type { Edge, Node } from "@azmuth-hld/contracts";
import { declaredLevels, declaredPath } from "./declaredPath";

const nodes = ["a", "b", "c", "d"].map((id) => ({ id })) as Node[];
const edge = (id: string, source: string, target: string) => ({ id, source, target, relationship: "calls" }) as Edge;

describe("declaredPath", () => {
  it("follows directed relationships through cycles, choosing a shortest document-order chain", () => {
    const edges = [edge("ab", "a", "b"), edge("bc", "b", "c"), edge("ba", "b", "a"), edge("ad", "a", "d"), edge("dc", "d", "c")];
    expect(declaredPath(nodes, edges, "a", "c")?.edges.map((hop) => hop.id)).toEqual(["ab", "bc"]);
    expect(declaredPath(nodes, edges, "c", "a")).toBeNull();
    expect(declaredPath(nodes, edges, "a", "a")?.nodeIds).toEqual(["a"]);
  });

  it("ignores relationships whose endpoints are absent from the current document", () => {
    expect(declaredPath(nodes, [edge("lost", "a", "missing")], "a", "d")).toBeNull();
    expect(declaredPath(nodes, [], "missing", "a")).toBeNull();
  });
});

describe("declaredLevels", () => {
  it("groups shortest directed hops once despite cycles and parallel edges", () => {
    const edges = [edge("ab", "a", "b"), edge("ab-again", "a", "b"), edge("ac", "a", "c"), edge("bd", "b", "d"), edge("cd", "c", "d"), edge("da", "d", "a")];
    expect(declaredLevels(nodes, edges, "a").map((level) => level.map((item) => [item.nodeId, item.edge.id]))).toEqual([
      [["b", "ab"], ["c", "ac"]],
      [["d", "bd"]],
    ]);
    expect(declaredLevels(nodes, edges, "d")).toEqual([[expect.objectContaining({ nodeId: "a" })], [
      expect.objectContaining({ nodeId: "b" }), expect.objectContaining({ nodeId: "c" }),
    ]]);
  });
});
