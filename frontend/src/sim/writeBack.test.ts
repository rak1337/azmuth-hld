import { expect,it } from 'vitest';
import native from './fixtures/content-cache-write-back.json';
import type { SimulationReport } from './types';
import { buildFrame,buildFrameIndex,journeyOf } from './frame';
import { flowSteps } from './flowReplayPlan';
import { queueExplanation } from './queueExplanation';
import validateTraceEvent from '../graph/generated/traceEvent';

it('shows cache acceptance before real origin completion without another ingress', () => {
  const report=native.result as unknown as SimulationReport;
  expect(report.trace.every(event => validateTraceEvent(event))).toBe(true);
  const index=buildFrameIndex(report);
  const frame=buildFrame(index,2);
  expect(frame.inSystem).toBe(1);
  expect(frame.stations.find(station => station.id==='db')?.busyServers).toBe(1);
  const steps=flowSteps(journeyOf(index,0)!);
  expect(steps.find(step => step.kind==='handoff')).toMatchObject({ stationId:'cache',timeMs:1 });
  expect(steps.at(-1)).toMatchObject({ kind:'finish',stationId:'db',timeMs:11 });
  expect(report.network.ingress_arrivals).toBe(2);
  const facts=queueExplanation(report,frame.stations.find(station => station.id==='cache')!).join(' ');
  expect(facts).toContain('1 writes accepted into the cache');
  expect(facts).toContain('1 downstream origin jobs completed');
  expect(facts).toContain('not durable persistence');
});
