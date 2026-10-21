import { supportsOutcomeComparison } from './outcomeComparison';
import type { RunSettings } from '../runInputs';
import type { SimulationReport } from '../types';

/** Change the selected workload's key assumption, never the database's shard count. */
export function distributedKeyTrial(settings:RunSettings, workloadId:string):RunSettings | null {
  const selected=settings.workloads?.find(workload => workload.id === workloadId);
  if (selected?.partition_key == null) {
    if (selected?.partition_hot_key_permille == null || (selected.partition_key_space ?? 0)<2) return null;
    return { ...settings,workloads:settings.workloads!.map(workload => workload.id===workloadId ? { ...workload,partition_hot_key_permille:undefined } : workload) };
  }
  return { ...settings,workloads:settings.workloads!.map(workload => workload.id === workloadId ? { ...workload,partition_key:null,partition_key_space:64 } : workload) };
}
export function shardComparison(current:SimulationReport, previous:SimulationReport | null, workloadId:string):string | null {
  const complete=supportsOutcomeComparison;
  if (!previous || !complete(current) || !complete(previous) || current.covered_ms !== previous.covered_ms) return null;
  const before=previous.model.run.workloads?.find(workload => workload.id === workloadId);
  const after=current.model.run.workloads?.find(workload => workload.id === workloadId);
  if (!before || !after) return null;
  const fixed=before.partition_key!=null && after.partition_key==null && after.partition_key_space===64 && after.partition_hot_key_permille==null;
  const skew=before.partition_hot_key_permille!=null && after.partition_hot_key_permille==null && (before.partition_key_space ?? 0)>=2 && after.partition_key_space===before.partition_key_space && before.partition_key==null && after.partition_key==null;
  if (!fixed && !skew) return null;
  // Key-policy changes regenerate descriptive assumptions. Compare all executable model inputs,
  // including model version, after removing only the independently verified key-policy change.
  const signature=(report:SimulationReport) => JSON.stringify({ ...report.model,assumptions:[],run:{ ...report.model.run,workloads:report.model.run.workloads?.map(workload => {
    if (workload.id!==workloadId) return workload;
    const normalized={ ...workload };
    delete normalized.partition_key;
    delete normalized.partition_key_space;
    delete normalized.partition_hot_key_permille;
    return normalized;
  }) } });
  if (signature(current) !== signature(previous)) return null;
  const old=previous.workloads?.find(workload => workload.id === workloadId), now=current.workloads?.find(workload => workload.id === workloadId);
  if (!old || !now || old.ingress_arrivals!==now.ingress_arrivals || old.ingress_arrivals<=0) return null;
  return `Actual key-distribution trial for ${workloadId}: completed ${old.completed} → ${now.completed}, rejected ${old.rejected} → ${now.rejected}, active ${old.in_system} → ${now.in_system}. Same traffic, workers, shard count, seed and observation; ${fixed ? "only this workload's fixed key changed to a seeded 64-key space" : `only this workload's ${before.partition_hot_key_permille!/10}% hot-key share changed to uniform selection within the same ${before.partition_key_space}-key space` }. This tests a different key distribution, not a way to split one indivisible hot key.`;
}
