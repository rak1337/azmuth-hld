import { describe, expect, it } from 'vitest';
import recorded from './fixtures/ui-002-example-simulate.json';
import type { SimulationReport } from './types';
import { buildFrame, buildFrameIndex } from './frame';
import { queueExplanation } from './queueExplanation';
const report = recorded.result as unknown as SimulationReport;
const frame = buildFrame(buildFrameIndex(report), report.covered_ms);
const station = frame.stations.find(item => item.id === 'primary')!;
describe('queue explanations from engine evidence', () => {
  it('separates observed backlog, throughput and missing upstream semantics', () => {
    const facts = queueExplanation(report, station).join(' ');
    expect(facts).toContain(`${station.queueDepth} waiting`);
    expect(facts).toContain('unbounded');
    expect(facts).toContain('completions/s');
    expect(facts).toContain('does not block upstream');
  });
  it('describes a bounded line and does not invent unknown live gauges', () => {
    const bounded = { ...report, model: { ...report.model, run: { ...report.model.run, queue_capacity: 4 } } };
    const facts = queueExplanation(bounded, { ...station, lowerBound: true }).join(' ');
    expect(facts).toContain('up to 4 requests');
    expect(facts).toContain('unavailable');
    expect(facts).not.toContain(`${station.queueDepth} waiting`);
  });
  it('does not claim worker capacity at a pass-through source', () => {
    const facts = queueExplanation(report, frame.stations.find(item => item.id === 'cdn')!).join(' ');
    expect(facts).toContain('no waiting line or worker capacity');
    expect(facts).not.toContain('completions/s');
  });
});

it('separates failed attempts, read retries and terminal outcomes without inventing causes', () => {
  const observed={ ...report,stations:report.stations.map(item => item.station_id===station.id ? { ...item,rejected:2,rejection_counts:{ queue_full:0,queue_timeout:0,unavailable:2,deadline:0,circuit_open:0 },retries_scheduled:2 } : item) };
  const facts=queueExplanation(observed,station).join(' ');
  expect(facts).toContain('2 failed or cancelled visits');
  expect(facts).toContain('2 attempts refused during declared outages');
  expect(facts).toContain('2 retry attempts scheduled');
  expect(facts).toContain('not terminal journey totals');
  expect(facts).not.toContain('does not block upstream producers, retry');
  expect(facts).not.toContain('ending that journey');
});
it('leaves legacy failure causes unavailable instead of reconstructing them from a trace', () => {
  const observed={ ...report,stations:report.stations.map(item => item.station_id===station.id ? { ...item,rejected:2,rejection_counts:undefined } : item) };
  const facts=queueExplanation(observed,station).join(' ');
  expect(facts).toContain('Failure breakdown unavailable');
  expect(facts).not.toContain('attempts refused during declared outages');
});
it('explains waiting limits separately from processing capacity', () => {
  const observed={ ...report,stations:report.stations.map(item => item.station_id===station.id ? { ...item,rejected:3,rejection_counts:{ queue_full:1,queue_timeout:2,unavailable:0 } } : item) };
  const facts=queueExplanation(observed,station).join(' ');
  expect(facts).toContain('1 attempt refused by queue capacity');
  expect(facts).toContain('does not add workers');
  expect(facts).toContain('2 waiting attempts expired');
});
