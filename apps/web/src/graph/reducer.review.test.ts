/**
 * Regression tests for the Codex review findings R02, R04 and R05.
 *
 * Each test reproduces the trigger the reviewer reported rather than asserting the implementation's
 * current output, and each asserts bounded completion so a stall fails the suite instead of hanging it.
 */

import { describe, expect, it } from "vitest";

import type { Graph } from "@azmuth-hld/contracts";

import {
  MAX_GENERATED_COUNTER,
  counterFromDocument,
  createEditorState,
  findNode,
  nextGeneratedId,
  type EditorState,
} from "./model";
import { deleteRefusal, editorReducer, kindChangeRefusal, type EditorAction } from "./reducer";

function graphWith(nodes: Graph["nodes"], edges: Graph["edges"] = []): Graph {
  return {
    schema_version: "0.1.0",
    graph_id: "graph-review",
    revision: "rev-0001",
    nodes,
    edges,
    provenance: {},
  };
}

function load(graph: Graph): EditorState {
  return createEditorState(graph);
}

function run(actions: readonly EditorAction[], initial: EditorState): EditorState {
  return actions.reduce(editorReducer, initial);
}

/** A containment pair: `parent` contains `child`, and `other` calls `parent`. */
function containmentGraph(): Graph {
  return graphWith(
    [
      { id: "parent", kind: "service", label: "Parent", configuration: {} },
      { id: "child", kind: "worker", label: "Child", parent_id: "parent", configuration: {} },
      { id: "other", kind: "service", label: "Other", configuration: {} },
    ],
    [{ id: "e-other-parent", source: "other", target: "parent", relationship: "calls" }],
  );
}

describe("R02 — identifier generation cannot stall on a loaded opaque id", () => {
  it("ignores an unsafe numeric suffix instead of adopting it as a counter", () => {
    // `node-9007199254740992` is 2^53: a valid opaque identifier, but `value + 1 === value` as a Number.
    const graph = graphWith([
      { id: "node-9007199254740992", kind: "service", label: "Huge", configuration: {} },
      { id: "node-3", kind: "service", label: "Third", configuration: {} },
    ]);

    expect(counterFromDocument(graph)).toBe(3);
  });

  it("adds a node in bounded time when a loaded id is at the safe-integer boundary", () => {
    const state = load(
      graphWith([
        { id: "node-9007199254740992", kind: "service", label: "Huge", configuration: {} },
      ]),
    );

    const next = run([{ type: "node/add", kind: "service" }], state);

    expect(next.document.nodes).toHaveLength(2);
    const generated = next.document.nodes[1];
    expect(generated?.id).toBe("node-1");
    // The loaded identifier is preserved exactly as it arrived.
    expect(findNode(next.document, "node-9007199254740992")).toBeDefined();
  });

  it("ignores very long numeric suffixes", () => {
    const graph = graphWith([
      { id: `node-${"9".repeat(40)}`, kind: "service", label: "Long", configuration: {} },
      { id: "node-4", kind: "service", label: "Fourth", configuration: {} },
    ]);

    expect(counterFromDocument(graph)).toBe(4);
    const next = run([{ type: "node/add", kind: "service" }], load(graph));
    expect(next.document.nodes.map((node) => node.id)).toContain("node-5");
  });

  it("skips identifiers a loaded document already uses", () => {
    const graph = graphWith([
      { id: "node-1", kind: "service", label: "One", configuration: {} },
      { id: "node-2", kind: "service", label: "Two", configuration: {} },
      { id: "node-3", kind: "service", label: "Three", configuration: {} },
    ]);

    const next = run([{ type: "node/add", kind: "service" }], load(graph));
    expect(next.document.nodes.map((node) => node.id)).toContain("node-4");
  });

  it("falls back to a suffix the numeric scheme cannot produce when the counter is exhausted", () => {
    const exhausted = nextGeneratedId("node", () => false, MAX_GENERATED_COUNTER);
    expect(exhausted.id).toBe("node-u1");

    // Even with every numeric candidate taken, the bounded fallback still terminates.
    const taken = new Set<string>();
    for (let index = 1; index <= 500; index += 1) {
      taken.add(`node-${index}`);
    }
    const fallback = nextGeneratedId("node", (candidate) => taken.has(candidate), 0);
    expect(fallback.id).toBe("node-501");
  });

  it("never returns an identifier that is already used", () => {
    const taken = new Set(["node-501", "node-u1", "node-u2"]);
    const result = nextGeneratedId("node", (candidate) => taken.has(candidate), 500);
    expect(taken.has(result.id)).toBe(false);
  });
});

describe("R04 — deletion cannot leave dangling containment", () => {
  it("refuses to delete a node that contains others", () => {
    const state = load(containmentGraph());

    const next = editorReducer(state, { type: "node/delete", id: "parent" });

    expect(next.document).toBe(state.document);
    expect(next.document.nodes).toHaveLength(3);
    expect(next.notice).toContain("contains 1 node(s)");
    expect(next.notice).toContain("MissingParent");
    expect(deleteRefusal(state.document, "parent")).not.toBeNull();
  });

  it("deletes a leaf together with its incident edges, and undo restores both", () => {
    const state = load(containmentGraph());

    const deleted = editorReducer(state, { type: "node/delete", id: "other" });
    expect(deleted.document.nodes.map((node) => node.id)).toEqual(["parent", "child"]);
    expect(deleted.document.edges).toHaveLength(0);
    expect(deleted.notice).toBeNull();

    const undone = editorReducer(deleted, { type: "history/undo" });
    expect(undone.document.nodes).toHaveLength(3);
    expect(undone.document.edges).toHaveLength(1);
  });

  it("allows deleting the container once its children are gone", () => {
    const state = load(containmentGraph());

    const childGone = editorReducer(state, { type: "node/delete", id: "child" });
    expect(childGone.document.nodes.map((node) => node.id)).toEqual(["parent", "other"]);

    const parentGone = editorReducer(childGone, { type: "node/delete", id: "parent" });
    expect(parentGone.document.nodes.map((node) => node.id)).toEqual(["other"]);
    // The edge that touched the deleted container goes with it.
    expect(parentGone.document.edges).toHaveLength(0);
    expect(parentGone.notice).toBeNull();
  });

  it("reports a refusal without recording history", () => {
    const state = load(containmentGraph());
    const next = editorReducer(state, { type: "node/delete", id: "parent" });

    expect(next.past).toHaveLength(0);
  });
});

describe("R05 — a kind change cannot invalidate an incident relationship", () => {
  function callsGraph(): Graph {
    return graphWith(
      [
        { id: "svc-a", kind: "service", label: "A", configuration: {} },
        { id: "svc-b", kind: "service", label: "B", configuration: {} },
      ],
      [{ id: "e-a-b", source: "svc-a", target: "svc-b", relationship: "calls" }],
    );
  }

  it("refuses to change a called service into a queue", () => {
    const state = load(callsGraph());

    const next = editorReducer(state, { type: "node/changeKind", id: "svc-b", kind: "queue" });

    expect(next.document).toBe(state.document);
    expect(findNode(next.document, "svc-b")?.kind).toBe("service");
    expect(next.notice).toContain("permitted matrix");
    expect(next.notice).toContain("calls");
    expect(kindChangeRefusal(state.document, "svc-b", "queue")).not.toBeNull();
  });

  it("checks outgoing relationships as well as incoming ones", () => {
    const state = load(callsGraph());
    const refusal = kindChangeRefusal(state.document, "svc-a", "database");
    expect(refusal).toContain("permitted matrix");
  });

  it("allows a kind change that keeps every incident relationship valid", () => {
    const state = load(
      graphWith(
        [
          { id: "svc-a", kind: "service", label: "A", configuration: {} },
          { id: "db-b", kind: "database", label: "B", configuration: { engine: "postgres" } },
        ],
        [{ id: "e-a-b", source: "svc-a", target: "db-b", relationship: "reads_from" }],
      ),
    );

    const next = editorReducer(state, { type: "node/changeKind", id: "db-b", kind: "cache" });

    expect(next.notice).toBeNull();
    expect(findNode(next.document, "db-b")?.kind).toBe("cache");
    // The relationship is retained unchanged; it is still permitted for the new kind.
    expect(next.document.edges).toHaveLength(1);
    expect(next.document.edges[0]?.relationship).toBe("reads_from");
    // Configuration is reset to the permitted defaults for the new kind.
    expect(findNode(next.document, "db-b")?.configuration).toEqual({});
  });

  it("restores the previous kind and configuration on undo", () => {
    const state = load(
      graphWith(
        [
          { id: "svc-a", kind: "service", label: "A", configuration: {} },
          { id: "db-b", kind: "database", label: "B", configuration: { engine: "postgres" } },
        ],
        [{ id: "e-a-b", source: "svc-a", target: "db-b", relationship: "reads_from" }],
      ),
    );

    const changed = editorReducer(state, { type: "node/changeKind", id: "db-b", kind: "cache" });
    const undone = editorReducer(changed, { type: "history/undo" });

    expect(findNode(undone.document, "db-b")?.kind).toBe("database");
    expect(findNode(undone.document, "db-b")?.configuration).toEqual({ engine: "postgres" });
  });
});

describe("refusals are never recorded as history", () => {
  it("leaves undo and redo untouched when a deletion is refused", () => {
    const state = load(containmentGraph());

    const blocked = editorReducer(state, { type: "node/delete", id: "parent" });

    expect(blocked.notice).not.toBeNull();
    expect(blocked.past).toHaveLength(state.past.length);
    expect(blocked.future).toEqual(state.future);
    expect(blocked.document).toBe(state.document);
  });

  it("leaves undo and redo untouched when a kind change is refused", () => {
    const state = load(containmentGraph());

    // `other` calls `parent`, and `calls` may not target a database.
    const blocked = editorReducer(state, { type: "node/changeKind", id: "parent", kind: "database" });

    expect(blocked.notice).not.toBeNull();
    expect(blocked.past).toHaveLength(state.past.length);
    expect(blocked.future).toEqual(state.future);
    expect(findNode(blocked.document, "parent")?.kind).toBe("service");
  });

  it("clears the notice on the next successful action", () => {
    const state = load(containmentGraph());
    const blocked = editorReducer(state, { type: "node/delete", id: "parent" });
    expect(blocked.notice).not.toBeNull();

    const recovered = editorReducer(blocked, { type: "node/delete", id: "other" });
    expect(recovered.notice).toBeNull();
  });
});
