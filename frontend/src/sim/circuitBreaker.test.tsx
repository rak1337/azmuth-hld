import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, expect, it } from 'vitest';
import fixture from './fixtures/circuit-breaker.json';
import type { SimulationReport } from './types';
import { CircuitEvidence } from './evidence/CircuitEvidence';
import { buildFrame, buildFrameIndex, journeyOf } from './frame';
import { flowSteps } from './flowReplayPlan';
import validateCircuitMetrics from '../graph/generated/circuitMetrics';
const report=fixture.result as unknown as SimulationReport;
afterEach(cleanup);
it('shows actual run-end circuit evidence without pretending it is playhead state', () => {
  expect(validateCircuitMetrics(report.circuits![0])).toBe(true);
  expect(report.circuits![0]?.blocked_calls).toBe(4);
  render(<CircuitEvidence report={report} />);
  expect(screen.getByRole('table',{ name:'Circuit evidence' })).toBeTruthy();
  expect(screen.getByText(/not circuit states at the replay playhead/)).toBeTruthy();
});
it('replays skipped calls without fabricating a dependency visit or station rejection', () => {
  const blocked=report.trace.find(event => event.rejection_reason==='circuit_open')!;
  const index=buildFrameIndex(report);
  const journey=journeyOf(index,blocked.request)!;
  expect(journey.visits.map(visit => visit.stationId)).toEqual(['cdn']);
  expect(flowSteps(journey).filter(step => step.kind==='transfer')).toHaveLength(0);
  expect(buildFrame(index,blocked.time_ms).stations.find(station => station.id==='cdn')?.rejectionsSeen).toBe(0);
  const probe=report.trace.find(event => event.kind==='route' && event.circuit_probe)!;
  expect(probe.route_to).toBe('api');
  expect(journeyOf(index,probe.request)?.outcome).toBe('completed');
});
