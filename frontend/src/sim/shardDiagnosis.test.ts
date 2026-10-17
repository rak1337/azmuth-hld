import fixture from './fixtures/hot-shard.json';
import { expect, it } from 'vitest';
import type { ShardMetrics } from '@azmuth-hld/contracts';
import { shardDiagnoses } from './shardDiagnosis';
const lane=(shard:number, changes:Partial<ShardMetrics>={}):ShardMetrics => ({ station_id:'db',shard,busy_ms:0,completed:0,keyed_waiting:0,capacity_waiting:0,utilisation_permille:0,...changes });
it('explains only observed keyed waiting with known unused capacity in the same database', () => {
  expect(shardDiagnoses([lane(0,{ busy_ms:20,utilisation_permille:1000,keyed_waiting:3,capacity_waiting:3 }),lane(1)])).toEqual([{ stationId:'db',waiting:3,unused:1,lanes:2 }]);
  expect(shardDiagnoses([lane(0,{ busy_ms:20,utilisation_permille:1000,keyed_waiting:3,capacity_waiting:3 }),lane(1,{ station_id:'other' })])).toEqual([]);
});
it('does not equate missing or low average occupancy with unused capacity', () => {
  const hot=lane(0,{ busy_ms:20,utilisation_permille:1000,keyed_waiting:3,capacity_waiting:3 });
  expect(shardDiagnoses([hot,lane(1,{ utilisation_permille:null })])).toEqual([]);
  expect(shardDiagnoses([hot,lane(1,{ busy_ms:1,utilisation_permille:50 })])).toEqual([]);
  expect(shardDiagnoses([lane(0),lane(1)])).toEqual([]);
});

it('diagnoses actual native hot-key output without borrowing an idle lane from another database', () => {
  const results=shardDiagnoses(fixture.result.shards);
  expect(results).toEqual([{ stationId:'primary',waiting:1,unused:1,lanes:2 }]);
  expect(fixture.result.network.completed).toBe(0);
  expect(fixture.result.network.in_system).toBe(2);
});

it('does not call freshness-blocked or unknown waiting hot-key contention', () => {
  expect(shardDiagnoses([lane(0,{ keyed_waiting:3,capacity_waiting:0 }),lane(1)])).toEqual([]);
  expect(shardDiagnoses([lane(0,{ keyed_waiting:3,capacity_waiting:undefined }),lane(1)])).toEqual([]);
});
it('does not recommend key distribution for actual native replica-freshness waiting', async () => {
  const fixture=await import('./fixtures/keyed-replication-wait.json');
  expect(fixture.default.result.shards.some(lane => lane.keyed_waiting > 0)).toBe(true);
  expect(shardDiagnoses(fixture.default.result.shards)).toEqual([]);
});
