import { describe, expect, it } from "vitest";
import { exampleGraph } from "./example";
import { createEditorState } from "./model";
import { editorReducer } from "./reducer";
import { ARCHITECTURE_TEMPLATES } from "./architectures";

describe("group drawing edits", () => {
  it("moves two cards in one history step and undoes both", () => {
    const state = createEditorState(exampleGraph());
    const moved = editorReducer(state, { type: "layout/apply", layout: { ...state.layout, cdn: { x: 90, y: 70 }, lb: { x: 90, y: 230 } } });
    expect(moved.past).toHaveLength(1);
    expect(moved.document).toBe(state.document);
    expect(editorReducer(moved, { type: "history/undo" }).layout).toEqual(state.layout);
    expect(editorReducer(moved, { type: "layout/apply", layout: moved.layout })).toBe(moved);
  });
  it("ignores invalid group positions without losing existing placement", () => {
    const state = createEditorState(exampleGraph());
    expect(editorReducer(state, { type: "layout/apply", layout: { cdn: { x: NaN, y: 0 } } })).toBe(state);
  });
  it("deletes selected cards and their wires atomically with one undo", () => {
    const state = createEditorState(exampleGraph());
    const deleted = editorReducer(state, { type: "nodes/delete", ids: ["cdn", "lb"] });
    expect(deleted.past).toHaveLength(1);
    expect(deleted.document.nodes.some(node => ["cdn", "lb"].includes(node.id))).toBe(false);
    expect(deleted.document.edges.some(edge => ["cdn", "lb"].includes(edge.source) || ["cdn", "lb"].includes(edge.target))).toBe(false);
    expect(editorReducer(deleted, { type: "history/undo" }).document).toEqual(state.document);
  });
  it("refuses the whole delete when a selected parent still contains nodes", () => {
    const graph = ARCHITECTURE_TEMPLATES.find(template => template.graph.nodes.some(node => node.parent_id !== undefined))!.graph;
    const parent = graph.nodes.find(node => node.parent_id !== undefined)!.parent_id!;
    const other = graph.nodes.find(node => node.id !== parent && !graph.nodes.some(child => child.parent_id === node.id))!.id;
    const state = createEditorState(graph);
    const refused = editorReducer(state, { type: "nodes/delete", ids: [other, parent] });
    expect(refused.document).toBe(state.document);
    expect(refused.past).toHaveLength(0);
    expect(refused.notice).toContain("contains");
  });
});

it("deletes a container together with everything inside it", () => {
  const graph = ARCHITECTURE_TEMPLATES.find((template) => template.graph.nodes.some((node) => node.parent_id !== undefined))!.graph;
  const ids = new Set([graph.nodes.find((node) => node.parent_id !== undefined)!.parent_id!]);
  for (let size = 0; size !== ids.size; ) {
    size = ids.size;
    for (const node of graph.nodes) if (node.parent_id && ids.has(node.parent_id)) ids.add(node.id);
  }
  const deleted = editorReducer(createEditorState(graph), { type: "nodes/delete", ids: [...ids] });
  expect(deleted.document.nodes.some((node) => ids.has(node.id))).toBe(false);
  expect(deleted.document.nodes).toHaveLength(graph.nodes.length - ids.size);
});
