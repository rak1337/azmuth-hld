import { expect, it } from 'vitest';
import fixture from './fixtures/failover.json';
import { buildFrameIndex, journeyOf } from './frame';
import { flowSteps } from './flowReplayPlan';
import type { SimulationReport } from './types';
import validateTraceEvent from '../graph/generated/traceEvent';
const report=fixture.result as unknown as SimulationReport;
it('replays the native backup route and actual wire delay without visiting the unavailable primary', () => {
  const route=report.trace.find(event => event.failover_from==='api')!;
  expect(route.route_to).toBe('backup');
  expect(validateTraceEvent(route)).toBe(true);
  const index=buildFrameIndex(report);
  const journey=journeyOf(index,route.request)!;
  expect(journey.visits.map(visit => visit.stationId)).toEqual(['cdn','backup','primary']);
  expect(flowSteps(journey).find(step => step.kind==='transfer')?.measuredMs).toBe(5);
  expect(report.workloads![0]?.failovers).toBe(2);
  expect(report.network.rejected).toBe(0);
});
