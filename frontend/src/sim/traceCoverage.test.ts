import { describe, expect, it } from 'vitest';
import recorded from './fixtures/ui-002-example-simulate.json';
import { buildFrame, buildFrameIndex, journeyOf } from './frame';
import { flowSteps } from './flowReplayPlan';
import type { SimulationReport, TraceEvent } from './types';
import { liveBand } from './stationPressure';
const report = recorded.result as unknown as SimulationReport;
function tail(events: readonly TraceEvent[]) {
  return buildFrameIndex({ ...report, trace: [...events], truncation: { ...report.truncation, truncated: true, kept: events.length, dropped: report.trace.length - events.length, first_retained_sequence: events[0]?.sequence ?? 0 } });
}
describe('trace coverage and pressure truth', () => {
  it('does not turn missing gauges into known idle workers', () => {
    const index = tail(report.trace.slice(-10));
    const before = buildFrame(index, 0);
    expect(before.stations.every(station => liveBand(station) === 'unknown')).toBe(true);
    const end = buildFrame(index, 1000);
    expect(end.stations.some(station => station.stateSequence >= 0 && !station.lowerBound)).toBe(true);
  });
  it('uses the actual station and retained time without inventing a journey beginning', () => {
    const event = report.trace.find(event => event.kind === 'journey_end')!;
    const journey = journeyOf(tail([event]), event.request)!;
    expect(journey.visits[0]?.stationId).toBe(event.station_id);
    expect(journey.visits[0]?.arrivalMs).toBe(event.time_ms);
    expect(journey.visits[0]?.waitedMs).toBeNull();
    expect(journey.complete).toBe(false);
    expect(journey.outcome).toBe('completed');
    expect(flowSteps(journey).map(step => step.measuredMs)).toEqual([null, null]);
  });
  it('does not invent completed service when only its start was observed', () => {
    const event = report.trace.find(event => event.kind === 'service_start')!;
    const journey = journeyOf(tail([event]), event.request)!;
    expect(journey.visits[0]?.servedMs).toBeNull();
    expect(flowSteps(journey)[0]).toMatchObject({ kind: 'unknown', measuredMs: null, timeMs: event.time_ms });
  });
  it('replays a rejection without pretending the rejected visit was processed', () => {
    const arrival = report.trace.find(event => event.kind === 'arrival')!;
    const rejection: TraceEvent = { ...arrival, kind: 'rejection', sequence: arrival.sequence + 1 };
    const journey = journeyOf(tail([arrival, rejection]), arrival.request)!;
    expect(journey.outcome).toBe('rejected');
    expect(flowSteps(journey).map(step => step.kind)).toEqual(['reject']);
  });
  it('distinguishes occupied workers from queued pressure', () => {
    const station = buildFrame(buildFrameIndex(report), 1000).stations.find(station => station.servers > 0)!;
    expect(liveBand({ ...station, busyServers: station.servers, queueDepth: 0, lowerBound: false })).toBe('busy');
    expect(liveBand({ ...station, busyServers: station.servers, queueDepth: 2, lowerBound: false })).toBe('saturated');
  });
});

it('retains the actual first observation time when a truncated visit carries outcome metadata', () => {
  const source=report.trace.find(event => event.kind==='service_end')!;
  const event:TraceEvent={ ...source,time_ms:100,kind:'service_end',cache_outcome:'hit' };
  const index=tail([event]);
  expect(index.visitEvents.get(event.request)).toMatchObject({ firstObservedMs:100,lastObservedMs:100,cacheOutcome:'hit' });
});
