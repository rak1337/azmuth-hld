/**
 * What is inside each kind of component, and what the engine does not report about it.
 *
 * The rule this module exists to enforce: **a gauge the model cannot fill is a lie with a needle on it**.
 * Every figure an interior draws is a field of the run response — a station's reported servers, its
 * live busy count and queue depth from the trace, its aggregate utilisation, its latency distribution,
 * its reported buckets. Where the model reports no such quantity, the interior says so in words, and the
 * words are the engine's own `not_modelled` statements wherever the engine states one.
 *
 * Nothing here is a contract concept. The contract says `vector_store`; this module says "a storage
 * interior, whose request rate the engine does not report as a rate".
 */

import type { NodeKind } from "@azmuth-hld/contracts";

/** One line of an interior: a quantity the engine reports, or a statement that it does not. */
export interface InteriorQuantity {
  readonly key: string;
  readonly label: string;
  /** `reported` draws the figure; `not_modelled` draws the literal words and the reason. */
  readonly source: "reported" | "not_modelled";
  /** Why the model reports nothing, for a `not_modelled` quantity. */
  readonly because?: string;
}

/** The interior a kind draws. Finer than the family: the data family alone has three. */
export const INTERIOR_KINDS = [
  "database",
  "cache",
  "load_balancer",
  "queue",
  "compute",
  "model",
  "storage",
  "boundary",
] as const;

/** One interior. */
export type InteriorKind = (typeof INTERIOR_KINDS)[number];

/**
 * The interior each kind draws.
 *
 * Total by construction: a new `NodeKind` fails typecheck here rather than rendering an empty card, and
 * `interiors.test.ts` asserts the map covers the contract exactly.
 */
export const INTERIOR_OF_KIND: Record<NodeKind, InteriorKind> = {
  service: "compute",
  worker: "compute",
  database: "database",
  cache: "cache",
  queue: "queue",
  load_balancer: "load_balancer",
  external: "boundary",
  dns: "boundary",
  cdn: "boundary",
  waf: "boundary",
  network_load_balancer: "load_balancer",
  application_load_balancer: "load_balancer",
  api_gateway: "load_balancer",
  reverse_proxy: "load_balancer",
  serverless_function: "compute",
  container_platform: "compute",
  virtual_machine: "compute",
  search_index: "storage",
  object_storage: "storage",
  data_warehouse: "database",
  time_series_store: "database",
  vector_store: "storage",
  event_stream: "queue",
  pub_sub_topic: "queue",
  model_inference: "model",
  embedding_service: "model",
  training_job: "model",
  web_client: "boundary",
  mobile_client: "boundary",
  external_system: "boundary",
  identity_provider: "boundary",
  region: "boundary",
  availability_zone: "boundary",
  virtual_network: "boundary",
};

/** The interior a kind draws. */
export function interiorOf(kind: NodeKind): InteriorKind {
  return INTERIOR_OF_KIND[kind];
}

/** Human-readable name of an interior, used as the card's interior heading. */
export const INTERIOR_LABELS: Record<InteriorKind, string> = {
  database: "Durable state",
  cache: "In-memory state",
  load_balancer: "Distributor",
  queue: "Message channel",
  compute: "Serving process",
  model: "Model runtime",
  storage: "Index or object store",
  boundary: "Boundary pass-through",
};

/**
 * The engine's own exclusions, quoted.
 *
 * These strings are the response's `not_modelled` statements. They are repeated here so an interior can
 * carry the reason beside the figure it is missing, and `interiors.test.ts` asserts the response in a
 * recorded run actually contains them: a reason that is not the engine's is not evidence.
 */
export const ENGINE_EXCLUSIONS = {
  cache: "cache hit ratio and eviction are not modelled",
  database: "database internals and replication lag are not modelled",
  roundTrip: "network round-trip time between stations is not modelled",
  autoscaling: "autoscaling is not modelled",
} as const;

/**
 * The quantities each interior is asked for, in the order they are drawn.
 *
 * Every entry marked `not_modelled` is a quantity the packet names for that family and the engine does
 * not report. A family with nothing missing simply lists fewer entries: nothing is padded to make an
 * interior look fuller than the response behind it.
 */
export const INTERIOR_QUANTITIES: Record<InteriorKind, readonly InteriorQuantity[]> = {
  database: [
    { key: "connections", label: "Connections in use", source: "not_modelled", because: ENGINE_EXCLUSIONS.database },
    { key: "replication_lag", label: "Replication lag", source: "not_modelled", because: ENGINE_EXCLUSIONS.database },
    {
      key: "shard_load",
      label: "Shard load",
      source: "not_modelled",
      because: "the model declares no shard count and reports no per-shard load",
    },
  ],
  cache: [
    { key: "hit_ratio", label: "Hit and miss counts", source: "not_modelled", because: ENGINE_EXCLUSIONS.cache },
    { key: "evictions", label: "Evictions", source: "not_modelled", because: ENGINE_EXCLUSIONS.cache },
    {
      key: "memory_pressure",
      label: "Memory pressure",
      source: "not_modelled",
      because: "the model gives a cache no memory size, so it has no pressure to report",
    },
  ],
  load_balancer: [
    {
      key: "target_share",
      label: "Per-target share",
      source: "not_modelled",
      because: "the model splits equally across a station's successors, but the response reports no per-target share",
    },
    {
      key: "target_health",
      label: "Target health",
      source: "not_modelled",
      because: "the model declares no health check, so a target is never removed from the split",
    },
  ],
  queue: [
    { key: "consumer_lag", label: "Consumer lag", source: "not_modelled", because: "the model has no consumer offset, so it reports no lag" },
    {
      key: "partition_spread",
      label: "Partition spread",
      source: "not_modelled",
      because: "the model declares no partitions, so it reports no spread across them",
    },
  ],
  compute: [
    {
      key: "autoscaling",
      label: "Autoscaling",
      source: "not_modelled",
      because: ENGINE_EXCLUSIONS.autoscaling,
    },
  ],
  model: [
    {
      key: "batch",
      label: "Batch occupancy",
      source: "not_modelled",
      because: "the model serves one request per server, with no batch to occupy",
    },
    {
      key: "tokens",
      label: "Tokens per second",
      source: "not_modelled",
      because: "a run declares a service time in milliseconds, not a token rate",
    },
    {
      key: "queue_wait",
      label: "Queue wait",
      source: "not_modelled",
      because: "the response reports a station's service latency, not the time a request spent waiting",
    },
  ],
  storage: [
    {
      key: "request_rate",
      label: "Request rate",
      source: "not_modelled",
      because: "the response reports arrivals as a count over the window, never as a rate",
    },
  ],
  boundary: [
    { key: "round_trip", label: "Network round-trip time", source: "not_modelled", because: ENGINE_EXCLUSIONS.roundTrip },
  ],
};

/**
 * The engine's own statement that a cache's hit ratio is not modelled must be present in a real response.
 *
 * Exported so the test can assert the quoted reason exists in a recorded response rather than trusting
 * this file's prose.
 */
export const QUOTED_EXCLUSIONS: readonly string[] = [...new Set(Object.values(ENGINE_EXCLUSIONS))];
