import type { Workload } from '@azmuth-hld/contracts';
import type { RunSettings } from '../runInputs';
import type { SimulationReport } from '../types';
import { supportsOutcomeComparison } from './outcomeComparison';
import { withCacheAcceptance } from '../cacheAcceptance';

function converted(workloads:readonly Workload[],stationId:string):Workload[] | null {
  const participants=workloads.filter(workload => workload.cache_rules?.some(rule => rule.node_id===stationId));
  if (!participants.some(workload => workload.operation==='write') || participants.some(workload => {
    const rule=workload.cache_rules!.find(rule => rule.node_id===stationId)!;
    return rule.capacity_entries==null || rule.write_policy!=='write_through' || workload.operation==='write' && (workload.async_handoff!=null || workload.cache_rules?.some(rule => rule.node_id!==stationId && rule.write_policy==='write_back'));
  })) return null;
  return workloads.map(workload => participants.includes(workload) ? withCacheAcceptance({ ...workload,cache_rules:workload.cache_rules!.map(rule => rule.node_id===stationId ? { ...rule,write_policy:'write_back' } : rule) },workload) : workload);
}

/** Change shared write policy and its necessary cache acceptance point, retaining all other inputs. */
export function writeBackTrial(settings:RunSettings,stationId:string):RunSettings | null {
  const workloads=converted(settings.workloads ?? [],stationId);
  return workloads ? { ...settings,workloads } : null;
}
const stable=(value:unknown):string => JSON.stringify(value,(_key,item:unknown) => item && typeof item==='object' && !Array.isArray(item) ? Object.fromEntries(Object.entries(item).filter(([,value]) => value!==undefined).sort(([a],[b]) => a.localeCompare(b))) : item);

export function writeBackComparison(current:SimulationReport,previous:SimulationReport | null,stationId:string):string[] | null {
  if (!previous || !supportsOutcomeComparison(current) || !supportsOutcomeComparison(previous) || current.covered_ms!==previous.covered_ms || [previous,current].some(report => report.covered_ms!==Math.min(report.model.run.duration_ms,report.model.run.max_sim_time_ms))) return null;
  const workloads=converted(previous.model.run.workloads ?? [],stationId);
  if (!workloads || stable({ ...previous.model,assumptions:undefined,run:{ ...previous.model.run,workloads } })!==stable({ ...current.model,assumptions:undefined })) return null;
  const before=previous.stations.find(station => station.station_id===stationId)?.cache;
  const after=current.stations.find(station => station.station_id===stationId)?.cache;
  if (!before?.write_through || !after?.write_back || after.write_back.accepted!==after.write_back.completed+after.write_back.failed+after.write_back.pending) return null;
  const a=previous.workloads ?? [],b=current.workloads ?? [];
  if (!a.length || a.length!==b.length || a.length!==workloads.length || new Set(a.map(item => item.id)).size!==a.length || new Set(b.map(item => item.id)).size!==b.length) return null;
  const facts:string[]=[];
  const jobs={ accepted:0,completed:0,failed:0,pending:0 };
  for (const declaration of workloads) {
    const old=a.find(item => item.id===declaration.id),next=b.find(item => item.id===declaration.id);
    if (!old || !next || old.ingress_arrivals<=0 || old.ingress_arrivals!==next.ingress_arrivals || [old,next].some(item => item.ingress_arrivals!==item.completed+item.rejected+item.in_system)) return null;
    facts.push(`${declaration.id}: whole journeys completed ${old.completed} → ${next.completed}, failed ${old.rejected} → ${next.rejected}, active ${old.in_system} → ${next.in_system}.`);
    if (declaration.operation==='write' && declaration.cache_rules?.some(rule => rule.node_id===stationId)) {
      const ack=next.async_handoff;
      if (!ack || ack.accepted!==ack.completed+ack.rejected+ack.in_system || ack.accepted>next.ingress_arrivals) return null;
      jobs.accepted+=ack.accepted;jobs.completed+=ack.completed;jobs.failed+=ack.rejected;jobs.pending+=ack.in_system;
      facts.push(`${declaration.id}: before, successful write-journey p95 ${old.end_to_end_latency.status==='available' ? `${old.end_to_end_latency.p95_ms} ms` : 'unavailable'}; after, ${ack.accepted} cache acceptances with p95 ${ack.producer_ack_latency.status==='available' ? `${ack.producer_ack_latency.p95_ms} ms` : 'unavailable'}. These timings use different completion populations.`);
    }
  }
  if (stable(jobs)!==stable({ accepted:after.write_back.accepted,completed:after.write_back.completed,failed:after.write_back.failed,pending:after.write_back.pending })) return null;
  facts.push(`Origin write jobs after cache acceptance: ${after.write_back.completed} completed, ${after.write_back.failed} failed, ${after.write_back.pending} pending. Cache read hits ${before.hits} → ${after.hits}; misses ${before.misses} → ${after.misses}.`);
  return facts;
}
