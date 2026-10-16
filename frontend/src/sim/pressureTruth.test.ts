import { expect, it } from 'vitest';
import recorded from './fixtures/ui-002-example-simulate.json';
import { buildFrameIndex } from './frame';
import { pressureConstraint, queueGrowthAt } from './pressure';
import { nextSaturationMs } from './playback';
import type { SimulationResponse, TraceEvent } from './types';
const source=recorded as unknown as SimulationResponse;
const result=source.result!;
const station=result.model.stations.find(station => station.id==='api')!;
const base=result.trace.find(event => event.station_id==='api')!;
function event(time:number,queue:number,busy:number,sequence=time):TraceEvent { return { ...base,time_ms:time,sequence,queue_depth:queue,busy_servers:busy,kind:'enqueue' }; }
function report(events:TraceEvent[],truncated=false):SimulationResponse {
  return { ...source,result:{ ...result,trace:events,truncation:{ ...result.truncation,truncated,kept:events.length,dropped:truncated ? 10 : 0 } } };
}
it('does not show future queue growth or call an upstream source a blocked caller', () => {
  const response=report([event(10,0,1),event(20,1,station.servers),event(100,50,station.servers)]);
  const index=buildFrameIndex(response.result!);
  expect(queueGrowthAt(index,'api',25)).toMatchObject({ minDepth:0,maxDepth:1,depthAtPosition:1,busyServersAtPosition:station.servers,toMs:20 });
  expect(queueGrowthAt(index,'api',100)?.maxDepth).toBe(50);
  expect(queueGrowthAt(index,'api',25)?.maxDepth).toBe(1);
  const constraint=pressureConstraint({ report:response.result!,index,capacity:null,position:25 })!;
  expect(constraint.headline).toContain('whole-run utilisation');
  expect(constraint.headline).not.toContain('is waiting on');
  expect(constraint.evidence[0]!.text).not.toContain('50');
});
it('does not turn missing retained station state into zero pressure', () => {
  const response=report([event(100,8,station.servers)],true);
  const index=buildFrameIndex(response.result!);
  expect(queueGrowthAt(index,'api',50)).toBeNull();
  // Force this station as the aggregate selection without changing the missing trace state.
  const selected={ ...response.result!,stations:response.result!.stations.map(metric => ({ ...metric,utilisation_permille:metric.station_id==='api' ? 1000 : 0 })) };
  const constraint=pressureConstraint({ report:selected,index,capacity:null,position:50 })!;
  expect(constraint.headline).toContain('state unavailable');
  expect(constraint.evidence[0]!.source).toBe('unavailable');
});
it('does not describe a falling queue as having held at its peak', () => {
  const response=report([event(10,5,station.servers),event(20,1,station.servers)],true);
  const index=buildFrameIndex(response.result!);
  expect(queueGrowthAt(index,'api',25)).toMatchObject({ minDepth:5,maxDepth:5,depthAtPosition:1 });
  const selected={ ...response.result!,stations:response.result!.stations.map(metric => ({ ...metric,utilisation_permille:metric.station_id==='api' ? 1000 : 0 })) };
  const constraint=pressureConstraint({ report:selected,index,capacity:null,position:25 })!;
  expect(constraint.evidence[0]!.text).toContain('peak 5');
  expect(constraint.evidence[0]!.text).toContain('1 queued');
  expect(constraint.evidence[0]!.text).not.toContain('held');
});
it('skips full workers without waiting and transient same-time pressure', () => {
  const response=report([event(10,0,station.servers),event(20,1,station.servers,1),event(20,0,station.servers,2),event(30,2,station.servers)]);
  expect(nextSaturationMs(response,0)).toBe(30);
  expect(nextSaturationMs(response,30)).toBeNull();
});
