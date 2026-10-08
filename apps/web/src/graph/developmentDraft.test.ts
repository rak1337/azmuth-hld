import { describe, expect, it } from "vitest";
import { createEditorState } from "./model";
import { exampleGraph } from "./example";
import { readDevelopmentDraft, writeDevelopmentDraft } from "./developmentDraft";

describe("development drawing recovery", () => {
  it("restores a document and moved cards without writing the explicitly saved document", () => {
    const editor = createEditorState(exampleGraph());
    const id = editor.document.nodes[0]!.id;
    const moved = { ...editor, layout: { ...editor.layout, [id]: { x: -240, y: 550 } } };
    const values = new Map<string, string>();
    const storage = { getItem: (key: string) => values.get(key) ?? null, setItem: (key: string, value: string) => { values.set(key, value); } };
    writeDevelopmentDraft(storage, moved);
    const restored = readDevelopmentDraft(storage);
    expect(restored?.document).toEqual(editor.document);
    expect(restored?.layout[id]).toEqual({ x: -240, y: 550 });
    expect([...values.keys()]).toEqual(["azmuth-hld.development-drawing.1"]);
  });
  it("rejects corrupted JSON and structurally invalid documents", () => {
    for (const value of ["broken", "null", JSON.stringify({ document: { nodes: [] } })]) {
      expect(readDevelopmentDraft({ getItem: () => value })).toBeUndefined();
    }
  });
  it("uses safe default positions for invalid layout values", () => {
    const graph = exampleGraph(), state = createEditorState(graph), id = graph.nodes[0]!.id;
    const result = readDevelopmentDraft({ getItem: () => JSON.stringify({ document: graph, layout: { [id]: { x: "100", y: 20 }, unknown: { x: 100, y: 200 } } }) });
    expect(result?.layout[id]).toEqual(state.layout[id]);
    expect(result?.layout.unknown).toBeUndefined();
  });
  it("keeps storage failures from interrupting the editor", () => {
    expect(readDevelopmentDraft({ getItem: () => { throw new Error("disabled"); } })).toBeUndefined();
    expect(() => writeDevelopmentDraft({ setItem: () => { throw new Error("quota"); } }, createEditorState(exampleGraph()))).not.toThrow();
  });
});
