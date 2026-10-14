import { expect, it } from 'vitest';
import fixture from './fixtures/cache-return.json';
import { buildFrameIndex, journeyOf } from './frame';
import { flowSteps } from './flowReplayPlan';
import type { SimulationReport } from './types';
const report = fixture.result as unknown as SimulationReport;
it('follows native return lineage through two distinct visits to the same caller', () => {
  const completion = report.trace.find(event => event.kind === 'journey_end')!;
  const journey = journeyOf(buildFrameIndex(report),completion.request)!;
  expect(journey.visits.map(visit => visit.stationId)).toEqual(['api','cache','api']);
  expect(new Set(journey.visits.map(visit => visit.request)).size).toBe(3);
  expect(journey.outcome).toBe('completed');
  const transfers = flowSteps(journey).filter(step => step.kind === 'transfer');
  expect(transfers.map(step => [step.stationId,step.toStationId])).toEqual([['api','cache'],['cache','api']]);
  expect(transfers[1]?.measuredMs).toBe(20);
  expect(report.stations.find(station => station.station_id === 'cdn')?.arrivals).toBe(0);
});
