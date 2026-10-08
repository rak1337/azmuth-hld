/** Tab-scoped development recovery. Separate from explicit saved documents and contract data. */
import { CONTRACT_LIMITS, createEditorState, type EditorState, type Point } from "./model";
import { byteLength, validateGraphDocument } from "./persistence";

const KEY = "azmuth-hld.development-drawing.1";

export function readDevelopmentDraft(storage: Pick<Storage, "getItem">): EditorState | undefined {
  try {
    const text = storage.getItem(KEY);
    if (text === null || byteLength(text) > CONTRACT_LIMITS.max_document_bytes * 2) return undefined;
    const draft: unknown = JSON.parse(text);
    if (draft === null || typeof draft !== "object" || !("document" in draft)) return undefined;
    const checked = validateGraphDocument(draft.document);
    if (!checked.ok) return undefined;
    const state = createEditorState(checked.value.graph);
    const positions: Record<string, Point> = {};
    const layout = "layout" in draft ? draft.layout : undefined;
    for (const node of state.document.nodes) {
      const at: unknown = layout !== null && typeof layout === "object" ? (layout as Record<string, unknown>)[node.id] : undefined;
      if (at !== null && typeof at === "object" && "x" in at && "y" in at &&
          typeof at.x === "number" && typeof at.y === "number" && Number.isFinite(at.x) && Number.isFinite(at.y)) positions[node.id] = { x: at.x, y: at.y };
    }
    // Structural recovery is not Rust validation; the workbench starts with validation unchecked.
    return { ...state, layout: { ...state.layout, ...positions } };
  } catch { return undefined; }
}

export function writeDevelopmentDraft(storage: Pick<Storage, "setItem">, editor: EditorState): void {
  try {
    const text = JSON.stringify({ document: editor.document, layout: editor.layout });
    if (byteLength(text) <= CONTRACT_LIMITS.max_document_bytes * 2) storage.setItem(KEY, text);
  } catch { /* Storage failure cannot interrupt the drawing. Explicit Save remains available. */ }
}
