import { expect,it } from 'vitest';
import completed from './fixtures/consumer-redelivery.json';
import exhausted from './fixtures/consumer-redelivery-exhausted.json';
import expired from './fixtures/consumer-redelivery-deadline.json';
import type { SimulationReport } from './types';
import { buildFrame,buildFrameIndex,journeyOf } from './frame';
import { flowSteps } from './flowReplayPlan';
import validateTraceEvent from '../graph/generated/traceEvent';
it('keeps one job through broker backoff and uses only real consumer-wire transfers', () => {
  const report=completed.result as unknown as SimulationReport;
  expect(report.trace.every(event => validateTraceEvent(event))).toBe(true);
  const index=buildFrameIndex(report);
  for (const time of [0,2,12,15,16,23,24,34]) expect(buildFrame(index,time).inSystem).toBe(1);
  expect(buildFrame(index,35).inSystem).toBe(0);
  const waiting=buildFrame(index,16);
  expect(waiting.particles).toHaveLength(1);
  expect(waiting.particles[0]).toMatchObject({ stationId:'queue',stage:'redelivery_backoff' });
  expect(waiting.stations.find(station => station.id==='worker')!.busyServers).toBe(0);
  const journey=journeyOf(index,0)!;
  expect(journey.complete).toBe(true);
  expect(journey.totalMs).toBe(35);
  expect(journey.matches).toBe(true);
  const steps=flowSteps(journey);
  expect(steps.find(step => step.kind==='redelivery')).toMatchObject({ stationId:'queue',timeMs:15,measuredMs:9 });
  expect(steps.some(step => step.kind==='transfer' && step.stationId==='worker' && step.toStationId==='queue')).toBe(false);
  expect(steps.filter(step => step.kind==='transfer' && step.stationId==='queue' && step.toStationId==='worker')).toHaveLength(2);
  expect(steps.filter(step => step.kind==='process' && step.stationId==='queue')).toHaveLength(1);
});
it('ends exhausted and deadline-cancelled jobs without reappearing at late acknowledgements', () => {
  for (const [fixture,end] of [[exhausted,45],[expired,20]] as const) {
    const report=fixture.result as unknown as SimulationReport;
    const index=buildFrameIndex(report);
    expect(buildFrame(index,end-1).inSystem).toBe(1);
    expect(buildFrame(index,end).inSystem).toBe(0);
    expect(buildFrame(index,60).inSystem).toBe(0);
    expect(report.network.ingress_arrivals).toBe(1);
    expect(report.network.rejected).toBe(1);
  }
});
