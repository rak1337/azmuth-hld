import { defaultRunSettings } from '../runInputs';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { ShardEvidence } from './ShardEvidence';
import type { SimulationReport } from '../types';
import fixture from '../fixtures/queue-timeout.json';
import hotBefore from '../fixtures/hot-key-study-before.json';
import validateShardMetrics from '../../graph/generated/shardMetrics';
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

it('offers an explicit key-distribution trial only for fixed-key demand on a contended database', () => {
  const shards=[{ station_id:'db',shard:0,busy_ms:15,completed:1,keyed_waiting:3,capacity_waiting:3,utilisation_permille:1000 },{ station_id:'db',shard:1,busy_ms:0,completed:0,keyed_waiting:0,capacity_waiting:0,utilisation_permille:0 }];
  const settings={ ...defaultRunSettings(),workloads:[{ id:'hot',path:['api','db'],partition_key:'one',arrival_interval_ms:5,duration_ms:10 }] };
  const update=vi.fn();
  const view=render(<ShardEvidence report={{ ...base,shards }} settings={settings} onSettings={update} />);
  fireEvent.click(screen.getByRole('button',{ name:'Try 64 keys: hot' }));
  expect(update.mock.calls[0]![0].workloads[0].partition_key_space).toBe(64);
  expect(settings.workloads[0]!.partition_key).toBe('one');
  view.rerender(<ShardEvidence report={{ ...base,shards }} settings={settings} onSettings={update} stale />);
  expect(screen.getByRole('button').hasAttribute('disabled')).toBe(true);
});

it('offers a uniform trial for declared skew with observed capacity waiting even when every lane was used', () => {
  const report=hotBefore.result as unknown as SimulationReport;
  const shards=report.shards!.map(lane => ({ ...lane,busy_ms:1,utilisation_permille:1 }));
  const settings={ ...defaultRunSettings(),workloads:report.model.run.workloads };
  const update=vi.fn();
  render(<ShardEvidence report={{ ...report,shards }} settings={settings} onSettings={update} />);
  fireEvent.click(screen.getByRole('button',{ name:'Try uniform keys: hot-key' }));
  expect(update.mock.calls[0]![0].workloads[0].partition_hot_key_permille).toBeUndefined();
  expect(update.mock.calls[0]![0].workloads[0].partition_key_space).toBe(64);
  expect(screen.queryByText(/keyed contention/)).toBeNull();
});
