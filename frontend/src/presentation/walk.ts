/**
 * Walking a document one component at a time.
 *
 * The order is derived, never listed, and it is derived from the architecture rather than from pixels: a
 * component's place in the walk is its family's tier first — clients, edge, routing, compute, data,
 * messaging, machine learning, containers — and then its vertical position within that tier, which is the
 * order a reader's eye takes through the drawing. A card dragged somewhere else does not change where it
 * sits in the walk, and the same document always walks the same way.
 *
 * Each step carries what the step needs to be read on its own: the component, its family, the
 * relationships that arrive and leave *with the other end's label*, and the configuration the document
 * declares. Nothing here reads a run. A step is a statement about the document, and the run's own figures
 * are added by the card that renders it, from the simulation context, so the two can never disagree.
 */

import type { Edge, Graph, Node, NodeId } from "@azmuth-hld/contracts";

import { FAMILY_LABELS, familyOf, NODE_FAMILIES, type NodeFamily } from "../graph/families";
import type { Point } from "../graph/model";
import { NODE_KIND_CAPTIONS, RELATIONSHIP_LABELS } from "../graph/model";

/** One relationship as a card states it: the relationship, and the component at the other end, by name. */
export interface WalkRelationship {
  readonly edgeId: string;
  readonly relationship: string;
  /** The other end's label, or its identifier when the document does not declare it. */
  readonly otherLabel: string;
  readonly otherId: NodeId;
}

/** One component, and everything a presentation card says about it. */
export interface WalkStep {
  readonly node: Node;
  /** Position in the walk, counted from one, which is what the card prints. */
  readonly ordinal: number;
  readonly family: NodeFamily;
  readonly familyLabel: string;
  readonly kindCaption: string;
  /** Relationships that arrive at this component. */
  readonly incoming: readonly WalkRelationship[];
  /** Relationships that leave this component. */
  readonly outgoing: readonly WalkRelationship[];
  /**
   * Every configuration key the document declares for this component, as neutral labels.
   *
   * Read generically rather than through a known key list, because a loaded architecture may declare keys
   * this editor's own forms do not offer. A value that is present is shown as text; nothing is invented for
   * a key that is absent.
   */
  readonly configuration: readonly { readonly key: string; readonly value: string }[];
}

/** One configuration value as text. Booleans read as words because a `true` on a card is not a label. */
function formatConfigurationValue(value: unknown): string {
  if (typeof value === "boolean") {
    return value ? "yes" : "no";
  }
  if (typeof value === "number") {
    return String(value);
  }
  if (typeof value === "string") {
    return value.replace(/_/g, " ");
  }
  return "declared";
}

/** Configuration keys in the contract's own order, so two documents do not present the same keys differently. */
const CONFIGURATION_ORDER = [
  "role",
  "engine",
  "storage_class",
  "record_type",
  "identity_protocol",
  "orchestrator",
  "os_family",
  "runtime",
  "search_engine",
  "accelerator",
  "vector_metric",
  "waf_mode",
  "eviction",
  "ordering",
  "algorithm",
  "replicas",
  "concurrency",
  "shards",
  "partitions",
  "dimensions",
  "epochs",
  "max_batch_size",
  "node_count",
  "memory_mb",
  "retention_days",
  "tokens_per_second_limit",
  "ttl_seconds",
  "tls_termination",
  "sticky_sessions",
] as const;

/** Configuration as neutral labels, in a stable order, with anything unknown after the known keys. */
export function configurationOf(node: Node): readonly { readonly key: string; readonly value: string }[] {
  const entries = Object.entries(node.configuration as Record<string, unknown>).filter(
    ([, value]) => value !== undefined && value !== null,
  );
  const rank = (key: string): number => {
    const index = CONFIGURATION_ORDER.indexOf(key as (typeof CONFIGURATION_ORDER)[number]);
    return index === -1 ? CONFIGURATION_ORDER.length : index;
  };
  return entries
    .sort(([left], [right]) => rank(left) - rank(right) || left.localeCompare(right))
    .map(([key, value]) => ({ key: key.replace(/_/g, " "), value: formatConfigurationValue(value) }));
}

/**
 * The document's components in walk order.
 *
 * Family tier, then vertical position, then horizontal position, then document order. The last tiebreak is
 * what makes the order total: two components in the same tier at the same position still walk in the order
 * the document declares them.
 */
export function walkOrder(graph: Graph, layout: Readonly<Record<NodeId, Point>>): readonly NodeId[] {
  const tierOf = (node: Node): number => NODE_FAMILIES.indexOf(familyOf(node.kind));
  const documentIndex = new Map(graph.nodes.map((node, index) => [node.id, index]));
  return [...graph.nodes]
    .sort((left, right) => {
      const byTier = tierOf(left) - tierOf(right);
      if (byTier !== 0) {
        return byTier;
      }
      const byRow = (layout[left.id]?.y ?? 0) - (layout[right.id]?.y ?? 0);
      if (byRow !== 0) {
        return byRow;
      }
      const byColumn = (layout[left.id]?.x ?? 0) - (layout[right.id]?.x ?? 0);
      if (byColumn !== 0) {
        return byColumn;
      }
      return (documentIndex.get(left.id) ?? 0) - (documentIndex.get(right.id) ?? 0);
    })
    .map((node) => node.id);
}

/** Every step of the walk, in order. */
export function walkSteps(graph: Graph, layout: Readonly<Record<NodeId, Point>>): readonly WalkStep[] {
  const byId = new Map(graph.nodes.map((node) => [node.id, node]));
  const labelOf = (id: NodeId): string => byId.get(id)?.label ?? id;

  const relationshipsInto = new Map<NodeId, WalkRelationship[]>();
  const relationshipsOutOf = new Map<NodeId, WalkRelationship[]>();
  const push = (map: Map<NodeId, WalkRelationship[]>, id: NodeId, entry: WalkRelationship): void => {
    const list = map.get(id);
    if (list === undefined) {
      map.set(id, [entry]);
    } else {
      list.push(entry);
    }
  };

  for (const edge of graph.edges) {
    push(relationshipsOutOf, edge.source, entryFor(edge, edge.target, labelOf(edge.target)));
    push(relationshipsInto, edge.target, entryFor(edge, edge.source, labelOf(edge.source)));
  }

  return walkOrder(graph, layout).map((id, index) => {
    const node = byId.get(id);
    if (node === undefined) {
      // Unreachable: `walkOrder` only returns identifiers it found in the document.
      throw new Error(`walk order named ${id}, which the document does not declare`);
    }
    const family = familyOf(node.kind);
    return {
      node,
      ordinal: index + 1,
      family,
      familyLabel: FAMILY_LABELS[family],
      kindCaption: NODE_KIND_CAPTIONS[node.kind],
      incoming: relationshipsInto.get(id) ?? [],
      outgoing: relationshipsOutOf.get(id) ?? [],
      configuration: configurationOf(node),
    };
  });
}

/** One relationship as the card states it. */
function entryFor(edge: Edge, otherId: NodeId, otherLabel: string): WalkRelationship {
  return { edgeId: edge.id, relationship: RELATIONSHIP_LABELS[edge.relationship], otherId, otherLabel };
}

/**
 * The step after `current`, wrapping at the end.
 *
 * Wrapping is deliberate: a walk of eight components that stops dead at the eighth makes the reader restart
 * it, and there is no cost to continuing.
 */
export function nextStepIndex(current: number, total: number): number {
  if (total <= 0) {
    return 0;
  }
  return (current + 1) % total;
}

/** The step before `current`, wrapping at the start. */
export function previousStepIndex(current: number, total: number): number {
  if (total <= 0) {
    return 0;
  }
  return (current - 1 + total) % total;
}
