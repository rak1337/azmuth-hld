import { expect,it } from 'vitest';
import native from './fixtures/consumer-visibility-overlap.json';
import type { SimulationReport } from './types';
import { buildFrame,buildFrameIndex } from './frame';
import { asyncHandoffSummary } from './asyncHandoffSummary';

it('separates expired physical processing from retained job inventory and newer deliveries', () => {
  const report=native.result as unknown as SimulationReport;
  const index=buildFrameIndex(report);
  const before=buildFrame(index,20);
  expect(before.inSystem).toBe(1);
  expect(before.particles.filter(particle => particle.expiredDelivery)).toHaveLength(0);
  const expired=buildFrame(index,21);
  expect(expired.inSystem).toBe(1);
  expect(expired.particles.find(particle => particle.expiredDelivery)).toMatchObject({ stationId:'worker',stage:'serving',sinceMs:15,untilMs:25 });
  const overlap=buildFrame(index,22);
  expect(overlap.inSystem).toBe(1);
  expect(overlap.particles.filter(particle => particle.stationId==='worker' && particle.stage==='serving')).toHaveLength(2);
  const acknowledged=buildFrame(index,23);
  expect(acknowledged.inSystem).toBe(0);
  expect(acknowledged.particles).toHaveLength(1);
  expect(acknowledged.particles[0]?.expiredDelivery).toBe(true);
  expect(acknowledged.stations.find(station => station.id==='worker')?.busyServers).toBe(1);
  expect(buildFrame(index,25).particles).toHaveLength(0);
  expect(buildFrame(index,25).inSystem).toBe(0);
  expect(asyncHandoffSummary(report.workloads![0]!)).toContain('Receipt visibility');
});

it('does not invent detached service when its start was clipped from the retained trace', () => {
  const report=native.result as unknown as SimulationReport;
  const clipped={ ...report,trace:report.trace.filter(event => event.time_ms>=21),truncation:{ ...report.truncation,truncated:true,dropped:10 } };
  const frame=buildFrame(buildFrameIndex(clipped),23);
  expect(frame.particles.some(particle => particle.expiredDelivery)).toBe(false);
  expect(frame.inventoryKnown).toBe(false);
});

it('paces logical progress at lease expiry while reporting overlapping physical processing', async () => {
  const { journeyOf }=await import('./frame');
  const { flowSteps }=await import('./flowReplayPlan');
  const index=buildFrameIndex(native.result as unknown as SimulationReport);
  const journey=journeyOf(index,0)!;
  const steps=flowSteps(journey);
  expect(journey.totalMs).toBe(23);
  expect(steps.find(step => step.request===2 && step.kind==='process')).toMatchObject({ timeMs:15,measuredMs:6 });
  expect(steps.find(step => step.kind==='lease_expired')).toMatchObject({ timeMs:21,expiredProcessing:1 });
  expect(steps.find(step => step.kind==='redelivery')).toMatchObject({ timeMs:21,measuredMs:1,expiredProcessing:1 });
  expect(steps.at(-1)).toMatchObject({ kind:'finish',timeMs:23,expiredProcessing:1 });
  expect(steps.every(step => step.measuredMs===null || step.measuredMs>=0)).toBe(true);
});
