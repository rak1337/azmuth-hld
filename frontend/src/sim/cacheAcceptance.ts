import type { Workload } from '@azmuth-hld/contracts';

/** Cache write policy owns producer acceptance; consumer ACK policy belongs only to queue delivery. */
export function withCacheAcceptance(workload:Workload,previous:Workload=workload):Workload {
  const cache=workload.operation==='write' ? workload.cache_rules?.find(rule => rule.write_policy==='write_back' && rule.capacity_entries!=null && workload.path.slice(0,-1).includes(rule.node_id)) : undefined;
  const wasCache=(previous.cache_rules ?? []).some(rule => rule.node_id===workload.async_handoff);
  if (cache) return { ...workload,async_handoff:cache.node_id,consumer_ack_delay_ms:undefined,consumer_ack_timeout_ms:undefined,consumer_visibility_ms:undefined,consumer_redelivery:undefined };
  return wasCache ? { ...workload,async_handoff:undefined } : workload;
}
