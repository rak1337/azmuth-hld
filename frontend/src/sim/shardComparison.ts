import type { RunSettings } from './runInputs';
import type { SimulationReport } from './types';

/** Change the selected workload's key assumption, never the database's shard count. */
export function distributedKeyTrial(settings:RunSettings, workloadId:string):RunSettings | null {
  const selected=settings.workloads?.find(workload => workload.id === workloadId);
  if (selected?.partition_key == null) return null;
  return { ...settings,workloads:settings.workloads!.map(workload => workload.id === workloadId ? { ...workload,partition_key:null,partition_key_space:64 } : workload) };
}
export function shardComparison(current:SimulationReport, previous:SimulationReport | null, workloadId:string):string | null {
  const complete=(report:SimulationReport) => report.stop === 'duration_reached' || report.stop === 'drained';
  if (!previous || !complete(current) || !complete(previous) || current.covered_ms !== previous.covered_ms) return null;
  const before=previous.model.run.workloads?.find(workload => workload.id === workloadId);
  const after=current.model.run.workloads?.find(workload => workload.id === workloadId);
  if (before?.partition_key == null || after?.partition_key != null || after?.partition_key_space !== 64) return null;
  const signature=(report:SimulationReport) => JSON.stringify({ ...report.model,run:{ ...report.model.run,workloads:report.model.run.workloads?.map(workload => workload.id === workloadId ? { ...workload,partition_key:null,partition_key_space:null } : workload) } });
  if (signature(current) !== signature(previous)) return null;
  const old=previous.workloads?.find(workload => workload.id === workloadId), now=current.workloads?.find(workload => workload.id === workloadId);
  if (!old || !now) return null;
  return `Actual key-distribution trial for ${workloadId}: completed ${old.completed} → ${now.completed}, rejected ${old.rejected} → ${now.rejected}, active ${old.in_system} → ${now.in_system}. Same traffic, workers, shard count, seed and observation; only this workload's fixed key changed to a seeded 64-key space. This tests a different key distribution, not a way to split one indivisible hot key.`;
}
