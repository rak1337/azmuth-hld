import { describe, expect, it } from 'vitest';
import partial from './fixtures/link-delay.json';
import bandwidth from './fixtures/link-bandwidth.json';
import full from './fixtures/link-delay-full.json';
import { buildFrame, buildFrameIndex, journeyOf } from './frame';
import { flowSteps } from './flowReplayPlan';
import type { SimulationReport } from './types';
const report = partial.result as unknown as SimulationReport;
describe('engine-reported delayed handoffs', () => {
  it('keeps a request on the wire without inventing destination occupancy', () => {
    const frame = buildFrame(buildFrameIndex(report), 5);
    expect(frame.inventoryKnown).toBe(true);
    expect(frame.inSystem).toBe(report.network.in_system);
    expect(frame.edges.find(edge => edge.id === "cdn->api")?.crossings).toBe(1);
    expect(frame.particles).toHaveLength(1);
    expect(frame.particles[0]?.onEdge).toBe(true);
    expect(frame.particles[0]?.toStationId).toBe('api');
    expect(frame.particles[0]?.progress).toBe(0.25);
    expect(frame.stations.find(station => station.id === 'api')?.busyServers).toBe(0);
  });
  it('uses measured transfer time once the destination arrival is observed', () => {
    const index = buildFrameIndex(full.result as unknown as SimulationReport);
    const journey = journeyOf(index, 0)!;
    expect(journey.complete).toBe(true);
    expect(flowSteps(journey).find(step => step.kind === 'transfer')?.measuredMs).toBe(20);
  });
});

it('holds link-queued requests at the sender until their actual serialization starts', () => {
  const report = bandwidth.result as unknown as SimulationReport;
  const frame = buildFrame(buildFrameIndex(report), 5);
  expect(frame.inSystem).toBe(2);
  expect(frame.inventoryKnown).toBe(true);
  expect(frame.edges.find(edge => edge.id === 'cdn->api')?.waitingForLink).toBe(1);
  expect(frame.edges.find(edge => edge.id === 'cdn->api')?.inFlight).toBe(1);
  const waiting = frame.particles.find(particle => particle.waitingForLink)!;
  expect(waiting.progress).toBe(0);
  expect(frame.particles.filter(particle => !particle.waitingForLink)).toHaveLength(1);
});
