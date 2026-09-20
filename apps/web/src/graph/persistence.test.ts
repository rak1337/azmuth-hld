import { beforeEach, describe, expect, it } from "vitest";

import type { Graph } from "@visulog/contracts";

import hierarchyFixture from "../../../../packages/contracts/fixtures/valid/hierarchy.json";
import minimalFixture from "../../../../packages/contracts/fixtures/valid/minimal.json";
import { STORAGE_KEY, loadStoredGraph, saveGraph, validateGraphDocument } from "./persistence";

// The committed fixtures are the shared source of truth; the cast is only about the JSON module's
// widened literal types. `validateGraphDocument` is what actually checks the document.
const minimal = minimalFixture as unknown as Graph;
const hierarchy = hierarchyFixture as unknown as Graph;

beforeEach(() => {
  window.localStorage.clear();
});

describe("validateGraphDocument", () => {
  it("accepts a committed valid fixture", () => {
    expect(validateGraphDocument(minimal).ok).toBe(true);
    expect(validateGraphDocument(hierarchy).ok).toBe(true);
  });

  it("rejects an unknown field with a readable message naming the schema", () => {
    const invalid = {
      ...minimal,
      nodes: [{ id: "svc-api", kind: "service", label: "API", configuration: {}, colour: "red" }],
    };
    const result = validateGraphDocument(invalid);

    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.message).toContain("JSON Schema");
      expect(result.message.length).toBeGreaterThan("Document does not match".length);
    }
  });

  it("returns no value at all when a document is rejected", () => {
    const result = validateGraphDocument({ schema_version: "0.1.0" });

    expect(result.ok).toBe(false);
    expect("value" in result).toBe(false);
  });
});

describe("saveGraph and loadStoredGraph", () => {
  it("round-trips a valid fixture through local storage", () => {
    const saved = saveGraph(minimal);
    expect(saved.ok).toBe(true);

    const loaded = loadStoredGraph();
    expect(loaded.ok).toBe(true);
    if (loaded.ok) {
      expect(loaded.value).toEqual(minimal);
    }
  });

  it("round-trips containment and explicit nulls", () => {
    expect(saveGraph(hierarchy).ok).toBe(true);

    const loaded = loadStoredGraph();
    expect(loaded.ok).toBe(true);
    if (loaded.ok) {
      expect(loaded.value.nodes.map((node) => node.parent_id ?? null)).toEqual([
        null,
        "svc-api",
        "svc-api",
      ]);
    }
  });

  it("never writes an invalid document and keeps any earlier valid value", () => {
    expect(saveGraph(minimal).ok).toBe(true);
    const storedBefore = window.localStorage.getItem(STORAGE_KEY);

    const invalid = { ...minimal, graph_id: 42 } as unknown as Graph;
    const rejected = saveGraph(invalid);

    expect(rejected.ok).toBe(false);
    expect(window.localStorage.getItem(STORAGE_KEY)).toBe(storedBefore);
  });

  it("reports that nothing is saved instead of throwing", () => {
    const result = loadStoredGraph();

    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.message).toContain("No saved graph");
    }
  });

  it("surfaces a corrupted stored value as an error rather than throwing", () => {
    window.localStorage.setItem(STORAGE_KEY, "{ this is not json");

    const result = loadStoredGraph();
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.message).toContain("not valid JSON");
    }
  });

  it("surfaces a stored value that is JSON but not a graph document", () => {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify({ hello: "world" }));

    const result = loadStoredGraph();
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.message).toContain("JSON Schema");
    }
  });

  it("does not pretend to enforce the kind/configuration matrix that only Rust owns", () => {
    // The JSON Schema cannot express "engine is only permitted on database". This document passes
    // the local check; the editor reports the mismatched keys in the inspector instead.
    window.localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({
        ...minimal,
        nodes: [{ id: "svc", kind: "service", label: "API", configuration: { engine: "postgres" } }],
        edges: [],
      }),
    );

    const result = loadStoredGraph();
    expect(result.ok).toBe(true);
  });
});
