import { expect, it } from 'vitest';
import fixture from './fixtures/replica-barrier.json';
import { buildFrame, buildFrameIndex, journeyOf } from './frame';
import { flowSteps } from './flowReplayPlan';
import type { SimulationReport } from './types';
import validateTraceEvent from '../graph/generated/traceEvent';
const report=fixture.result as unknown as SimulationReport;
it('replays measured freshness waiting without consuming a worker', () => {
  const arrival=report.trace.find(event => event.kind==='arrival' && event.station_id==='replica' && event.time_ms===5)!;
  expect(arrival.required_replica_version).toBe(1);
  expect(validateTraceEvent(arrival)).toBe(true);
  const index=buildFrameIndex(report);
  const wait=flowSteps(journeyOf(index,arrival.request)!).find(step => step.stationId==='replica' && step.kind==='wait');
  expect(wait?.measuredMs).toBe(6);
  const replica=buildFrame(index,6).stations.find(station => station.id==='replica')!;
  expect(replica.busyServers).toBe(0);
  expect(replica.queueDepth).toBe(1);
});
