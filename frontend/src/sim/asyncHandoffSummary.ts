import type { WorkloadMetrics } from '@azmuth-hld/contracts';
/** Producer acceptance and the terminal background outcome are independent facts. */
export function asyncHandoffSummary(workload:WorkloadMetrics):string {
  const handoff=workload.async_handoff;
  if (!handoff) return '';
  const latency=handoff.producer_ack_latency;
  return `Producer accepted: ${handoff.accepted}; acknowledgement p95 ${latency.status==='available' ? `${latency.p95_ms} ms` : 'unavailable'}. Background jobs: ${handoff.completed} completed, ${handoff.rejected} failed, ${handoff.in_system} active. Journey totals cover the entire job.`;
}
