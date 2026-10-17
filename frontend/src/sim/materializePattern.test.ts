import { expect, it } from 'vitest';
import type { Workload, Graph } from '@azmuth-hld/contracts';
import { materializePattern } from './materializePattern';
import { applyProfile, saveWorkloadProfile } from './workloadProfileStorage';
import { defaultRunSettings } from './runInputs';
const read:Workload={ id:'Read',read_consistency:'primary_at_arrival',path:['api','replica'],arrival_interval_ms:5,duration_ms:100 };
const owner:Workload={ id:'Owner',path:['api','replica'],arrival_interval_ms:50,duration_ms:100,link_delays:[{ from:'api',to:'replica',latency_ms:20,payload_bytes:5000,bandwidth_bytes_per_sec:1000 }],replication:[{ primary:'primary',replica:'replica',lag_ms:30 }],outages:[{ node_id:'replica',start_ms:20,end_ms:40 }] };
it('captures shared assumptions for a standalone freshness profile without copying peer demand/payload', () => {
  const snapshot=materializePattern([owner,read],read);
  expect(snapshot.link_delays?.[0]?.payload_bytes).toBe(0);
  expect(snapshot.link_delays?.[0]?.latency_ms).toBe(20);
  expect(snapshot.replication).toEqual(owner.replication);
  expect(snapshot.outages).toEqual(owner.outages);
  expect(snapshot.arrival_interval_ms).toBe(5);
  const profile=saveWorkloadProfile('materialized',snapshot).find(item => item.name==='Read')!;
  expect(applyProfile(defaultRunSettings(),profile).workloads?.[0]?.replication).toEqual(owner.replication);
  expect(read.link_delays).toBeUndefined();
});
it('preserves own payload and merges identical physical outage coverage', () => {
  const own={ ...read,link_delays:[{ ...owner.link_delays![0]!,payload_bytes:10 }],outages:[{ node_id:'replica',start_ms:30,end_ms:50 }] };
  const result=materializePattern([owner,own],own);
  expect(result.link_delays?.[0]?.payload_bytes).toBe(10);
  expect(result.outages).toEqual([{ node_id:'replica',start_ms:20,end_ms:50 }]);
  expect(owner.outages![0]!.end_ms).toBe(40);
});
it('refuses contradictory wire assumptions instead of choosing an arbitrary owner', () => {
  const conflicting={ ...read,link_delays:[{ ...owner.link_delays![0]!,latency_ms:99 }] };
  expect(() => materializePattern([owner,conflicting],conflicting)).toThrow(/conflicting/);
});

it('refuses conflicting replica visibility and preserves an independently supplied selected pattern', () => {
  expect(materializePattern([],owner).replication).toEqual(owner.replication);
  const conflicting={ ...read,replication:[{ primary:'primary',replica:'replica',lag_ms:80 }] };
  expect(() => materializePattern([owner,conflicting],conflicting)).toThrow(/replica/);
});

it('captures shared shard mode without inventing a key for an unkeyed profile', () => {
  const graph={ nodes:[{ id:'db',kind:'database' }] } as Graph;
  const selected={ ...read,path:['api','db'],read_consistency:'eventual' as const };
  const peer={ ...selected,id:'Hot',partition_key:'hot' };
  const snapshot=materializePattern([peer,selected],selected,graph);
  expect(snapshot.sharded).toBe(true);
  expect(snapshot.partition_key).toBeUndefined();
  expect(snapshot.partition_key_space).toBeUndefined();
  const saved=saveWorkloadProfile('pooled-snapshot',snapshot)[0]!;
  expect(applyProfile(defaultRunSettings(),saved).workloads?.[0]?.sharded).toBe(true);
});
it('captures every physical copy and replica outage needed by a standalone acknowledgement policy', () => {
  const write:Workload={ id:'write',operation:'write',write_ack_copies:3,path:['api','primary'],arrival_interval_ms:10,duration_ms:100,replication:[{ primary:'primary',replica:'one',lag_ms:5 }] };
  const peer:Workload={ id:'peer',path:['api','two'],arrival_interval_ms:20,duration_ms:100,replication:[{ primary:'primary',replica:'two',lag_ms:10 }],outages:[{ node_id:'two',start_ms:10,end_ms:30 }] };
  const pattern=materializePattern([write,peer],write);
  expect(pattern.write_ack_copies).toBe(3);
  expect(pattern.replication).toHaveLength(2);
  expect(pattern.outages).toEqual(peer.outages);
});
