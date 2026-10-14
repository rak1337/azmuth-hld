import { describe, expect, it } from 'vitest';
import fixture from './fixtures/dependency-outage.json';
import type { SimulationReport } from './types';
import { buildFrameIndex, journeyOf } from './frame';
import { flowSteps } from './flowReplayPlan';
import validateTraceEvent from '../graph/generated/traceEvent';
const report = fixture.result as unknown as SimulationReport;
describe('reported dependency failures', () => {
  it('replays a reported rejection without inventing processing at the unavailable node', () => {
    const rejected = report.trace.find(event => event.rejection_reason === 'unavailable')!;
    expect(validateTraceEvent(rejected)).toBe(true);
    const journey = journeyOf(buildFrameIndex(report), rejected.request)!;
    expect(journey.outcome).toBe('rejected');
    expect(flowSteps(journey).at(-1)?.kind).toBe('reject');
    expect(flowSteps(journey).some(step => step.stationId === 'api' && step.kind === 'process')).toBe(false);
    expect(report.network.ingress_arrivals).toBe(report.network.completed + report.network.rejected + report.network.in_system);
  });
  it('validates the actual rejection reason and refuses an invented reason', () => {
    const rejected = report.trace.find(event => event.kind === 'rejection')!;
    expect(validateTraceEvent({ ...rejected,rejection_reason:'pretend_failure' })).toBe(false);
  });
});
