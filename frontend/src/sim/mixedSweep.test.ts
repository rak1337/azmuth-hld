import { expect, it, vi } from 'vitest';
import type { Graph } from '@azmuth-hld/contracts';
import { defaultRunSettings } from './runInputs';
import { mixedDemand, runMixedSweep } from './mixedSweep';
import type { SimulationAttempt } from './client';
import fixture from './fixtures/wire-trial-before.json';
import type { SimulationReport, SimulationResponse } from './types';
const settings = { ...defaultRunSettings(),workloads:[{ id:'Read',path:['api','db'],arrival_interval_ms:10,duration_ms:1000,traffic_windows:[{ start_ms:200,end_ms:400,arrival_interval_ms:3 }] },{ id:'Write',path:['api','db'],arrival_interval_ms:100,duration_ms:1000,link_delays:[{ from:'api',to:'db',latency_ms:20 }] }] };
it('scales unequal steady and burst demand while keeping physical assumptions and generation fixed', () => {
  const scaled = mixedDemand(settings,2);
  expect(scaled.workloads?.map(workload => workload.arrival_interval_ms)).toEqual([5,50]);
  expect(scaled.workloads?.[0]?.traffic_windows?.[0]).toEqual({ start_ms:200,end_ms:400,arrival_interval_ms:2 });
  expect(scaled.workloads?.[1]?.link_delays).toEqual(settings.workloads[1]?.link_delays);
  expect(scaled.durationMs).toBe(settings.durationMs);
  expect(settings.workloads[0]?.arrival_interval_ms).toBe(10);
});
it('runs every point against the full graph with the same seed and observation window', async () => {
  const answer:SimulationAttempt = { outcome:'completed',report:fixture.result as unknown as SimulationReport,response:fixture as unknown as SimulationResponse };
  const execute = vi.fn(async () => answer);
  const graph = { graph_id:'g' } as Graph;
  const points = await runMixedSweep(graph,settings,new AbortController().signal,execute);
  expect(points.map(point => point.factor)).toEqual([0.5,1,2,4]);
  expect(execute).toHaveBeenCalledTimes(4);
  const calls = execute.mock.calls as unknown as [{ graph:Graph;run:{ seed:number;duration_ms:number;workloads:{ arrival_interval_ms:number }[] } }][];
  expect(calls.map(call => call[0].run.workloads.map(workload => workload.arrival_interval_ms))).toEqual([[20,200],[10,100],[5,50],[3,25]]);
  for (const call of calls) { expect(call[0].graph).toBe(graph); expect(call[0].run.seed).toBe(settings.seed); expect(call[0].run.duration_ms).toBe(settings.durationMs); }
});
it('stops immediately after refusal or cancellation rather than showing fabricated later points', async () => {
  const execute = vi.fn(async ():Promise<SimulationAttempt> => ({ outcome:'unreachable',message:'Engine unavailable' }));
  expect(await runMixedSweep({} as Graph,settings,new AbortController().signal,execute)).toHaveLength(1);
  const controller = new AbortController(); controller.abort();
  expect(await runMixedSweep({} as Graph,settings,controller.signal,execute)).toEqual([]);
  expect(execute).toHaveBeenCalledTimes(1);
});

it('compares workload rates with equal coverage and preserves unavailable latency', async () => {
  const { compareMixedWorkloads } = await import('./mixedSweep');
  const base={ ...(structuredClone(fixture.result) as unknown as SimulationReport),stop:'duration_reached' as SimulationReport['stop'] };
  const before=base.workloads![0]!;
  before.ingress_arrivals=10; before.rejected=1; before.in_system=2;
  before.end_to_end_latency={ status:"unavailable" };
  const after={ ...structuredClone(base) };
  after.workloads![0]!.ingress_arrivals=20;
  after.workloads![0]!.rejected=4; after.workloads![0]!.in_system=8;
  const attempt=(report:SimulationReport):SimulationAttempt => ({ outcome:'completed',report,response:fixture as unknown as SimulationResponse });
  const result=compareMixedWorkloads(attempt(base),attempt(after));
  expect(result[0]).toMatchObject({ id:before.id,baseline:{ rejected:0.1,active:0.2 },current:{ rejected:0.2,active:0.4,p95Ms:null } });
  after.covered_ms+=1;
  expect(compareMixedWorkloads(attempt(base),attempt(after))).toEqual([]);
  after.covered_ms=base.covered_ms; after.stop='time_budget_exhausted';
  expect(compareMixedWorkloads(attempt(base),attempt(after))).toEqual([]);
  after.stop='duration_reached'; after.workloads![0]!.ingress_arrivals=0;
  expect(compareMixedWorkloads(attempt(base),attempt(after))).toEqual([]);
  after.workloads![0]!.ingress_arrivals=20; after.workloads![0]!.id='different';
  expect(compareMixedWorkloads(attempt(base),attempt(after))).toEqual([]);
  expect(compareMixedWorkloads(undefined,attempt(base))).toEqual([]);
});
it('identifies an observed throughput plateau without treating demand factors or survivor latency as proof', async () => {
  const { compareMixedWorkloads }=await import('./mixedSweep');
  const base={ ...(structuredClone(fixture.result) as unknown as SimulationReport),covered_ms:1000,stop:'duration_reached' as const };
  Object.assign(base.workloads![0]!,{ ingress_arrivals:10,completed:8,rejected:1,in_system:1 });
  const after=structuredClone(base);
  Object.assign(after.workloads![0]!,{ ingress_arrivals:20,completed:8,rejected:4,in_system:8 });
  const attempt=(report:SimulationReport):SimulationAttempt => ({ outcome:'completed',report,response:fixture as unknown as SimulationResponse });
  let comparison=compareMixedWorkloads(attempt(base),attempt(after))[0]!;
  expect(comparison.throughputLimited).toBe(true);
  expect(comparison.baseline.completedPerSecond).toBe(8);
  expect(comparison.current.enteredPerSecond).toBe(20);
  Object.assign(after.workloads![0]!,{ completed:16,rejected:2,in_system:2 });
  comparison=compareMixedWorkloads(attempt(base),attempt(after))[0]!;
  expect(comparison.throughputLimited).toBe(false);
  Object.assign(after.workloads![0]!,{ ingress_arrivals:10,completed:8,rejected:1,in_system:1 });
  expect(compareMixedWorkloads(attempt(base),attempt(after))[0]!.throughputLimited).toBe(false);
  expect(compareMixedWorkloads(attempt({ ...base,covered_ms:0 }),attempt({ ...after,covered_ms:0 }))).toEqual([]);
  const changed={ ...after,model:{ ...after.model,run:{ ...after.model.run,seed:after.model.run.seed+1 } } };
  expect(compareMixedWorkloads(attempt(base),attempt(changed))).toEqual([]);
});
