import { afterEach, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import beforeFixture from '../fixtures/quorum-overlap.json';
import afterFixture from '../fixtures/quorum-two-replies.json';
import type { SimulationReport } from '../types';
import { defaultRunSettings } from '../runInputs';
import { oneMoreReadReply, readQuorumComparison } from './readQuorumComparison';
import { ReadQuorumTrial } from './ReadQuorumTrial';
const before = beforeFixture.result as unknown as SimulationReport;
const after = afterFixture.result as unknown as SimulationReport;
const settings = { ...defaultRunSettings(), workloads: before.model.run.workloads };
afterEach(cleanup);
it('changes only the chosen reply threshold and leaves peer workloads untouched', () => {
  const next = oneMoreReadReply(settings, 'read')!;
  expect(next.workloads![0]).toBe(settings.workloads![0]);
  expect(next.workloads![1]).toEqual({ ...settings.workloads![1], physical_read_quorum: { ...settings.workloads![1]!.physical_read_quorum, required_replies: 2 } });
  expect(settings.workloads![1]!.physical_read_quorum!.required_replies).toBe(1);
  expect(oneMoreReadReply(next, 'read')).toBeNull();
  expect(oneMoreReadReply(settings, 'missing')).toBeNull();
});
it('uses native mixed-load evidence without claiming failed populations became faster', () => {
  const facts = readQuorumComparison(after, before, 'read')!;
  expect(facts.join(' ')).toContain('Required replies 1 → 2 of 2');
  expect(facts.join(' ')).toContain('Quorums started 2 → 1; satisfied 2 → 0');
  expect(facts.join(' ')).toContain('Completed 2 → 0; rejected 0 → 2');
  expect(facts.join(' ')).toContain('Whole mixed run: completed 4 → 2, rejected 0 → 2');
  expect(facts.join(' ')).toContain('successful populations can differ');
  expect(facts.join(' ')).toContain('not a consistency guarantee');
});
it('does not require retained replay for whole-run aggregate comparison', () => {
  expect(readQuorumComparison({ ...after, trace: [], truncation: { ...after.truncation, truncated: true, kept: 0, dropped: after.trace.length } }, before, 'read')).toEqual(readQuorumComparison(after, before, 'read'));
});
it('refuses unrelated executable changes, incomplete coverage and broken protocol evidence', () => {
  expect(readQuorumComparison({ ...after, model: { ...after.model, run: { ...after.model.run, seed: after.model.run.seed + 1 } } }, before, 'read')).toBeNull();
  expect(readQuorumComparison({ ...after, covered_ms: after.covered_ms - 1 }, before, 'read')).toBeNull();
  expect(readQuorumComparison({ ...after, stop: 'event_budget_exhausted' }, before, 'read')).toBeNull();
  expect(readQuorumComparison({ ...after, workloads: after.workloads!.map(workload => workload.id === 'read' ? { ...workload, physical_reads: undefined } : workload) }, before, 'read')).toBeNull();
  expect(readQuorumComparison({ ...after, workloads: after.workloads!.map(workload => workload.id === 'read' ? { ...workload, physical_reads: { ...workload.physical_reads!, queries_sent: 99 } } : workload) }, before, 'read')).toBeNull();
  expect(readQuorumComparison({ ...after, workloads: after.workloads!.map(workload => workload.id === 'blocker' ? { ...workload, ingress_arrivals: workload.ingress_arrivals + 1 } : workload) }, before, 'read')).toBeNull();
});
it('runs the trial through settings and disables it while the report is stale', () => {
  const update = vi.fn();
  const view = render(<ReadQuorumTrial report={before} previous={null} id="read" settings={settings} onSettings={update} stale={false} />);
  fireEvent.click(screen.getByRole('button', { name: 'Try one more reply: read' }));
  expect(update.mock.calls[0]![0].workloads[1].physical_read_quorum.required_replies).toBe(2);
  view.rerender(<ReadQuorumTrial report={before} previous={null} id="read" settings={settings} onSettings={update} stale />);
  expect((screen.getByRole('button') as HTMLButtonElement).disabled).toBe(true);
});
