import type { RunSettings } from '../runInputs';
import type { SimulationReport } from '../types';
import { supportsOutcomeComparison } from './outcomeComparison';
import { workloadFailureComparison } from './workloadFailureComparison';
type CacheEvidence=NonNullable<SimulationReport['stations'][number]['cache']>;
export interface CacheCapacityComparison {
  before:CacheEvidence;
  after:CacheEvidence;
  workloads:{ id:string;description:string }[];
}

/** Double one cache's shared logical key capacity, without changing its CPU workers or policies. */
export function largerCacheTrial(settings:RunSettings,stationId:string):RunSettings | null {
  const owners=(settings.workloads ?? []).flatMap(workload => workload.cache_rules ?? []).filter(rule => rule.node_id===stationId);
  const capacity=owners[0]?.capacity_entries;
  if (capacity==null || !Number.isSafeInteger(capacity) || capacity<1 || capacity*2>10000 || owners.some(rule => rule.capacity_entries!==capacity)) return null;
  return { ...settings,workloads:settings.workloads!.map(workload => workload.cache_rules?.some(rule => rule.node_id===stationId) ? { ...workload,cache_rules:workload.cache_rules.map(rule => rule.node_id===stationId ? { ...rule,capacity_entries:capacity*2 } : rule) } : workload) };
}

/** Refuse comparisons from partial windows, changed policies, missing counters or unequal traffic cohorts. */
export function cacheCapacityComparison(current:SimulationReport,previous:SimulationReport | null,stationId:string):CacheCapacityComparison | null {
  if (!previous || !supportsOutcomeComparison(previous) || !supportsOutcomeComparison(current) || previous.covered_ms!==current.covered_ms) return null;
  const before=previous.stations.find(station => station.station_id===stationId)?.cache;
  const after=current.stations.find(station => station.station_id===stationId)?.cache;
  if (!before || !after || !Number.isSafeInteger(before.capacity_entries) || before.capacity_entries<1 || after.capacity_entries>10000 || after.capacity_entries!==before.capacity_entries*2) return null;
  if (previous.covered_ms!==Math.min(previous.model.run.duration_ms,previous.model.run.max_sim_time_ms) || current.covered_ms!==Math.min(current.model.run.duration_ms,current.model.run.max_sim_time_ms)) return null;
  const rules=(report:SimulationReport) => (report.model.run.workloads ?? []).flatMap(workload => workload.cache_rules ?? []).filter(rule => rule.node_id===stationId);
  const oldRules=rules(previous),newRules=rules(current);
  if (!oldRules.length || oldRules.length!==newRules.length || oldRules.some(rule => rule.capacity_entries!==before.capacity_entries) || newRules.some(rule => rule.capacity_entries!==after.capacity_entries)) return null;
  if (oldRules.some(rule => rule.ttl_ms!=null) && (before.expired==null || after.expired==null) || oldRules.some(rule => rule.write_policy==='write_through') && (!before.write_through || !after.write_through)) return null;
  const normalized={ ...current.model,run:{ ...current.model.run,workloads:current.model.run.workloads?.map(workload => ({ ...workload,cache_rules:workload.cache_rules?.map(rule => rule.node_id===stationId ? { ...rule,capacity_entries:before.capacity_entries } : rule) })) } };
  if (JSON.stringify(previous.model)!==JSON.stringify(normalized)) return null;
  const a=previous.workloads ?? [],b=current.workloads ?? [];
  const declared=previous.model.run.workloads ?? [];
  if (!a.length || a.length!==b.length || a.length!==declared.length || new Set(a.map(item => item.id)).size!==a.length || new Set(b.map(item => item.id)).size!==b.length) return null;
  const workloads:CacheCapacityComparison['workloads']=[];
  for (const workload of a) {
    const next=b.find(item => item.id===workload.id);
    if (!next || !declared.some(item => item.id===workload.id) || workload.ingress_arrivals<=0 || workload.ingress_arrivals!==next.ingress_arrivals) return null;
    const p95=(item:typeof workload) => item.end_to_end_latency.status==='available' ? `${item.end_to_end_latency.p95_ms} ms` : 'unavailable';
    workloads.push({ id:workload.id,description:`${workload.id}: completed ${workload.completed} → ${next.completed}, rejected ${workload.rejected} → ${next.rejected}, active ${workload.in_system} → ${next.in_system}; completed-request p95 ${p95(workload)} → ${p95(next)}. ${workloadFailureComparison(workload,next,['previous run','current run'])}` });
  }
  return { before,after,workloads };
}
