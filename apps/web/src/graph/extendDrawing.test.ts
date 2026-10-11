import { expect, it } from "vitest";
import { exampleGraph } from "./example";
import { createEditorState } from "./model";
import { editorReducer } from "./reducer";
it("adds a compatible card and wire with one undo", () => {
 const state = createEditorState(exampleGraph());
 const source = state.document.nodes.find(node => node.kind === "service")!.id;
 const next = editorReducer(state, { type: "node/extend", source, kind: "database", position: { x: 900, y: 400 } });
 expect(next.notice).toBeNull();
 expect(next.document.nodes.length).toBe(state.document.nodes.length + 1);
 expect(next.document.edges.length).toBe(state.document.edges.length + 1);
 expect(next.past).toHaveLength(1);
 expect(editorReducer(next, { type: "history/undo" }).document).toEqual(state.document);
});
it("refuses an invalid source without leaving an orphan card", () => {
 const state = createEditorState(exampleGraph());
 const next = editorReducer(state, { type: "node/extend", source: "missing", kind: "database", position: { x: 900, y: 400 } });
 expect(next.notice).not.toBeNull();
 expect(next.document).toBe(state.document);
 expect(next.past).toEqual(state.past);
});
it("extends an inbound port with the new component as source", () => {
 const state = createEditorState(exampleGraph());
 const target = state.document.nodes.find(node => node.kind === "database")!.id;
 const next = editorReducer(state, { type: "node/extend", source: target, reverse: true, kind: "service", position: { x: 900, y: 400 } });
 expect(next.notice).toBeNull();
 const added = next.document.nodes.at(-1)!;
 expect(next.document.edges.at(-1)).toMatchObject({ source: added.id, target });
 expect(next.past).toHaveLength(1);
 expect(editorReducer(next, { type: "history/undo" }).document).toEqual(state.document);
});
