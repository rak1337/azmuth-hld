import type { Edge, Node } from "@azmuth-hld/contracts";

/** A directed chain of relationships in the document, not an observed request route. */
export interface DeclaredPath {
  readonly nodeIds: readonly string[];
  readonly edges: readonly Edge[];
}

/** One first-discovered parent in a shortest directed reachability tree. */
export interface ReachableComponent {
  readonly nodeId: string;
  readonly parentId: string;
  readonly edge: Edge;
}

/** Components grouped by directed hop count from a start, with each ID listed at most once. */
export function declaredLevels(nodes: readonly Node[], edges: readonly Edge[], startId: string): readonly (readonly ReachableComponent[])[] {
  const ids = new Set(nodes.map((node) => node.id));
  if (!ids.has(startId)) return [];
  const outgoing = new Map<string, Edge[]>();
  for (const edge of edges) {
    if (!ids.has(edge.source) || !ids.has(edge.target)) continue;
    const list = outgoing.get(edge.source) ?? [];
    list.push(edge);
    outgoing.set(edge.source, list);
  }

  const visited = new Set([startId]);
  const levels: ReachableComponent[][] = [];
  let frontier = [startId];
  while (frontier.length > 0) {
    const next: string[] = [];
    const level: ReachableComponent[] = [];
    for (const parentId of frontier) {
      for (const edge of outgoing.get(parentId) ?? []) {
        if (visited.has(edge.target)) continue;
        visited.add(edge.target);
        next.push(edge.target);
        level.push({ nodeId: edge.target, parentId, edge });
      }
    }
    if (level.length > 0) levels.push(level);
    frontier = next;
  }
  return levels;
}

/** Shortest hop chain, with document order breaking ties. Invalid endpoints never enter the result. */
export function declaredPath(
  nodes: readonly Node[],
  edges: readonly Edge[],
  startId: string,
  endId: string,
): DeclaredPath | null {
  const ids = new Set(nodes.map((node) => node.id));
  if (!ids.has(startId) || !ids.has(endId)) return null;
  if (startId === endId) return { nodeIds: [startId], edges: [] };

  const outgoing = new Map<string, Edge[]>();
  for (const edge of edges) {
    if (!ids.has(edge.source) || !ids.has(edge.target)) continue;
    const list = outgoing.get(edge.source) ?? [];
    list.push(edge);
    outgoing.set(edge.source, list);
  }

  const queue = [startId];
  const previous = new Map<string, Edge>();
  const visited = new Set([startId]);
  for (let index = 0; index < queue.length; index += 1) {
    const at = queue[index];
    if (at === undefined) break;
    for (const edge of outgoing.get(at) ?? []) {
      if (visited.has(edge.target)) continue;
      visited.add(edge.target);
      previous.set(edge.target, edge);
      if (edge.target === endId) {
        const route: Edge[] = [];
        let cursor = endId;
        while (cursor !== startId) {
          const hop = previous.get(cursor);
          if (hop === undefined) return null;
          route.push(hop);
          cursor = hop.source;
        }
        route.reverse();
        return { nodeIds: [startId, ...route.map((hop) => hop.target)], edges: route };
      }
      queue.push(edge.target);
    }
  }
  return null;
}
