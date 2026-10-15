import { cleanup, render, screen, within } from '@testing-library/react';
import { afterEach, expect, it } from 'vitest';
import { ShardEvidence } from './ShardEvidence';
import type { SimulationReport } from './types';
import fixture from './fixtures/queue-timeout.json';
import validateShardMetrics from '../graph/generated/shardMetrics';
const base=fixture.result as unknown as SimulationReport;
afterEach(cleanup);
it('keeps idle occupancy distinct from unavailable evidence and reports waiting explicitly', () => {
  const shards=[{ station_id:'db',shard:0,busy_ms:0,completed:0,keyed_waiting:0,utilisation_permille:0 },{ station_id:'db',shard:1,busy_ms:0,completed:0,keyed_waiting:3,utilisation_permille:null }];
  expect(shards.every(lane => validateShardMetrics(lane))).toBe(true);
  render(<ShardEvidence report={{ ...base,shards }} />);
  const table=screen.getByRole('table',{ name:'Database shard evidence' });
  expect(within(table).getByText('0%')).toBeTruthy();
  expect(within(table).getByText('Unavailable')).toBeTruthy();
  expect(within(table).getAllByRole('row')[1]?.textContent).toContain('db / 2');
  expect(screen.getByText(/Unkeyed requests waiting/)).toBeTruthy();
});
it('bounds the evidence table and does not fabricate lanes for older reports', () => {
  const view=render(<ShardEvidence report={base} />);
  expect(screen.queryByRole('table')).toBeNull();
  const shards=Array.from({ length:30 },(_,shard) => ({ station_id:'db',shard,busy_ms:0,completed:0,keyed_waiting:shard,utilisation_permille:0 }));
  view.rerender(<ShardEvidence report={{ ...base,shards }} />);
  expect(screen.getAllByRole('row')).toHaveLength(21);
  expect(screen.queryByText('db / 1')).toBeNull();
});
