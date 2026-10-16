import { defaultRunSettings } from './runInputs';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import fixture from './fixtures/replication-lag.json';
import type { SimulationReport } from './types';
import { ReplicationEvidence } from './ReplicationEvidence';
import validateReplicationMetrics from '../graph/generated/replicationMetrics';
const report=fixture.result as unknown as SimulationReport;
afterEach(cleanup);
it('shows real native visibility and stale-read counts with explicit model limits', () => {
  expect(validateReplicationMetrics(report.replication![0])).toBe(true);
  expect(report.replication![0]?.stale_reads).toBe(2);
  render(<ReplicationEvidence report={report} />);
  const table=screen.getByRole('table',{ name:'Replica visibility evidence' });
  expect(within(table).getByText('primary → replica')).toBeTruthy();
  expect(within(table).getByText('1 → 1')).toBeTruthy();
  expect(screen.getByText(/not quorum consistency/)).toBeTruthy();
});
it('does not fabricate replication evidence for reports without declared rules', () => {
  render(<ReplicationEvidence report={{ ...report,replication:undefined }} />);
  expect(screen.queryByRole('table')).toBeNull();
});

it('runs the lag trial through settings and disables it while results are stale', () => {
  const settings={ ...defaultRunSettings(),workloads:[...report.model.run.workloads!] };
  const update=vi.fn();
  const view=render(<ReplicationEvidence report={report} settings={settings} onSettings={update} />);
  fireEvent.click(screen.getByRole('button',{ name:'Try half lag: primary → replica' }));
  expect(update.mock.calls[0]![0].workloads.find((workload:{ replication?:unknown[] }) => workload.replication?.length).replication[0].lag_ms).toBe(5);
  view.rerender(<ReplicationEvidence report={report} settings={settings} onSettings={update} stale />);
  expect(screen.getByRole('button').hasAttribute('disabled')).toBe(true);
});
