import type { WorkloadMetrics } from '@azmuth-hld/contracts';
/** Never reconstruct full-run causes from a retained trace suffix. */
export function workloadFailures(workload: WorkloadMetrics): string {
  if (workload.rejected === 0) return 'No rejections';
  const counts = workload.rejection_counts;
  if (!counts) return 'Rejection breakdown unavailable';
  return `${counts.queue_full} queue full;${counts.read_quorum_unavailable ? ` ${counts.read_quorum_unavailable} read quorum unavailable;` : ''} ${counts.queue_timeout} queue timeout; ${counts.unavailable} unavailable${counts.circuit_open ? `; ${counts.circuit_open} circuit open` : ''}${counts.consumer_ack_timeout ? `; ${counts.consumer_ack_timeout} consumer acknowledgement deadline` : ''}${counts.deadline ? `; ${counts.deadline} end-to-end deadline` : ''}`;
}
