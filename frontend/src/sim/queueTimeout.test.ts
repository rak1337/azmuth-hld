import { expect, it } from 'vitest';
import fixture from './fixtures/queue-timeout.json';
import { buildFrameIndex, journeyOf, buildFrame } from './frame';
import { flowSteps } from './flowReplayPlan';
import type { SimulationReport } from './types';
import validateTraceEvent from '../graph/generated/traceEvent';
const report = fixture.result as unknown as SimulationReport;
it('replays native queue expiry as measured waiting followed by rejection with no processing', () => {
  const rejection = report.trace.find(event => event.rejection_reason === 'queue_timeout')!;
  expect(validateTraceEvent(rejection)).toBe(true);
  const index = buildFrameIndex(report);
  const journey = journeyOf(index,rejection.request)!;
  expect(journey.outcome).toBe('rejected');
  const steps = flowSteps(journey);
  expect(steps.map(step => step.kind)).toEqual(['wait','reject']);
  expect(steps[0]?.measuredMs).toBe(5);
  expect(buildFrame(index,rejection.time_ms).particles.some(particle => particle.request === rejection.request)).toBe(false);
});
