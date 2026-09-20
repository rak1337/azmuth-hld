/**
 * Pure editor reducer for the UI-001 canvas spike.
 *
 * Every action is a deterministic function of the previous state and the action: no randomness, no
 * clocks, no I/O and no mutation of the input. History snapshots cover every mutation of contract
 * semantics or layout (add, rename, change kind, configure, move, delete, load, reset). Selection,
 * notices and undo/redo are view operations and are not themselves recorded.
 *
 * Rust remains the authority for graph validity. The guards here exist because an ordinary editing
 * action must not be able to build a document the contract rejects:
 *
 * - ids are allocated by a bounded, collision-safe generator that never treats a loaded opaque id as a
 *   number to increment;
 * - a node that contains other nodes cannot be deleted, because that would leave dangling `parent_id`
 *   references (`MissingParent` in the validator);
 * - a kind change is refused when it would leave an incident relationship outside the permitted matrix,
 *   and the relationship is never silently reinterpreted.
 *
 * These guards read rules generated from Rust (`relationship-matrix.json`, `contract-limits.json`)
 * rather than restating them, and they narrow what the editor will build without pretending to replace
 * domain validation.
 */

import type { Edge, Graph, Node, NodeConfiguration, NodeId, NodeKind } from "@azmuth-hld/contracts";

import { isRelationshipAllowed } from "./matrix";
import {
  CONFIG_ENUM_OPTIONS,
  CONFIG_KEYS,
  CONFIG_NUMERIC_BOUNDS,
  CONTRACT_LIMITS,
  PERMITTED_CONFIG_KEYS,
  createEditorState,
  createEmptyEditorState,
  defaultConfiguration,
  findNode,
  kindLabel,
  nextGeneratedId,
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
  | { readonly type: "notice/dismiss" }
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

/** Records `state` in history and installs `next`, clearing the redo stack and any stale notice. */
function commit(state: EditorState, next: EditorCore): EditorState {
  return { ...next, past: [...state.past, snapshotOf(state)], future: [], notice: null };
}

/** Refuses an action with a readable, non-destructive explanation. */
function refuse(state: EditorState, notice: string): EditorState {
  return { ...state, notice };
}

function hasId(document: Graph, id: string): boolean {
  return (
    document.nodes.some((node) => node.id === id) || document.edges.some((edge) => edge.id === id)
  );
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

/**
 * True when `edge` would still be permitted after `changedId` becomes `changedKind`.
 *
 * A dangling endpoint is treated as unaffected here: it is a separate defect that the authoritative
 * validator reports as `DanglingEdge`, not something a kind change introduces.
 */
function relationshipStaysValid(
  document: Graph,
  edge: Edge,
  changedId: NodeId,
  changedKind: NodeKind,
): boolean {
  const sourceKind = edge.source === changedId ? changedKind : findNode(document, edge.source)?.kind;
  const targetKind = edge.target === changedId ? changedKind : findNode(document, edge.target)?.kind;
  if (sourceKind === undefined || targetKind === undefined) {
    return true;
  }
  return isRelationshipAllowed(sourceKind, edge.relationship, targetKind);
}

/**
 * Reports why a node may not be deleted, or `null` when it may.
 *
 * Deleting a node that contains others would leave `parent_id` references pointing at nothing, which
 * the contract rejects as `MissingParent`. The rule is "refuse until the children are moved or
 * deleted"; silently reparenting or cascading would both change meaning the user did not ask for.
 */
export function deleteRefusal(document: Graph, id: NodeId): string | null {
  const node = findNode(document, id);
  if (node === undefined) {
    return "That node is no longer in the document.";
  }
  const children = document.nodes.filter((candidate) => candidate.parent_id === id);
  if (children.length === 0) {
    return null;
  }
  return `${node.label} contains ${children.length} node(s). Deleting it would leave dangling parent references, which the contract rejects (MissingParent). Delete or move the contained nodes first.`;
}

/**
 * Reports why a node's kind may not change, or `null` when it may.
 *
 * A kind change that would leave an incident relationship outside the generated matrix is refused
 * rather than silently reinterpreted.
 */
export function kindChangeRefusal(
  document: Graph,
  id: NodeId,
  kind: NodeKind,
): string | null {
  const node = findNode(document, id);
  if (node === undefined) {
    return "That node is no longer in the document.";
  }
  if (node.kind === kind) {
    return null;
  }
  const invalid = document.edges.filter((edge) => !relationshipStaysValid(document, edge, id, kind));
  if (invalid.length === 0) {
    return null;
  }
  const relationships = [...new Set(invalid.map((edge) => edge.relationship))].join(", ");
  return (
    `Changing ${node.label} to ${kindLabel(kind)} would leave ${invalid.length} relationship(s) outside the permitted matrix (${relationships}). ` +
    "Remove or change those relationships first: the editor will not reinterpret a relationship silently."
  );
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
      if (state.document.nodes.length >= CONTRACT_LIMITS.max_nodes) {
        return refuse(
          state,
          `The contract allows at most ${CONTRACT_LIMITS.max_nodes} nodes, so no node was added.`,
        );
      }
      const { id, counter } = nextGeneratedId(
        "node",
        (candidate) => hasId(state.document, candidate),
        state.counter,
      );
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
      // A no-op change must stay a no-op: it must not reset configuration either.
      if (node === undefined || node.kind === action.kind) {
        return state;
      }

      const refusal = kindChangeRefusal(state.document, action.id, action.kind);
      if (refusal !== null) {
        return refuse(state, refusal);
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
      const node = findNode(state.document, action.id);
      if (node === undefined) {
        return state;
      }

      const refusal = deleteRefusal(state.document, action.id);
      if (refusal !== null) {
        return refuse(state, refusal);
      }

      const layout: Record<NodeId, Point> = { ...state.layout };
      delete layout[action.id];
      return commit(state, {
        document: {
          ...state.document,
          // Deleting a node also deletes every edge that touched it: a dangling edge is invalid.
          nodes: state.document.nodes.filter((candidate) => candidate.id !== action.id),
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

    case "notice/dismiss": {
      return state.notice === null ? state : { ...state, notice: null };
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
        notice: null,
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
        notice: null,
      };
    }

    default: {
      return state;
    }
  }
}
