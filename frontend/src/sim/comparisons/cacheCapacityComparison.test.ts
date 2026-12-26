import { expect,it } from 'vitest';
import type { Workload } from '@azmuth-hld/contracts';
import beforeFixture from '../fixtures/cache-capacity-before.json';
import afterFixture from '../fixtures/cache-capacity-after.json';
import { cacheCapacityComparison,largerCacheTrial } from './cacheCapacityComparison';
import { defaultRunSettings } from '../runInputs';
import type { SimulationReport } from '../types';
const before=beforeFixture.result as unknown as SimulationReport;
const after=afterFixture.result as unknown as SimulationReport;
it('doubles only shared key capacity while preserving demand, policies and unrelated workloads', () => {
  const peer:Workload={ id:'peer',path:['api','other'],arrival_interval_ms:5,duration_ms:100 };
  const settings={ ...defaultRunSettings(),workloads:[...before.model.run.workloads!,peer] };
  const next=largerCacheTrial(settings,'cdn')!;
  expect(next.workloads!.slice(0,2).map(item => item.cache_rules![0]!.capacity_entries)).toEqual([2,2]);
  expect(settings.workloads[0]!.cache_rules![0]!.capacity_entries).toBe(1);
  expect(next.workloads![2]).toBe(peer);
  expect({ ...next,workloads:settings.workloads }).toEqual(settings);
  expect(largerCacheTrial(settings,'missing')).toBeNull();
  const oversized={ ...settings,workloads:settings.workloads.map(item => ({ ...item,cache_rules:[{ node_id:'cdn',capacity_entries:5001,hit_permille:0 }] })) };
  expect(largerCacheTrial(oversized,'cdn')).toBeNull();
});
it('compares native mixed-workload results independently of clipped replay', () => {
  const result=cacheCapacityComparison(after,before,'cdn')!;
  expect(before.truncation.truncated).toBe(true);
  expect(result.before.misses).toBe(21);expect(result.after.misses).toBe(2);
  expect(result.before.evictions).toBe(20);expect(result.after.evictions).toBe(0);
  expect(result.workloads.map(item => item.id)).toEqual(['read-A','read-B']);
  expect(result.workloads[0]!.description).toContain('completed 20 → 20');
  expect(result.workloads[0]!.description).toContain('p95 6 ms → 1 ms');
  expect(result.workloads[1]!.description).toContain('p95 7 ms → 2 ms');
});
it('refuses changed policies, CPU, timing, cohort or incomplete observations', () => {
  const mutations:((report:SimulationReport)=>SimulationReport)[]=[
    report => ({ ...report,stop:'event_budget_exhausted' }),
    report => ({ ...report,network:{ ...report.network,truncated_journeys:1 } }),
    report => ({ ...report,covered_ms:report.covered_ms-1 }),
    report => ({ ...report,model:{ ...report.model,run:{ ...report.model.run,seed:report.model.run.seed+1 } } }),
    report => ({ ...report,model:{ ...report.model,stations:report.model.stations.map(station => ({ ...station,servers:station.servers+1 })) } }),
    report => ({ ...report,model:{ ...report.model,run:{ ...report.model.run,workloads:report.model.run.workloads!.map(workload => ({ ...workload,cache_rules:workload.cache_rules!.map(rule => ({ ...rule,ttl_ms:10 })) })) } } }),
    report => ({ ...report,workloads:report.workloads!.slice(1) }),
    report => ({ ...report,workloads:report.workloads!.map(workload => ({ ...workload,ingress_arrivals:workload.ingress_arrivals+1 })) }),
  ];
  for (const change of mutations) expect(cacheCapacityComparison(change(after),before,'cdn')).toBeNull();
  expect(cacheCapacityComparison(after,after,'cdn')).toBeNull();
  expect(cacheCapacityComparison(after,{ ...before,stations:before.stations.map(station => ({ ...station,cache:undefined })) },'cdn')).toBeNull();
});
it('keeps declared TTL and write-through comparisons unavailable when their counters are missing', () => {
  for (const policy of ['ttl','write-through']) {
    const a=structuredClone(before),b=structuredClone(after);
    for (const report of [a,b]) for (const workload of report.model.run.workloads!) for (const rule of workload.cache_rules!) {
      if (policy==='ttl') rule.ttl_ms=10;
      else rule.write_policy='write_through';
    }
    if (policy==='ttl') for (const station of b.stations) if (station.cache) station.cache.expired=undefined;
    expect(cacheCapacityComparison(b,a,'cdn')).toBeNull();
  }
});
it('names the runs of the trial when one has no failure evidence', () => {
  const unexplained={ ...before,workloads:before.workloads!.map((workload,index) => index ? workload : { ...workload,rejected:1,rejection_counts:undefined }) };
  const [first]=cacheCapacityComparison(after,unexplained,'cdn')!.workloads;
  expect(first!.description).toContain('previous run unavailable, current run available');
  expect(first!.description).not.toContain('workers');
});
