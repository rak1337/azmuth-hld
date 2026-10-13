import { describe, expect, it } from 'vitest';
import recorded from './fixtures/routing-lineage.json';
import { buildFrame, buildFrameIndex, journeyOf } from './frame';
import type { SimulationReport } from './types';
import validateTraceEvent from '../graph/generated/traceEvent';
const report = recorded.result as unknown as SimulationReport;
describe('engine-reported routing lineage', () => {
  it('does not attach simultaneous ingress to an outstanding route', () => {
    const index = buildFrameIndex(report);
    const arrivals = report.trace.filter(event => event.kind === 'arrival' && event.station_id === 'api' && event.time_ms === 0);
    expect(arrivals).toHaveLength(2);
    const ingress = arrivals.find(event => event.parent_request === null)!;
    const routed = arrivals.find(event => event.parent_request !== null)!;
    expect(index.hopByArrival.has(ingress.request)).toBe(false);
    expect(index.hopByArrival.get(routed.request)?.request).toBe(routed.parent_request);
    for (const hop of index.hops) {
      const child = report.trace.find(event => event.kind === 'arrival' && event.request === hop.arrivalRequest)!;
      expect(child.parent_request).toBe(hop.request);
    }
  });
  it('does not infer parent routes missing from a retained suffix or legacy trace', () => {
    const arrival = report.trace.find(event => event.kind === 'arrival' && event.parent_request != null)!;
    const index = buildFrameIndex({ ...report, trace: [arrival], truncation: { ...report.truncation, truncated: true } });
    expect(index.hops).toEqual([]);
    expect(journeyOf(index, arrival.request)?.complete).toBe(false);
    const legacy = buildFrameIndex({ ...report, trace: report.trace.map(event => { const copy = { ...event }; delete copy.parent_request; return copy; }) });
    expect(legacy.hops).toEqual([]);
  });
  it('identifies traffic sources as pass-through instead of presenting worker capacity', () => {
    const frame = buildFrame(buildFrameIndex(report), report.covered_ms);
    expect(frame.stations.find(station => station.id === 'cdn')?.passThrough).toBe(true);
    expect(frame.stations.find(station => station.id === 'api')?.passThrough).toBe(false);
  });
  it('validates the real trace against the Rust-generated schema and rejects invalid parent types', () => {
    expect(report.trace.every(event => validateTraceEvent(event))).toBe(true);
    expect(validateTraceEvent({ ...report.trace[0], parent_request: 'guessed' })).toBe(false);
  });
});
