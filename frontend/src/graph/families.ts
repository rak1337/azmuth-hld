/**
 * Component families: the tier a component sits in, the colour it carries and the interior it draws.
 *
 * A family is a **view** concept, not contract semantics. The contract says `waf`; this module says
 * "edge, tier 1, shield glyph, edge interior". Nothing here is written into a document, and nothing
 * here overrides Rust validation.
 *
 * Membership is derived, never listed. `FAMILY_OF_KIND` is a `Record<NodeKind, NodeFamily>`, so a kind
 * added to the vocabulary fails typecheck until it is placed, and `FAMILY_MEMBERS` is computed from the
 * same generated `NODE_KINDS` list the palette renders, so a family can never silently lose a member.
 * `graph/kinds.drift.test.ts` asserts the partition covers the contract exactly once.
 */

import type { NodeKind } from "@azmuth-hld/contracts";
import type { IconName } from "@azmuth-hld/ui";

import { NODE_KINDS } from "./model";

/**
 * Every family, in tier order.
 *
 * The order is the left-to-right flow order the layout uses: who asks, what faces the network, what
 * distributes, what computes, what stores, what carries messages, what learns. Containers are drawn
 * last because they contain rather than serve, and keeping them out of the flow keeps a region from
 * looking like a stage a request passes through.
 */
export const NODE_FAMILIES = [
  "clients",
  "edge",
  "routing",
  "compute",
  "data",
  "messaging",
  "machine_learning",
  "containers",
] as const;

/** One family. */
export type NodeFamily = (typeof NODE_FAMILIES)[number];

/** Human-readable family name, as it appears in the palette heading. */
export const FAMILY_LABELS: Record<NodeFamily, string> = {
  clients: "Client and identity",
  edge: "Edge",
  routing: "Routing",
  compute: "Compute",
  data: "Data",
  messaging: "Messaging",
  machine_learning: "Machine learning",
  containers: "Containers",
};

/** One line saying what the family does, so a palette heading is never a bare label. */
export const FAMILY_NOTES: Record<NodeFamily, string> = {
  clients: "Outside the modelled boundary, or the identity it authenticates against",
  edge: "Faces the network: naming, delivery and filtering",
  routing: "Distributes traffic to what is behind it",
  compute: "Runs the request or the job",
  data: "Holds state that is read and written",
  messaging: "Carries messages between components that do not call each other",
  machine_learning: "Fits or serves a model",
  containers: "Places components in a region, zone or network",
};

/**
 * The family each kind belongs to.
 *
 * Total by construction: a new `NodeKind` fails typecheck here rather than appearing ungrouped in the
 * palette. The placement follows the grouping comments in `backend/domain/src/kinds.rs`, with the
 * contract's combined "edge and routing" section split the way the palette needs it.
 */
export const FAMILY_OF_KIND: Record<NodeKind, NodeFamily> = {
  // Request-serving application components and the outside world.
  service: "compute",
  worker: "compute",
  database: "data",
  cache: "data",
  queue: "messaging",
  load_balancer: "routing",
  external: "clients",
  dns: "edge",
  cdn: "edge",
  waf: "edge",
  network_load_balancer: "routing",
  application_load_balancer: "routing",
  api_gateway: "routing",
  reverse_proxy: "routing",
  serverless_function: "compute",
  container_platform: "compute",
  virtual_machine: "compute",
  search_index: "data",
  object_storage: "data",
  data_warehouse: "data",
  time_series_store: "data",
  vector_store: "data",
  event_stream: "messaging",
  pub_sub_topic: "messaging",
  model_inference: "machine_learning",
  embedding_service: "machine_learning",
  training_job: "machine_learning",
  web_client: "clients",
  mobile_client: "clients",
  external_system: "clients",
  identity_provider: "clients",
  region: "containers",
  availability_zone: "containers",
  virtual_network: "containers",
};

/** The family a kind belongs to. */
export function familyOf(kind: NodeKind): NodeFamily {
  return FAMILY_OF_KIND[kind];
}

/**
 * The kinds in each family, in contract order.
 *
 * Derived from the generated list, so the palette's groups and the contract's vocabulary cannot
 * disagree: a kind that is in the contract is in exactly one group, and a kind that is not in the
 * contract cannot be in any.
 */
/** Every kind the contract places in one family, in contract order. */
function membersOf(family: NodeFamily): readonly NodeKind[] {
  return NODE_KINDS.filter((kind) => FAMILY_OF_KIND[kind] === family);
}

export const FAMILY_MEMBERS = {
  clients: membersOf("clients"),
  edge: membersOf("edge"),
  routing: membersOf("routing"),
  compute: membersOf("compute"),
  data: membersOf("data"),
  messaging: membersOf("messaging"),
  machine_learning: membersOf("machine_learning"),
  containers: membersOf("containers"),
} satisfies Record<NodeFamily, readonly NodeKind[]>;

/** The custom property carrying a family's hue. The literal colour lives in `frontend/ui`. */
export const FAMILY_COLOR_VAR: Record<NodeFamily, string> = {
  clients: "--color-family-clients",
  edge: "--color-family-edge",
  routing: "--color-family-routing",
  compute: "--color-family-compute",
  data: "--color-family-data",
  messaging: "--color-family-messaging",
  machine_learning: "--color-family-machine_learning",
  containers: "--color-family-containers",
};

/** The custom property carrying a family's soft background. */
export const FAMILY_SOFT_VAR: Record<NodeFamily, string> = {
  clients: "--color-family-clients-soft",
  edge: "--color-family-edge-soft",
  routing: "--color-family-routing-soft",
  compute: "--color-family-compute-soft",
  data: "--color-family-data-soft",
  messaging: "--color-family-messaging-soft",
  machine_learning: "--color-family-machine_learning-soft",
  containers: "--color-family-containers-soft",
};

/** The glyph a family's heading and its components carry. */
export const FAMILY_ICON: Record<NodeFamily, IconName> = {
  clients: "browser",
  edge: "shield",
  routing: "split",
  compute: "service",
  data: "database",
  messaging: "queue",
  machine_learning: "model",
  containers: "globe",
};

/**
 * The glyph for one kind.
 *
 * Per kind, not per family: the family hue says which tier a component sits in and the glyph says what
 * it is, so a WAF, a vector store and a training job differ in both. The caption still carries the kind
 * name as text, so neither colour nor glyph is the only cue.
 *
 * **Thirty-four kinds, thirty-four different glyphs.** `external` (0.1.0) and `external_system` (0.2.0)
 * name the same concept — a system outside the modelled boundary — and UI-004 drew both with the globe,
 * so the palette contained two entries a reader could not tell apart. `external` now carries `outbound`
 * (the older generic boundary marker) and `external_system` carries `plug` (a declared integration point
 * on a system someone else runs), which also frees the globe for `region`. `graph/iconography.test.ts`
 * asserts the whole assignment is injective, so a future alias cannot silently reuse a picture.
 */
export const NODE_KIND_ICONS: Record<NodeKind, IconName> = {
  service: "service",
  worker: "worker",
  database: "database",
  cache: "cache",
  queue: "queue",
  load_balancer: "load_balancer",
  external: "outbound",
  dns: "tag",
  cdn: "cloud",
  waf: "shield",
  network_load_balancer: "split",
  application_load_balancer: "shuffle",
  api_gateway: "gateway",
  reverse_proxy: "proxy",
  serverless_function: "function",
  container_platform: "cluster",
  virtual_machine: "vm",
  search_index: "search",
  object_storage: "bucket",
  data_warehouse: "warehouse",
  time_series_store: "timeseries",
  vector_store: "vector",
  event_stream: "stream",
  pub_sub_topic: "broadcast",
  model_inference: "model",
  embedding_service: "embedding",
  training_job: "training",
  web_client: "browser",
  mobile_client: "mobile",
  external_system: "plug",
  identity_provider: "identity",
  region: "globe",
  availability_zone: "zone",
  virtual_network: "network",
};

/** The hue a kind carries, which is its family's. */
export function kindColorVar(kind: NodeKind): string {
  return FAMILY_COLOR_VAR[familyOf(kind)];
}

/** The soft background a kind carries, which is its family's. */
export function kindSoftVar(kind: NodeKind): string {
  return FAMILY_SOFT_VAR[familyOf(kind)];
}

/** A family colour as a `var(...)` reference, for inline custom properties. */
export function familyColorValue(family: NodeFamily): string {
  return `var(${FAMILY_COLOR_VAR[family]})`;
}
