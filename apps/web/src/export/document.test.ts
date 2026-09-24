import { describe, expect, it } from "vitest";

import type { Graph, Node } from "@azmuth-hld/contracts";
import schema from "@azmuth-hld/contracts/schema/system-graph-0.3.0.schema.json";

import { exampleGraph } from "../graph/example";
import { NODE_KINDS } from "../graph/model";
import {
  BEHAVIOR_EXPORT_KEYS,
  CONFIGURATION_KEYS,
  documentFileName,
  documentJson,
  projectDocument,
} from "./document";

/**
 * The JSON export's two claims, both asserted rather than described:
 *
 * 1. **No view state.** A position, an `x`/`y`, a layout map or a selection flag cannot reach the file,
 *    because the projection writes only the keys the contract declares. The test smuggles one of each in
 *    and asserts none of them survives.
 * 2. **Nothing the contract declares is lost.** `Node` carries `parent_id`, `source_refs` and
 *    `technology`, and 32 nodes across the six KNOW-002 architectures declare `parent_id`. The test reads
 *    the committed schema and asserts the projection's key set is exactly the schema's, so a contract
 *    change fails here rather than silently shrinking every export.
 */

/** A node with every view-state field a future editor change might hang off it. */
function nodeWithViewState(): Node & Record<string, unknown> {
  return {
    id: "node-1",
    kind: "service",
    label: "Application tier",
    configuration: { replicas: 3 },
    parent_id: "node-region",
    technology: { catalog_id: "catalog-linux", version: "1.0.0" },
    source_refs: [{ kind: "document", reference: "https://example.invalid/runbook", title: "Runbook" }],
    // View state. None of it is contract data.
    position: { x: 120, y: 240 },
    x: 120,
    y: 240,
    selected: true,
    measured: { width: 200, height: 220 },
    dragging: false,
  };
}

function graphWithViewState(): Graph & { layout: Record<string, { x: number; y: number }> } {
  return {
    schema_version: "0.1.0",
    graph_id: "graph-export-test",
    revision: "rev-0007",
    nodes: [nodeWithViewState()],
    edges: [
      {
        id: "edge-1",
        source: "node-1",
        target: "node-1",
        relationship: "calls",
        behavior: { timeout_ms: 500, retries: 2 },
      },
    ],
    provenance: {
      sources: [{ kind: "document", reference: "https://example.invalid/design" }],
      note: "Written by the export test.",
      recorded_at: "2026-09-20",
    },
    layout: { "node-1": { x: 120, y: 240 } },
  };
}

/** Walks a value and collects every key path, so a forbidden key cannot hide in a nested object. */
function keyPaths(value: unknown, prefix = ""): string[] {
  if (Array.isArray(value)) {
    return value.flatMap((entry, index) => keyPaths(entry, `${prefix}[${String(index)}]`));
  }
  if (typeof value !== "object" || value === null) {
    return [];
  }
  return Object.entries(value).flatMap(([key, child]) => [
    prefix === "" ? key : `${prefix}.${key}`,
    ...keyPaths(child, prefix === "" ? key : `${prefix}.${key}`),
  ]);
}

/** The schema's own property names for a definition, following `allOf` branches that carry properties. */
function schemaKeys(definition: { readonly properties?: Record<string, unknown>; readonly allOf?: readonly unknown[] }): string[] {
  const keys = Object.keys(definition.properties ?? {});
  for (const branch of definition.allOf ?? []) {
    const typed = branch as { readonly properties?: Record<string, unknown> };
    keys.push(...Object.keys(typed.properties ?? {}));
  }
  return keys.sort();
}

describe("the JSON export", () => {
  it("writes no view state, however it is attached to the document", () => {
    const exported = projectDocument(graphWithViewState());
    const paths = keyPaths(exported);

    for (const forbidden of ["position", "x", "y", "selected", "measured", "dragging", "layout"]) {
      expect(paths.filter((path) => path.split(".").includes(forbidden)), forbidden).toEqual([]);
    }
  });

  it("keeps every field the contract declares for a node, including parentage and technology", () => {
    const exported = projectDocument(graphWithViewState());
    const node = exported.nodes[0];
    expect(node?.parent_id).toBe("node-region");
    expect(node?.technology).toEqual({ catalog_id: "catalog-linux", version: "1.0.0" });
    expect(node?.source_refs?.[0]?.reference).toBe("https://example.invalid/runbook");
    expect(Object.keys(node ?? {}).sort()).toEqual(
      ["configuration", "id", "kind", "label", "parent_id", "source_refs", "technology"].sort(),
    );
  });

  it("carries a document's provenance through rather than dropping it", () => {
    const exported = projectDocument(graphWithViewState());
    expect(exported.provenance.note).toBe("Written by the export test.");
    expect(exported.provenance.recorded_at).toBe("2026-09-20");
    expect(exported.provenance.sources?.[0]?.reference).toBe("https://example.invalid/design");
  });

  it("drops unset configuration keys instead of writing them as null", () => {
    const exported = projectDocument(graphWithViewState());
    expect(exported.nodes[0]?.configuration).toEqual({ replicas: 3 });
    expect(Object.keys(exported.nodes[0]?.configuration ?? {})).not.toContain("engine");
  });

  it("is canonical: the same document produces the same bytes, twice", () => {
    const graph = exampleGraph();
    expect(documentJson(graph)).toBe(documentJson(graph));
    const first = documentJson(graph);
    expect(documentJson(projectDocument(graph))).toBe(first);
    expect(first.endsWith("}\n")).toBe(true);
    expect(first).toContain('\n  "nodes": [');
  });

  it("matches the contract's own property sets, so a schema change cannot shrink an export", () => {
    const definitions = (schema as { $defs: Record<string, { properties?: Record<string, unknown>; allOf?: readonly unknown[] }> }).$defs;
    const exported = projectDocument(graphWithViewState());

    expect(Object.keys(exported).sort()).toEqual(
      ["edges", "graph_id", "nodes", "provenance", "revision", "schema_version"].sort(),
    );
    expect(schemaKeys(definitions.Node ?? {}).filter((key) => key !== "parent_id")).toEqual(
      // Every node key the schema declares is present in the projection. `parent_id` is absent from this
      // document's export because it is optional and this fixture's node declares it — see the test above.
      [...new Set(["configuration", "id", "kind", "label", "technology", "source_refs"])].sort(),
    );
    expect(Object.keys(exported.nodes[0] ?? {}).sort()).toEqual(schemaKeys(definitions.Node ?? {}));
    expect(Object.keys(exported.edges[0] ?? {}).sort()).toEqual(
      [...schemaKeys(definitions.Edge ?? {}), "behavior"].filter((key, index, all) => all.indexOf(key) === index).sort(),
    );
    expect(schemaKeys(definitions.Provenance ?? {})).toEqual(["note", "recorded_at", "sources"].sort());
  });

  it("exports every configuration key the contract declares", () => {
    const definitions = (schema as { $defs: Record<string, { properties?: Record<string, unknown> }> }).$defs;
    const declared = Object.keys(definitions.NodeConfiguration?.properties ?? {}).sort();
    expect([...CONFIGURATION_KEYS].sort()).toEqual(declared);

    const behavior = Object.keys(definitions.EdgeBehavior?.properties ?? {}).sort();
    expect([...BEHAVIOR_EXPORT_KEYS].sort()).toEqual(behavior);
  });

  it("derives a deterministic file name from the document, bounded and safe", () => {
    const graph = exampleGraph();
    expect(documentFileName(graph, "json")).toBe("graph-web-service-example-rev-0001.json");
    expect(documentFileName({ ...graph, graph_id: "a/../b" }, "json")).toBe("a-b-rev-0001.json");
    const long = documentFileName({ ...graph, graph_id: "x".repeat(400) }, "svg");
    expect(long.length).toBeLessThanOrEqual(100);
    expect(long.endsWith(".svg")).toBe(true);
  });

  it("round-trips every kind in the contract through the projection", () => {
    const nodes = NODE_KINDS.map(
      (kind, index): Node => ({ id: `node-${String(index)}`, kind, label: `${kind} component`, configuration: {} }),
    );
    const graph: Graph = {
      schema_version: "0.2.0",
      graph_id: "graph-all-kinds",
      revision: "rev-0001",
      nodes,
      edges: [],
      provenance: {},
    };
    const exported = projectDocument(graph);
    expect(exported.nodes.map((node) => node.kind)).toEqual([...NODE_KINDS]);
    expect(JSON.parse(documentJson(graph))).toEqual(exported);
  });
});
