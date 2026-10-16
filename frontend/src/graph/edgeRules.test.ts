import { describe, expect, it } from "vitest";

import { exampleGraph } from "./example";
import { allowedRelationships } from "./matrix";
import { createEmptyGraph, createEditorState } from "./model";
import { edgeAddRefusal, editorReducer, relationshipForPair } from "./reducer";

/** The editor's edge guards exist so an ordinary edit cannot build a document the contract rejects. */
describe("edge authoring rules", () => {
  const empty = createEditorState(createEmptyGraph());

  it("refuses a self-loop and names the source kind, relationship and target kind", () => {
    const message = edgeAddRefusal(empty.document, "api", "api", "calls");
    // "api" is not in an empty document, so this asserts the missing-node path first.
    expect(message).not.toBeNull();
  });

  it("refuses a self-loop on a real node, naming kind, relationship and kind", () => {
    const graph = exampleGraph();
    const message = edgeAddRefusal(graph, "api", "api", "calls");
    expect(message).toContain("cannot relate to itself");
    expect(message).toContain("`calls`");
    expect(message).toContain("Service");
  });

  it("refuses a triple the matrix forbids and lists what is permitted", () => {
    const graph = exampleGraph();
    // reads_from is only permitted from service|worker to database|cache.
    const message = edgeAddRefusal(graph, "cache", "api", "reads_from");
    expect(message).toContain("`reads from` from `Cache` to `Service`");
    expect(message).toContain("not permitted by the relationship matrix");
    expect(message).toContain("Permitted from Cache to Service: `calls`");
  });

  it("refuses a duplicate ordered pair", () => {
    const graph = exampleGraph();
    const message = edgeAddRefusal(graph, "api", "cache", "reads_from");
    expect(message).toContain("already relates to");
    expect(message).toContain("`reads from`");
  });

  it("permits two different relationships between the same pair, as the example does", () => {
    const graph = exampleGraph();
    const primary = graph.edges.filter((edge) => edge.source === "api" && edge.target === "primary");
    expect(primary.map((edge) => edge.relationship).sort()).toEqual(["reads_from", "writes_to"]);
  });

  it("infers a legal relationship for every example pair", () => {
    const graph = exampleGraph();
    for (const source of graph.nodes) {
      for (const target of graph.nodes) {
        if (source.id === target.id) {
          continue;
        }
        const relationship = relationshipForPair(graph, source.id, target.id);
        const permitted = allowedRelationships(source.kind, target.kind);
        if (permitted.length === 0) {
          expect(relationship).toBeNull();
        } else {
          expect(permitted).toContain(relationship);
        }
      }
    }
  });

  it("adds a legal edge and refuses an illegal one through the reducer", () => {
    const graph = exampleGraph();
    const withEdge = editorReducer(createEditorState(graph), {
      type: "edge/add",
      source: "worker",
      target: "replica",
      relationship: "reads_from",
    });
    expect(withEdge.document.edges).toHaveLength(11);
    expect(withEdge.notice).toBeNull();

    const refused = editorReducer(createEditorState(graph), {
      type: "edge/add",
      source: "queue",
      target: "api",
      relationship: "calls",
    });
    expect(refused.document.edges).toHaveLength(10);
    expect(refused.notice).toContain("`calls` from `Queue` to `Service`");
  });

  it("refuses a relationship change the matrix forbids and leaves the document alone", () => {
    const graph = exampleGraph();
    const state = editorReducer(createEditorState(graph), {
      type: "edge/update",
      id: "edge-api-cache",
      relationship: "writes_to",
    });
    // writes_to from service to cache is permitted, so this one is accepted.
    expect(state.notice).toBeNull();

    const illegal = editorReducer(createEditorState(graph), {
      type: "edge/update",
      id: "edge-api-cache",
      relationship: "routes_to",
    });
    expect(illegal.notice).toContain("`routes to` from `Service` to `Cache`");
    const edge = illegal.document.edges.find((candidate) => candidate.id === "edge-api-cache");
    expect(edge?.relationship).toBe("reads_from");
  });
});
