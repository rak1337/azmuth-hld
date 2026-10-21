import { withCacheAcceptance } from '../cacheAcceptance';
import type { CacheRule,Workload,Graph } from '@azmuth-hld/contracts';

function adopt(rule:CacheRule,shared:CacheRule | undefined):CacheRule {
  if (!shared || rule.capacity_entries==null && shared.capacity_entries==null) return rule;
  return { ...rule,capacity_entries:shared.capacity_entries ?? undefined,ttl_ms:shared.capacity_entries!=null ? shared.ttl_ms ?? undefined : undefined,write_policy:shared.capacity_entries!=null ? shared.write_policy : undefined,hit_permille:shared.capacity_entries!=null ? 0 : shared.hit_permille };
}
/** Contents and capacity are physical shared assumptions; participation and hit returns stay local. */
export function updateSharedCaches(active:readonly Workload[],id:string,rules:CacheRule[],graph?:Graph):Workload[] {
  return active.map(workload => workload.id===id ? { ...workload,cache_rules:rules } : { ...workload,cache_rules:workload.cache_rules?.map(rule => adopt(rule,rules.find(item => item.node_id===rule.node_id))) }).map(workload => retainKeys(withCacheAcceptance(workload,active.find(item => item.id===workload.id)),graph));
}
export function joinSharedCaches(active:readonly Workload[],incoming:Workload,graph?:Graph):Workload {
  return retainKeys(withCacheAcceptance({ ...incoming,cache_rules:incoming.cache_rules?.map(rule => adopt(rule,active.flatMap(workload => workload.cache_rules ?? []).find(item => item.node_id===rule.node_id))) },incoming),graph);
}

function retainKeys(workload:Workload,graph:Graph | undefined):Workload {
  if (!graph || workload.cache_rules?.some(rule => rule.capacity_entries!=null) || graph.nodes.some(node => node.kind==='database' && (workload.path.includes(node.id) || workload.failover?.some(rule => rule.backup===node.id)))) return workload;
  return { ...workload,partition_key:undefined,partition_key_space:undefined,partition_hot_key_permille:undefined };
}
