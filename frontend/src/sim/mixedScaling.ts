import { supportsOutcomeComparison } from './comparisons/outcomeComparison';
import { workloadFailureComparison } from './comparisons/workloadFailureComparison';
import type { Graph } from '@azmuth-hld/contracts';
import { simulate, type SimulationAttempt } from './client';
import { toRunInputs, type RunSettings } from './runInputs';

/** Change only one service replica count or worker concurrency; never mutate the drawing. */
export function scalingCandidate(graph:Graph,id:string):Graph | null {
  const node=graph.nodes.find(node => node.id===id);
  if (!node || !['service','worker'].includes(node.kind)) return null;
  const field=node.kind==='service' ? 'replicas' : 'concurrency';
  const before=node.configuration[field] ?? 1;
  if (before<1 || before*2>10000) return null;
  return { ...graph,nodes:graph.nodes.map(item => item.id===id ? { ...item,configuration:{ ...item.configuration,[field]:before*2 } } : item) };
}
export async function runMixedScaling(graph:Graph,settings:RunSettings,id:string,signal:AbortSignal,execute:typeof simulate=simulate):Promise<SimulationAttempt[]> {
  const candidate=scalingCandidate(graph,id);
  if (!candidate || !settings.workloads?.length) throw new Error('Choose a service or worker and at least one saved workload.');
  const results:SimulationAttempt[]=[];
  for (const drawing of [graph,candidate]) {
    if (signal.aborted) break;
    const attempt=await execute({ graph:drawing,run:toRunInputs(settings) },signal);
    if (signal.aborted) break;
    results.push(attempt);
    if (attempt.outcome!=='completed') break;
  }
  return results;
}
interface ScalingOutcome {
  completed:number;rejected:number;active:number;p95:number | null;
  producerAccepted:number | null;producerP95:number | null;
  redeliveries:number | null;acknowledgementTimeouts:number | null;
}
export interface ScalingWorkloadChange {
  id:string;
  failureExplanation:string;
  before:ScalingOutcome;
  after:ScalingOutcome;
}
export interface MixedScalingComparison { verdict:'improved'|'tradeoff'|'no_benefit'; workloads:ScalingWorkloadChange[] }
/** Reject partial coverage or any non-capacity model change before suggesting a benefit. */
export function compareMixedScaling(before:SimulationAttempt | undefined,after:SimulationAttempt | undefined,id:string):MixedScalingComparison | null {
  if (before?.outcome!=='completed' || after?.outcome!=='completed') return null;
  const a=before.report,b=after.report;
  const complete=supportsOutcomeComparison;
  if (!complete(a) || !complete(b) || a.covered_ms<=0 || a.covered_ms!==b.covered_ms) return null;
  const station=a.model.stations.find(item => item.id===id),changed=b.model.stations.find(item => item.id===id);
  if (!station || !changed || !['service','worker'].includes(station.kind) || changed.servers!==station.servers*2) return null;
  const normalized={ ...b.model,stations:b.model.stations.map(item => item.id===id ? { ...item,servers:station.servers } : item) };
  if (JSON.stringify(a.model)!==JSON.stringify(normalized)) return null;
  const previous=a.workloads ?? [],next=b.workloads ?? [];
  if (!previous.length || previous.length!==next.length || new Set(previous.map(item => item.id)).size!==previous.length || new Set(next.map(item => item.id)).size!==next.length) return null;
  const values=(item:typeof previous[number],input:NonNullable<typeof a.model.run.workloads>[number]):ScalingOutcome => ({
    completed:item.completed,rejected:item.rejected,active:item.in_system,
    p95:item.end_to_end_latency.status==='available' ? item.end_to_end_latency.p95_ms : null,
    producerAccepted:item.async_handoff?.accepted ?? null,
    producerP95:item.async_handoff?.producer_ack_latency.status==='available' ? item.async_handoff.producer_ack_latency.p95_ms : null,
    redeliveries:input.consumer_redelivery ? item.async_handoff?.consumer_ack?.redeliveries ?? null : null,
    acknowledgementTimeouts:input.consumer_ack_timeout_ms!=null ? item.async_handoff?.consumer_ack?.timed_out ?? null : null,
  });
  const workloads:ScalingWorkloadChange[]=[];
  for (const item of previous) {
    const other=next.find(candidate => candidate.id===item.id);
    if (!other || item.ingress_arrivals!==other.ingress_arrivals || !item.ingress_arrivals) return null;
    const input=a.model.run.workloads?.find(workload => workload.id===item.id);
    if (!input) return null;
    const first=values(item,input),second=values(other,input);
    if (input.consumer_redelivery && (first.redeliveries===null || second.redeliveries===null) || input.consumer_ack_timeout_ms!=null && (first.acknowledgementTimeouts===null || second.acknowledgementTimeouts===null)) return null;
    workloads.push({ id:item.id,before:first,after:second,failureExplanation:workloadFailureComparison(item,other) });
  }
  // Compare effort per accepted job: scaling may admit more jobs without worsening their retry rate.
  const effortChange=(item:ScalingWorkloadChange,field:'redeliveries'|'acknowledgementTimeouts'):number => {
    const before=item.before[field],after=item.after[field];
    const acceptedBefore=item.before.producerAccepted,acceptedAfter=item.after.producerAccepted;
    if (before===null || after===null || acceptedBefore===null || acceptedAfter===null || acceptedBefore<=0 || acceptedAfter<=0) return 0;
    return after*acceptedBefore-before*acceptedAfter;
  };
  const worse=workloads.some(item => effortChange(item,'redeliveries')>0 || effortChange(item,'acknowledgementTimeouts')>0 || item.after.completed<item.before.completed || item.after.rejected>item.before.rejected || item.after.active>item.before.active || item.before.p95!==null && (item.after.p95===null || item.after.p95>item.before.p95) || item.before.producerAccepted!==null && (item.after.producerAccepted===null || item.after.producerAccepted<item.before.producerAccepted) || item.before.producerP95!==null && (item.after.producerP95===null || item.after.producerP95>item.before.producerP95));
  const better=workloads.some(item => effortChange(item,'redeliveries')<0 || effortChange(item,'acknowledgementTimeouts')<0 || item.after.completed>item.before.completed || item.after.rejected<item.before.rejected || item.after.active<item.before.active || item.after.p95!==null && item.before.p95!==null && item.after.p95<item.before.p95 || item.after.producerAccepted!==null && item.before.producerAccepted!==null && item.after.producerAccepted>item.before.producerAccepted || item.after.producerP95!==null && item.before.producerP95!==null && item.after.producerP95<item.before.producerP95);
  return { verdict:worse ? 'tradeoff' : better ? 'improved' : 'no_benefit',workloads };
}
