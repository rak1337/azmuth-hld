import { physicalReadSummary } from './physicalReadSummary';
import { expect,it } from 'vitest';
import fixture from './fixtures/physical-read-quorum.json';
import deadline from './fixtures/physical-read-deadline.json';
import type { SimulationReport } from './types';
import { buildFrame,buildFrameIndex,journeyOf } from './frame';
import { flowSteps } from './flowReplayPlan';
import { particlePoint } from './TrafficCanvas';

const report=fixture.result as unknown as SimulationReport;
it('shows parallel queries and replies while counting one logical journey', () => {
  const index=buildFrameIndex(report),outbound=buildFrame(index,2);
  expect(outbound.inSystem).toBe(1);
  expect(outbound.particles.filter(particle => particle.onEdge)).toHaveLength(2);
  expect(outbound.particles.find(particle => !particle.queryBranch)).toMatchObject({stationId:'api',stage:'awaiting_read_quorum'});
  expect(outbound.edges.filter(edge => edge.fromStationId==='api').map(edge => edge.inFlight)).toEqual([1,1]);
  const processing=buildFrame(index,5);
  expect(processing.inSystem).toBe(1);
  expect(processing.particles.find(particle => particle.stationId==='primary' && !particle.onEdge)).toMatchObject({stage:'serving',queryBranch:true});
  expect(processing.stations.find(station => station.id==='primary')?.busyServers).toBe(1);
  const late=buildFrame(index,10);
  expect(late.inSystem).toBe(0);
  expect(late.edges.find(edge => edge.id==='replica->api')).toMatchObject({queryReply:true,crossings:1,inFlight:1});
  expect(buildFrame(index,13).edges.find(edge => edge.id==='replica->api')).toMatchObject({crossings:1,inFlight:0});
  expect(late.particles).toHaveLength(1);
  expect(late.particles[0]).toMatchObject({stationId:'replica',toStationId:'api',queryReply:true,onEdge:true});
  expect(buildFrame(index,13).particles).toHaveLength(0);
});
it('draws replies backward along the actual read wire without inventing geometry', () => {
  const packet=buildFrame(buildFrameIndex(report),10).particles[0]!;
  const route=[{x:0,y:0},{x:100,y:0}];
  const point=particlePoint(packet,{},new Map([['api->replica',route]]),false);
  expect(point?.x).toBeCloseTo(60);
  expect(particlePoint(packet,{},new Map(),false)).toBeNull();
});
it('does not invent packets when their send event is outside the retained trace', () => {
  const clipped={...report,trace:report.trace.filter(event => event.time_ms>=10),truncation:{...report.truncation,truncated:true,dropped:1}};
  const frame=buildFrame(buildFrameIndex(clipped),10);
  expect(frame.particles.filter(particle => particle.onEdge)).toHaveLength(0);
  expect(frame.inventoryKnown).toBe(false);
});

it('follows the coordinator journey when a physical branch is selected', () => {
  const index=buildFrameIndex(report),branch=[...index.queryBranches][0]!;
  const journey=journeyOf(index,branch)!;
  expect(journey.totalMs).toBe(9);
  expect(journey.complete).toBe(true);
  expect(journey.visits.map(visit => visit.stationId)).toEqual(['api']);
  expect(flowSteps(journey).find(step => step.kind==='read_quorum')).toMatchObject({timeMs:1,measuredMs:8});
});

it('keeps cancelled query packets until their actual receipt without resurrecting database visits', () => {
  const index=buildFrameIndex(deadline.result as unknown as SimulationReport);
  expect(buildFrame(index,2).inSystem).toBe(0);
  expect(buildFrame(index,3).particles.filter(particle => particle.onEdge)).toHaveLength(2);
  expect(buildFrame(index,4).particles.filter(particle => particle.onEdge)).toHaveLength(1);
  expect(buildFrame(index,6).particles).toHaveLength(0);
  expect(index.trace.filter(event => event.kind==='arrival').map(event => event.station_id)).toEqual(['api']);
});

it('reports whole-run protocol evidence independently of replay retention', () => {
  const workload=report.workloads![0]!;
  expect(physicalReadSummary(workload)).toContain('1 satisfied');
  expect(physicalReadSummary(workload)).toContain('1 late');
  expect(physicalReadSummary({...workload,physical_reads:undefined})).toBe('Physical read evidence unavailable.');
});

it('keeps late queued and processing branches out of logical inventory while preserving shared-worker pressure', async () => {
  const {default:overlap}=await import('./fixtures/quorum-overlap.json');
  const index=buildFrameIndex(overlap.result as unknown as SimulationReport);
  const pending=buildFrame(index,16);
  expect(pending.inSystem).toBe(2);
  expect(pending.stations.find(station => station.id==='replica')).toMatchObject({busyServers:1,queueDepth:2});
  const expiredQueue=buildFrame(index,18);
  expect(expiredQueue.stations.find(station => station.id==='replica')).toMatchObject({busyServers:1,queueDepth:1,rejectionsSeen:1});
  const detached=buildFrame(index,23);
  expect(detached.inSystem).toBe(0);
  expect(detached.particles).toContainEqual(expect.objectContaining({stationId:'replica',stage:'serving',queryBranch:true,onEdge:false}));
  expect(detached.stations.find(station => station.id==='api')).toMatchObject({busyServers:0,queueDepth:0});
  expect(buildFrame(index,32).particles).toHaveLength(0);
});
it('cancels a newer read without erasing an older query that times out later', async () => {
  const {default:overlap}=await import('./fixtures/quorum-overlap-deadline.json');
  const index=buildFrameIndex(overlap.result as unknown as SimulationReport);
  const cancelled=buildFrame(index,17);
  expect(cancelled.inSystem).toBe(1);
  expect(cancelled.stations.find(station => station.id==='api')).toMatchObject({busyServers:0,queueDepth:0});
  expect(cancelled.stations.find(station => station.id==='primary')).toMatchObject({busyServers:0});
  expect(cancelled.stations.find(station => station.id==='replica')).toMatchObject({busyServers:1,queueDepth:1});
  expect(buildFrame(index,18).stations.find(station => station.id==='replica')).toMatchObject({busyServers:1,queueDepth:0,rejectionsSeen:2});
  expect(buildFrame(index,20).particles).toHaveLength(0);
});

it('reports reply serialization queues on the reverse channel of the existing read wire', async () => {
  const {default:a}=await import('./fixtures/reply-bandwidth-before.json');
  const {default:b}=await import('./fixtures/reply-bandwidth-after.json');
  const queued=buildFrame(buildFrameIndex(a.result as unknown as SimulationReport),18);
  const faster=buildFrame(buildFrameIndex(b.result as unknown as SimulationReport),18);
  expect(queued.edges.find(edge => edge.id==='primary->api')).toMatchObject({queryReply:true,crossings:2,inFlight:1,waitingForLink:1});
  expect(faster.edges.find(edge => edge.id==='primary->api')).toMatchObject({queryReply:true,crossings:2,inFlight:1,waitingForLink:0});
  expect(queued.inSystem).toBe(2);
  expect(faster.inSystem).toBe(1);
});
