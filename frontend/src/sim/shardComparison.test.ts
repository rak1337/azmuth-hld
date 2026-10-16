import { expect, it } from 'vitest';
import fixture from './fixtures/hot-shard.json';
import { distributedKeyTrial, shardComparison } from './shardComparison';
import { defaultRunSettings } from './runInputs';
import type { SimulationReport } from './types';
const report=fixture.result as unknown as SimulationReport;
it('changes only the selected fixed-key workload, preserving the original and its peers', () => {
  const workloads=[...structuredClone(report.model.run.workloads!)];
  workloads.push({ ...workloads[0]!,id:'peer' });
  const settings={ ...defaultRunSettings(),workloads };
  const next=distributedKeyTrial(settings,'hot-key')!;
  expect(next.workloads![0]!.partition_key).toBeNull();
  expect(next.workloads![0]!.partition_key_space).toBe(64);
  expect(next.workloads![1]).toBe(workloads[1]);
  expect(workloads[0]!.partition_key).toBe('hot');
  expect(distributedKeyTrial(next,'hot-key')).toBeNull();
  expect(distributedKeyTrial(settings,'missing')).toBeNull();
});
it('compares only completed same-model trials with the fixed-to-64-key change', () => {
  const after=structuredClone(report);
  after.model.run.workloads![0]!.partition_key=null;
  after.model.run.workloads![0]!.partition_key_space=64;
  expect(shardComparison(after,report,'hot-key')).toContain('not a way to split one indivisible hot key');
  expect(shardComparison(report,report,'hot-key')).toBeNull();
  expect(shardComparison({ ...after,covered_ms:after.covered_ms+1 },report,'hot-key')).toBeNull();
  expect(shardComparison({ ...after,stop:'time_budget_exhausted' },report,'hot-key')).toBeNull();
  const changed={ ...after,model:{ ...after.model,run:{ ...after.model.run,seed:after.model.run.seed+1 } } };
  expect(shardComparison(changed,report,'hot-key')).toBeNull();
});
