import { expect, it } from 'vitest';
import fixture from '../fixtures/hot-shard.json';
import hotBefore from '../fixtures/hot-key-study-before.json';
import hotAfter from '../fixtures/hot-key-study-after.json';
import { distributedKeyTrial, shardComparison } from './shardComparison';
import { defaultRunSettings } from '../runInputs';
import type { SimulationReport } from '../types';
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

it('compares actual native hot-key and uniform runs at the same key-space size', () => {
  const before=hotBefore.result as unknown as SimulationReport;
  const after=hotAfter.result as unknown as SimulationReport;
  expect(before.model.assumptions).not.toEqual(after.model.assumptions);
  const settings={ ...defaultRunSettings(),workloads:before.model.run.workloads };
  const trial=distributedKeyTrial(settings,'hot-key')!;
  expect(trial.workloads![0]!.partition_key_space).toBe(64);
  expect(trial.workloads![0]!.partition_hot_key_permille).toBeUndefined();
  expect(settings.workloads![0]!.partition_hot_key_permille).toBe(1000);
  const explanation=shardComparison(after,before,'hot-key');
  expect(explanation).toContain('completed 7 → 18');
  expect(explanation).toContain('active 13 → 2');
  expect(explanation).toContain('same 64-key space');
  expect(after.truncation.truncated).toBe(true);
  for (const mutate of [
    (report:SimulationReport):SimulationReport => ({ ...report,model:{ ...report.model,run:{ ...report.model.run,seed:report.model.run.seed+1 } } }),
    (report:SimulationReport):SimulationReport => ({ ...report,model:{ ...report.model,run:{ ...report.model.run,workloads:report.model.run.workloads!.map(item => ({ ...item,partition_key_space:32 })) } } }),
    (report:SimulationReport):SimulationReport => ({ ...report,model:{ ...report.model,run:{ ...report.model.run,workloads:report.model.run.workloads!.map(item => ({ ...item,arrival_interval_ms:10 })) } } }),
    (report:SimulationReport):SimulationReport => ({ ...report,model:{ ...report.model,stations:report.model.stations.map(item => ({ ...item,servers:item.servers+1 })) } }),
    (report:SimulationReport):SimulationReport => ({ ...report,workloads:report.workloads!.map(item => ({ ...item,ingress_arrivals:item.ingress_arrivals+1 })) }),
  ]) {
    const altered=mutate(after);
    expect(shardComparison(altered,before,'hot-key')).toBeNull();
  }
});
