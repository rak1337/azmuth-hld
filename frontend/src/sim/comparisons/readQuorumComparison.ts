import type { WorkloadMetrics } from '@azmuth-hld/contracts';
import { supportsOutcomeComparison } from './outcomeComparison';
import type { RunSettings } from '../runInputs';
import type { SimulationReport } from '../types';

export function oneMoreReadReply(settings: RunSettings, id: string): RunSettings | null {
  const policy = settings.workloads?.find(workload => workload.id === id)?.physical_read_quorum;
  if (!policy || policy.required_replies >= policy.targets.length) return null;
  return { ...settings, workloads: settings.workloads!.map(workload => workload.id === id ? { ...workload, physical_read_quorum: { ...policy, targets: [...policy.targets], required_replies: policy.required_replies + 1 } } : workload) };
}

function reconciled(workload: WorkloadMetrics, copies: number): boolean {
  const reads = workload.physical_reads;
  return Boolean(reads && Object.values(reads).every(value => Number.isSafeInteger(value) && value >= 0) &&
    reads.started <= workload.ingress_arrivals && reads.satisfied <= workload.completed && reads.unavailable + reads.deadline <= workload.rejected && reads.queries_sent === reads.started * copies &&
    reads.started === reads.satisfied + reads.unavailable + reads.deadline + reads.pending &&
    reads.queries_sent === reads.replies_received + reads.queries_cancelled + reads.queries_pending &&
    reads.negative_replies <= reads.replies_received && reads.late_replies <= reads.replies_received && reads.stale_at_start <= reads.satisfied &&
    workload.ingress_arrivals === workload.completed + workload.rejected + workload.in_system);
}

/** Compare actual canonical runs only when one workload's reply threshold is the sole changed input. */
export function readQuorumComparison(current: SimulationReport, previous: SimulationReport | null, id: string): string[] | null {
  if (!previous || !supportsOutcomeComparison(current) || !supportsOutcomeComparison(previous) || current.covered_ms !== previous.covered_ms) return null;
  const input = (report: SimulationReport) => report.model.run.workloads?.find(workload => workload.id === id)?.physical_read_quorum;
  const beforePolicy = input(previous), afterPolicy = input(current);
  if (!beforePolicy || !afterPolicy || afterPolicy.required_replies !== beforePolicy.required_replies + 1) return null;
  const signature = (report: SimulationReport) => JSON.stringify({ ...report.model, run: { ...report.model.run, workloads: report.model.run.workloads?.map(workload => workload.id === id ? { ...workload, physical_read_quorum: { ...workload.physical_read_quorum, required_replies: null } } : workload) } });
  if (signature(current) !== signature(previous)) return null;
  if (!current.workloads || !previous.workloads || current.workloads.length !== previous.workloads.length || current.workloads.some(workload => workload.ingress_arrivals !== previous.workloads!.find(item => item.id === workload.id)?.ingress_arrivals)) return null;
  for (const report of [previous,current]) {
    for (const key of ['ingress_arrivals','completed','rejected','in_system'] as const) {
      if (report.workloads!.some(workload => !Number.isSafeInteger(workload[key]) || workload[key]<0) || report.workloads!.reduce((total,workload) => total+workload[key],0)!==report.network[key]) return null;
    }
    if (report.workloads!.some(workload => workload.ingress_arrivals!==workload.completed+workload.rejected+workload.in_system)) return null;
  }
  const before = previous.workloads.find(workload => workload.id === id), after = current.workloads.find(workload => workload.id === id);
  if (!before || !after || !reconciled(before, beforePolicy.targets.length) || !reconciled(after, afterPolicy.targets.length)) return null;
  const a = before.physical_reads!, b = after.physical_reads!;
  const p95 = (workload: WorkloadMetrics) => workload.end_to_end_latency.status === 'available' ? `${workload.end_to_end_latency.p95_ms} ms` : 'unavailable';
  const stale = (reads: NonNullable<WorkloadMetrics['physical_reads']>) => reads.satisfied>0 ? `${reads.stale_at_start}/${reads.satisfied} successful quorums` : 'unavailable (no successful quorums)';
  return [
    `Required replies ${beforePolicy.required_replies} → ${afterPolicy.required_replies} of ${afterPolicy.targets.length}; queried copies and payloads unchanged.`,
    `Quorums started ${a.started} → ${b.started}; satisfied ${a.satisfied} → ${b.satisfied}; unavailable ${a.unavailable} → ${b.unavailable}; expired ${a.deadline} → ${b.deadline}; pending ${a.pending} → ${b.pending}.`,
    `Successful-journey p95 ${p95(before)} → ${p95(after)}. Completed ${before.completed} → ${after.completed}; rejected ${before.rejected} → ${after.rejected}; active ${before.in_system} → ${after.in_system}. Latency excludes failed and unfinished journeys; the successful populations can differ.`,
    `Stale at query start ${stale(a)} → ${stale(b)}. Replies received ${a.replies_received} → ${b.replies_received}; late replies ${a.late_replies} → ${b.late_replies}. This is observed register freshness, not a consistency guarantee.`,
    `Whole mixed run: completed ${previous.network.completed} → ${current.network.completed}, rejected ${previous.network.rejected} → ${current.network.rejected}, active ${previous.network.in_system} → ${current.network.in_system}. Equal observation windows and per-workload ingress; changing when callers release can affect peer workloads.`,
  ];
}
