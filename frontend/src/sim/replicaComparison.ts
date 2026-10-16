import type { RunSettings } from './runInputs';
import type { SimulationReport } from './types';

/** A physical pair has one lag, including when several workloads declare it. */
export function shorterReplicaLag(settings:RunSettings, primary:string, replica:string):RunSettings | null {
  const rules=(settings.workloads ?? []).flatMap(workload => workload.replication ?? []).filter(rule => rule.primary === primary && rule.replica === replica);
  const lag=rules[0]?.lag_ms;
  if (lag === undefined || lag <= 0 || rules.some(rule => rule.lag_ms !== lag)) return null;
  return { ...settings,workloads:settings.workloads!.map(workload => ({ ...workload,replication:workload.replication?.map(rule => rule.primary === primary && rule.replica === replica ? { ...rule,lag_ms:Math.floor(lag/2) } : rule) })) };
}

/** Evidence is valid only for complete runs where this pair's lag was the sole input change. */
export function replicaComparison(current:SimulationReport, previous:SimulationReport | null, primary:string, replica:string):string | null {
  const complete=(report:SimulationReport) => report.stop === 'duration_reached' || report.stop === 'drained';
  if (!previous || !complete(previous) || !complete(current) || current.covered_ms !== previous.covered_ms || current.model.graph_id !== previous.model.graph_id || current.model.revision !== previous.model.revision) return null;
  const pair=(report:SimulationReport) => report.replication?.find(item => item.primary === primary && item.replica === replica);
  const before=pair(previous), after=pair(current);
  if (!before || !after) return null;
  const lags=(report:SimulationReport) => (report.model.run.workloads ?? []).flatMap(workload => workload.replication ?? []).filter(rule => rule.primary === primary && rule.replica === replica).map(rule => rule.lag_ms);
  const oldLags=lags(previous), newLags=lags(current);
  if (!oldLags.length || !newLags.length || oldLags[0] === newLags[0] || oldLags.some(lag => lag !== oldLags[0]) || newLags.some(lag => lag !== newLags[0])) return null;
  const signature=(report:SimulationReport) => JSON.stringify({ ...report.model,run:{ ...report.model.run,workloads:report.model.run.workloads?.map(workload => ({ ...workload,replication:workload.replication?.map(rule => rule.primary === primary && rule.replica === replica ? { ...rule,lag_ms:null } : rule) })) } });
  if (signature(previous) !== signature(current)) return null;
  return `Actual comparison: declared lag ${oldLags[0]} → ${newLags[0]} ms; stale reads ${before.stale_reads}/${before.reads} → ${after.stale_reads}/${after.reads}; completed journeys ${previous.network.completed} → ${current.network.completed}, rejected ${previous.network.rejected} → ${current.network.rejected}, active ${previous.network.in_system} → ${current.network.in_system}. Only this pair's declared lag changed. Stale-read counts include completed replica reads; this is not a physical replication or cost estimate.`;
}
