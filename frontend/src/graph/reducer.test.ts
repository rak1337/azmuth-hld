import { describe, expect, it } from "vitest";

import type { Graph } from "@azmuth-hld/contracts";

import {
  createEditorState,
  createEmptyEditorState,
  findNode,
  positionForIndex,
  type EditorState,
} from "./model";
import { canRedo, canUndo, editorReducer, MAX_HISTORY, type EditorAction } from "./reducer";

function run(actions: readonly EditorAction[], initial: EditorState = createEmptyEditorState()): EditorState {
  return actions.reduce(editorReducer, initial);
}

function threeNodeGraph(): Graph {
  return {
    schema_version: "0.1.0",
    graph_id: "graph-test",
    revision: "rev-0001",
    nodes: [
      { id: "svc-api", kind: "service", label: "API", configuration: { replicas: 2 } },
      { id: "db-users", kind: "database", label: "Users", configuration: { engine: "postgres" } },
      { id: "q-events", kind: "queue", label: "Events", configuration: { ordering: "fifo" } },
    ],
    edges: [
      { id: "e-api-db", source: "svc-api", target: "db-users", relationship: "reads_from" },
      { id: "e-api-q", source: "svc-api", target: "q-events", relationship: "publishes_to" },
      { id: "e-db-q", source: "db-users", target: "q-events", relationship: "writes_to" },
    ],
    provenance: {},
  };
}

describe("editorReducer history", () => {
  it("starts empty with nothing to undo or redo", () => {
    const state = createEmptyEditorState();

    expect(state.document.nodes).toEqual([]);
    expect(state.document.edges).toEqual([]);
    expect(state.selection).toBeNull();
    expect(canUndo(state)).toBe(false);
    expect(canRedo(state)).toBe(false);
  });

  it("records every mutation and lets a new mutation clear the redo stack", () => {
    const added = run([{ type: "node/add", kind: "service" }]);
    expect(canUndo(added)).toBe(true);

    const undone = editorReducer(added, { type: "history/undo" });
    expect(canRedo(undone)).toBe(true);

    const redone = editorReducer(undone, { type: "history/redo" });
    expect(canRedo(redone)).toBe(false);

    const undoneAgain = editorReducer(redone, { type: "history/undo" });
    const branched = editorReducer(undoneAgain, { type: "node/add", kind: "cache" });

    expect(canRedo(branched)).toBe(false);
    expect(branched.document.nodes.map((node) => node.kind)).toEqual(["cache"]);
  });

  it("does nothing when undo or redo is not available", () => {
    const state = createEmptyEditorState();

    expect(editorReducer(state, { type: "history/undo" })).toBe(state);
    expect(editorReducer(state, { type: "history/redo" })).toBe(state);
  });
});

describe("editorReducer node mutations", () => {
  it("adds a node with a deterministic id, label, empty permitted configuration and view position", () => {
    const state = run([
      { type: "node/add", kind: "service" },
      { type: "node/add", kind: "database" },
    ]);

    expect(state.document.nodes).toEqual([
      { id: "node-1", kind: "service", label: "Service 1", configuration: {} },
      { id: "node-2", kind: "database", label: "Database 2", configuration: {} },
    ]);
    expect(state.layout["node-1"]).toEqual(positionForIndex(0));
    expect(state.layout["node-2"]).toEqual(positionForIndex(1));
    // The new node becomes the selection so the inspector can act on it immediately.
    expect(state.selection).toEqual({ kind: "node", id: "node-2" });
  });

  it("is deterministic: the same actions always produce the same editor state", () => {
    const actions: readonly EditorAction[] = [
      { type: "node/add", kind: "service" },
      { type: "node/add", kind: "queue" },
      { type: "node/rename", id: "node-1", label: "Edge API" },
      { type: "node/configure", id: "node-1", configuration: { replicas: "3" } },
      { type: "node/move", id: "node-2", position: { x: 10, y: 20 } },
    ];

    expect(run(actions)).toEqual(run(actions));
  });

  it("renames a node, trimming whitespace and ignoring empty labels or unknown ids", () => {
    const added = run([{ type: "node/add", kind: "service" }]);

    const renamed = editorReducer(added, { type: "node/rename", id: "node-1", label: "  Public API  " });
    expect(findNode(renamed.document, "node-1")?.label).toBe("Public API");

    expect(editorReducer(renamed, { type: "node/rename", id: "node-1", label: "   " })).toBe(renamed);
    expect(editorReducer(renamed, { type: "node/rename", id: "node-1", label: "Public API" })).toBe(
      renamed,
    );
    expect(editorReducer(renamed, { type: "node/rename", id: "missing", label: "x" })).toBe(renamed);
  });

  it("changes kind and resets configuration to the permitted defaults for the new kind", () => {
    const configured = run([
      { type: "node/add", kind: "service" },
      { type: "node/configure", id: "node-1", configuration: { replicas: "4" } },
    ]);
    expect(findNode(configured.document, "node-1")?.configuration).toEqual({ replicas: 4 });

    const changed = editorReducer(configured, { type: "node/changeKind", id: "node-1", kind: "worker" });
    expect(findNode(changed.document, "node-1")).toEqual({
      id: "node-1",
      kind: "worker",
      label: "Service 1",
      configuration: {},
    });

    // The same kind change is a no-op.
    expect(editorReducer(changed, { type: "node/changeKind", id: "node-1", kind: "worker" })).toBe(
      changed,
    );
    expect(editorReducer(changed, { type: "node/changeKind", id: "missing", kind: "cache" })).toBe(
      changed,
    );
  });

  it("stores only the configuration keys the node kind permits", () => {
    const service = run([
      { type: "node/add", kind: "service" },
      { type: "node/configure", id: "node-1", configuration: { replicas: "2", engine: "postgres" } },
    ]);
    expect(findNode(service.document, "node-1")?.configuration).toEqual({ replicas: 2 });

    const database = run([
      { type: "node/add", kind: "database" },
      { type: "node/configure", id: "node-1", configuration: { engine: "postgres", replicas: "4" } },
    ]);
    expect(findNode(database.document, "node-1")?.configuration).toEqual({ engine: "postgres" });
  });

  it("rejects out-of-range numbers, unknown enum values and unknown keys", () => {
    const added = run([{ type: "node/add", kind: "service" }]);

    const zero = editorReducer(added, {
      type: "node/configure",
      id: "node-1",
      configuration: { replicas: "0" },
    });
    expect(findNode(zero.document, "node-1")?.configuration).toEqual({});

    const tooLarge = editorReducer(added, {
      type: "node/configure",
      id: "node-1",
      configuration: { replicas: "10001" },
    });
    expect(findNode(tooLarge.document, "node-1")?.configuration).toEqual({});

    const notANumber = editorReducer(added, {
      type: "node/configure",
      id: "node-1",
      configuration: { replicas: "many" },
    });
    expect(findNode(notANumber.document, "node-1")?.configuration).toEqual({});

    const db = run([{ type: "node/add", kind: "database" }]);
    const unknownEngine = editorReducer(db, {
      type: "node/configure",
      id: "node-1",
      configuration: { engine: "oracle" },
    });
    expect(findNode(unknownEngine.document, "node-1")?.configuration).toEqual({});
  });

  it("accepts in-range numeric strings and clears a key with null or an empty string", () => {
    const configured = run([
      { type: "node/add", kind: "cache" },
      { type: "node/configure", id: "node-1", configuration: { eviction: "lru" } },
    ]);
    expect(findNode(configured.document, "node-1")?.configuration).toEqual({ eviction: "lru" });

    const cleared = editorReducer(configured, {
      type: "node/configure",
      id: "node-1",
      configuration: { eviction: "" },
    });
    expect(findNode(cleared.document, "node-1")?.configuration).toEqual({});

    const worker = run([{ type: "node/add", kind: "worker" }]);
    const bounded = editorReducer(worker, {
      type: "node/configure",
      id: "node-1",
      configuration: { concurrency: "1000000" },
    });
    expect(findNode(bounded.document, "node-1")?.configuration).toEqual({ concurrency: 1_000_000 });
  });

  it("moving a node changes only the view position, never the document", () => {
    const added = run([{ type: "node/add", kind: "service" }]);
    const moved = editorReducer(added, { type: "node/move", id: "node-1", position: { x: 400, y: 250 } });

    expect(moved.layout["node-1"]).toEqual({ x: 400, y: 250 });
    expect(moved.document).toBe(added.document);
    expect(moved.document).toEqual(added.document);
  });

  it("ignores moves for unknown nodes, non-finite positions and no-op moves", () => {
    const added = run([{ type: "node/add", kind: "service" }]);

    expect(editorReducer(added, { type: "node/move", id: "missing", position: { x: 1, y: 1 } })).toBe(
      added,
    );
    expect(
      editorReducer(added, { type: "node/move", id: "node-1", position: { x: Number.NaN, y: 1 } }),
    ).toBe(added);
    expect(
      editorReducer(added, { type: "node/move", id: "node-1", position: positionForIndex(0) }),
    ).toBe(added);
  });

  it("deletes a node together with every edge that touches it", () => {
    const loaded = createEditorState(threeNodeGraph());
    const deleted = editorReducer(loaded, { type: "node/delete", id: "svc-api" });

    expect(deleted.document.nodes.map((node) => node.id)).toEqual(["db-users", "q-events"]);
    // e-api-db and e-api-q touched the deleted node; only e-db-q survives.
    expect(deleted.document.edges.map((edge) => edge.id)).toEqual(["e-db-q"]);
    expect(deleted.layout["svc-api"]).toBeUndefined();
    expect(deleted.layout["db-users"]).toBeDefined();
  });

  it("deleting a node removes it as a target too and clears the selection", () => {
    const selected = run(
      [{ type: "node/select", id: "q-events" }],
      createEditorState(threeNodeGraph()),
    );
    const deleted = editorReducer(selected, { type: "node/delete", id: "q-events" });

    expect(deleted.document.edges.map((edge) => edge.id)).toEqual(["e-api-db"]);
    expect(deleted.selection).toBeNull();
    expect(editorReducer(deleted, { type: "node/delete", id: "q-events" })).toBe(deleted);
  });

  it("selects a known node and ignores an unknown one", () => {
    const loaded = createEditorState(threeNodeGraph());
    const selected = editorReducer(loaded, { type: "node/select", id: "db-users" });

    expect(selected.selection).toEqual({ kind: "node", id: "db-users" });
    expect(editorReducer(selected, { type: "node/select", id: "db-users" })).toBe(selected);
    expect(editorReducer(selected, { type: "node/select", id: "missing" })).toBe(selected);
    expect(editorReducer(selected, { type: "node/select", id: null }).selection).toBeNull();
  });

  it("keeps selection out of history: undo does not restore an old selection", () => {
    const state = run([
      { type: "node/add", kind: "service" },
      { type: "node/add", kind: "cache" },
      { type: "node/select", id: "node-1" },
    ]);
    expect(state.selection).toEqual({ kind: "node", id: "node-1" });

    const undone = editorReducer(state, { type: "history/undo" });
    expect(undone.document.nodes.map((node) => node.id)).toEqual(["node-1"]);
    expect(undone.selection).toEqual({ kind: "node", id: "node-1" });
  });

  it("clears a selection the restored document no longer contains", () => {
    const added = run([{ type: "node/add", kind: "service" }]);
    const undone = editorReducer(added, { type: "history/undo" });

    expect(undone.document.nodes).toEqual([]);
    expect(undone.selection).toBeNull();
  });
});

describe("editorReducer undo and redo of each mutation", () => {
  it("undoes and redoes an add", () => {
    const added = run([{ type: "node/add", kind: "queue" }]);
    const undone = editorReducer(added, { type: "history/undo" });
    expect(undone.document.nodes).toEqual([]);

    const redone = editorReducer(undone, { type: "history/redo" });
    expect(redone.document).toEqual(added.document);
    expect(redone.layout).toEqual(added.layout);
  });

  it("undoes and redoes a rename", () => {
    const renamed = run([
      { type: "node/add", kind: "service" },
      { type: "node/rename", id: "node-1", label: "Renamed" },
    ]);
    const undone = editorReducer(renamed, { type: "history/undo" });
    expect(findNode(undone.document, "node-1")?.label).toBe("Service 1");

    const redone = editorReducer(undone, { type: "history/redo" });
    expect(findNode(redone.document, "node-1")?.label).toBe("Renamed");
  });

  it("undoes and redoes a kind change including the configuration reset", () => {
    const changed = run([
      { type: "node/add", kind: "service" },
      { type: "node/configure", id: "node-1", configuration: { replicas: "5" } },
      { type: "node/changeKind", id: "node-1", kind: "worker" },
    ]);
    expect(findNode(changed.document, "node-1")?.configuration).toEqual({});

    const undone = editorReducer(changed, { type: "history/undo" });
    expect(findNode(undone.document, "node-1")).toEqual({
      id: "node-1",
      kind: "service",
      label: "Service 1",
      configuration: { replicas: 5 },
    });

    const redone = editorReducer(undone, { type: "history/redo" });
    expect(findNode(redone.document, "node-1")?.kind).toBe("worker");
    expect(findNode(redone.document, "node-1")?.configuration).toEqual({});
  });

  it("undoes and redoes a configuration edit", () => {
    const configured = run([
      { type: "node/add", kind: "database" },
      { type: "node/configure", id: "node-1", configuration: { engine: "sqlite" } },
    ]);
    const undone = editorReducer(configured, { type: "history/undo" });
    expect(findNode(undone.document, "node-1")?.configuration).toEqual({});

    const redone = editorReducer(undone, { type: "history/redo" });
    expect(findNode(redone.document, "node-1")?.configuration).toEqual({ engine: "sqlite" });
  });

  it("undoes and redoes a move", () => {
    const moved = run([
      { type: "node/add", kind: "service" },
      { type: "node/move", id: "node-1", position: { x: 123, y: 456 } },
    ]);
    const undone = editorReducer(moved, { type: "history/undo" });
    expect(undone.layout["node-1"]).toEqual(positionForIndex(0));

    const redone = editorReducer(undone, { type: "history/redo" });
    expect(redone.layout["node-1"]).toEqual({ x: 123, y: 456 });
  });

  it("undoes and redoes a delete including the edges it removed", () => {
    const loaded = createEditorState(threeNodeGraph());
    const deleted = editorReducer(loaded, { type: "node/delete", id: "svc-api" });
    expect(deleted.document.edges).toHaveLength(1);

    const undone = editorReducer(deleted, { type: "history/undo" });
    expect(undone.document).toEqual(loaded.document);

    const redone = editorReducer(undone, { type: "history/redo" });
    expect(redone.document).toEqual(deleted.document);
  });

  it("undoes and redoes a load", () => {
    const added = run([{ type: "node/add", kind: "service" }]);
    const loaded = editorReducer(added, { type: "document/load", graph: threeNodeGraph() });
    expect(loaded.document.graph_id).toBe("graph-test");

    const undone = editorReducer(loaded, { type: "history/undo" });
    expect(undone.document).toEqual(added.document);

    const redone = editorReducer(undone, { type: "history/redo" });
    expect(redone.document).toEqual(loaded.document);
  });

  it("undoes and redoes a reset", () => {
    const added = run([{ type: "node/add", kind: "service" }]);
    const reset = editorReducer(added, { type: "document/reset" });
    expect(reset.document.nodes).toEqual([]);

    const undone = editorReducer(reset, { type: "history/undo" });
    expect(undone.document).toEqual(added.document);
    expect(editorReducer(undone, { type: "history/redo" }).document).toEqual(reset.document);
  });

  it("resetting an already empty document is a no-op", () => {
    const state = createEmptyEditorState();
    expect(editorReducer(state, { type: "document/reset" })).toBe(state);
  });
});

describe("editorReducer document loading", () => {
  it("assigns deterministic positions to a loaded document", () => {
    const first = createEditorState(threeNodeGraph());
    const second = createEditorState(threeNodeGraph());

    expect(first.layout).toEqual(second.layout);
    expect(first.layout["svc-api"]).toEqual(positionForIndex(0));
    expect(first.layout["db-users"]).toEqual(positionForIndex(1));
    expect(first.layout["q-events"]).toEqual(positionForIndex(2));
  });

  it("continues the generated-id counter past ids a loaded document already uses", () => {
    const loaded = createEditorState(threeNodeGraph());
    const added = editorReducer(loaded, { type: "node/add", kind: "service" });

    expect(added.document.nodes.map((node) => node.id)).toEqual([
      "svc-api",
      "db-users",
      "q-events",
      "node-1",
    ]);
  });
});


describe("system naming", () => {
  it("keeps the graph identity unchanged and supports undo, redo and reset", () => {
    const initial = createEmptyEditorState();
    const named = editorReducer(initial, { type: "system/rename", name: "  Checkout  " });
    expect(named.systemName).toBe("Checkout");
    expect(named.document).toBe(initial.document);
    const undone = editorReducer(named, { type: "history/undo" });
    expect(undone.systemName).toBeUndefined();
    expect(editorReducer(undone, { type: "history/redo" }).systemName).toBe("Checkout");
    expect(editorReducer(named, { type: "document/reset" }).systemName).toBeUndefined();
    expect(editorReducer(named, { type: "system/rename", name: "  " })).toBe(named);
  });
});

it('edits shard count without dropping imported engine and role declarations, with undo', () => {
  const graph = threeNodeGraph();
  const initial = createEditorState({ ...graph, nodes: graph.nodes.map(node => node.id === 'db-users' ? { ...node, configuration: { engine: 'postgres', role: 'primary', shards: 2 } } : node) });
  const changed = editorReducer(initial, { type: 'node/configure', id: 'db-users', configuration: { shards: '4' } });
  expect(findNode(changed.document, 'db-users')?.configuration).toEqual({ engine: 'postgres', role: 'primary', shards: 4 });
  const renamedEngine = editorReducer(changed, { type: 'node/configure', id: 'db-users', configuration: { engine: 'mysql' } });
  expect(findNode(renamedEngine.document, 'db-users')?.configuration).toEqual({ engine: 'mysql', role: 'primary', shards: 4 });
  expect(findNode(editorReducer(changed, { type: 'history/undo' }).document, 'db-users')?.configuration).toEqual({ engine: 'postgres', role: 'primary', shards: 2 });
});

it('accepts only domain-bounded database shard counts and keeps unrelated configuration', () => {
  const initial = createEditorState(threeNodeGraph());
  for (const shards of ['0', '1025', '1.5']) {
    const changed = editorReducer(initial, { type: 'node/configure', id: 'db-users', configuration: { shards } });
    expect(findNode(changed.document, 'db-users')?.configuration).toEqual({ engine: 'postgres' });
  }
  const changed = editorReducer(initial, { type: 'node/configure', id: 'db-users', configuration: { shards: '1024' } });
  expect(findNode(changed.document, 'db-users')?.configuration).toEqual({ engine: 'postgres', shards: 1024 });
});

describe("revision and history bounds", () => {
  it("moves the revision on each edit and never reuses one after an undo", () => {
    const one = run([{ type: "node/add", kind: "service" }]);
    expect(one.document.revision).toBe("rev-0002");
    const two = run([{ type: "node/add", kind: "service" }], one);
    expect(two.document.revision).toBe("rev-0003");
    const undone = run([{ type: "history/undo" }], two);
    expect(undone.document.revision).toBe("rev-0002");
    const other = run([{ type: "node/add", kind: "database" }], undone);
    expect(other.document.revision).toBe("rev-0004");
  });

  it("keeps the revision a loaded document came with", () => {
    const loaded = run([{ type: "document/load", graph: { ...threeNodeGraph(), revision: "v7" } }]);
    expect(loaded.document.revision).toBe("v7");
    expect(run([{ type: "node/add", kind: "service" }], loaded).document.revision).toBe("v8");
  });

  it("keeps at most MAX_HISTORY undo steps", () => {
    let state = createEmptyEditorState();
    for (let index = 0; index < MAX_HISTORY + 20; index++) state = editorReducer(state, { type: "node/add", kind: "service" });
    expect(state.past.length).toBe(MAX_HISTORY);
    expect(canUndo(state)).toBe(true);
  });
});
