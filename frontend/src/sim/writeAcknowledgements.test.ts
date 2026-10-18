import { expect, it } from 'vitest';
import success from './fixtures/write-ack.json';
import expired from './fixtures/write-ack-deadline.json';
import pending from './fixtures/write-ack-pending.json';
import type { SimulationReport } from './types';
import { buildFrame, buildFrameIndex, journeyOf } from './frame';
import { flowSteps } from './flowReplayPlan';
import { readCopyCount, writeCopyCount } from './writeAcknowledgements';
import { writeAckSummary } from './writeAckSummary';
import validateTraceEvent from '../graph/generated/traceEvent';
const report=success.result as unknown as SimulationReport;
it('replays acknowledgement waiting separately from processing and actual wire time', () => {
  expect(report.trace.every(event => validateTraceEvent(event))).toBe(true);
  const index=buildFrameIndex(report);
  const root=report.trace.find(event => event.kind==='arrival' && event.parent_request===null)!.request;
  const waiting=buildFrame(index,5);
  expect(waiting.inSystem).toBe(1);
  expect(waiting.particles.some(particle => particle.stationId==='primary' && particle.stage==='awaiting_ack')).toBe(true);
  expect(waiting.stations.find(station => station.id==='primary')!.busyServers).toBe(0);
  expect(waiting.stations.find(station => station.id==='api')!.dependencyWaiters).toBe(1);
  expect(buildFrame(index,11).inSystem).toBe(0);
  const journey=journeyOf(index,root)!;
  expect(journey.totalMs).toBe(11);
  expect(journey.reportedEndToEndMs).toBe(11);
  expect(journey.matches).toBe(true);
  const steps=flowSteps(journey);
  expect(steps.find(step => step.kind==='ack')).toMatchObject({ measuredMs:10,timeMs:1,stationId:'primary' });
  expect(steps.filter(step => step.kind==='transfer').every(step => step.measuredMs===0)).toBe(true);
});
it('keeps pending evidence incomplete and does not resurrect deadline-cancelled writes', () => {
  const partial=pending.result as unknown as SimulationReport;
  const index=buildFrameIndex(partial);
  const root=partial.trace.find(event => event.kind==='arrival' && event.parent_request===null)!.request;
  expect(partial.workloads![0]!.write_acks_pending).toBe(1);
  const journey=journeyOf(index,root)!;
  expect(journey.complete).toBe(false);
  expect(flowSteps(journey).find(step => step.kind==='ack')!.measuredMs).toBeNull();
  const deadline=expired.result as unknown as SimulationReport;
  expect(buildFrame(buildFrameIndex(deadline),30).inSystem).toBe(0);
  expect(deadline.trace.some(event => event.kind==='write_ack')).toBe(false);
  expect(writeAckSummary(deadline.workloads![0]!)).toContain('1 expired');
  expect(deadline.replication!.every(replica => replica.replica_version===1)).toBe(true);
});
it('counts physical copies across profiles without duplicating declarations', () => {
  const write=report.model.run.workloads![0]!;
  expect(writeCopyCount([write,{ ...write,id:'peer' }],write)).toBe(3);
  expect(writeCopyCount([],{ ...write,replication:[] })).toBe(0);
});

it('bounds read thresholds by every visited replica group without double-counting declarations', () => {
  const read={ id:'reads',path:['api','replica','other'],arrival_interval_ms:10,duration_ms:100 };
  const declarations={ ...read,replication:[{ primary:'primary',replica:'replica',lag_ms:5 },{ primary:'primary',replica:'extra',lag_ms:10 },{ primary:'secondary',replica:'other',lag_ms:2 }] };
  expect(readCopyCount([declarations,declarations],read)).toBe(2);
  expect(readCopyCount([declarations],{ ...read,path:['api','replica'] })).toBe(3);
  expect(readCopyCount([declarations],{ ...read,path:['api'] })).toBe(0);
});

it('offers the same copy threshold at a primary or its same-group fallback', () => {
  const read={ id:'read',path:['api','replica'],arrival_interval_ms:10,duration_ms:100 };
  const declaration={ ...read,replication:[{ primary:'primary',replica:'replica',lag_ms:5 },{ primary:'primary',replica:'backup',lag_ms:10 }] };
  expect(readCopyCount([declaration],{ ...read,path:['api','primary'] })).toBe(3);
  expect(readCopyCount([declaration],{ ...read,failover:[{ primary:'replica',backup:'primary' }] })).toBe(3);
});
