import { expect,it } from 'vitest';
import recovered from './fixtures/consumer-redelivery.json';
import timeout from './fixtures/consumer-ack-timeout.json';
import pending from './fixtures/consumer-ack-pending.json';
import expired from './fixtures/consumer-ack-deadline.json';
import type { SimulationReport } from './types';
import { consumerAckExplanation } from './consumerAckExplanation';
import { queueExplanation } from './queueExplanation';
import { buildFrame,buildFrameIndex } from './frame';

it('explains recovered acknowledgement attempts separately from failed jobs and queue pressure', () => {
  const report=recovered.result as unknown as SimulationReport;
  expect(report.workloads![0]!.rejected).toBe(0);
  const facts=consumerAckExplanation(report,'worker').join(' ');
  expect(facts).toContain('1 acknowledgement attempt missed');
  expect(facts).toContain('not failed-job totals');
  expect(facts).toContain('1 additional delivery scheduled');
  expect(facts).toContain('does not roll back or deduplicate');
  expect(consumerAckExplanation(report,'queue')).toEqual([]);
  expect(consumerAckExplanation(report,'api')).toEqual([]);
  const station=buildFrame(buildFrameIndex(report),0).stations.find(item => item.id==='worker')!;
  expect(queueExplanation(report,station).join(' ')).toContain(facts);
});
it.each([
  [timeout,'2 acknowledgement attempts missed'],
  [pending,'1 still waiting at the observation boundary'],
  [expired,'1 acknowledgement waits cancelled by the workflow deadline'],
])('uses native aggregate evidence independently of retained replay', (fixture,expected) => {
  const report=fixture.result as unknown as SimulationReport;
  const facts=consumerAckExplanation({ ...report,trace:[] },'worker').join(' ');
  expect(facts).toContain(expected);
  expect(facts).toContain('across the observed run');
  expect(facts).toContain('do not occupy this worker');
});
it('does not infer missing legacy acknowledgement evidence from completed service', () => {
  const report=recovered.result as unknown as SimulationReport;
  const legacy={ ...report,workloads:report.workloads!.map(item => ({ ...item,async_handoff:{ ...item.async_handoff!,consumer_ack:undefined } })) };
  expect(consumerAckExplanation(legacy,'worker').join(' ')).toContain('evidence is unavailable');
  expect(consumerAckExplanation(legacy,'worker').join(' ')).not.toContain('0 consumer acknowledgements');
});
it('keeps an omitted workload aggregate unavailable', () => {
  const report=recovered.result as unknown as SimulationReport;
  expect(consumerAckExplanation({ ...report,workloads:undefined },'worker').join(' ')).toContain('evidence is unavailable');
});
