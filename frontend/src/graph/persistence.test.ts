import { beforeEach, describe, expect, it } from "vitest";

import type { Graph } from "@azmuth-hld/contracts";
import limits from "@azmuth-hld/contracts/schema/contract-limits.json";

import hierarchyFixture from "../../../packages/contracts/fixtures/valid/hierarchy.json";
import minimalFixture from "../../../packages/contracts/fixtures/valid/minimal.json";
import {
  STORAGE_KEY,
  UNCHECKED_SEMANTIC_RULES,
  loadStoredGraph,
  saveGraph,
  validateGraphDocument,
} from "./persistence";

// The committed fixtures are the shared source of truth; the cast is only about the JSON module's
// widened literal types. `validateGraphDocument` is what actually checks the document.
const minimal = minimalFixture as unknown as Graph;
const hierarchy = hierarchyFixture as unknown as Graph;

const invalidFixtures = import.meta.glob<{ default: unknown }>(
  "../../../packages/contracts/fixtures/invalid/*.json",
  { eager: true },
);

function invalidFixtureNames(): string[] {
  return Object.keys(invalidFixtures)
    .map((path) => path.split("/").pop() ?? path)
    .sort();
}

/**
 * The documented R07 gap: the schema is structural, so referential rules must still be enforced by
 * Rust. This partition is asserted exactly, so the boundary cannot change silently in either direction.
 */
const STRUCTURALLY_REJECTED = [
  "parse__unknown_field.json",
  "validate__config_kind_mismatch.json",
  "validate__invalid_unit_or_range.json",
  "validate__unknown_major_version.json",
];

const SEMANTIC_ONLY = [
  "validate__containment_cycle.json",
  "validate__dangling_edge.json",
  "validate__duplicate_id.json",
  "validate__invalid_relationship_matrix.json",
  "validate__missing_parent.json",
  "validate__nesting_too_deep.json",
];

beforeEach(() => {
  window.localStorage.clear();
});

describe("validateGraphDocument", () => {
  it("accepts a committed valid fixture but never claims semantic validity", () => {
    const result = validateGraphDocument(minimal);

    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.value.graph).toEqual(minimal);
      expect(result.value.semantic_rules_verified).toBe(false);
      expect(result.value.unchecked_rules).toEqual(UNCHECKED_SEMANTIC_RULES);
      expect(result.value.unchecked_rules.length).toBeGreaterThan(0);
    }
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

  it("rejects a configuration key the node kind does not permit", () => {
    // R07a: the derived schema now carries the per-kind configuration rules, so this no longer slips
    // through the structural check.
    const mismatched = {
      ...minimal,
      nodes: [{ id: "svc", kind: "service", label: "API", configuration: { engine: "postgres" } }],
      edges: [],
    };
    expect(validateGraphDocument(mismatched).ok).toBe(false);
  });

  it("partitions the committed invalid corpus exactly as documented", () => {
    const rejected: string[] = [];
    const accepted: string[] = [];

    for (const name of invalidFixtureNames()) {
      const path = Object.keys(invalidFixtures).find((key) => key.endsWith(`/${name}`));
      expect(path, `${name} has a module`).toBeDefined();
      const fixture = invalidFixtures[path ?? ""]?.default;
      const result = validateGraphDocument(fixture);
      (result.ok ? accepted : rejected).push(name);
    }

    expect(rejected).toEqual(STRUCTURALLY_REJECTED);
    expect(accepted).toEqual(SEMANTIC_ONLY);
  });
});

describe("saveGraph and loadStoredGraph", () => {
  it("round-trips a valid fixture through local storage", () => {
    const saved = saveGraph(minimal);
    expect(saved.ok).toBe(true);

    const loaded = loadStoredGraph();
    expect(loaded.ok).toBe(true);
    if (loaded.ok) {
      expect(loaded.value.graph).toEqual(minimal);
      expect(loaded.value.semantic_rules_verified).toBe(false);
    }
  });

  it("round-trips containment and explicit nulls", () => {
    expect(saveGraph(hierarchy).ok).toBe(true);

    const loaded = loadStoredGraph();
    expect(loaded.ok).toBe(true);
    if (loaded.ok) {
      expect(loaded.value.graph.nodes.map((node) => node.parent_id ?? null)).toEqual([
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

  it("refuses to write a document above the declared byte limit", () => {
    expect(saveGraph(minimal).ok).toBe(true);
    const storedBefore = window.localStorage.getItem(STORAGE_KEY);

    // Structurally valid — `provenance.sources` has no item limit — but larger than the contract allows.
    const oversized = {
      ...minimal,
      provenance: {
        sources: Array.from({ length: 1_200 }, (_unused, index) => ({
          kind: "document" as const,
          reference: `${String(index)}-${"r".repeat(2_000)}`,
        })),
      },
    } as unknown as Graph;

    const result = saveGraph(oversized);
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.message).toContain("above the contract limit");
    }
    expect(window.localStorage.getItem(STORAGE_KEY)).toBe(storedBefore);
  });

  it("refuses to load a stored value above the declared byte limit, before parsing it", () => {
    window.localStorage.setItem(STORAGE_KEY, "x".repeat(limits.max_document_bytes + 1));

    const result = loadStoredGraph();
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.message).toContain("above the contract limit");
      expect(result.message).toContain("was not loaded");
    }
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

  it("leaves the stored document intact when a load is refused", () => {
    expect(saveGraph(minimal).ok).toBe(true);
    const storedBefore = window.localStorage.getItem(STORAGE_KEY);

    window.localStorage.setItem(STORAGE_KEY, JSON.stringify({ ...minimal, schema_version: "9.0.0" }));
    const tampered = window.localStorage.getItem(STORAGE_KEY);
    const result = loadStoredGraph();

    expect(result.ok).toBe(false);
    // The refusal reports the problem and does not rewrite or clear what is stored.
    expect(window.localStorage.getItem(STORAGE_KEY)).toBe(tampered);
    expect(storedBefore).not.toBe(tampered);
  });
});


describe("named workspaces", () => {
  it("round-trips the name without modifying the domain graph", () => {
    expect(saveGraph(minimal, "Checkout").ok).toBe(true);
    const loaded = loadStoredGraph();
    expect(loaded.ok).toBe(true);
    if (loaded.ok) {
      expect(loaded.value.name).toBe("Checkout");
      expect(loaded.value.graph).toEqual(minimal);
    }
  });
  it("refuses invalid names without replacing the saved graph", () => {
    saveGraph(minimal, "Checkout");
    expect(saveGraph(minimal, " ").ok).toBe(false);
    const loaded = loadStoredGraph();
    if (loaded.ok) expect(loaded.value.name).toBe("Checkout");
  });
});
