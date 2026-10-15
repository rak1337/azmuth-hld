import { cleanup, render, screen, within } from '@testing-library/react';
import { afterEach, expect, it } from 'vitest';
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
