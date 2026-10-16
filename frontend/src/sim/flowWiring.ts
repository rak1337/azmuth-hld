import { REVERSED_FLOW_RELATIONSHIPS, NON_REQUEST_RELATIONSHIPS, type Edge, type Graph, type Node } from '@azmuth-hld/contracts';
import { declaredPath } from '../graph/declaredPath';

/** Infrastructure wires are not application-request paths. Generated rules come from Rust. */
export function isRequestRelationship(relationship: string): boolean {
  return !(NON_REQUEST_RELATIONSHIPS as readonly string[]).includes(relationship);
}
/** Rust owns traffic direction; document arrows and saved edges stay unchanged. */
export function flowEndpoints(edge: Pick<Edge, 'source' | 'target' | 'relationship'>): { from: string; to: string } {
  return (REVERSED_FLOW_RELATIONSHIPS as readonly string[]).includes(edge.relationship)
    ? { from: edge.target, to: edge.source } : { from: edge.source, to: edge.target };
}
export function flowEdges(edges: readonly Edge[]): Edge[] {
  return edges.filter(edge => isRequestRelationship(edge.relationship)).map(edge => { const { from, to } = flowEndpoints(edge); return from === edge.source ? edge : { ...edge, source: from, target: to }; });
}
export function hasFlowHop(graph: Pick<Graph, 'edges'>, from: string | undefined, to: string | undefined): boolean {
  return graph.edges.some(edge => { if (!isRequestRelationship(edge.relationship)) return false; const hop = flowEndpoints(edge); return hop.from === from && hop.to === to; });
}
/** Shortest traffic path with original document edges for transport and export. */
export function flowPath(nodes: readonly Node[], edges: readonly Edge[], start: string, end: string) {
  const path = declaredPath(nodes, flowEdges(edges), start, end);
  if (!path) return null;
  const original = new Map(edges.map(edge => [edge.id, edge]));
  return { ...path, edges: path.edges.map(edge => original.get(edge.id)!) };
}

/** Use the drawn subscription wire in reverse for actual message delivery. */
export function flowPolyline<T>(edge: Pick<Edge, 'source' | 'target' | 'relationship'>, points: readonly T[]): readonly T[] {
  return flowEndpoints(edge).from === edge.source ? points : [...points].reverse();
}
