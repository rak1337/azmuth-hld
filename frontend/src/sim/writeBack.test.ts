import { expect,it } from 'vitest';
import native from './fixtures/content-cache-write-back.json';
import type { SimulationReport } from './types';
import { buildFrame,buildFrameIndex,journeyOf } from './frame';
import { flowSteps } from './flowReplayPlan';
import { queueExplanation } from './queueExplanation';
import validateTraceEvent from '../graph/generated/traceEvent';

it('shows cache acceptance before real origin completion without another ingress', () => {
  const report=native.result as unknown as SimulationReport;
  expect(report.trace.every(event => validateTraceEvent(event))).toBe(true);
  const index=buildFrameIndex(report);
  const frame=buildFrame(index,2);
  expect(frame.inSystem).toBe(1);
  expect(frame.stations.find(station => station.id==='db')?.busyServers).toBe(1);
  const steps=flowSteps(journeyOf(index,0)!);
  expect(steps.find(step => step.kind==='handoff')).toMatchObject({ stationId:'cache',timeMs:1 });
  expect(steps.at(-1)).toMatchObject({ kind:'finish',stationId:'db',timeMs:11 });
  expect(report.network.ingress_arrivals).toBe(2);
  const facts=queueExplanation(report,frame.stations.find(station => station.id==='cache')!).join(' ');
  expect(facts).toContain('1 writes accepted into the cache');
  expect(facts).toContain('1 downstream origin jobs completed');
  expect(facts).toContain('not durable persistence');
});

it('synchronizes shared policy and acceptance for writers while keeping reads synchronous', async () => {
  const { updateSharedCaches,joinSharedCaches }=await import('./settings/sharedCacheSettings');
  const { withOperation }=await import('./workloadWiring');
  const workloads=(native.result as unknown as SimulationReport).model.run.workloads!;
  const read=workloads.find(workload => workload.operation==='read')!;
  const write=workloads.find(workload => workload.operation==='write')!;
  const through=updateSharedCaches(workloads,read.id,read.cache_rules!.map(rule => ({ ...rule,write_policy:'write_through' })));
  expect(through.find(workload => workload.operation==='write')?.async_handoff).toBeUndefined();
  const back=updateSharedCaches(through,read.id,read.cache_rules!);
  expect(back.find(workload => workload.operation==='write')?.async_handoff).toBe('cache');
  expect(back.find(workload => workload.operation==='read')?.async_handoff).toBeUndefined();
  expect(joinSharedCaches([read],through.find(workload => workload.operation==='write')!).async_handoff).toBe('cache');
  const graph={ nodes:[],edges:[] } as unknown as import('@azmuth-hld/contracts').Graph;
  expect(withOperation(graph,write,'read').async_handoff).toBeUndefined();
  expect(withOperation(graph,read,'write').async_handoff).toBe('cache');
});

it('keeps write-back acceptance when the cache is the declared workload entry', async () => {
  const { withCacheAcceptance }=await import('./cacheAcceptance');
  const { withFailover }=await import('./workloadWiring');
  const { saveWorkloadProfile,readProfiles,applyProfile }=await import('./workloadProfileStorage');
  const { defaultRunSettings }=await import('./runInputs');
  const write=(native.result as unknown as SimulationReport).model.run.workloads!.find(workload => workload.operation==='write')!;
  const entry=withCacheAcceptance({ ...write,path:write.path.slice(1),async_handoff:undefined });
  expect(entry.async_handoff).toBe('cache');
  expect(withFailover(entry,[]).async_handoff).toBe('cache');
  saveWorkloadProfile('entry-write-back',entry);
  expect(applyProfile(defaultRunSettings(),readProfiles('entry-write-back')[0]!).workloads![0]).toMatchObject({ path:['cache','db'],async_handoff:'cache' });
});
