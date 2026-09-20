# apps/web

React 19 + TypeScript + Vite 8 browser workbench. Since UI-001 it is a working 2D System Graph editor rather than a placeholder shell:

- `src/graph/model.ts` — editor types and pure conversion to/from the generated contract `Graph`. View data (node position, selection) is held separately from contract semantics; a position is never part of graph identity. Ids for new nodes come from a counter, and positions come from a deterministic grid: no randomness and no clock input.
- `src/graph/reducer.ts` — pure reducer for add, rename, change kind (resetting configuration to the permitted defaults for the new kind), permitted configuration edits, move, delete (removing every edge that touched the node), select, load, reset, undo and redo. Undo/redo covers every mutation; selection is view state and is deliberately not undoable.
- `src/graph/persistence.ts` — save/load to `localStorage`, validated with `ajv` against the committed JSON Schema imported from `@visulog/contracts`. A rejected document is never partially loaded. This check is local convenience only: Rust remains the authoritative validator, and there is no HTTP route that imports a graph into the API yet.
- `src/components/Canvas.tsx` — `@xyflow/react` canvas. Dragging changes the view position only and produces one undoable mutation per drag.
- `src/components/SystemTree.tsx` — the accessible path to the graph: `role="tree"`, `role="treeitem"`, `aria-level`, `aria-selected`, roving tabindex, Up/Down/Home/End to move and Enter/Space to select.
- `src/components/Inspector.tsx` — id, kind, label and permitted configuration of the selected node, with rename, kind change, configuration edit and delete. After a deletion, focus moves to the system tree.
- `src/components/Toolbar.tsx` — add node (kind chooser), undo, redo, save, load and a text statement of what the local validation does and does not prove.
- `src/App.tsx` — composes the header (with the API health indicator), toolbar, tree, canvas, inspector, an untouched causal timeline and a text status region. `?benchmark=<n>` seeds a deterministic graph for the 500-node benchmark; it is a rendering fixture, not measured data.

## Accessibility

**The canvas is not itself accessible.** It is a pointer-oriented editing surface. The system tree is the accessible alternative and exposes the same nodes, selection and keyboard flow, and every canvas action is reachable from the toolbar, the tree or the inspector.

No WCAG conformance is claimed, tested or implied. Colour is never the only signal: status, selection and empty states all carry text. `prefers-reduced-motion` is respected through the `--motion-*` tokens and an explicit reduced-motion block.

## Empty and error states

A region with nothing in it says so in text. The editor starts with no graph; the tree, canvas, inspector and timeline each state that they are empty. Loading a stored document that is corrupt or does not match the JSON Schema reports an error and leaves the editor unchanged.

## Commands

`pnpm --filter @visulog/web dev` (binds `127.0.0.1:5173`), `pnpm --filter @visulog/web test`, `pnpm --filter @visulog/web typecheck`, `pnpm --filter @visulog/web lint`, `pnpm --filter @visulog/web benchmark`.
