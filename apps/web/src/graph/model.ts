/**
 * Editor model for the UI-001 canvas spike.
 *
 * Two kinds of data are kept strictly apart:
 *
 * - **Contract semantics** (`Graph` from `@azmuth-hld/contracts`): nodes, kinds, labels, configuration,
 *   edges and provenance. Rust remains the authority for these and for their validation.
 * - **View data** (`layout`, `selectedNodeId`): where a node is drawn and what is selected. A
 *   position is never part of graph identity, is never written into the contract document, and can be
 *   discarded without changing the graph.
 *
 * History snapshots cover contract + layout mutations only. Selection is pure view state and is
 * deliberately not undoable.
 *
 * Nothing here is random or clock-dependent: identifiers come from a counter and positions come from
 * a deterministic grid, so the same action sequence always produces the same editor state.
 */

import type { Edge, Graph, Node, NodeConfiguration, NodeId, NodeKind, Relationship } from "@azmuth-hld/contracts";
import limits from "@azmuth-hld/contracts/schema/contract-limits.json";

/** Contract version this editor speaks. Must match `packages/contracts/schema`. */
export const SCHEMA_VERSION = "0.1.0";

/**
 * Declared contract limits, generated from the Rust constants.
 *
 * The editor reads them instead of restating them, so a limit change in `crates/domain` cannot leave
 * the browser enforcing a stale number.
 */
export const CONTRACT_LIMITS = limits;

/** Identifier used for a document that the editor created rather than loaded. */
export const UNTITLED_GRAPH_ID = "graph-untitled";

/** Initial revision marker for a document the editor created. */
export const INITIAL_REVISION = "rev-0001";

/** Every node kind in contract v0, in wire order. */
export const NODE_KINDS = [
  "service",
  "worker",
  "database",
  "cache",
  "queue",
  "load_balancer",
  "external",
] as const satisfies readonly NodeKind[];

/** Human-readable kind names. The canvas, tree and inspector always render kind as text. */
export const NODE_KIND_LABELS: Record<NodeKind, string> = {
  service: "Service",
  worker: "Worker",
  database: "Database",
  cache: "Cache",
  queue: "Queue",
  load_balancer: "Load balancer",
  external: "External",
};

/** Every configuration key in contract v0. */
export const CONFIG_KEYS = [
  "replicas",
  "concurrency",
  "engine",
  "eviction",
  "ordering",
  "algorithm",
] as const;

/** A configuration key of the v0 contract. */
export type ConfigKey = (typeof CONFIG_KEYS)[number];

/** Configuration keys that carry a value from a closed set rather than a number. */
export const CONFIG_ENUM_OPTIONS = {
  engine: ["postgres", "mysql", "sqlite", "other"],
  eviction: ["lru", "lfu", "ttl", "none"],
  ordering: ["fifo", "priority"],
  algorithm: ["round_robin", "least_connections", "random"],
} as const;

/** A configuration key whose value must be one of `CONFIG_ENUM_OPTIONS[key]`. */
export type EnumConfigKey = keyof typeof CONFIG_ENUM_OPTIONS;

/** Configuration keys whose value is a bounded integer. */
export type NumericConfigKey = "replicas" | "concurrency";

/** Inclusive bounds for numeric configuration keys. */
export const CONFIG_NUMERIC_BOUNDS: Record<NumericConfigKey, { readonly min: number; readonly max: number }> = {
  // Mirrors `MAX_REPLICAS` / `MAX_CONCURRENCY` in crates/domain/src/config.rs. `0` is accepted by the
  // JSON Schema but rejected by the Rust domain, so the editor does not offer it.
  replicas: { min: 1, max: 10_000 },
  concurrency: { min: 1, max: 1_000_000 },
};

/**
 * Configuration keys the contract permits for a node kind.
 *
 * Mirrors `NodeConfiguration::permitted_keys` in crates/domain/src/config.rs. The editor uses it to
 * decide what it may offer; it never replaces Rust validation.
 */
export const PERMITTED_CONFIG_KEYS: Record<NodeKind, readonly ConfigKey[]> = {
  service: ["replicas"],
  worker: ["concurrency"],
  database: ["engine"],
  cache: ["eviction"],
  queue: ["ordering"],
  load_balancer: ["algorithm"],
  external: [],
};

/**
 * Values the inspector may propose for a configuration key.
 *
 * `null` means "clear the key"; strings arrive from form controls and are parsed by the reducer.
 */
export type NodeConfigurationInput = Partial<Record<ConfigKey, string | number | null>>;

/**
 * Configuration a new node starts with and what a kind change resets to.
 *
 * Contract v0 declares no non-empty defaults — `NodeConfiguration::default()` in
 * crates/domain/src/config.rs is every key unset — so "permitted defaults" means the permitted key
 * set for the kind with no value chosen yet. The inspector offers exactly `PERMITTED_CONFIG_KEYS[kind]`.
 */
export function defaultConfiguration(): NodeConfiguration {
  return {};
}

/** A point in canvas coordinates. View data only; never part of graph identity. */
export interface Point {
  readonly x: number;
  readonly y: number;
}

/** Deterministic grid geometry for nodes that have no stored position. */
export const CANVAS_GRID_COLUMNS = 6;
export const CANVAS_COLUMN_WIDTH = 220;
export const CANVAS_ROW_HEIGHT = 120;
const CANVAS_ORIGIN = 48;

/** The single state slice that undo/redo restores. */
export interface EditorSnapshot {
  readonly document: Graph;
  readonly layout: Readonly<Record<NodeId, Point>>;
  readonly counter: number;
}

/** Everything the reducer owns. */
export interface EditorState {
  readonly document: Graph;
  readonly layout: Readonly<Record<NodeId, Point>>;
  readonly selectedNodeId: NodeId | null;
  readonly past: readonly EditorSnapshot[];
  readonly future: readonly EditorSnapshot[];
  readonly counter: number;
  /**
   * View-level message explaining why an action was refused.
   *
   * It is not contract data, is never written into the document, and is not part of history, so undo
   * and redo never resurrect or replay it.
   */
  readonly notice: string | null;
}

/** A fresh, empty contract document. No graph, metric or evidence content is invented. */
export function createEmptyGraph(): Graph {
  return {
    schema_version: SCHEMA_VERSION,
    graph_id: UNTITLED_GRAPH_ID,
    revision: INITIAL_REVISION,
    nodes: [],
    edges: [],
    provenance: {},
  };
}

/** A graph with no nodes and no edges and no history. */
export function createEmptyEditorState(): EditorState {
  return createEditorState(createEmptyGraph());
}

/** Deterministic grid position for a node at `index`. */
export function positionForIndex(index: number, columns: number = CANVAS_GRID_COLUMNS): Point {
  const safeColumns = Math.max(1, Math.floor(columns));
  const safeIndex = Math.max(0, Math.floor(index));
  const column = safeIndex % safeColumns;
  const row = Math.floor(safeIndex / safeColumns);
  return {
    x: CANVAS_ORIGIN + column * CANVAS_COLUMN_WIDTH,
    y: CANVAS_ORIGIN + row * CANVAS_ROW_HEIGHT,
  };
}

/** Deterministic layout for a document that arrived without view positions. */
export function layoutForNodes(nodes: readonly Node[], columns?: number): Record<NodeId, Point> {
  const layout: Record<NodeId, Point> = {};
  nodes.forEach((node, index) => {
    layout[node.id] = columns === undefined ? positionForIndex(index) : positionForIndex(index, columns);
  });
  return layout;
}

const GENERATED_ID = /^(?:node|edge)-(\d+)$/;

/**
 * Highest counter the numeric generator will use.
 *
 * Kept far below `Number.MAX_SAFE_INTEGER` so `counter + 1` is always exact. A document inside the
 * contract limits holds at most 25,000 identifiers, so the bounded searches below always terminate.
 */
export const MAX_GENERATED_COUNTER = 9_000_000_000_000_000;

/** Upper bound on probes per scheme, comfortably above the contract's 25,000-identifier maximum. */
const MAX_ID_PROBES = 200_000;

/** Suffix used once the numeric space is exhausted or unusable; the numeric scheme cannot produce it. */
const UNSTRUCTURED_INFIX = "u";

/** A generated identifier together with the counter that produced it. */
export interface GeneratedId {
  readonly id: string;
  readonly counter: number;
}

/**
 * Highest generated-id counter already present, so new ids never collide with loaded ones.
 *
 * Only suffixes that are safe integers at or below [`MAX_GENERATED_COUNTER`] are adopted. A valid opaque
 * identifier such as `node-9007199254740992` is therefore ignored rather than treated as a number:
 * at that magnitude `counter + 1 === counter`, which is exactly how id generation used to stall.
 */
export function counterFromDocument(document: Graph): number {
  let counter = 0;
  const ids: string[] = [
    ...document.nodes.map((node) => node.id),
    ...document.edges.map((edge) => edge.id),
  ];
  for (const id of ids) {
    const digits = GENERATED_ID.exec(id)?.[1];
    if (digits === undefined || digits.length > 16) {
      continue;
    }
    const value = Number.parseInt(digits, 10);
    if (Number.isSafeInteger(value) && value > counter && value <= MAX_GENERATED_COUNTER) {
      counter = value;
    }
  }
  return counter;
}

/**
 * Produces a free identifier for `prefix` without ever interpreting a loaded identifier as an
 * incrementable number.
 *
 * The numeric search is bounded and provably sufficient: at most `taken` candidates can be occupied, so
 * among any `taken + 1` consecutive candidates one is free. If the numeric space is exhausted or unsafe,
 * a suffix the numeric scheme can never produce is used instead. The function never loops unbounded,
 * never overflows a safe integer and never reuses a loaded identifier.
 *
 * # Throws
 *
 * Never for a document inside the contract limits; the final `throw` exists so a future limit change
 * fails loudly rather than looping or emitting a duplicate.
 */
export function nextGeneratedId(
  prefix: "node" | "edge",
  isTaken: (candidate: string) => boolean,
  startCounter: number,
): GeneratedId {
  const safeStart = Number.isSafeInteger(startCounter)
    ? Math.min(Math.max(0, startCounter), MAX_GENERATED_COUNTER)
    : 0;
  let counter = safeStart;

  for (let probe = 0; probe < MAX_ID_PROBES; probe += 1) {
    if (counter >= MAX_GENERATED_COUNTER) {
      break;
    }
    counter += 1;
    const candidate = `${prefix}-${counter}`;
    if (!isTaken(candidate)) {
      return { id: candidate, counter };
    }
  }

  for (let probe = 1; probe <= MAX_ID_PROBES; probe += 1) {
    const candidate = `${prefix}-${UNSTRUCTURED_INFIX}${probe}`;
    if (!isTaken(candidate)) {
      return { id: candidate, counter };
    }
  }

  throw new Error(`could not allocate a free ${prefix} identifier within ${MAX_ID_PROBES} probes`);
}

/** Builds editor state from a contract document, assigning deterministic positions. */
export function createEditorState(graph: Graph): EditorState {
  return {
    document: graph,
    layout: layoutForNodes(graph.nodes),
    selectedNodeId: null,
    past: [],
    future: [],
    counter: counterFromDocument(graph),
    notice: null,
  };
}

/**
 * Converts editor state back to a contract document.
 *
 * Positions and selection are dropped: they were never part of the document.
 */
export function toGraph(state: EditorState): Graph {
  return state.document;
}

/** Looks up a node by id. */
export function findNode(document: Graph, id: NodeId): Node | undefined {
  return document.nodes.find((node) => node.id === id);
}

/** Display label for a kind. */
export function kindLabel(kind: NodeKind): string {
  return NODE_KIND_LABELS[kind];
}

/** Edges whose source or target is `id`. */
export function edgesTouching(document: Graph, id: NodeId): readonly Edge[] {
  return document.edges.filter((edge) => edge.source === id || edge.target === id);
}

/**
 * Deterministic benchmark seed: `nodeCount` service nodes wired in a `calls` chain.
 *
 * All nodes are `service` and every edge is `calls`, which the v0 relationship matrix permits, so the
 * seed is a contract-valid graph shape. It exists to exercise rendering scale, not to model a system.
 */
export function createSeededGraph(nodeCount: number): Graph {
  const count = Math.max(0, Math.floor(nodeCount));
  const nodes: Node[] = [];
  const edges: Edge[] = [];
  for (let index = 0; index < count; index += 1) {
    const ordinal = index + 1;
    nodes.push({
      id: `node-${ordinal}`,
      kind: "service",
      label: `Service ${ordinal}`,
      configuration: { replicas: 1 },
    });
  }
  for (let index = 0; index < count - 1; index += 1) {
    edges.push({
      id: `edge-${index + 1}`,
      source: `node-${index + 1}`,
      target: `node-${index + 2}`,
      relationship: "calls" satisfies Relationship,
    });
  }
  return {
    schema_version: SCHEMA_VERSION,
    graph_id: "graph-benchmark",
    revision: INITIAL_REVISION,
    nodes,
    edges,
    provenance: { note: "Generated benchmark seed. Deterministic; not measured data." },
  };
}
