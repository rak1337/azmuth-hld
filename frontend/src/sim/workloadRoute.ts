import type { Graph, Workload } from '@azmuth-hld/contracts';
import { declaredPath } from '../graph/declaredPath';

/** Keep the chosen prefix and destination; never introduce a disconnected hop. */
export function routeVia(graph: Graph, workload: Workload, hop: number, next: string): Workload | null {
  if (!Number.isInteger(hop) || hop < 0 || hop >= workload.path.length - 1) return null;
  const prefix = workload.path.slice(0, hop + 1);
  const destination = workload.path.at(-1)!;
  if (prefix.includes(next) && next !== destination || !graph.edges.some(edge => edge.source === prefix.at(-1) && edge.target === next)) return null;
  if (next === workload.path[hop+1] && workload.path.every((id,index,path) => graph.nodes.some(node => node.id === id) && (index === 0 || graph.edges.some(edge => edge.source === path[index-1] && edge.target === id)))) return workload;
  const suffix = declaredPath(graph.nodes.filter(node => !prefix.includes(node.id) || node.id === destination), graph.edges, next, workload.path.at(-1)!);
  if (!suffix) return null;
  const path = [...prefix, ...suffix.nodeIds];
  if (path.length > 64) return null;
  return { ...workload, path,
    sharded:graph.nodes.some(node => node.kind === "database" && path.includes(node.id)) ? workload.sharded : false,
    read_consistency:graph.edges.some(edge => edge.relationship === "replicates_to" && path.includes(edge.target)) ? workload.read_consistency : undefined,
    partition_key_space:graph.nodes.some(node => node.kind === "database" && path.includes(node.id)) ? workload.partition_key_space : undefined,
    partition_key:graph.nodes.some(node => node.kind === "database" && path.includes(node.id)) ? workload.partition_key : undefined,
    cache_rules: workload.cache_rules?.filter(rule => path.slice(0,-1).includes(rule.node_id)),
    outages: workload.outages?.filter(outage => path.includes(outage.node_id)),
    link_delays: workload.link_delays?.filter(link => path.some((id,index) => id === link.from && path[index + 1] === link.to) || workload.cache_rules?.some(rule => path.slice(0,-1).includes(rule.node_id) && rule.node_id === link.from && rule.hit_return_to === link.to)),
  };
}

/** Add an actual response hop; never invent a return edge or caller reservation. */
export function returnToEntry(graph: Graph, workload: Workload): Workload | null {
  const entry = workload.path[0];
  const end = workload.path.at(-1);
  if (!entry || !end || entry === end || workload.path.length >= 64 || !graph.edges.some(edge => edge.source === end && edge.target === entry)) return null;
  const path = [...workload.path,entry];
  return { ...workload,path,
    cache_rules:workload.cache_rules?.map(rule => ({ ...rule,hit_return_to:undefined })),
    link_delays:workload.link_delays?.filter(link => path.some((id,index) => id === link.from && path[index+1] === link.to)),
  };
}
