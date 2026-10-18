import { expect, it } from 'vitest';
import type { Graph, Workload } from '@azmuth-hld/contracts';
import { withReadPolicy, validFailover, workloadHops, withOperation,updateSharedBreakers,joinSharedBreakers } from './workloadWiring';
import { saveWorkloadProfile, readProfiles, applyProfile } from './workloadProfileStorage';
import { defaultRunSettings } from './runInputs';
const graph={ nodes:['caller','primary','backup','response'].map(id => ({ id,kind:'service' })),edges:[['caller','primary'],['caller','backup'],['primary','response'],['backup','response']].map(([source,target]) => ({ source,target })) } as Graph;
const workload:Workload={ id:'Failover',path:['caller','primary','response'],arrival_interval_ms:10,duration_ms:100,failover:[{ primary:'primary',backup:'backup' }],link_delays:[{ from:'caller',to:'backup',latency_ms:20 }],outages:[{ node_id:'backup',start_ms:20,end_ms:40 }] };
it('requires real caller and continuation wires and includes backup pairs in saved link assumptions', () => {
  expect(validFailover(graph,workload,workload.failover![0]!)).toBe(true);
  expect(validFailover({ ...graph,edges:graph.edges.slice(0,3) },workload,workload.failover![0]!)).toBe(false);
  expect(workloadHops(workload)).toContainEqual({ from:'caller',to:'backup' });
  saveWorkloadProfile('failover',workload);
  const applied=applyProfile(defaultRunSettings(),readProfiles('failover')[0]!);
  expect(applied.workloads?.[0]?.failover).toEqual(workload.failover);
  expect(applied.workloads?.[0]?.link_delays).toEqual(workload.link_delays);
  expect(applied.workloads?.[0]?.outages).toEqual(workload.outages);
});
it('clears incompatible database failover and its obsolete settings when changing to writes', () => {
  const databases={ ...graph,nodes:graph.nodes.map(node => node.id==='primary' || node.id==='backup' ? { ...node,kind:'database' as const } : node) };
  const next=withOperation(databases,workload,'write');
  expect(next.failover).toEqual([]);
  expect(next.link_delays).toEqual([]);
  expect(next.outages).toEqual([]);
});

it('synchronizes shared circuit boundaries without changing independent callers or opt-outs', () => {
  const extended={ ...graph,nodes:[...graph.nodes,{ id:'other',kind:'service' as const }],edges:[...graph.edges,{ source:'other',target:'primary' }] } as Graph;
  const guarded={ ...workload,circuit_breakers:[{ node_id:'primary',failure_threshold:2,cooldown_ms:10 }] };
  const same={ ...guarded,id:'Same' };
  const independent={ ...guarded,id:'Other',path:['other','primary'] };
  const optout={ ...workload,id:'Optout' };
  const next=updateSharedBreakers(extended,[guarded,same,independent,optout],guarded.id,[{ node_id:'primary',failure_threshold:5,cooldown_ms:30 }]);
  expect(next[1]?.circuit_breakers?.[0]?.failure_threshold).toBe(5);
  expect(next[2]?.circuit_breakers?.[0]?.failure_threshold).toBe(2);
  expect(next[3]?.circuit_breakers).toBeUndefined();
  expect(guarded.circuit_breakers[0]?.failure_threshold).toBe(2);
  expect(joinSharedBreakers(extended,[next[0]!],same).circuit_breakers?.[0]?.failure_threshold).toBe(5);
});

it('keeps guarded database failover within its drawn replication group', () => {
  const topology={ nodes:['caller','primary','replica','backup','other'].map(id => ({ id,kind:id==='caller' ? 'service' : 'database' })),edges:[...['primary','replica','backup','other'].map(target => ({ source:'caller',target,relationship:'reads_from' })),{ source:'primary',target:'replica',relationship:'replicates_to' },{ source:'primary',target:'backup',relationship:'replicates_to' }] } as Graph;
  const read:Workload={ id:'read',path:['caller','replica'],arrival_interval_ms:10,duration_ms:100,read_quorum_copies:2 };
  expect(validFailover(topology,read,{ primary:'replica',backup:'backup' })).toBe(true);
  expect(validFailover(topology,read,{ primary:'replica',backup:'primary' })).toBe(true);
  expect(validFailover(topology,read,{ primary:'replica',backup:'other' })).toBe(false);
  expect(validFailover(topology,{ ...read,read_quorum_copies:undefined,read_consistency:'primary_at_arrival' },{ primary:'replica',backup:'other' })).toBe(false);
  expect(validFailover(topology,{ ...read,read_quorum_copies:undefined },{ primary:'replica',backup:'other' })).toBe(true);
  const guarded=withReadPolicy(topology,{ ...read,failover:[{ primary:'replica',backup:'other' }],link_delays:[{ from:'caller',to:'other',latency_ms:2 }] });
  expect(guarded.failover).toEqual([]);
  expect(guarded.link_delays).toEqual([]);
  expect(guarded.read_quorum_copies).toBe(2);
});
