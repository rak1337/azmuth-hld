/**
 * Pure editor reducer for the UI-001 canvas spike.
 *
 * Every action is a deterministic function of the previous state and the action: no randomness, no
 * clocks, no I/O and no mutation of the input. History snapshots cover every mutation of contract
 * semantics or layout (add, rename, change kind, configure, move, delete, load, reset). Selection and
 * undo/redo are view operations and are not themselves recorded.
 *
 * Rust remains the authority for graph validity. Actions here only refuse to build configurations the
 * committed contract already forbids by kind or range; they do not replace domain validation.
 */

import type { Graph, Node, NodeConfiguration, NodeId, NodeKind } from "@visulog/contracts";

import {
  CONFIG_ENUM_OPTIONS,
  CONFIG_KEYS,
  CONFIG_NUMERIC_BOUNDS,
  PERMITTED_CONFIG_KEYS,
  createEditorState,
  createEmptyEditorState,
  defaultConfiguration,
  findNode,
  kindLabel,
  positionForIndex,
  type EditorSnapshot,
  type EditorState,
  type NodeConfigurationInput,
  type Point,
} from "./model";

/** Everything the reducer accepts. */
export type EditorAction =
  | { readonly type: "node/add"; readonly kind: NodeKind }
  | { readonly type: "node/rename"; readonly id: NodeId; readonly label: string }
  | { readonly type: "node/changeKind"; readonly id: NodeId; readonly kind: NodeKind }
  | { readonly type: "node/configure"; readonly id: NodeId; readonly configuration: NodeConfigurationInput }
  | { readonly type: "node/move"; readonly id: NodeId; readonly position: Point }
  | { readonly type: "node/delete"; readonly id: NodeId }
  | { readonly type: "node/select"; readonly id: NodeId | null }
  | { readonly type: "document/load"; readonly graph: Graph }
  | { readonly type: "document/reset" }
  | { readonly type: "history/undo" }
  | { readonly type: "history/redo" };

interface EditorCore {
  readonly document: Graph;
  readonly layout: Readonly<Record<NodeId, Point>>;
  readonly counter: number;
  readonly selectedNodeId: NodeId | null;
}

function coreOf(state: EditorState): EditorCore {
  return {
    document: state.document,
    layout: state.layout,
    counter: state.counter,
    selectedNodeId: state.selectedNodeId,
  };
}

function snapshotOf(state: EditorState): EditorSnapshot {
  return { document: state.document, layout: state.layout, counter: state.counter };
}

/** Records `state` in history and installs `next`, clearing the redo stack. */
function commit(state: EditorState, next: EditorCore): EditorState {
  return { ...next, past: [...state.past, snapshotOf(state)], future: [] };
}

function hasId(document: Graph, id: string): boolean {
  return (
    document.nodes.some((node) => node.id === id) || document.edges.some((edge) => edge.id === id)
  );
}

/** Deterministic id from the counter, skipping anything a loaded document already uses. */
function nextGeneratedId(state: EditorState, prefix: "node" | "edge"): { id: string; counter: number } {
  let counter = state.counter;
  let id: string;
  do {
    counter += 1;
    id = `${prefix}-${counter}`;
  } while (hasId(state.document, id));
  return { id, counter };
}

function replaceNode(document: Graph, node: Node): Graph {
  return {
    ...document,
    nodes: document.nodes.map((candidate) => (candidate.id === node.id ? node : candidate)),
  };
}

function parseBoundedInteger(
  raw: string | number | null | undefined,
  bounds: { readonly min: number; readonly max: number },
): number | null {
  if (raw === null || raw === undefined || raw === "") {
    return null;
  }
  const value = typeof raw === "number" ? raw : Number(raw);
  if (!Number.isInteger(value) || value < bounds.min || value > bounds.max) {
    return null;
  }
  return value;
}

function parseEnumValue<T extends string>(
  raw: string | number | null | undefined,
  options: readonly T[],
): T | null {
  if (typeof raw !== "string") {
    return null;
  }
  return options.find((option) => option === raw) ?? null;
}

/**
 * Keeps only keys the node's kind permits and only values the contract accepts.
 *
 * A key that is not permitted for the kind is dropped rather than stored, and an unset value clears
 * the key. Out-of-range numbers and unknown enum members are rejected (the key stays unset).
 */
export function sanitizeConfiguration(
  kind: NodeKind,
  input: NodeConfigurationInput,
): NodeConfiguration {
  const permitted = PERMITTED_CONFIG_KEYS[kind];
  const result: NodeConfiguration = {};

  if (permitted.includes("replicas")) {
    const value = parseBoundedInteger(input.replicas, CONFIG_NUMERIC_BOUNDS.replicas);
    if (value !== null) {
      result.replicas = value;
    }
  }
  if (permitted.includes("concurrency")) {
    const value = parseBoundedInteger(input.concurrency, CONFIG_NUMERIC_BOUNDS.concurrency);
    if (value !== null) {
      result.concurrency = value;
    }
  }
  if (permitted.includes("engine")) {
    const value = parseEnumValue(input.engine, CONFIG_ENUM_OPTIONS.engine);
    if (value !== null) {
      result.engine = value;
    }
  }
  if (permitted.includes("eviction")) {
    const value = parseEnumValue(input.eviction, CONFIG_ENUM_OPTIONS.eviction);
    if (value !== null) {
      result.eviction = value;
    }
  }
  if (permitted.includes("ordering")) {
    const value = parseEnumValue(input.ordering, CONFIG_ENUM_OPTIONS.ordering);
    if (value !== null) {
      result.ordering = value;
    }
  }
  if (permitted.includes("algorithm")) {
    const value = parseEnumValue(input.algorithm, CONFIG_ENUM_OPTIONS.algorithm);
    if (value !== null) {
      result.algorithm = value;
    }
  }

  return result;
}

function configurationsEqual(a: NodeConfiguration, b: NodeConfiguration): boolean {
  return CONFIG_KEYS.every((key) => a[key] === b[key]);
}

function selectionAfter(document: Graph, selectedNodeId: NodeId | null): NodeId | null {
  if (selectedNodeId === null || findNode(document, selectedNodeId) === undefined) {
    return null;
  }
  return selectedNodeId;
}

/** True when there is a recorded mutation to undo. */
export function canUndo(state: EditorState): boolean {
  return state.past.length > 0;
}

/** True when there is an undone mutation to redo. */
export function canRedo(state: EditorState): boolean {
  return state.future.length > 0;
}

/** The editor reducer. */
export function editorReducer(state: EditorState, action: EditorAction): EditorState {
  switch (action.type) {
    case "node/add": {
      const { id, counter } = nextGeneratedId(state, "node");
      const node: Node = {
        id,
        kind: action.kind,
        label: `${kindLabel(action.kind)} ${counter}`,
        configuration: defaultConfiguration(),
      };
      const nodes = [...state.document.nodes, node];
      return commit(state, {
        document: { ...state.document, nodes },
        layout: { ...state.layout, [id]: positionForIndex(nodes.length - 1) },
        counter,
        selectedNodeId: id,
      });
    }

    case "node/rename": {
      const node = findNode(state.document, action.id);
      const label = action.label.trim();
      if (node === undefined || label.length === 0 || label === node.label) {
        return state;
      }
      return commit(state, {
        ...coreOf(state),
        document: replaceNode(state.document, { ...node, label }),
      });
    }

    case "node/changeKind": {
      const node = findNode(state.document, action.id);
      if (node === undefined || node.kind === action.kind) {
        return state;
      }
      const changed: Node = {
        ...node,
        kind: action.kind,
        configuration: defaultConfiguration(),
      };
      return commit(state, { ...coreOf(state), document: replaceNode(state.document, changed) });
    }

    case "node/configure": {
      const node = findNode(state.document, action.id);
      if (node === undefined) {
        return state;
      }
      const configuration = sanitizeConfiguration(node.kind, action.configuration);
      if (configurationsEqual(node.configuration, configuration)) {
        return state;
      }
      return commit(state, {
        ...coreOf(state),
        document: replaceNode(state.document, { ...node, configuration }),
      });
    }

    case "node/move": {
      if (!Number.isFinite(action.position.x) || !Number.isFinite(action.position.y)) {
        return state;
      }
      const index = state.document.nodes.findIndex((node) => node.id === action.id);
      if (index < 0) {
        return state;
      }
      const current = state.layout[action.id] ?? positionForIndex(index);
      if (current.x === action.position.x && current.y === action.position.y) {
        return state;
      }
      return commit(state, {
        ...coreOf(state),
        layout: { ...state.layout, [action.id]: { x: action.position.x, y: action.position.y } },
      });
    }

    case "node/delete": {
      if (findNode(state.document, action.id) === undefined) {
        return state;
      }
      const layout: Record<NodeId, Point> = { ...state.layout };
      delete layout[action.id];
      return commit(state, {
        document: {
          ...state.document,
          // Deleting a node also deletes every edge that touched it: a dangling edge is invalid.
          nodes: state.document.nodes.filter((node) => node.id !== action.id),
          edges: state.document.edges.filter(
            (edge) => edge.source !== action.id && edge.target !== action.id,
          ),
        },
        layout,
        counter: state.counter,
        selectedNodeId: state.selectedNodeId === action.id ? null : state.selectedNodeId,
      });
    }

    case "node/select": {
      if (action.id !== null && findNode(state.document, action.id) === undefined) {
        return state;
      }
      if (state.selectedNodeId === action.id) {
        return state;
      }
      return { ...state, selectedNodeId: action.id };
    }

    case "document/load": {
      const loaded = createEditorState(action.graph);
      return commit(state, {
        document: loaded.document,
        layout: loaded.layout,
        counter: loaded.counter,
        selectedNodeId: null,
      });
    }

    case "document/reset": {
      if (state.document.nodes.length === 0 && state.document.edges.length === 0) {
        return state;
      }
      const empty = createEmptyEditorState();
      return commit(state, {
        document: empty.document,
        layout: empty.layout,
        counter: empty.counter,
        selectedNodeId: null,
      });
    }

    case "history/undo": {
      const previous = state.past[state.past.length - 1];
      if (previous === undefined) {
        return state;
      }
      return {
        document: previous.document,
        layout: previous.layout,
        counter: previous.counter,
        selectedNodeId: selectionAfter(previous.document, state.selectedNodeId),
        past: state.past.slice(0, -1),
        future: [...state.future, snapshotOf(state)],
      };
    }

    case "history/redo": {
      const next = state.future[state.future.length - 1];
      if (next === undefined) {
        return state;
      }
      return {
        document: next.document,
        layout: next.layout,
        counter: next.counter,
        selectedNodeId: selectionAfter(next.document, state.selectedNodeId),
        past: [...state.past, snapshotOf(state)],
        future: state.future.slice(0, -1),
      };
    }

    default: {
      return state;
    }
  }
}
