import type { WorkloadMetrics } from '@azmuth-hld/contracts';

/** Whole-run protocol counters; never reconstruct them from retained packets. */
export function physicalReadSummary(workload: WorkloadMetrics): string {
  const reads = workload.physical_reads;
  if (!reads) return 'Physical read evidence unavailable.';
  return `Parallel reads: ${reads.satisfied} satisfied, ${reads.unavailable} unable to reach quorum, ${reads.deadline} expired, ${reads.pending} pending of ${reads.started} started. Queries: ${reads.queries_sent} sent, ${reads.queries_pending} pending, ${reads.queries_cancelled} cancelled. Replies: ${reads.replies_received} received, ${reads.negative_replies} negative, ${reads.late_replies} late. ${reads.stale_at_start} successful reads returned a version older than the primary at query start. Query visits and late replies are physical work, not additional ingress.`;
}
