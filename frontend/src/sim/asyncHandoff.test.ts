import { expect,it } from 'vitest';
import native from './fixtures/async-handoff.json';
import type { SimulationReport } from './types';
import { buildFrame,buildFrameIndex,journeyOf } from './frame';
import { flowSteps } from './flowReplayPlan';
import { asyncHandoffSummary } from './asyncHandoffSummary';
import validateTraceEvent from '../graph/generated/traceEvent';
it('releases producer occupancy at observed acceptance while the background job remains live', () => {
  const report=native.result as unknown as SimulationReport;
  expect(report.trace.every(event => validateTraceEvent(event))).toBe(true);
  const index=buildFrameIndex(report);
  expect(buildFrame(index,2).stations.find(station => station.id==='api')!.dependencyWaiters).toBe(0);
  expect(buildFrame(index,2).inSystem).toBe(1);
  const journey=journeyOf(index,0)!;
  expect(flowSteps(journey).find(step => step.kind==='handoff')).toMatchObject({ stationId:'queue',timeMs:2,measuredMs:0 });
  expect(journey.totalMs).toBe(12);
  expect(buildFrame(index,22).inSystem).toBe(0);
  expect(asyncHandoffSummary(report.workloads![0]!)).toContain('Producer accepted: 2');
});
