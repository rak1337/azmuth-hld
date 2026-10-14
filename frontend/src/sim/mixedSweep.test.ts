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
