import { rejectionExplanation } from './evidence/failureEvidence';
import broker from './fixtures/volatile-broker-queued.json';
import visibility from './fixtures/consumer-visibility-queued.json';
import quorum from './fixtures/quorum-two-replies.json';
import { expect, it } from 'vitest';
import type { WorkloadMetrics } from '@azmuth-hld/contracts';
import { workloadFailures } from './workloadFailures';
it('distinguishes full-run rejection causes without inferring absent historical data', () => {
  const workload = { rejected:5,rejection_counts:{ queue_full:1,queue_timeout:3,unavailable:1 } } as WorkloadMetrics;
  expect(workloadFailures(workload)).toBe('1 queue full; 3 queue timeout; 1 unavailable');
  expect(workloadFailures({ ...workload,rejection_counts:undefined })).toContain('unavailable');
  expect(workloadFailures({ ...workload,rejected:0,rejection_counts:undefined })).toBe('No rejections');
});

it('reports actual native broker, lease and quorum failures without hiding them behind zero queue causes', () => {
  expect(workloadFailures(broker.result.workloads[0] as unknown as WorkloadMetrics)).toBe('2 broker message lost');
  expect(workloadFailures(visibility.result.workloads[0] as unknown as WorkloadMetrics)).toBe('1 consumer visibility lease exhausted');
  expect(workloadFailures(quorum.result.workloads[1] as unknown as WorkloadMetrics)).toBe('1 queue timeout; 1 read quorum unavailable');
});
it('leaves incomplete or inconsistent cause totals unavailable', () => {
  for (const counts of [
    {queue_full:0,queue_timeout:0,unavailable:0},
    {queue_full:-1,queue_timeout:2,unavailable:0},
    {queue_full:0,queue_timeout:0,unavailable:0,future_cause:1},
    {queue_timeout:1,unavailable:0},
  ]) expect(workloadFailures({rejected:1,rejection_counts:counts} as WorkloadMetrics)).toBe('Rejection breakdown unavailable');
  expect(workloadFailures({rejected:0,rejection_counts:{queue_full:1,queue_timeout:0,unavailable:0}} as WorkloadMetrics)).toBe('Rejection breakdown unavailable');
});
it('explains quorum refusal separately from a database outage and leaves missing trace causes unknown', () => {
  expect(rejectionExplanation('read_quorum_unavailable')).toContain('Not enough successful database replies');
  expect(rejectionExplanation('read_quorum_unavailable')).toContain('Issued queries may still be running');
  expect(rejectionExplanation(undefined)).toContain('cause unavailable');
});
