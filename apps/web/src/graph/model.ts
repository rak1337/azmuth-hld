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

import type {
  Edge,
  EdgeBehavior,
  Graph,
  Node,
  NodeConfiguration,
  NodeId,
  NodeKind,
  Relationship,
} from "@azmuth-hld/contracts";
// The contract's runtime enumerations. Imported as values, not restated: see `NODE_KINDS` below.
import { NODE_KINDS, RELATIONSHIPS } from "@azmuth-hld/contracts";
import type { IconName } from "@azmuth-hld/ui";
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

/** An edge identifier, derived from the contract type so this module needs no extra import. */
export type EdgeId = Edge["id"];

/** Identifier used for a document that the editor created rather than loaded. */
export const UNTITLED_GRAPH_ID = "graph-untitled";

/** Initial revision marker for a document the editor created. */
export const INITIAL_REVISION = "rev-0001";

/**
 * Every node kind and relationship the contract declares, in wire order.
 *
 * Re-exported from the generated contracts package rather than written here. The previous
 * hand-written list of seven kinds typechecked — `satisfies readonly NodeKind[]` proves each entry is
 * valid, not that none is missing — and the palette silently drifted from the vocabulary. The list now
 * has exactly one source: the schema the Rust types generate.
 *
 * `graph/kinds.drift.test.ts` holds this list, the contract's own enumeration and the palette's family
 * partition to each other, so the drift cannot come back silently.
 */
export { NODE_KINDS, RELATIONSHIPS };

/** Human-readable kind names. The canvas, tree and inspector always render kind as text. */
export const NODE_KIND_LABELS: Record<NodeKind, string> = {
  service: "Service",
  worker: "Worker",
  database: "Database",
  cache: "Cache",
  queue: "Queue",
  load_balancer: "Load balancer",
  external: "External",
  // GRAPH-003 regenerated NodeKind with the 0.2.0 vocabulary; these entries exist so this exhaustive
  // map stays total. Presentation for the new kinds belongs to UI-004.
  dns: "DNS",
  cdn: "CDN",
  waf: "WAF",
  network_load_balancer: "Network load balancer",
  application_load_balancer: "Application load balancer",
  api_gateway: "API gateway",
  reverse_proxy: "Reverse proxy",
  serverless_function: "Serverless function",
  container_platform: "Container platform",
  virtual_machine: "Virtual machine",
  search_index: "Search index",
  object_storage: "Object storage",
  data_warehouse: "Data warehouse",
  time_series_store: "Time-series store",
  vector_store: "Vector store",
  event_stream: "Event stream",
  pub_sub_topic: "Pub/sub topic",
  model_inference: "Model inference",
  embedding_service: "Embedding service",
  training_job: "Training job",
  web_client: "Web client",
  mobile_client: "Mobile client",
  external_system: "External system",
  identity_provider: "Identity provider",
  region: "Region",
  availability_zone: "Availability zone",
  virtual_network: "Virtual network",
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
  // GRAPH-003 made this map total again. Only the 0.1.0 keys this editor already understands are
  // listed for the new kinds; the 0.2.0 keys (`role`, `shards`, `record_type`, ...) are not in
  // `ConfigKey`, so offering them is UI-004's work. Rust remains authoritative either way.
  dns: [],
  cdn: [],
  waf: [],
  network_load_balancer: ["algorithm"],
  application_load_balancer: ["algorithm"],
  api_gateway: [],
  reverse_proxy: [],
  serverless_function: [],
  container_platform: [],
  virtual_machine: [],
  search_index: [],
  object_storage: [],
  data_warehouse: ["engine"],
  time_series_store: ["replicas"],
  vector_store: [],
  event_stream: [],
  pub_sub_topic: [],
  model_inference: [],
  embedding_service: [],
  training_job: [],
  web_client: [],
  mobile_client: [],
  external_system: [],
  identity_provider: [],
  region: [],
  availability_zone: [],
  virtual_network: [],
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

/**
 * What is selected. A union rather than a nullable node id, because an edge is a first-class thing to
 * select now: the inspector edits whichever kind is selected.
 */
export type Selection =
  | { readonly kind: "node"; readonly id: NodeId }
  | { readonly kind: "edge"; readonly id: EdgeId };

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
  /** Selected node or edge. View state: never part of the document and never undoable. */
  readonly selection: Selection | null;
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
    selection: null,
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

/**
 * Short kind caption used on the canvas card.
 *
 * The tree and the inspector use the full name; the card has one line for the caption and its badge, so
 * `load_balancer` is shortened there. It is a caption, never the contract's kind name.
 */
export const NODE_KIND_CAPTIONS: Record<NodeKind, string> = {
  service: "Service",
  worker: "Worker",
  database: "Database",
  cache: "Cache",
  queue: "Queue",
  load_balancer: "Balancer",
  external: "External",
  // GRAPH-003 additions; see the note on NODE_KIND_LABELS.
  dns: "DNS",
  cdn: "CDN",
  waf: "WAF",
  network_load_balancer: "L4 balancer",
  application_load_balancer: "L7 balancer",
  api_gateway: "Gateway",
  reverse_proxy: "Proxy",
  serverless_function: "Function",
  container_platform: "Cluster",
  virtual_machine: "VM",
  search_index: "Search",
  object_storage: "Objects",
  data_warehouse: "Warehouse",
  time_series_store: "Time series",
  vector_store: "Vectors",
  event_stream: "Stream",
  pub_sub_topic: "Topic",
  model_inference: "Inference",
  embedding_service: "Embeddings",
  training_job: "Training",
  web_client: "Web",
  mobile_client: "Mobile",
  external_system: "External",
  identity_provider: "Identity",
  region: "Region",
  availability_zone: "Zone",
  virtual_network: "Network",
};

/** Icon per node kind. One icon set, one concept per icon; the kind name is always rendered as text too. */
export const NODE_KIND_ICONS: Record<NodeKind, IconName> = {
  service: "service",
  worker: "worker",
  database: "database",
  cache: "cache",
  queue: "queue",
  load_balancer: "load_balancer",
  external: "external",
  // GRAPH-003 additions reuse the existing icon set; no icon is invented in packages/ui here.
  dns: "link",
  cdn: "grid",
  waf: "alert",
  network_load_balancer: "load_balancer",
  application_load_balancer: "load_balancer",
  api_gateway: "link",
  reverse_proxy: "link",
  serverless_function: "service",
  container_platform: "grid",
  virtual_machine: "service",
  search_index: "list",
  object_storage: "folder",
  data_warehouse: "database",
  time_series_store: "database",
  vector_store: "database",
  event_stream: "queue",
  pub_sub_topic: "queue",
  model_inference: "sliders",
  embedding_service: "sliders",
  training_job: "sliders",
  web_client: "external",
  mobile_client: "external",
  external_system: "external",
  identity_provider: "check",
  region: "grid",
  availability_zone: "grid",
  virtual_network: "grid",
};

/**
 * Colour token per node kind.
 *
 * The value is a custom-property name, not a colour: the palette lives in `packages/ui/src/tokens.css`,
 * which is the only file allowed to hold a colour literal. GRAPH-003 kinds reuse the 0.1.0 tokens until
 * UI-004 defines per-kind ones, so no undefined custom property is referenced.
 */
export const NODE_KIND_COLOR_VAR: Record<NodeKind, string> = {
  service: "--color-kind-service",
  worker: "--color-kind-worker",
  database: "--color-kind-database",
  cache: "--color-kind-cache",
  queue: "--color-kind-queue",
  load_balancer: "--color-kind-load_balancer",
  external: "--color-kind-external",
  dns: "--color-kind-load_balancer",
  cdn: "--color-kind-load_balancer",
  waf: "--color-kind-load_balancer",
  network_load_balancer: "--color-kind-load_balancer",
  application_load_balancer: "--color-kind-load_balancer",
  api_gateway: "--color-kind-load_balancer",
  reverse_proxy: "--color-kind-load_balancer",
  serverless_function: "--color-kind-service",
  container_platform: "--color-kind-worker",
  virtual_machine: "--color-kind-service",
  search_index: "--color-kind-database",
  object_storage: "--color-kind-database",
  data_warehouse: "--color-kind-database",
  time_series_store: "--color-kind-database",
  vector_store: "--color-kind-database",
  event_stream: "--color-kind-queue",
  pub_sub_topic: "--color-kind-queue",
  model_inference: "--color-kind-service",
  embedding_service: "--color-kind-service",
  training_job: "--color-kind-service",
  web_client: "--color-kind-external",
  mobile_client: "--color-kind-external",
  external_system: "--color-kind-external",
  identity_provider: "--color-kind-external",
  region: "--color-kind-worker",
  availability_zone: "--color-kind-worker",
  virtual_network: "--color-kind-worker",
};

/** Colour token carrying the soft background for a kind. */
export const NODE_KIND_SOFT_VAR: Record<NodeKind, string> = {
  service: "--color-kind-service-soft",
  worker: "--color-kind-worker-soft",
  database: "--color-kind-database-soft",
  cache: "--color-kind-cache-soft",
  queue: "--color-kind-queue-soft",
  load_balancer: "--color-kind-load_balancer-soft",
  external: "--color-kind-external-soft",
  dns: "--color-kind-load_balancer-soft",
  cdn: "--color-kind-load_balancer-soft",
  waf: "--color-kind-load_balancer-soft",
  network_load_balancer: "--color-kind-load_balancer-soft",
  application_load_balancer: "--color-kind-load_balancer-soft",
  api_gateway: "--color-kind-load_balancer-soft",
  reverse_proxy: "--color-kind-load_balancer-soft",
  serverless_function: "--color-kind-service-soft",
  container_platform: "--color-kind-worker-soft",
  virtual_machine: "--color-kind-service-soft",
  search_index: "--color-kind-database-soft",
  object_storage: "--color-kind-database-soft",
  data_warehouse: "--color-kind-database-soft",
  time_series_store: "--color-kind-database-soft",
  vector_store: "--color-kind-database-soft",
  event_stream: "--color-kind-queue-soft",
  pub_sub_topic: "--color-kind-queue-soft",
  model_inference: "--color-kind-service-soft",
  embedding_service: "--color-kind-service-soft",
  training_job: "--color-kind-service-soft",
  web_client: "--color-kind-external-soft",
  mobile_client: "--color-kind-external-soft",
  external_system: "--color-kind-external-soft",
  identity_provider: "--color-kind-external-soft",
  region: "--color-kind-worker-soft",
  availability_zone: "--color-kind-worker-soft",
  virtual_network: "--color-kind-worker-soft",
};

/** Human-readable relationship names, for the canvas, the tree and the inspector. */
export const RELATIONSHIP_LABELS: Record<Relationship, string> = {
  calls: "calls",
  reads_from: "reads from",
  writes_to: "writes to",
  publishes_to: "publishes to",
  consumes_from: "consumes from",
  routes_to: "routes to",
  // GRAPH-003 regenerated Relationship with the 0.2.0 vocabulary; these entries exist so this
  // exhaustive map stays total. Presentation for the new relationships belongs to UI-004.
  resolves_to: "resolves to",
  replicates_to: "replicates to",
  shards_to: "shards to",
  streams_to: "streams to",
  indexes: "indexes",
  authenticates_with: "authenticates with",
  observes: "observes",
  serves_from: "serves from",
  embeds_into: "embeds into",
};

/**
 * Order attempted when a connection is drawn without the user naming a relationship.
 *
 * Only the *preference* is authored here; the membership is the contract's, so a relationship added by
 * a future vocabulary change is attempted rather than silently unreachable. `routes_to` leads because
 * a drawn line into a distributor is a route, and the 0.2.0 order is kept after it.
 */
export const RELATIONSHIP_PREFERENCE: readonly Relationship[] = [
  "routes_to",
  ...RELATIONSHIPS.filter((relationship) => relationship !== "routes_to"),
];

/** Display label for a relationship. */
export function relationshipLabel(relationship: Relationship): string {
  return RELATIONSHIP_LABELS[relationship];
}

/** Every behaviour key in contract v0. */
export const BEHAVIOR_KEYS = ["timeout_ms", "retries", "backoff_ms", "concurrency", "payload_bytes"] as const;

/** A behaviour key of the v0 contract. */
export type BehaviorKey = (typeof BEHAVIOR_KEYS)[number];

/**
 * Inclusive bounds for behaviour keys, mirroring crates/domain/src/config.rs.
 *
 * `payload_bytes` is a decimal string on the wire because it may exceed JavaScript's safe integer
 * range, so it is bounded in digits rather than compared as a number here.
 */
export const BEHAVIOR_BOUNDS = {
  timeout_ms: { min: 1, max: 3_600_000 },
  retries: { min: 0, max: 100 },
  backoff_ms: { min: 0, max: 60_000 },
  concurrency: { min: 1, max: 1_000_000 },
} as const satisfies Record<string, { readonly min: number; readonly max: number }>;

/** Values the inspector may propose for edge behaviour. `null` clears the key. */
export type EdgeBehaviorInput = Partial<Record<BehaviorKey, string | number | null>>;

/** Human-readable behaviour key names. */
export const BEHAVIOR_LABELS: Record<BehaviorKey, string> = {
  timeout_ms: "Timeout (ms)",
  retries: "Retries",
  backoff_ms: "Backoff (ms)",
  concurrency: "Max in flight",
  payload_bytes: "Payload (bytes)",
};

/** The kind of a node, or `undefined` when it is not in the document. */
export function kindOf(document: Graph, id: NodeId): NodeKind | undefined {
  return document.nodes.find((node) => node.id === id)?.kind;
}

/** Display label for an edge, naming both ends by node label. */
export function edgeLabel(document: Graph, edge: Edge): string {
  const source = findNode(document, edge.source)?.label ?? edge.source;
  const target = findNode(document, edge.target)?.label ?? edge.target;
  return `${source} ${relationshipLabel(edge.relationship)} ${target}`;
}

/** Looks up an edge by id. */
export function findEdge(document: Graph, id: EdgeId): Edge | undefined {
  return document.edges.find((edge) => edge.id === id);
}

/** Renders the configured badge for a node, or `null` when it declares nothing. */
export function configurationBadge(node: Node): string | null {
  const configuration = node.configuration;
  // Contract v0 serializes an unset optional as absent or null depending on the producer, so both are
  // treated as "not declared" rather than rendering the word null.
  if (configuration.replicas != null) {
    return configuration.replicas === 1 ? "1 replica" : `${String(configuration.replicas)} replicas`;
  }
  if (configuration.concurrency != null) {
    return `conc ${String(configuration.concurrency)}`;
  }
  if (configuration.engine != null) {
    return configuration.engine;
  }
  if (configuration.eviction != null) {
    return `evict ${configuration.eviction}`;
  }
  if (configuration.ordering != null) {
    return configuration.ordering;
  }
  if (configuration.algorithm != null) {
    return configuration.algorithm.replace(/_/g, " ");
  }
  return null;
}

/** Contract behaviour of an edge, defaulted so callers never handle `undefined`. */
export function behaviorOf(edge: Edge): EdgeBehavior {
  return edge.behavior ?? {};
}
