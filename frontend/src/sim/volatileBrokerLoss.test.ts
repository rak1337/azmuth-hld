import { expect,it } from 'vitest';
import queued from './fixtures/volatile-broker-queued.json';
import timeout from './fixtures/volatile-broker-queued-timeout.json';
import waiting from './fixtures/volatile-broker-ack-wait.json';
import type { SimulationReport } from './types';
import { buildFrame,buildFrameIndex,journeyOf } from './frame';
import { flowSteps } from './flowReplayPlan';
import { asyncHandoffSummary } from './asyncHandoffSummary';
it('separates lost jobs from queued and running physical consumer visits', () => {
  const report=queued.result as unknown as SimulationReport,index=buildFrameIndex(report);
  const lost=buildFrame(index,3);
  expect(lost.inSystem).toBe(0);expect(lost.rejectionsSeen).toBe(2);
  expect(lost.particles.filter(particle => particle.orphanedDelivery).map(particle => particle.stage).sort()).toEqual(['queued','serving']);
  expect(lost.stations.find(station => station.id==='worker')).toMatchObject({ busyServers:1,queueDepth:1,rejectionsSeen:0 });
  expect(buildFrame(index,10).particles).toHaveLength(1);
  expect(buildFrame(index,10).particles[0]).toMatchObject({ stage:'serving',orphanedDelivery:true,sinceMs:10 });
  expect(buildFrame(index,20).particles).toHaveLength(0);
  const summary=asyncHandoffSummary(report.workloads![0]!);
  expect(summary).toContain('Lost messages: 2');expect(summary).toContain('delivered completions after loss: 2');
  const workerArrivals=report.trace.filter(event => event.kind==='arrival' && event.station_id==='worker');
  const steps=flowSteps(journeyOf(index,workerArrivals[1]!.request)!);
  expect(steps.some(step => step.kind==='process' && step.stationId==='worker')).toBe(false);
  expect(steps.at(-1)).toMatchObject({ kind:'reject',timeMs:3 });
});
it('closes physical queued timeout without adding a second failed-job outcome', () => {
  const report=timeout.result as unknown as SimulationReport,index=buildFrameIndex(report);
  const frame=buildFrame(index,6);
  expect(frame.inSystem).toBe(0);expect(frame.rejectionsSeen).toBe(2);
  expect(frame.particles.filter(particle => particle.orphanedDelivery)).toHaveLength(1);
  expect(frame.stations.find(station => station.id==='worker')).toMatchObject({ queueDepth:0,busyServers:1,rejectionsSeen:1 });
});
it('does not invent processing during an acknowledgement wait whose broker record is lost', () => {
  const report=waiting.result as unknown as SimulationReport;
  expect(buildFrame(buildFrameIndex(report),3).particles).toHaveLength(0);
  expect(report.workloads![0]!.async_handoff!.consumer_ack!.lost).toBe(1);
  expect(asyncHandoffSummary(report.workloads![0]!)).toContain('1 acknowledgement waits closed by broker message loss');
});
