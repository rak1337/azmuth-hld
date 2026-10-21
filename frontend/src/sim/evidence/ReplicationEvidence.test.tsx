import { defaultRunSettings } from '../runInputs';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import fixture from '../fixtures/replication-lag.json';
import type { SimulationReport } from '../types';
import { ReplicationEvidence } from './ReplicationEvidence';
import validateReplicationMetrics from '../../graph/generated/replicationMetrics';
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
it('shows bounded native key visibility instead of treating unrelated keys as one register', async () => {
  const fixture=await import('../fixtures/keyed-replication.json');
  const keyed=fixture.default.result as unknown as SimulationReport;
  expect(validateReplicationMetrics(keyed.replication![0])).toBe(true);
  render(<ReplicationEvidence report={keyed} />);
  const table=screen.getByRole('table',{ name:'Key visibility primary to replica' });
  const rows=within(table).getAllByRole('row');
  expect(rows).toHaveLength(3);
  expect(rows[1]!.textContent).toContain('“A”');
  expect(rows[2]!.textContent).toContain('“B”');
  expect(screen.getByText(/showing 2 of 2 observed keys/)).toBeTruthy();
  expect(keyed.replication![0]!.keys!.find(item => item.key==='B')).toMatchObject({ primary_version:0,replica_version:0,reads:4,stale_reads:0 });
});
