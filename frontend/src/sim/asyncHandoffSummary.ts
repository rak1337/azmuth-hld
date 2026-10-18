import type { WorkloadMetrics } from '@azmuth-hld/contracts';
/** Producer acceptance and the terminal background outcome are independent facts. */
export function asyncHandoffSummary(workload:WorkloadMetrics,hopLimitedRun=false):string {
  const handoff=workload.async_handoff;
  if (!handoff) return '';
  const latency=handoff.producer_ack_latency;
  const ack=handoff.consumer_ack;
  const acknowledgement=ack ? ` Consumer acknowledgement: ${ack.acknowledged} recorded, ${ack.pending} pending, ${ack.expired} expired at the workflow deadline.${ack.redeliveries ? ` ${ack.redeliveries} additional deliveries scheduled for retained jobs.` : ''}${ack.timed_out ? ` ${ack.timed_out} acknowledgement attempts exceeded the separate acknowledgement budget after processing.` : ''}` : '';
  return `Producer accepted: ${handoff.accepted}; acknowledgement p95 ${latency.status==='available' ? `${latency.p95_ms} ms` : 'unavailable'}. Background jobs: ${handoff.completed} ${hopLimitedRun ? 'ended' : 'completed'}, ${handoff.rejected} failed, ${handoff.in_system} active. Journey totals cover the entire job.${acknowledgement}`;
}
