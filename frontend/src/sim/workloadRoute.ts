import type { Graph, Workload } from '@azmuth-hld/contracts';
import { declaredPath } from '../graph/declaredPath';

/** Keep the chosen prefix and destination; never introduce a disconnected hop. */
export function routeVia(graph: Graph, workload: Workload, hop: number, next: string): Workload | null {
  if (!Number.isInteger(hop) || hop < 0 || hop >= workload.path.length - 1) return null;
  const prefix = workload.path.slice(0, hop + 1);
  if (prefix.includes(next) || !graph.edges.some(edge => edge.source === prefix.at(-1) && edge.target === next)) return null;
  const suffix = declaredPath(graph.nodes.filter(node => !prefix.includes(node.id)), graph.edges, next, workload.path.at(-1)!);
  if (!suffix) return null;
  const path = [...prefix, ...suffix.nodeIds];
  if (path.length > 64) return null;
  return { ...workload, path,
    cache_rules: workload.cache_rules?.filter(rule => path.slice(0,-1).includes(rule.node_id)),
    outages: workload.outages?.filter(outage => path.includes(outage.node_id)),
    link_delays: workload.link_delays?.filter(link => path.some((id,index) => id === link.from && path[index + 1] === link.to) || workload.cache_rules?.some(rule => path.slice(0,-1).includes(rule.node_id) && rule.node_id === link.from && rule.hit_return_to === link.to)),
  };
}
