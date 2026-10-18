import { expect,it } from 'vitest';
import type { Workload } from '@azmuth-hld/contracts';
import { joinSharedCaches,updateSharedCaches } from './sharedCacheSettings';
const pattern=(id:string,contents=false):Workload => ({ id,path:['cdn','api','db'],arrival_interval_ms:5,duration_ms:100,cache_rules:[{ node_id:'cdn',hit_permille:contents ? 0 : 500,capacity_entries:contents ? 2 : undefined }] });
it('shares content capacity without changing demand or peer response wires', () => {
  const a=pattern('a'),b=pattern('b');b.cache_rules![0]!.hit_return_to='db';
  const result=updateSharedCaches([a,b],'a',pattern('a',true).cache_rules!);
  expect(result[1]!.cache_rules![0]).toEqual({ ...b.cache_rules![0],capacity_entries:2,hit_permille:0 });
  expect(result[1]!.arrival_interval_ms).toBe(b.arrival_interval_ms);
  expect(b.cache_rules![0]!.capacity_entries).toBeUndefined();
  expect(updateSharedCaches(result,'a',pattern('a').cache_rules!)[1]!.cache_rules![0]!.capacity_entries).toBeUndefined();
});
it('keeps probability-only hit rates independent and adopts active contents when mixing', () => {
  const a=pattern('a'),b=pattern('b');b.cache_rules![0]!.hit_permille=900;
  expect(updateSharedCaches([a,b],'a',a.cache_rules!)[1]!.cache_rules![0]!.hit_permille).toBe(900);
  expect(joinSharedCaches([pattern('a',true)],b).cache_rules![0]!.capacity_entries).toBe(2);
  expect(b.cache_rules![0]!.capacity_entries).toBeUndefined();
  expect(updateSharedCaches([pattern('a',true),pattern('b',true)],'a',[])[1]!.cache_rules![0]!.capacity_entries).toBe(2);
});

it('shares TTL with participating peers and adopts it when joining a saved pattern', () => {
  const a=pattern('a',true),b=pattern('b',true);a.cache_rules![0]!.ttl_ms=10;
  const result=updateSharedCaches([a,b],'a',a.cache_rules!);
  expect(result[1]!.cache_rules![0]!.ttl_ms).toBe(10);
  expect(b.cache_rules![0]!.ttl_ms).toBeUndefined();
  expect(joinSharedCaches([a],b).cache_rules![0]!.ttl_ms).toBe(10);
  expect(updateSharedCaches(result,'a',pattern('a').cache_rules!)[1]!.cache_rules![0]!.ttl_ms).toBeUndefined();
});

it('shares write-through policy independently of request operations and clears it in assumed-hit mode', () => {
  const a=pattern('read',true),b=pattern('write',true);b.operation='write';a.cache_rules![0]!.write_policy='write_through';
  const next=updateSharedCaches([a,b],'read',a.cache_rules!);
  expect(next[1]!.cache_rules![0]!.write_policy).toBe('write_through');
  expect(next[1]!.operation).toBe('write');
  expect(b.cache_rules![0]!.write_policy).toBeUndefined();
  expect(joinSharedCaches([a],b).cache_rules![0]!.write_policy).toBe('write_through');
  expect(updateSharedCaches(next,'read',pattern('read').cache_rules!)[1]!.cache_rules![0]!.write_policy).toBeUndefined();
});
