import type { WorkloadMetrics } from '@azmuth-hld/contracts';
/** Producer acceptance and the terminal background outcome are independent facts. */
export function asyncHandoffSummary(workload:WorkloadMetrics,hopLimitedRun=false):string {
  const handoff=workload.async_handoff;
  if (!handoff) return '';
  const latency=handoff.producer_ack_latency;
  const restart=handoff.broker_restarts;
  const recovery=restart ? ` Physical broker crashes: ${restart.crashes}; restarts completed: ${restart.recoveries}; retained-message survivals across crashes: ${restart.message_survivals}; unaccepted visits interrupted: ${restart.interrupted_visits}. Lost messages: ${restart.message_losses ?? 'unavailable'}; delivered completions after loss: ${restart.orphaned_completions ?? 'unavailable'}; ACKs ignored after loss: ${restart.ignored_acks ?? 'unavailable'}. Persistence is an explicit model assumption.` : '';
  const retention=handoff.broker_retained==null ? '' : ` Broker retained messages at the observation boundary: ${handoff.broker_retained}. This is in-memory job retention, not crash durability.`;
  const ack=handoff.consumer_ack;
  const acknowledgement=ack ? ` Consumer acknowledgement: ${ack.acknowledged} recorded, ${ack.pending} pending, ${ack.expired} expired at the workflow deadline.${ack.redeliveries ? ` ${ack.redeliveries} additional deliveries scheduled for retained jobs.` : ''}${ack.lost ? ` ${ack.lost} acknowledgement waits closed by broker message loss.` : ''}${ack.timed_out ? ` ${ack.timed_out} acknowledgement attempts exceeded the separate acknowledgement budget after processing.` : ''}` : '';
  const leases=workload.consumer_visibility;
  const visibility=leases ? ` Receipt visibility: ${leases.active} active, ${leases.expired} expired, ${leases.acknowledged} acknowledged; ${leases.running_expired} expired attempts still processing, ${leases.completed_after_expiry} finished after expiry and ${leases.ignored_acks} old acknowledgements ignored. ${leases.ack_waits_expired} acknowledgement waits lost their lease.` : '';
  return `Producer accepted: ${handoff.accepted}; acknowledgement p95 ${latency.status==='available' ? `${latency.p95_ms} ms` : 'unavailable'}. Background jobs: ${handoff.completed} ${hopLimitedRun ? 'ended' : 'completed'}, ${handoff.rejected} failed, ${handoff.in_system} active. Journey totals cover the entire job.${acknowledgement}${visibility}${retention}${recovery}`;
}
