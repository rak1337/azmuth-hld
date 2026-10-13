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
