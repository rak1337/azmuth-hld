import { expect,it } from 'vitest';
import beforeFixture from '../fixtures/write-back-trial-before.json';
import afterFixture from '../fixtures/content-cache-write-back.json';
import type { SimulationReport } from '../types';
import { defaultRunSettings } from '../runInputs';
import { writeBackComparison,writeBackTrial } from './writeBackComparison';
const before=beforeFixture.result as unknown as SimulationReport;
const after=afterFixture.result as unknown as SimulationReport;
it('compares native mixed read/write runs while distinguishing acceptance from origin outcomes', () => {
  const facts=writeBackComparison(after,before,'cache')!.join(' ');
  expect(facts).toContain('successful write-journey p95 11 ms');
  expect(facts).toContain('cache acceptances with p95 1 ms');
  expect(facts).toContain('different completion populations');
  expect(facts).toContain('1 completed, 0 failed, 0 pending');
  expect(facts).toContain('Cache read hits 0 → 1');
  const settings={ ...defaultRunSettings(),workloads:before.model.run.workloads };
  expect(writeBackTrial(settings,'cache')!.workloads).toEqual(after.model.run.workloads);
  expect(settings.workloads![0]!.async_handoff).toBeUndefined();
});
it('refuses changed demand, partial coverage, missing evidence or competing acceptance policy', () => {
  for (const changed of [ { ...after,covered_ms:20 },{ ...after,stop:'event_budget_exhausted' as const },{ ...after,workloads:undefined },{ ...after,model:{ ...after.model,run:{ ...after.model.run,seed:999 } } } ]) expect(writeBackComparison(changed,before,'cache')).toBeNull();
  expect(writeBackComparison(after,after,'cache')).toBeNull();
  const settings={ ...defaultRunSettings(),workloads:before.model.run.workloads!.map(workload => ({ ...workload,async_handoff:'queue' })) };
  expect(writeBackTrial(settings,'cache')).toBeNull();
});
it('uses reconciled aggregates independently of retained trace and refuses changed cohorts', () => {
  expect(writeBackComparison({ ...after,trace:[] },{ ...before,trace:[] },'cache')).not.toBeNull();
  expect(writeBackComparison({ ...after,workloads:after.workloads!.map((workload,index) => index===0 ? { ...workload,ingress_arrivals:2 } : workload) },before,'cache')).toBeNull();
  const damaged={ ...after,stations:after.stations.map(station => station.cache?.write_back ? { ...station,cache:{ ...station.cache,write_back:{ accepted:2,completed:2,failed:0,pending:0 } } } : station) };
  expect(writeBackComparison(damaged,before,'cache')).toBeNull();
});
