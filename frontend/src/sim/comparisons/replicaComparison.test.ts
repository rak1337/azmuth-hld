import { expect, it } from 'vitest';
import fixture from '../fixtures/replication-lag.json';
import { replicaComparison, shorterReplicaLag } from './replicaComparison';
import { defaultRunSettings } from '../runInputs';
import type { SimulationReport } from '../types';
const report=fixture.result as unknown as SimulationReport;
it('halves shared lag without changing demand, consistency, or unrelated pairs', () => {
  const workloads=[...structuredClone(report.model.run.workloads!)];
  const owner=workloads.find(workload => workload.replication?.length)!;
  workloads.push({ ...owner,id:'peer' });
  const settings={ ...defaultRunSettings(),workloads };
  const next=shorterReplicaLag(settings,'primary','replica')!;
  expect(next.workloads!.filter(workload => workload.replication?.length).every(workload => workload.replication![0]!.lag_ms === 5)).toBe(true);
  expect(owner.replication![0]!.lag_ms).toBe(10);
  expect(next.workloads!.map(workload => workload.path)).toEqual(workloads.map(workload => workload.path));
  expect(shorterReplicaLag(settings,'unknown','replica')).toBeNull();
});
it('refuses misleading comparisons when anything besides lag or observation coverage changes', () => {
  const after=structuredClone(report);
  after.model.run.workloads!.find(workload => workload.replication?.length)!.replication![0]!.lag_ms=5;
  expect(replicaComparison(after,report,'primary','replica')).toContain('declared lag 10 → 5 ms');
  expect(replicaComparison(report,report,'primary','replica')).toBeNull();
  expect(replicaComparison({ ...after,covered_ms:after.covered_ms+1 },report,'primary','replica')).toBeNull();
  expect(replicaComparison({ ...after,stop:'time_budget_exhausted' },report,'primary','replica')).toBeNull();
  const changed={ ...after,model:{ ...after.model,run:{ ...after.model.run,seed:after.model.run.seed+1 } } };
  expect(replicaComparison(changed,report,'primary','replica')).toBeNull();
});
