import type { Graph, Workload, FailoverRule } from '@azmuth-hld/contracts';
type Wiring=Pick<Workload,'path' | 'cache_rules' | 'failover'>;
/** Possible branch pairs; only real graph edges may be offered or executed. */
export function workloadHops(workload:Wiring):{ from:string;to:string }[] {
  const choices=(node:string) => [node,...(workload.failover ?? []).filter(rule => rule.primary===node).map(rule => rule.backup)];
  const pairs=workload.path.slice(0,-1).flatMap((node,index) => choices(node).flatMap(from => choices(workload.path[index+1]!).map(to => ({ from,to }))));
  pairs.push(...(workload.cache_rules ?? []).flatMap(rule => rule.hit_return_to ? choices(rule.hit_return_to).map(to => ({ from:rule.node_id,to })) : []));
  return pairs.filter((pair,index,all) => all.findIndex(item => item.from===pair.from && item.to===pair.to)===index);
}
export function validFailover(graph:Graph,workload:Pick<Workload,'path' | 'operation'>,rule:FailoverRule):boolean {
  const position=workload.path.indexOf(rule.primary);
  const primary=graph.nodes.find(node => node.id===rule.primary);
  const backup=graph.nodes.find(node => node.id===rule.backup);
  return position>0 && workload.path.filter(id => id===rule.primary).length===1 && !workload.path.includes(rule.backup) && primary!=null && backup?.kind===primary.kind && ['service','worker','database'].includes(primary.kind) && !(primary.kind==='database' && workload.operation==='write') && graph.edges.some(edge => edge.source===workload.path[position-1] && edge.target===rule.backup) && (position===workload.path.length-1 || graph.edges.some(edge => edge.source===rule.backup && edge.target===workload.path[position+1]));
}
export function withFailover(workload:Workload,failover:NonNullable<Workload['failover']>):Workload {
  const next={ ...workload,failover };
  const hops=workloadHops(next);
  return { ...next,link_delays:workload.link_delays?.filter(link => hops.some(hop => hop.from===link.from && hop.to===link.to)),outages:workload.outages?.filter(outage => workload.path.includes(outage.node_id) || failover.some(rule => rule.backup===outage.node_id)) };
}
export function withOperation(graph:Graph,workload:Workload,operation:'read' | 'write'):Workload {
  return withFailover({ ...workload,operation,retry:operation==='write' ? undefined : workload.retry,read_consistency:operation==='write' ? 'eventual' : workload.read_consistency },(workload.failover ?? []).filter(rule => validFailover(graph,{ ...workload,operation },rule)));
}
