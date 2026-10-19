import type { WorkloadMetrics } from '@azmuth-hld/contracts';
/** These are acknowledged commit stages, not terminal journey successes or durability claims. */
export function writeAckSummary(workload:WorkloadMetrics):string {
  return `Copy acknowledgement: ${workload.write_acks_satisfied ?? 'unavailable'} satisfied, ${workload.write_acks_pending ?? 'unavailable'} pending, ${workload.write_acks_expired ?? 'unavailable'} expired at the journey deadline. A timed-out write can remain committed.${workload.write_acks_cancelled ? ` ${workload.write_acks_cancelled} copy waits cancelled by other terminal job failures; committed writes are not rolled back.` : ''}`;
}
