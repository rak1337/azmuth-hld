import { expect,it } from 'vitest';
import type { WorkloadMetrics } from '@azmuth-hld/contracts';
import timeout from '../fixtures/consumer-ack-timeout.json';
import recovered from '../fixtures/consumer-redelivery.json';
import { workloadFailureComparison } from './workloadFailureComparison';
const timedOut=timeout.result.workloads[0] as unknown as WorkloadMetrics;
const recoveredJob=recovered.result.workloads[0] as unknown as WorkloadMetrics;
it('uses terminal workflow failures rather than missed attempts from a recovered job', () => {
  expect(recoveredJob.async_handoff?.consumer_ack?.timed_out).toBe(1);
  expect(workloadFailureComparison(recoveredJob,recoveredJob)).toBe('No terminal failures in either run.');
  expect(workloadFailureComparison(timedOut,recoveredJob)).toContain('Consumer acknowledgement budget: 2 → 0');
});
it('shows distinct causes even when rejection totals match', () => {
  const before={ ...timedOut,rejection_counts:{ queue_full:2,queue_timeout:0,unavailable:0 } };
  const after={ ...timedOut,rejection_counts:{ queue_full:0,queue_timeout:0,unavailable:0,deadline:2 } };
  const explanation=workloadFailureComparison(before,after);
  expect(explanation).toContain('Queue capacity: 2 → 0');
  expect(explanation).toContain('Workflow deadline: 0 → 2');
});
it('leaves missing or inconsistent failure evidence unavailable instead of assigning zero', () => {
  for (const counts of [undefined,{ queue_full:0,queue_timeout:0,unavailable:0 },{ queue_full:-1,queue_timeout:3,unavailable:0 }]) {
    expect(workloadFailureComparison({ ...timedOut,rejection_counts:counts },timedOut)).toContain('current unavailable, doubled workers available');
  }
});
it('accepts omitted empty counters only when no terminal failures occurred', () => {
  expect(workloadFailureComparison({ ...recoveredJob,rejection_counts:undefined },recoveredJob)).toBe('No terminal failures in either run.');
});
