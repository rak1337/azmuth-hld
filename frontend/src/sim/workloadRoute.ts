import { validAdmissionTarget, validFailover, withFailover } from './workloadWiring';
import type { Graph, Workload } from '@azmuth-hld/contracts';
import { flowPath as declaredPath, hasFlowHop } from './flowWiring';

/** Keep the chosen prefix and destination; never introduce a disconnected hop. */
export function routeVia(graph: Graph, workload: Workload, hop: number, next: string): Workload | null {
  if (!Number.isInteger(hop) || hop < 0 || hop >= workload.path.length - 1) return null;
  const prefix = workload.path.slice(0, hop + 1);
  const destination = workload.path.at(-1)!;
  if (prefix.includes(next) && next !== destination || !hasFlowHop(graph, prefix.at(-1), next)) return null;
  if (next === workload.path[hop+1] && workload.path.every((id,index,path) => graph.nodes.some(node => node.id === id) && (index === 0 || hasFlowHop(graph, path[index-1], id)))) return workload;
  const suffix = declaredPath(graph.nodes.filter(node => !prefix.includes(node.id) || node.id === destination), graph.edges, next, workload.path.at(-1)!);
  if (!suffix) return null;
  const path = [...prefix, ...suffix.nodeIds];
  if (path.length > 64) return null;
  return pruneRoute(graph,workload,path);
}

/** Add an actual response hop; never invent a return edge or caller reservation. */
export function returnToEntry(graph: Graph, workload: Workload): Workload | null {
  const entry = workload.path[0];
  const end = workload.path.at(-1);
  if (!entry || !end || entry === end || workload.path.length >= 64 || !hasFlowHop(graph, end, entry)) return null;
  const path = [...workload.path,entry];
  return pruneRoute(graph,{ ...workload,cache_rules:workload.cache_rules?.map(rule => ({ ...rule,hit_return_to:undefined })) },path);
}

function pruneRoute(graph:Graph,workload:Workload,path:string[]):Workload {
  const failover=(workload.failover ?? []).filter(rule => validFailover(graph,{ ...workload,path },rule));
  const nodes=[...path,...failover.map(rule => rule.backup)];
  const database=graph.nodes.some(node => node.kind==='database' && nodes.includes(node.id));
  const keyed=database || workload.cache_rules?.some(rule => rule.capacity_entries!=null && path.slice(0,-1).includes(rule.node_id));
  return withFailover({ ...workload,path,physical_read_quorum:path.at(-1)===workload.path.at(-1) && path.at(-2)===workload.path.at(-2) && path.filter(id => id===path.at(-2)).length===1 ? workload.physical_read_quorum : undefined,consumer_redelivery:path.at(-2)===workload.async_handoff && graph.nodes.some(node => node.id===path.at(-1) && node.kind==='worker') ? workload.consumer_redelivery : undefined,consumer_visibility_ms:path.at(-2)===workload.async_handoff && graph.nodes.some(node => node.id===path.at(-1) && node.kind==='worker') ? workload.consumer_visibility_ms : undefined,consumer_ack_timeout_ms:path.at(-2)===workload.async_handoff && graph.nodes.some(node => node.id===path.at(-1) && node.kind==='worker') ? workload.consumer_ack_timeout_ms : undefined,consumer_ack_delay_ms:path.at(-2)===workload.async_handoff && graph.nodes.some(node => node.id===path.at(-1) && node.kind==='worker') ? workload.consumer_ack_delay_ms : undefined,backpressure:workload.backpressure?.filter(target => validAdmissionTarget(graph,{ path },target)),synchronous_callers:workload.synchronous_callers?.filter(id => path.slice(0,-1).includes(id) && (path.filter(candidate => candidate === id).length === 1 || path[0] === id && path.at(-1) === id && path.filter(candidate => candidate === id).length === 2)),sharded:database ? workload.sharded : false,partition_key:keyed ? workload.partition_key : undefined,partition_key_space:keyed ? workload.partition_key_space : undefined,partition_hot_key_permille:keyed ? workload.partition_hot_key_permille : undefined,read_consistency:graph.edges.some(edge => edge.relationship==='replicates_to' && nodes.includes(edge.target)) ? workload.read_consistency : undefined,cache_rules:workload.cache_rules?.filter(rule => path.slice(0,-1).includes(rule.node_id)) },failover);
}
