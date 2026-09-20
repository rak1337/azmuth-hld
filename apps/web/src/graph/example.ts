/**
 * The built-in example: a web service topology.
 *
 * Eight nodes and ten edges, chosen to exercise fan-out, a shared dependency (`primary` is written by
 * both `api` and `worker`) and two in-degree-zero ingress nodes (`cdn`, `lb`), which is what makes a
 * bottleneck interesting once UI-003 can run a model.
 *
 * Every triple is permitted by the matrix generated from the Rust rule, and the surface still submits
 * this document to the authoritative validator before it applies it: being built here is not evidence
 * that it is valid.
 */

import type { Edge, Graph, Node, NodeId, Relationship } from "@azmuth-hld/contracts";

import { INITIAL_REVISION, SCHEMA_VERSION } from "./model";

/** Identifier of the example document. */
export const EXAMPLE_GRAPH_ID = "graph-web-service-example";

/** Label shown on the surface when the example is loaded. */
export const EXAMPLE_GRAPH_LABEL = "Web service example";

interface ExampleEdge {
  readonly id: string;
  readonly source: NodeId;
  readonly target: NodeId;
  readonly relationship: Relationship;
}

const NODES: readonly Node[] = [
  { id: "cdn", kind: "external", label: "Edge CDN", configuration: {} },
  {
    id: "lb",
    kind: "load_balancer",
    label: "Edge load balancer",
    configuration: { algorithm: "round_robin" },
  },
  { id: "api", kind: "service", label: "Application tier", configuration: { replicas: 3 } },
  { id: "cache", kind: "cache", label: "Session cache", configuration: { eviction: "lru" } },
  { id: "primary", kind: "database", label: "Primary database", configuration: { engine: "postgres" } },
  { id: "replica", kind: "database", label: "Read replica", configuration: { engine: "postgres" } },
  { id: "queue", kind: "queue", label: "Job queue", configuration: { ordering: "fifo" } },
  { id: "worker", kind: "worker", label: "Background worker", configuration: { concurrency: 4 } },
];

const EDGES: readonly ExampleEdge[] = [
  { id: "edge-lb-api", source: "lb", target: "api", relationship: "routes_to" },
  { id: "edge-cdn-api", source: "cdn", target: "api", relationship: "calls" },
  { id: "edge-api-cache", source: "api", target: "cache", relationship: "reads_from" },
  { id: "edge-api-primary", source: "api", target: "primary", relationship: "reads_from" },
  { id: "edge-api-primary-write", source: "api", target: "primary", relationship: "writes_to" },
  { id: "edge-api-replica", source: "api", target: "replica", relationship: "reads_from" },
  { id: "edge-api-queue", source: "api", target: "queue", relationship: "publishes_to" },
  { id: "edge-worker-queue", source: "worker", target: "queue", relationship: "consumes_from" },
  { id: "edge-worker-primary", source: "worker", target: "primary", relationship: "writes_to" },
  { id: "edge-worker-cache", source: "worker", target: "cache", relationship: "reads_from" },
];

/**
 * The example document.
 *
 * Note the two edges between `api` and `primary`: they carry different relationships, which the
 * contract permits — the duplicate rule is about the same ordered *pair plus relationship*, not about
 * the pair alone. See `edgeAddRefusal` in the reducer.
 */
export function exampleGraph(): Graph {
  return {
    schema_version: SCHEMA_VERSION,
    graph_id: EXAMPLE_GRAPH_ID,
    revision: INITIAL_REVISION,
    nodes: NODES.map((node) => ({ ...node, configuration: { ...node.configuration } })),
    edges: EDGES.map((edge): Edge => ({ ...edge })),
    provenance: {},
  };
}
