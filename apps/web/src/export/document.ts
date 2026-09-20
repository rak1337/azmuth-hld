/**
 * The document as contract JSON.
 *
 * Export is where view state leaks into a document most easily, because the object the editor holds and
 * the object the contract describes look alike. This module therefore does not serialise what it is
 * given: it **projects** it, field by field, through the contract's own property set. A `position`, an
 * `x`/`y`, a `layout`, a `selected` flag, or anything else a future editor change hangs off a node is
 * dropped by construction rather than by remembering to delete it, and `export/document.test.ts` proves
 * that by smuggling one of each into a node and asserting none survives.
 *
 * The projection is also checked in the other direction. `Node` in the contract carries `parent_id`,
 * `source_refs` and `technology` as well as the four fields the editor's own cards use, and 32 of the 149
 * nodes in the six KNOW-002 architectures declare `parent_id`. A projection that quietly omitted them
 * would export a document that says less than the one it exported, so the test asserts every property
 * the schema declares for a node, an edge and a document is either carried or explicitly dropped.
 *
 * The output is canonical: fixed key order, two-space indent, a trailing newline. The same document
 * always produces the same bytes, which is what lets a share link and a file agree.
 */

import type {
  Edge,
  EdgeBehavior,
  Graph,
  Node,
  NodeConfiguration,
  Provenance,
  SourceRef,
} from "@azmuth-hld/contracts";

/** Keys the contract declares for a node that this projection deliberately does not write. */
export const NODE_KEYS_NOT_EXPORTED: readonly { readonly key: string; readonly why: string }[] = [];

/** Keys the contract declares for an edge that this projection deliberately does not write. */
export const EDGE_KEYS_NOT_EXPORTED: readonly { readonly key: string; readonly why: string }[] = [];

/** Keys the contract declares for a document that this projection deliberately does not write. */
export const GRAPH_KEYS_NOT_EXPORTED: readonly { readonly key: string; readonly why: string }[] = [];

/** Keys the contract declares for provenance that this projection deliberately does not write. */
export const PROVENANCE_KEYS_NOT_EXPORTED: readonly { readonly key: string; readonly why: string }[] = [];

/**
 * One node, with only the fields the contract declares.
 *
 * Written out rather than spread. A spread would also carry a view field that happened to be attached to
 * the object; the compiler, not a reviewer, is what should fail when the contract grows a node field.
 */
function projectNode(node: Node): Node {
  const projected: Node = {
    id: node.id,
    kind: node.kind,
    label: node.label,
    configuration: projectConfiguration(node.configuration),
  };
  if (node.parent_id != null) {
    projected.parent_id = node.parent_id;
  }
  if (node.source_refs != null && node.source_refs.length > 0) {
    projected.source_refs = node.source_refs.map(projectSourceRef);
  }
  if (node.technology != null) {
    projected.technology = node.technology;
  }
  return projected;
}

/** One source record, copied field by field so nothing but the contract's own keys is written. */
function projectSourceRef(ref: SourceRef): SourceRef {
  const projected: SourceRef = { kind: ref.kind, reference: ref.reference };
  if (ref.title != null) {
    projected.title = ref.title;
  }
  if (ref.accessed != null) {
    projected.accessed = ref.accessed;
  }
  return projected;
}

/**
 * Every configuration key the contract declares, in the order the schema lists them.
 *
 * Held as a literal tuple so the editor can iterate it without importing a 132 kB schema into the browser
 * bundle. `export/document.test.ts` imports the schema and asserts this tuple equals
 * `$defs.NodeConfiguration.properties`, so a key added to the contract fails a test here rather than
 * disappearing from every export.
 */
export const CONFIGURATION_KEYS = [
  "accelerator",
  "algorithm",
  "concurrency",
  "dimensions",
  "engine",
  "epochs",
  "eviction",
  "identity_protocol",
  "max_batch_size",
  "memory_mb",
  "node_count",
  "orchestrator",
  "ordering",
  "os_family",
  "partitions",
  "record_type",
  "replicas",
  "retention_days",
  "role",
  "runtime",
  "search_engine",
  "shards",
  "sticky_sessions",
  "storage_class",
  "tls_termination",
  "tokens_per_second_limit",
  "ttl_seconds",
  "vector_metric",
  "waf_mode",
] as const;

/** Every edge-behaviour key the contract declares. Checked against the schema the same way. */
export const BEHAVIOR_EXPORT_KEYS = [
  "timeout_ms",
  "retries",
  "backoff_ms",
  "concurrency",
  "payload_bytes",
] as const;

/** A node's configuration, key by key, with unset keys omitted rather than written as `null`. */
function projectConfiguration(configuration: NodeConfiguration): NodeConfiguration {
  const source = configuration as Record<string, unknown>;
  const projected: Record<string, unknown> = {};
  for (const key of CONFIGURATION_KEYS) {
    const value = source[key];
    if (value !== undefined && value !== null) {
      projected[key] = value;
    }
  }
  return projected as NodeConfiguration;
}

/** Edge behaviour, sent only when the edge declares something. */
function projectBehavior(behavior: EdgeBehavior | undefined): EdgeBehavior | undefined {
  if (behavior === undefined) {
    return undefined;
  }
  const source = behavior as Record<string, unknown>;
  const projected: Record<string, unknown> = {};
  for (const key of BEHAVIOR_EXPORT_KEYS) {
    const value = source[key];
    if (value !== undefined && value !== null) {
      projected[key] = value;
    }
  }
  return Object.keys(projected).length === 0 ? undefined : (projected as EdgeBehavior);
}

/** One edge, with only the fields the contract declares. */
function projectEdge(edge: Edge): Edge {
  const behavior = projectBehavior(edge.behavior);
  return {
    id: edge.id,
    source: edge.source,
    target: edge.target,
    relationship: edge.relationship,
    ...(behavior === undefined ? {} : { behavior }),
  };
}

/**
 * Provenance, which is contract data and is therefore carried through rather than dropped.
 *
 * Every key is optional in the contract, so each is written only when it carries something. That keeps the
 * projection idempotent — projecting a projected document yields the same bytes — which is what lets a
 * share link and a file agree and lets a round trip be an equality rather than an approximation.
 */
function projectProvenance(provenance: Graph["provenance"]): Provenance {
  const projected: Provenance = {};
  const sources = (provenance.sources ?? []).map(projectSourceRef);
  if (sources.length > 0) {
    projected.sources = sources;
  }
  if (provenance.note != null) {
    projected.note = provenance.note;
  }
  if (provenance.recorded_at != null) {
    projected.recorded_at = provenance.recorded_at;
  }
  return projected;
}

/**
 * The document with every field the contract does not declare removed.
 *
 * No layout position appears here and none can: there is no code path from this function to
 * `EditorState.layout`, and the projection writes only keys it names.
 */
export function projectDocument(graph: Graph): Graph {
  return {
    schema_version: graph.schema_version,
    graph_id: graph.graph_id,
    revision: graph.revision,
    nodes: graph.nodes.map(projectNode),
    edges: graph.edges.map(projectEdge),
    provenance: projectProvenance(graph.provenance),
  };
}

/** The document as canonical JSON: fixed key order, two-space indent, trailing newline. */
export function documentJson(graph: Graph): string {
  return `${JSON.stringify(projectDocument(graph), null, 2)}\n`;
}

/**
 * Characters a file name stem may not carry.
 *
 * A dot is excluded as well as the separators, so `a/../b` cannot contribute a path segment and a document
 * identifier can never add a second extension.
 */
const UNSAFE_FILENAME = /[^\w-]+/g;

/**
 * A deterministic file name for a document.
 *
 * Derived from the document itself — its identifier and revision — so exporting the same document twice
 * produces the same name, and two revisions never overwrite each other silently.
 */
export function documentFileName(graph: Graph, extension: string): string {
  const stem = `${graph.graph_id}-${graph.revision}`.replace(UNSAFE_FILENAME, "-").replace(/^-+|-+$/g, "");
  const bounded = stem.slice(0, 96).replace(/-+$/g, "");
  return `${bounded === "" ? "azmuth-hld-document" : bounded}.${extension}`;
}
