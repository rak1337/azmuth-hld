import { expect, it } from 'vitest';
import type { WorkloadMetrics } from '@azmuth-hld/contracts';
import { workloadFailures } from './workloadFailures';
it('distinguishes full-run rejection causes without inferring absent historical data', () => {
  const workload = { rejected:5,rejection_counts:{ queue_full:1,queue_timeout:3,unavailable:1 } } as WorkloadMetrics;
  expect(workloadFailures(workload)).toBe('1 queue full; 3 queue timeout; 1 unavailable');
  expect(workloadFailures({ ...workload,rejection_counts:undefined })).toContain('unavailable');
  expect(workloadFailures({ ...workload,rejected:0,rejection_counts:undefined })).toBe('No rejections');
});
