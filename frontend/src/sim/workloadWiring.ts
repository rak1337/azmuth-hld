import { withCacheAcceptance } from './cacheAcceptance';
import { hasFlowHop } from './flowWiring';
import type { Graph, Workload, FailoverRule } from '@azmuth-hld/contracts';
type Wiring=Pick<Workload,'path' | 'cache_rules' | 'failover' | 'physical_read_quorum'>;
/** Possible branch pairs; only real graph edges may be offered or executed. */
export function workloadHops(workload:Wiring):{ from:string;to:string }[] {
  const choices=(node:string) => [node,...(workload.failover ?? []).filter(rule => rule.primary===node).map(rule => rule.backup)];
  const pairs=workload.path.slice(0,-1).flatMap((node,index) => choices(node).flatMap(from => choices(workload.path[index+1]!).map(to => ({ from,to }))));
  pairs.push(...(workload.cache_rules ?? []).flatMap(rule => rule.hit_return_to ? choices(rule.hit_return_to).map(to => ({ from:rule.node_id,to })) : []));
  const caller=workload.path.at(-2);
  if (caller) pairs.push(...(workload.physical_read_quorum?.targets ?? []).map(to => ({from:caller,to})));
  return pairs.filter((pair,index,all) => all.findIndex(item => item.from===pair.from && item.to===pair.to)===index);
}
export function validFailover(graph:Graph,workload:Pick<Workload,'path' | 'operation' | 'read_consistency' | 'read_quorum_copies'>,rule:FailoverRule):boolean {
  const position=workload.path.indexOf(rule.primary);
  const primary=graph.nodes.find(node => node.id===rule.primary);
  const backup=graph.nodes.find(node => node.id===rule.backup);
  if (workload.read_quorum_copies!=null || workload.read_consistency==='primary_at_arrival') {
    const groups=(id:string) => new Set(graph.edges.filter(edge => edge.relationship==='replicates_to' && (edge.source===id || edge.target===id)).map(edge => edge.source===id ? id : edge.source));
    const owners=groups(rule.primary),backups=groups(rule.backup);
    if (owners.size && ![...owners].some(owner => backups.has(owner))) return false;
  }
  return position>0 && workload.path.filter(id => id===rule.primary).length===1 && !workload.path.includes(rule.backup) && primary!=null && backup?.kind===primary.kind && ['service','worker','database'].includes(primary.kind) && !(primary.kind==='database' && workload.operation==='write') && hasFlowHop(graph,workload.path[position-1],rule.backup) && (position===workload.path.length-1 || hasFlowHop(graph,rule.backup,workload.path[position+1]));
}
export function withFailover(workload:Workload,failover:NonNullable<Workload['failover']>):Workload {
  const next={ ...workload,failover };
  const hops=workloadHops(next);
  return withCacheAcceptance({ ...next,broker_restarts:workload.broker_restarts?.filter(window => workload.path.includes(window.node_id)),backpressure:workload.backpressure?.filter(target => workload.path.slice(1).includes(target) && workload.path.filter(id => id===target).length===1),async_handoff:workload.async_handoff && workload.path.slice(1,-1).includes(workload.async_handoff) && workload.path.filter(id => id===workload.async_handoff).length===1 ? workload.async_handoff : undefined,circuit_breakers:workload.circuit_breakers?.filter(rule => workload.path.slice(1).includes(rule.node_id) || failover.some(item => item.backup===rule.node_id)),link_delays:workload.link_delays?.filter(link => hops.some(hop => hop.from===link.from && hop.to===link.to)),outages:workload.outages?.filter(outage => workload.path.includes(outage.node_id) || failover.some(rule => rule.backup===outage.node_id) || workload.replication?.some(rule => rule.primary===outage.node_id || rule.replica===outage.node_id)) },workload);
}
export function withOperation(graph:Graph,workload:Workload,operation:'read' | 'write'):Workload {
  return withCacheAcceptance(withFailover({ ...workload,operation,physical_read_quorum:operation==='read' ? workload.physical_read_quorum : undefined,read_quorum_copies:operation==='read' ? workload.read_quorum_copies : undefined,write_ack_copies:operation==='write' ? workload.write_ack_copies : undefined,retry:operation==='write' ? undefined : workload.retry,read_consistency:operation==='write' ? 'eventual' : workload.read_consistency },(workload.failover ?? []).filter(rule => validFailover(graph,{ ...workload,operation },rule))),workload);
}
function circuitCallers(graph:Graph,workload:Workload,node:string):Set<string> {
  return new Set(workloadHops(workload).filter(hop => hop.to===node && hasFlowHop(graph,hop.from,hop.to)).map(hop => hop.from));
}
/** Synchronize only connected participating boundaries; opt-out and independent callers stay separate. */
export function updateSharedBreakers(graph:Graph,workloads:readonly Workload[],id:string,rules:NonNullable<Workload['circuit_breakers']>):Workload[] {
  let result=workloads.map(workload => workload.id===id ? { ...workload,circuit_breakers:rules } : workload);
  const selected=result.find(workload => workload.id===id);
  if (!selected) return result;
  for (const rule of rules) {
    const callers=circuitCallers(graph,selected,rule.node_id);
    let changed=true;
    while (changed) {
      changed=false;
      for (const workload of result) {
        if (!workload.circuit_breakers?.some(item => item.node_id===rule.node_id)) continue;
        const other=circuitCallers(graph,workload,rule.node_id);
        if (![...other].some(caller => callers.has(caller))) continue;
        for (const caller of other) if (!callers.has(caller)) { callers.add(caller);changed=true; }
      }
    }
    result=result.map(workload => [...circuitCallers(graph,workload,rule.node_id)].some(caller => callers.has(caller)) ? { ...workload,circuit_breakers:workload.circuit_breakers?.map(item => item.node_id===rule.node_id ? { ...item,failure_threshold:rule.failure_threshold,cooldown_ms:rule.cooldown_ms } : item) } : workload);
  }
  return result;
}
export function joinSharedBreakers(graph:Graph,active:readonly Workload[],incoming:Workload):Workload {
  return { ...incoming,circuit_breakers:incoming.circuit_breakers?.map(rule => {
    const callers=circuitCallers(graph,incoming,rule.node_id);
    const owner=active.find(workload => workload.circuit_breakers?.some(item => item.node_id===rule.node_id) && [...circuitCallers(graph,workload,rule.node_id)].some(caller => callers.has(caller)))?.circuit_breakers?.find(item => item.node_id===rule.node_id);
    return owner ? { ...rule,failure_threshold:owner.failure_threshold,cooldown_ms:owner.cooldown_ms } : rule;
  }) };
}

/** Admission waits require a unique destination visit and a worker-owning sender. */
export function validAdmissionTarget(graph:Graph,workload:Pick<Workload,'path'>,target:string):boolean {
  const position=workload.path.indexOf(target);
  return position>0 && workload.path.filter(id => id===target).length===1 && graph.nodes.some(node => node.id===workload.path[position-1] && (node.kind==='service' || node.kind==='worker'));
}

/** Changing a read guarantee removes backups that would bypass its declared group. */
export function withReadPolicy(graph:Graph,workload:Workload):Workload {
  return withFailover(workload,(workload.failover ?? []).filter(rule => validFailover(graph,workload,rule)));
}
