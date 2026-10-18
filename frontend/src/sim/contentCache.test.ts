import { expect,it } from 'vitest';
import fixture from './fixtures/content-cache-warm.json';
import ttlFixture from './fixtures/content-cache-ttl.json';
import writeFixture from './fixtures/content-cache-write-through.json';
import type { SimulationReport } from './types';
import { buildFrame,buildFrameIndex,journeyOf } from './frame';
import { flowSteps } from './flowReplayPlan';
import { queueExplanation } from './queueExplanation';
import validateStationMetrics from '../graph/generated/stationMetrics';
const report=fixture.result as unknown as SimulationReport;
it('replays the native cold miss and later warm hits without inventing fill traffic', () => {
  const index=buildFrameIndex(report);
  const journeys=report.trace.filter(event => event.kind==='journey_end').map(event => journeyOf(index,event.request)!);
  expect(journeys.map(journey => journey.visits.map(visit => visit.stationId))).toEqual([['cdn','api','primary'],['cdn'],['cdn'],['cdn']]);
  expect(journeys.slice(1).every(journey => !flowSteps(journey).some(step => step.kind==='transfer'))).toBe(true);
  expect(buildFrame(index,report.covered_ms).inSystem).toBe(0);
  expect(report.stations.every(station => validateStationMetrics(station))).toBe(true);
});
it('explains full-state cache inventory independently of retained replay', () => {
  const clipped={ ...report,trace:[] };
  const station=buildFrame(buildFrameIndex(clipped),report.covered_ms).stations.find(item => item.id==='cdn')!;
  const facts=queueExplanation(clipped,station).join(' ');
  expect(facts).toContain('hits 3, misses 1, successful read fills 1');
  expect(facts).toContain('1 of 2 keys are resident');
  expect(facts).toContain('not reported network packets or stored values');
  const legacy={ ...report,stations:report.stations.map(item => ({ ...item,cache:undefined })) };
  expect(queueExplanation(legacy,station).join(' ')).toContain('cache-content evidence is unavailable');
});

it('replays the native expired lookup as another miss and preserves boundary expiry without trace evidence', () => {
  const expiring=ttlFixture.result as unknown as SimulationReport;
  const index=buildFrameIndex(expiring);
  const paths=expiring.trace.filter(event => event.kind==='journey_end').map(event => journeyOf(index,event.request)!.visits.map(visit => visit.stationId));
  expect(paths).toEqual([['cdn','api','primary'],['cdn'],['cdn','api','primary'],['cdn']]);
  const station=buildFrame(index,expiring.covered_ms).stations.find(item => item.id==='cdn')!;
  expect(queueExplanation({ ...expiring,trace:[] },station).join(' ')).toContain('expirations 2');
  expect(queueExplanation({ ...expiring,trace:[] },station).join(' ')).toContain('0 of 2 keys are resident');
  expect(queueExplanation(report,station).join(' ')).toContain('expirations unavailable');
});

it('replays native write-through as a real origin write followed by a locally served read', () => {
  const report=writeFixture.result as unknown as SimulationReport;
  const index=buildFrameIndex(report);
  const paths=report.trace.filter(event => event.kind==='journey_end').map(event => journeyOf(index,event.request)!.visits.map(visit => visit.stationId));
  expect(paths).toEqual([['cdn','api'],['cdn'],['cdn','api'],['cdn']]);
  expect(report.trace.some(event => event.workload_id==='write-2' && event.station_id==='cdn' && event.cache_outcome==='bypass')).toBe(true);
  const station=buildFrame(buildFrameIndex({ ...report,trace:[] }),report.covered_ms).stations.find(item => item.id==='cdn')!;
  const facts=queueExplanation(report,station).join(' ');
  expect(facts).toContain('successful read fills 1');
  expect(facts).toContain('successful write fills 1');
  expect(facts).toContain('separate from read misses');
  const legacy={ ...report,stations:report.stations.map(item => ({ ...item,cache:item.cache ? { ...item.cache,write_through:undefined } : undefined })) };
  expect(queueExplanation(legacy,station).join(' ')).toContain('write-through evidence is unavailable');
});
