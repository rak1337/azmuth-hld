/**
 * Pure editor reducer.
 *
 * Every action is a deterministic function of the previous state and the action: no randomness, no
 * clocks, no I/O and no mutation of the input. History snapshots cover every mutation of contract
 * semantics or layout. Selection, notices and undo/redo are view operations and are not recorded.
 *
 * Rust remains the authority for graph validity. The guards here exist because an ordinary editing
 * action must not be able to build a document the contract rejects:
 *
 * - ids come from a bounded, collision-safe generator that never treats a loaded opaque id as a number;
 * - a node that contains others cannot be deleted, because that would leave dangling `parent_id`
 *   references (`MissingParent` in the validator);
 * - a kind change is refused when it would leave an incident relationship outside the permitted matrix;
 * - an edge is refused when it would be a self-loop, a duplicate, or outside the permitted matrix.
 *
 * These guards read rules generated from Rust (`relationship-matrix.json`, `contract-limits.json`)
 * rather than restating them, and they narrow what the editor will build without pretending to replace
 * domain validation.
 */

import type {
  Edge,
  EdgeBehavior,
  EdgeId,
  Graph,
  Node,
  NodeConfiguration,
  NodeId,
  NodeKind,
  Relationship,
} from "@azmuth-hld/contracts";

import { layeredLayout } from "./layout";
import { allowedRelationships, isRelationshipAllowed } from "./matrix";
import {
  BEHAVIOR_BOUNDS,
  CONFIG_ENUM_OPTIONS,
  CONFIG_KEYS,
  CONFIG_NUMERIC_BOUNDS,
  CONTRACT_LIMITS,
  PERMITTED_CONFIG_KEYS,
  RELATIONSHIP_PREFERENCE,
  createEditorState,
  createEmptyEditorState,
  defaultConfiguration,
  findEdge,
  findNode,
  kindLabel,
  nextGeneratedId,
  positionForIndex,
  relationshipLabel,
  type EdgeBehaviorInput,
  type EditorSnapshot,
  type EditorState,
  type NodeConfigurationInput,
  type Point,
  type Selection,
} from "./model";

/** Everything the reducer accepts. */
export type EditorAction =
  | { readonly type: "system/rename"; readonly name: string }
  | { readonly type: "node/extend"; readonly reverse?: boolean; readonly source: NodeId; readonly kind: NodeKind; readonly position: Point }
  | { readonly type: "node/add"; readonly kind: NodeKind; readonly position?: Point }
  | { readonly type: "node/rename"; readonly id: NodeId; readonly label: string }
  | { readonly type: "node/changeKind"; readonly id: NodeId; readonly kind: NodeKind }
  | { readonly type: "node/configure"; readonly id: NodeId; readonly configuration: NodeConfigurationInput }
  | { readonly type: "node/move"; readonly id: NodeId; readonly position: Point }
  | { readonly type: "node/delete"; readonly id: NodeId }
  | { readonly type: "nodes/delete"; readonly ids: readonly NodeId[] }
  | { readonly type: "node/select"; readonly id: NodeId | null }
  | {
      readonly type: "edge/add";
      readonly source: NodeId;
      readonly target: NodeId;
      readonly relationship: Relationship;
    }
  | {
      readonly type: "edge/update";
      readonly id: EdgeId;
      readonly relationship?: Relationship;
      readonly behavior?: EdgeBehaviorInput;
    }
  | { readonly type: "edge/delete"; readonly id: EdgeId }
  | { readonly type: "edge/select"; readonly id: EdgeId | null }
  | { readonly type: "layout/apply"; readonly layout: Readonly<Record<NodeId, Point>> }
  | { readonly type: "document/load"; readonly graph: Graph; readonly name?: string }
  | { readonly type: "document/reset" }
  | { readonly type: "notice/dismiss" }
  | { readonly type: "history/undo" }
  | { readonly type: "history/redo" };

interface EditorCore {
  readonly systemName?: string;
  readonly document: Graph;
  readonly layout: Readonly<Record<NodeId, Point>>;
  readonly counter: number;
  readonly selection: Selection | null;
}

function coreOf(state: EditorState): EditorCore {
  return {
    systemName: state.systemName,
    document: state.document,
    layout: state.layout,
    counter: state.counter,
    selection: state.selection,
  };
}

function snapshotOf(state: EditorState): EditorSnapshot {
  return { document: state.document, layout: state.layout, counter: state.counter, systemName: state.systemName };
}

/** Undo steps kept; older ones are dropped so a long session does not hold every document it passed. */
export const MAX_HISTORY = 200;

const REVISION = /^(.*?)(\d+)$/;

function revisionNumber(revision: string): number {
  const match = REVISION.exec(revision);
  return match === null ? 0 : Number(match[2]);
}

/**
 * The revision after an edit: one past the highest the session can still reach. Undone documents sit
 * in the redo stack until the next edit, so counting them means an edit after an undo never reuses a
 * revision that named different content.
 */
function nextRevision(state: EditorState): string {
  const current = state.document.revision;
  const highest = Math.max(revisionNumber(current), ...state.future.map((snapshot) => revisionNumber(snapshot.document.revision)));
  const match = REVISION.exec(current);
  const prefix = match === null ? `${current.slice(0, 100)}-` : (match[1] ?? "");
  const width = match?.[2]?.length ?? 4;
  return `${prefix}${String(highest + 1).padStart(width, "0")}`;
}

/**
 * Records `state` in history and installs `next`, clearing the redo stack and any stale notice. An
 * edit to the document moves its revision on, so exports and run comparisons can tell two versions
 * apart; a loaded or reset document keeps the revision it came with.
 */
function commit(state: EditorState, next: EditorCore, keepRevision = false): EditorState {
  const document = next.document === state.document || keepRevision ? next.document : { ...next.document, revision: nextRevision(state) };
  return {
    systemName: state.systemName,
    ...next,
    document,
    past: [...state.past, snapshotOf(state)].slice(-MAX_HISTORY),
    future: [],
    notice: null,
  };
}

/** Refuses an action with a readable, non-destructive explanation. */
function refuse(state: EditorState, notice: string): EditorState {
  return { ...state, notice };
}

function hasId(document: Graph, id: string): boolean {
  return document.nodes.some((node) => node.id === id) || document.edges.some((edge) => edge.id === id);
}

function replaceNode(document: Graph, node: Node): Graph {
  return { ...document, nodes: document.nodes.map((candidate) => (candidate.id === node.id ? node : candidate)) };
}

function replaceEdge(document: Graph, edge: Edge): Graph {
  return { ...document, edges: document.edges.map((candidate) => (candidate.id === edge.id ? edge : candidate)) };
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

function parseEnumValue<T extends string>(raw: string | number | null | undefined, options: readonly T[]): T | null {
  if (typeof raw !== "string") {
    return null;
  }
  return options.find((option) => option === raw) ?? null;
}

/**
 * Keeps only keys the node's kind permits and only values the contract accepts.
 *
 * A key that is not permitted for the kind is dropped rather than stored, and an unset value clears the
 * key. Out-of-range numbers and unknown enum members are rejected (the key stays unset).
 */
export function sanitizeConfiguration(kind: NodeKind, input: NodeConfigurationInput): NodeConfiguration {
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
  if (permitted.includes("shards")) {
    const value = parseBoundedInteger(input.shards, CONFIG_NUMERIC_BOUNDS.shards);
    if (value !== null) result.shards = value;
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

/** A decimal string carrying an unsigned integer, as the contract encodes wide numbers. */
const DECIMAL_DIGITS = /^\d{1,20}$/;

/**
 * Keeps only the behaviour values the contract accepts.
 *
 * `payload_bytes` is a decimal string on the wire, so it is validated as digits rather than converted
 * through a JavaScript number, which would silently lose precision above 2^53.
 */
export function sanitizeBehavior(input: EdgeBehaviorInput): EdgeBehavior {
  const result: EdgeBehavior = {};
  const timeout = parseBoundedInteger(input.timeout_ms, BEHAVIOR_BOUNDS.timeout_ms);
  if (timeout !== null) {
    result.timeout_ms = timeout;
  }
  const retries = parseBoundedInteger(input.retries, BEHAVIOR_BOUNDS.retries);
  if (retries !== null) {
    result.retries = retries;
  }
  const backoff = parseBoundedInteger(input.backoff_ms, BEHAVIOR_BOUNDS.backoff_ms);
  if (backoff !== null) {
    result.backoff_ms = backoff;
  }
  const concurrency = parseBoundedInteger(input.concurrency, BEHAVIOR_BOUNDS.concurrency);
  if (concurrency !== null) {
    result.concurrency = concurrency;
  }
  const payload = input.payload_bytes;
  if (typeof payload === "string" && DECIMAL_DIGITS.test(payload.trim())) {
    result.payload_bytes = payload.trim();
  }
  return result;
}

function configurationsEqual(a: NodeConfiguration, b: NodeConfiguration): boolean {
  return CONFIG_KEYS.every((key) => a[key] === b[key]);
}

function behaviorsEqual(a: EdgeBehavior, b: EdgeBehavior): boolean {
  return (
    a.timeout_ms === b.timeout_ms &&
    a.retries === b.retries &&
    a.backoff_ms === b.backoff_ms &&
    a.concurrency === b.concurrency &&
    a.payload_bytes === b.payload_bytes
  );
}

function selectionAfter(document: Graph, selection: Selection | null): Selection | null {
  if (selection === null) {
    return null;
  }
  if (selection.kind === "node") {
    return findNode(document, selection.id) === undefined ? null : selection;
  }
  return findEdge(document, selection.id) === undefined ? null : selection;
}

/**
 * True when `edge` would still be permitted after `changedId` becomes `changedKind`.
 *
 * A dangling endpoint is treated as unaffected here: it is a separate defect that the authoritative
 * validator reports as `DanglingEdge`, not something a kind change introduces.
 */
function relationshipStaysValid(document: Graph, edge: Edge, changedId: NodeId, changedKind: NodeKind): boolean {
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
 * Deleting a node that contains others would leave `parent_id` references pointing at nothing, which the
 * contract rejects as `MissingParent`. A child in `alongside` is going in the same delete, so it does not count.
 */
export function deleteRefusal(document: Graph, id: NodeId, alongside: ReadonlySet<NodeId> = new Set()): string | null {
  const node = findNode(document, id);
  if (node === undefined) {
    return "That node is no longer in the document.";
  }
  const children = document.nodes.filter((candidate) => candidate.parent_id === id && !alongside.has(candidate.id));
  if (children.length === 0) {
    return null;
  }
  return `${node.label} contains ${String(children.length)} node(s). Deleting it would leave dangling parent references, which the contract rejects (MissingParent). Delete or move the contained nodes first.`;
}

/**
 * Reports why a node's kind may not change, or `null` when it may.
 *
 * A kind change that would leave an incident relationship outside the generated matrix is refused
 * rather than silently reinterpreted.
 */
export function kindChangeRefusal(document: Graph, id: NodeId, kind: NodeKind): string | null {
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
    `Changing ${node.label} to ${kindLabel(kind)} would leave ${String(invalid.length)} relationship(s) outside the permitted matrix (${relationships}). ` +
    "Remove or change those relationships first: the editor will not reinterpret a relationship silently."
  );
}

/**
 * Reports why an edge may not be added, or `null` when it may.
 *
 * Every refusal names the source kind, the relationship and the target kind, so the reason is
 * actionable without opening the contract.
 */
export function edgeAddRefusal(
  document: Graph,
  source: NodeId,
  target: NodeId,
  relationship: Relationship,
): string | null {
  const sourceNode = findNode(document, source);
  const targetNode = findNode(document, target);
  if (sourceNode === undefined || targetNode === undefined) {
    return "One of those nodes is no longer in the document.";
  }
  // Human names, not wire identifiers: this string is shown to a person, not to the validator.
  const pair = `\`${relationshipLabel(relationship)}\` from \`${kindLabel(sourceNode.kind)}\` to \`${kindLabel(targetNode.kind)}\``;

  if (document.edges.length >= CONTRACT_LIMITS.max_edges) {
    return `The contract allows at most ${String(CONTRACT_LIMITS.max_edges)} relationships, so no edge was added.`;
  }
  if (source === target) {
    return `${sourceNode.label} cannot relate to itself: ${pair} was not added. The contract has no self-loops.`;
  }

  const allowed = allowedRelationships(sourceNode.kind, targetNode.kind);
  if (!allowed.includes(relationship)) {
    const hint =
      allowed.length === 0
        ? `No relationship is permitted from ${kindLabel(sourceNode.kind)} to ${kindLabel(targetNode.kind)}.`
        : `Permitted from ${kindLabel(sourceNode.kind)} to ${kindLabel(targetNode.kind)}: ${allowed.map((item) => `\`${relationshipLabel(item)}\``).join(", ")}.`;
    return `${pair} is not permitted by the relationship matrix. ${hint}`;
  }

  const duplicate = document.edges.find((edge) => edge.source === source && edge.target === target);
  if (duplicate !== undefined) {
    return `${sourceNode.label} already relates to ${targetNode.label} with \`${relationshipLabel(duplicate.relationship)}\`. ${pair} was not added: two relationships between the same pair are ambiguous. Change the existing relationship instead.`;
  }

  return null;
}

/**
 * The relationship a drawn connection should carry.
 *
 * Preference order comes from `RELATIONSHIP_PREFERENCE`, filtered by what the matrix permits, so a
 * connection always starts legal and the inspector can change it afterwards.
 */
export function relationshipForPair(
  document: Graph,
  source: NodeId,
  target: NodeId,
): Relationship | null {
  const sourceKind = findNode(document, source)?.kind;
  const targetKind = findNode(document, target)?.kind;
  if (sourceKind === undefined || targetKind === undefined) {
    return null;
  }
  const allowed = allowedRelationships(sourceKind, targetKind);
  return RELATIONSHIP_PREFERENCE.find((relationship) => allowed.includes(relationship)) ?? null;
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
    case "node/extend": {
      const added = editorReducer(state, { type: "node/add", kind: action.kind, position: action.position });
      if (added.notice !== null || added.selection?.kind !== "node") return refuse(state, added.notice ?? "Component could not be added.");
      const target = added.selection.id;
      const from = action.reverse ? target : action.source;
      const to = action.reverse ? action.source : target;
      const relationship = relationshipForPair(added.document, from, to);
      if (relationship === null) return refuse(state, "These components cannot be connected.");
      const wired = editorReducer(added, { type: "edge/add", source: from, target: to, relationship });
      if (wired.notice !== null) return refuse(state, wired.notice);
      return commit(state, { ...coreOf(wired), selection: { kind: "node", id: target } });
    }
    case "node/add": {
      if (state.document.nodes.length >= CONTRACT_LIMITS.max_nodes) {
        return refuse(state, `The contract allows at most ${String(CONTRACT_LIMITS.max_nodes)} nodes, so no node was added.`);
      }
      const { id, counter } = nextGeneratedId("node", (candidate) => hasId(state.document, candidate), state.counter);
      const node: Node = {
        id,
        kind: action.kind,
        label: `${kindLabel(action.kind)} ${String(counter)}`,
        configuration: defaultConfiguration(),
      };
      const nodes = [...state.document.nodes, node];
      return commit(state, {
        document: { ...state.document, nodes },
        layout: { ...state.layout, [id]: action.position ?? positionForIndex(nodes.length - 1) },
        counter,
        selection: { kind: "node", id },
      });
    }

    case "node/rename": {
      const node = findNode(state.document, action.id);
      const label = action.label.trim();
      if (node === undefined || label.length === 0 || label === node.label) {
        return state;
      }
      return commit(state, { ...coreOf(state), document: replaceNode(state.document, { ...node, label }) });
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
      const changed: Node = { ...node, kind: action.kind, configuration: defaultConfiguration() };
      return commit(state, { ...coreOf(state), document: replaceNode(state.document, changed) });
    }

    case "node/configure": {
      const node = findNode(state.document, action.id);
      if (node === undefined) {
        return state;
      }
      const configuration = { ...node.configuration };
      const sanitized = sanitizeConfiguration(node.kind, action.configuration);
      for (const key of CONFIG_KEYS) {
        if (!Object.hasOwn(action.configuration, key)) continue;
        delete configuration[key];
        if (sanitized[key] != null) Object.assign(configuration, { [key]: sanitized[key] });
      }
      if (configurationsEqual(node.configuration, configuration)) {
        return state;
      }
      return commit(state, { ...coreOf(state), document: replaceNode(state.document, { ...node, configuration }) });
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

    case "nodes/delete": {
      const ids = new Set(action.ids.filter(id => findNode(state.document, id) !== undefined));
      if (ids.size === 0) return state;
      for (const id of ids) {
        const refusal = deleteRefusal(state.document, id, ids);
        if (refusal !== null) return refuse(state, refusal);
      }
      const document = { ...state.document,
        nodes: state.document.nodes.filter(node => !ids.has(node.id)),
        edges: state.document.edges.filter(edge => !ids.has(edge.source) && !ids.has(edge.target)) };
      const layout = Object.fromEntries(Object.entries(state.layout).filter(([id]) => !ids.has(id)));
      return commit(state, { document, layout, counter: state.counter, selection: selectionAfter(document, state.selection) });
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
      const document: Graph = {
        ...state.document,
        // Deleting a node also deletes every edge that touched it: a dangling edge is invalid.
        nodes: state.document.nodes.filter((candidate) => candidate.id !== action.id),
        edges: state.document.edges.filter((edge) => edge.source !== action.id && edge.target !== action.id),
      };
      return commit(state, {
        document,
        layout,
        counter: state.counter,
        selection: selectionAfter(document, state.selection),
      });
    }

    case "node/select": {
      if (action.id === null) {
        return state.selection === null ? state : { ...state, selection: null };
      }
      if (findNode(state.document, action.id) === undefined) {
        return state;
      }
      if (state.selection?.kind === "node" && state.selection.id === action.id) {
        return state;
      }
      return { ...state, selection: { kind: "node", id: action.id } };
    }

    case "edge/add": {
      const refusal = edgeAddRefusal(state.document, action.source, action.target, action.relationship);
      if (refusal !== null) {
        return refuse(state, refusal);
      }
      const { id, counter } = nextGeneratedId("edge", (candidate) => hasId(state.document, candidate), state.counter);
      const edge: Edge = {
        id,
        source: action.source,
        target: action.target,
        relationship: action.relationship,
      };
      return commit(state, {
        ...coreOf(state),
        document: { ...state.document, edges: [...state.document.edges, edge] },
        counter,
        selection: { kind: "edge", id },
      });
    }

    case "edge/update": {
      const edge = findEdge(state.document, action.id);
      if (edge === undefined) {
        return state;
      }
      const relationship = action.relationship ?? edge.relationship;
      if (action.relationship !== undefined && action.relationship !== edge.relationship) {
        const sourceKind = findNode(state.document, edge.source)?.kind;
        const targetKind = findNode(state.document, edge.target)?.kind;
        if (sourceKind === undefined || targetKind === undefined) {
          return refuse(state, "One of the endpoints is no longer in the document.");
        }
        if (!isRelationshipAllowed(sourceKind, relationship, targetKind)) {
          const allowed = allowedRelationships(sourceKind, targetKind);
          return refuse(
            state,
            `\`${relationshipLabel(relationship)}\` from \`${kindLabel(sourceKind)}\` to \`${kindLabel(targetKind)}\` is not permitted by the relationship matrix. Permitted here: ${
              allowed.length === 0 ? "none" : allowed.map((item) => `\`${relationshipLabel(item)}\``).join(", ")
            }.`,
          );
        }
        const duplicate = state.document.edges.find(
          (candidate) =>
            candidate.id !== edge.id &&
            candidate.source === edge.source &&
            candidate.target === edge.target &&
            candidate.relationship === relationship,
        );
        if (duplicate !== undefined) {
          return refuse(
            state,
            `That pair already carries \`${relationshipLabel(relationship)}\`. Two identical relationships between the same pair are ambiguous.`,
          );
        }
      }

      const behavior =
        action.behavior === undefined ? edge.behavior : sanitizeBehavior(action.behavior);
      const next: Edge = { ...edge, relationship };
      if (behavior !== undefined && Object.keys(behavior).length > 0) {
        next.behavior = behavior;
      } else {
        delete next.behavior;
      }
      if (
        next.relationship === edge.relationship &&
        behaviorsEqual(edge.behavior ?? {}, next.behavior ?? {})
      ) {
        return state;
      }
      return commit(state, { ...coreOf(state), document: replaceEdge(state.document, next) });
    }

    case "edge/delete": {
      if (findEdge(state.document, action.id) === undefined) {
        return state;
      }
      const document: Graph = {
        ...state.document,
        edges: state.document.edges.filter((edge) => edge.id !== action.id),
      };
      return commit(state, { ...coreOf(state), document, selection: selectionAfter(document, state.selection) });
    }

    case "edge/select": {
      if (action.id === null) {
        return state.selection === null ? state : { ...state, selection: null };
      }
      if (findEdge(state.document, action.id) === undefined) {
        return state;
      }
      if (state.selection?.kind === "edge" && state.selection.id === action.id) {
        return state;
      }
      return { ...state, selection: { kind: "edge", id: action.id } };
    }

    case "layout/apply": {
      const ids = new Set(state.document.nodes.map((node) => node.id));
      const next: Record<NodeId, Point> = {};
      for (const [id, position] of Object.entries(action.layout)) {
        if (ids.has(id) && Number.isFinite(position.x) && Number.isFinite(position.y)) {
          next[id] = position;
        }
      }
      for (const [index, node] of state.document.nodes.entries()) {
        next[node.id] ??= state.layout[node.id] ?? positionForIndex(index);
      }
      if (Object.entries(next).every(([id, at]) => state.layout[id]?.x === at.x && state.layout[id]?.y === at.y)) return state;
      return commit(state, { ...coreOf(state), layout: next });
    }

    case "system/rename": {
      const name = action.name.trim();
      if (!name || name.length > 120 || name === state.systemName) return state;
      return commit(state, { ...coreOf(state), systemName: name });
    }

    case "document/load": {
      const loaded = createEditorState(action.graph);
      return commit(state, {
        document: loaded.document,
        systemName: action.name,
        // Layered rather than the index grid: a loaded system should read left to right at a legible
        // zoom. "Reset layout" is still available when someone wants the plain grid back.
        layout: layeredLayout(loaded.document.nodes, loaded.document.edges),
        counter: loaded.counter,
        selection: null,
      }, true);
    }

    case "document/reset": {
      if (state.document.nodes.length === 0 && state.document.edges.length === 0 && state.systemName === undefined) {
        return state;
      }
      const empty = createEmptyEditorState();
      return commit(state, {
        document: empty.document,
        systemName: undefined,
        layout: empty.layout,
        counter: empty.counter,
        selection: null,
      }, true);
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
        systemName: previous.systemName,
        layout: previous.layout,
        counter: previous.counter,
        selection: selectionAfter(previous.document, state.selection),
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
        systemName: next.systemName,
        layout: next.layout,
        counter: next.counter,
        selection: selectionAfter(next.document, state.selection),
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
