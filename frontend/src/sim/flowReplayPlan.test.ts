import { describe, expect, it } from 'vitest';
import { flowSteps, flowStepAt } from './flowReplayPlan';
import type { RequestJourney } from './frame';

const journey: RequestJourney = { visits: [
  { request: 1, stationId: 'api', stationIndex: 0, arrivalMs: 0, serviceStartMs: 0, serviceEndMs: 10, waitedMs: 0, servedMs: 10, dwellMs: 10 },
  { request: 2, stationId: 'db', stationIndex: 1, arrivalMs: 10, serviceStartMs: 30, serviceEndMs: 50, waitedMs: 20, servedMs: 20, dwellMs: 40 },
], totalMs: 50, reportedEndToEndMs: 50, matches: true, complete: true };

describe('readable flow replay', () => {
  it('makes instantaneous reported handoffs visible without adding measured latency', () => {
    const steps = flowSteps(journey);
    expect(steps.map(step => step.kind)).toEqual(['process', 'transfer', 'wait', 'process', 'finish']);
    expect(steps[1]).toMatchObject({ stationId: 'api', toStationId: 'db', measuredMs: 0, timeMs: 10, durationMs: 1000 });
    expect(steps[2]).toMatchObject({ measuredMs: 20, timeMs: 10 });
    expect(steps.at(-1)?.measuredMs).toBe(50);
  });
  it('holds readable steps and lands correctly on boundaries and the end', () => {
    const steps = flowSteps(journey);
    expect(flowStepAt(steps, 1100)).toEqual({ index: 1, progress: 0 });
    expect(flowStepAt(steps, 1600)).toEqual({ index: 1, progress: 0.5 });
    expect(flowStepAt(steps, Infinity)).toEqual({ index: 4, progress: 1 });
  });
  it('does not synthesize queueing or a hop beyond the retained trace', () => {
    expect(flowSteps({ ...journey, visits: journey.visits.slice(0, 1), complete: false }).map(step => step.kind)).toEqual(['process', 'finish']);
  });
});

it('shows only observed producer acceptance without inventing response latency', () => {
  const accepted={ ...journey,visits:journey.visits.map((visit,index) => index===0 ? { ...visit,asyncAcceptedMs:10 } : visit) };
  const steps=flowSteps(accepted);
  expect(steps.map(step => step.kind)).toEqual(['process','handoff','transfer','wait','process','finish']);
  expect(steps[1]).toMatchObject({ measuredMs:0,timeMs:10,stationId:'api' });
  expect(steps.at(-1)?.measuredMs).toBe(50);
  expect(flowSteps(journey).some(step => step.kind==='handoff')).toBe(false);
});
