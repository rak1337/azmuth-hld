import { joinSharedReplication } from './settings/sharedWireSettings';
import { beforeEach, describe, expect, it } from 'vitest';
import { defaultRunSettings } from './runInputs';
import { applyProfile, readProfiles, removeProfile, saveProfile, saveWorkloadProfile } from './workloadProfileStorage';
beforeEach(()=>localStorage.clear());
describe('saved workload profiles',()=>{
  it('persists profiles per drawing, updates names, and removes only the requested profile',()=>{
    saveProfile('g',{...defaultRunSettings(),id:'Read',pathSource:'api',pathTarget:'db'});
    saveProfile('g',{...defaultRunSettings(),id:'Upload',arrivalIntervalMs:100});
    saveProfile('g',{...defaultRunSettings(),id:'Read',pathSource:'api',pathTarget:'cache',arrivalIntervalMs:40});
    expect(readProfiles('other')).toEqual([]);
    expect(readProfiles('g')).toHaveLength(2);
    expect(readProfiles('g')[0]?.target).toBe('cache');
    expect(removeProfile('g','Upload').map(p=>p.name)).toEqual(['Read']);
  });
  it('rejects damaged records and does not reset unrelated assumptions when applying a profile',()=>{
    localStorage.setItem('azmuth:workloads:v1:g',JSON.stringify([{name:'bad',arrivalIntervalMs:0,durationMs:100}]));
    expect(readProfiles('g')).toEqual([]);
    const profile=saveProfile('g',{...defaultRunSettings(),id:'Read',arrivalIntervalMs:50})[0]!;
    const applied=applyProfile({...defaultRunSettings(),seed:123,queueCapacity:10},profile);
    expect(applied.seed).toBe(123);
    expect(applied.queueCapacity).toBe(10);
    expect(applied.arrivalIntervalMs).toBe(50);
  });
});

it('round trips an explicit path and burst windows without losing other assumptions', () => {
  const workload = { id: 'Burst read', path: ['api', 'cache', 'db'], arrival_interval_ms: 20, duration_ms: 1000, traffic_windows: [{ start_ms: 200, end_ms: 400, arrival_interval_ms: 5 }] };
  saveWorkloadProfile('g', workload);
  const restored = applyProfile({ ...defaultRunSettings(), seed: 17, queueCapacity: 3 }, readProfiles('g')[0]!);
  expect(restored.workloads).toEqual([workload]);
  expect(restored.seed).toBe(17);
  expect(restored.queueCapacity).toBe(3);
  saveWorkloadProfile('g', { ...workload, traffic_windows: [] });
  expect(readProfiles('g')[0]?.trafficWindows).toEqual([]);
});
it('refuses damaged or overlapping burst records without overwriting saved profiles', () => {
  saveProfile('g', { ...defaultRunSettings(), id: 'Existing' });
  expect(() => saveWorkloadProfile('g', { id: 'Bad', path: ['api','db'], arrival_interval_ms: 10, duration_ms: 100, traffic_windows: [{ start_ms: 80, end_ms: 110, arrival_interval_ms: 1 }] })).toThrow();
  expect(readProfiles('g').map(profile => profile.name)).toEqual(['Existing']);
  localStorage.setItem('azmuth:workloads:v1:g', JSON.stringify([{ name: 'Bad', source: 'api', target: 'db', path: ['api','db'], arrivalIntervalMs: 20, durationMs: 100, trafficWindows: [{ start_ms: 0, end_ms: 50, arrival_interval_ms: 1 }, { start_ms: 40, end_ms: 60, arrival_interval_ms: 1 }] }]));
  expect(readProfiles('g')).toEqual([]);
});

it('preserves CDN rules through save and reload, and rejects impossible probabilities', () => {
  const workload = { id: 'CDN read', path: ['cdn', 'api', 'db'], arrival_interval_ms: 20, duration_ms: 1000, cache_rules: [{ node_id: 'cdn', hit_permille: 800 }] };
  saveWorkloadProfile('g', workload);
  expect(applyProfile(defaultRunSettings(), readProfiles('g')[0]!).workloads).toEqual([workload]);
  expect(() => saveWorkloadProfile('g', { ...workload, cache_rules: [{ node_id: 'cdn', hit_permille: 1001 }] })).toThrow();
  expect(readProfiles('g')[0]?.cacheRules).toEqual(workload.cache_rules);
  expect(() => saveWorkloadProfile('g', { ...workload, cache_rules: [{ node_id: 'db', hit_permille: 500 }] })).toThrow();
});

it('round trips link latency and refuses an unwired hop without losing saved data', () => {
  const workload = { id: 'Remote', path: ['cdn','api','db'], arrival_interval_ms: 20, duration_ms: 1000, link_delays: [{ from: 'cdn', to: 'api', latency_ms: 80 }] };
  saveWorkloadProfile('g', workload);
  expect(applyProfile(defaultRunSettings(), readProfiles('g')[0]!).workloads).toEqual([workload]);
  expect(() => saveWorkloadProfile('g', { ...workload, link_delays: [{ from: 'cdn', to: 'db', latency_ms: 80 }] })).toThrow();
  expect(readProfiles('g')[0]?.linkDelays).toEqual(workload.link_delays);
  expect(() => saveWorkloadProfile('g', { ...workload, link_delays: [{ from: 'cdn', to: 'api', latency_ms: -1 }] })).toThrow();
});
it('persists payload, shared bandwidth and regional delay and refuses zero finite bandwidth', () => {
  const workload = { id: 'Payload', path: ['api','db'], arrival_interval_ms: 20, duration_ms: 1000, link_delays: [{ from:'api',to:'db',latency_ms:5,cross_region_ms:80,payload_bytes:200,bandwidth_bytes_per_sec:1000 }] };
  saveWorkloadProfile('g', workload);
  expect(applyProfile(defaultRunSettings(), readProfiles('g')[0]!).workloads).toEqual([workload]);
  expect(() => saveWorkloadProfile('g', { ...workload, link_delays: [{ ...workload.link_delays[0]!,bandwidth_bytes_per_sec:0 }] })).toThrow();
  expect(readProfiles('g')[0]?.linkDelays).toEqual(workload.link_delays);
});

it('preserves outages and extends observation to recovery without changing generation duration', () => {
  const workload = { id:'Outage',path:['api','db'],arrival_interval_ms:20,duration_ms:100,outages:[{ node_id:'db',start_ms:50,end_ms:500 }] };
  saveWorkloadProfile('g',workload);
  const loaded = applyProfile(defaultRunSettings(),readProfiles('g')[0]!);
  expect(loaded.durationMs).toBe(500);
  expect(loaded.workloads).toEqual([workload]);
  expect(() => saveWorkloadProfile('g',{ ...workload,outages:[{ node_id:'missing',start_ms:50,end_ms:500 }] })).toThrow();
  expect(() => saveWorkloadProfile('g',{ ...workload,outages:[{ node_id:'db',start_ms:500,end_ms:50 }] })).toThrow();
  expect(readProfiles('g')[0]?.outages).toEqual(workload.outages);
});

it('persists queue timeout and rejects invalid stored deadlines', () => {
  saveWorkloadProfile('g',{ id:'Timed',path:['api','db'],arrival_interval_ms:10,duration_ms:100,queue_timeout_ms:5 });
  expect(applyProfile(defaultRunSettings(),readProfiles('g')[0]!).workloads?.[0]?.queue_timeout_ms).toBe(5);
  expect(() => saveWorkloadProfile('g',{ id:'Invalid',path:['api','db'],arrival_interval_ms:10,duration_ms:100,queue_timeout_ms:0 })).toThrow();
});

it('persists explicit cache return while rejecting a different response endpoint', () => {
  const workload = { id:'Return',path:['api','cache','origin','api'],arrival_interval_ms:20,duration_ms:100,cache_rules:[{ node_id:'cache',hit_permille:700,hit_return_to:'api' }] };
  saveWorkloadProfile('g',workload);
  expect(applyProfile(defaultRunSettings(),readProfiles('g')[0]!).workloads?.[0]?.cache_rules).toEqual(workload.cache_rules);
  expect(() => saveWorkloadProfile('g',{ ...workload,cache_rules:[{ ...workload.cache_rules[0]!,hit_return_to:'origin' }] })).toThrow();
});

it('preserves link assumptions for a declared cache response wire', () => {
  const workload = { id:'Return wire',path:['api','cache','origin','response'],arrival_interval_ms:20,duration_ms:100,cache_rules:[{ node_id:'cache',hit_permille:700,hit_return_to:'response' }],link_delays:[{ from:'cache',to:'response',latency_ms:30,payload_bytes:1000,bandwidth_bytes_per_sec:100000 }] };
  saveWorkloadProfile('g',workload);
  expect(applyProfile(defaultRunSettings(),readProfiles('g')[0]!).workloads?.[0]?.link_delays).toEqual(workload.link_delays);
  expect(() => saveWorkloadProfile('g',{ ...workload,cache_rules:[] })).toThrow();
});

it('round trips the write class without losing its explicit routing assumptions', () => {
  const workload = { id:'Write',operation:'write' as const,path:['api','cache','origin'],arrival_interval_ms:20,duration_ms:100,cache_rules:[{ node_id:'cache',hit_permille:1000 }] };
  saveWorkloadProfile('g',workload);
  expect(applyProfile(defaultRunSettings(),readProfiles('g')[0]!).workloads?.[0]?.operation).toBe('write');
});

it('preserves a partition key in saved workload patterns', () => {
  saveWorkloadProfile('g',{ id:'Hot key',partition_key:'customer-1',path:['api','db'],arrival_interval_ms:5,duration_ms:100 });
  expect(applyProfile(defaultRunSettings(),readProfiles('g')[0]!).workloads?.[0]?.partition_key).toBe('customer-1');
});

it('saves a finite key space and refuses conflicting fixed-key settings', () => {
  const workload={ id:'Distributed',partition_key_space:64,path:['api','db'],arrival_interval_ms:5,duration_ms:100 };
  saveWorkloadProfile('g',workload);
  expect(applyProfile(defaultRunSettings(),readProfiles('g')[0]!).workloads?.[0]?.partition_key_space).toBe(64);
  expect(() => saveWorkloadProfile('g',{ ...workload,partition_key:'fixed' })).toThrow();
});

it('round trips explicit replica visibility assumptions without sharing mutable rules', () => {
  const workload={ id:'Replica read',path:['api','replica'],arrival_interval_ms:5,duration_ms:100,replication:[{ primary:'primary',replica:'replica',lag_ms:20 }] };
  saveWorkloadProfile('g',workload);
  const applied=applyProfile(defaultRunSettings(),readProfiles('g')[0]!);
  expect(applied.workloads?.[0]?.replication).toEqual(workload.replication);
  expect(applied.workloads?.[0]?.replication?.[0]).not.toBe(workload.replication[0]);
  expect(() => saveWorkloadProfile('g',{ ...workload,replication:[{ ...workload.replication[0]!,lag_ms:-1 }] })).toThrow();
});

it('joins active replica delay without mutating a saved profile', () => {
  const profile={ id:'Read',path:['api','replica'],arrival_interval_ms:5,duration_ms:100,replication:[{ primary:'primary',replica:'replica',lag_ms:50 }] };
  const active={ ...profile,id:'Write',replication:[{ primary:'primary',replica:'replica',lag_ms:10 }] };
  expect(joinSharedReplication([active],profile).replication?.[0]?.lag_ms).toBe(10);
  expect(profile.replication[0]?.lag_ms).toBe(50);
});

it('preserves the replica freshness floor policy in saved patterns', () => {
  saveWorkloadProfile('g',{ id:'Fresh read',path:['api','replica'],read_consistency:'primary_at_arrival',arrival_interval_ms:5,duration_ms:100,replication:[{ primary:'primary',replica:'replica',lag_ms:20 }] });
  expect(applyProfile(defaultRunSettings(),readProfiles('g')[0]!).workloads?.[0]?.read_consistency).toBe('primary_at_arrival');
});

it('saves bounded end-to-end deadlines and rejects a zero wire deadline', () => {
  const workload={ id:'Deadline',deadline_ms:20,path:['api','db'],arrival_interval_ms:5,duration_ms:100 };
  saveWorkloadProfile('g',workload);
  expect(applyProfile(defaultRunSettings(),readProfiles('g')[0]!).workloads?.[0]?.deadline_ms).toBe(20);
  expect(() => saveWorkloadProfile('g',{ ...workload,deadline_ms:0 })).toThrow();
});

it('persists bounded read retry policy and refuses unsafe write retries', () => {
  const workload={ id:'Retry read',path:['api','db'],arrival_interval_ms:5,duration_ms:100,retry:{ max_retries:2,backoff_ms:10 } };
  saveWorkloadProfile('g',workload);
  expect(applyProfile(defaultRunSettings(),readProfiles('g')[0]!).workloads?.[0]?.retry).toEqual(workload.retry);
  expect(() => saveWorkloadProfile('g',{ ...workload,operation:'write' })).toThrow();
});

it('persists caller circuit policy and refuses invalid cooldown', () => {
  const workload={ id:'Guarded',path:['api','db'],arrival_interval_ms:5,duration_ms:100,circuit_breakers:[{ node_id:'db',failure_threshold:2,cooldown_ms:20 }] };
  saveWorkloadProfile('g',workload);
  expect(applyProfile(defaultRunSettings(),readProfiles('g')[0]!).workloads?.[0]?.circuit_breakers).toEqual(workload.circuit_breakers);
  expect(() => saveWorkloadProfile('g',{ ...workload,circuit_breakers:[{ ...workload.circuit_breakers[0]!,cooldown_ms:0 }] })).toThrow();
});
it('round trips declared synchronous callers and refuses duplicate or terminal caller records', () => {
  const workload={ id:'Sync',path:['api','db'],arrival_interval_ms:10,duration_ms:100,synchronous_callers:['api'] };
  const saved=saveWorkloadProfile('sync',workload);
  expect(applyProfile(defaultRunSettings(),saved[0]!).workloads![0]!.synchronous_callers).toEqual(['api']);
  expect(() => saveWorkloadProfile('sync',{ ...workload,synchronous_callers:['api','api'] })).toThrow();
  expect(() => saveWorkloadProfile('sync',{ ...workload,synchronous_callers:['db'] })).toThrow();
});
it('keeps caller reservation when a saved route ends with a response to that entry', () => {
  const workload={ id:'Return',path:['api','cache','api'],arrival_interval_ms:10,duration_ms:100,synchronous_callers:['api'] };
  const saved=saveWorkloadProfile('return',workload);
  expect(applyProfile(defaultRunSettings(),saved[0]!).workloads![0]!.synchronous_callers).toEqual(['api']);
});
it('preserves copy thresholds and off-path replica outages in a saved write pattern', () => {
  const workload={ id:'WriteAck',path:['api','primary'],operation:'write' as const,write_ack_copies:2,arrival_interval_ms:10,duration_ms:100,replication:[{ primary:'primary',replica:'replica',lag_ms:5 }],outages:[{ node_id:'replica',start_ms:10,end_ms:20 }] };
  const saved=saveWorkloadProfile('write-ack',workload);
  expect(applyProfile(defaultRunSettings(),saved[0]!).workloads![0]).toMatchObject({ write_ack_copies:2,outages:workload.outages });
  expect(() => saveWorkloadProfile('write-ack',{ ...workload,operation:'read' })).toThrow();
});

it('preserves asynchronous queue acceptance in saved patterns', () => {
  const workload={ id:'Jobs',path:['api','queue','worker'],async_handoff:'queue',arrival_interval_ms:10,duration_ms:100 };
  const saved=saveWorkloadProfile('async-save',workload);
  expect(applyProfile(defaultRunSettings(),saved[0]!).workloads![0]?.async_handoff).toBe('queue');
});

it('preserves logical read quorum in saved patterns', () => {
  const saved=saveWorkloadProfile('quorum-save',{ id:'ReadQuorum',path:['api','replica'],read_quorum_copies:3,arrival_interval_ms:10,duration_ms:100 });
  expect(applyProfile(defaultRunSettings(),saved[0]!).workloads![0]?.read_quorum_copies).toBe(3);
});

it('preserves explicit admission backpressure in saved patterns', () => {
  const saved=saveWorkloadProfile('admission-save',{ id:'Admission',path:['api','db'],backpressure:['db'],arrival_interval_ms:3,duration_ms:9 });
  expect(applyProfile(defaultRunSettings(),saved[0]!).workloads![0]?.backpressure).toEqual(['db']);
});

it('preserves zero-delay consumer acknowledgement as an explicit policy', () => {
  const saved=saveWorkloadProfile('consumer-save',{ id:'Consumer',path:['api','queue','worker'],async_handoff:'queue',consumer_ack_delay_ms:0,arrival_interval_ms:3,duration_ms:9 });
  expect(applyProfile(defaultRunSettings(),saved[0]!).workloads![0]?.consumer_ack_delay_ms).toBe(0);
});

it('keeps the consumer acknowledgement budget separate from workflow duration', () => {
  const saved=saveWorkloadProfile('consumer-budget',{ id:'ConsumerBudget',path:['api','queue','worker'],async_handoff:'queue',consumer_ack_delay_ms:5,consumer_ack_timeout_ms:3,deadline_ms:100,arrival_interval_ms:3,duration_ms:9 });
  expect(applyProfile(defaultRunSettings(),saved[0]!).workloads![0]).toMatchObject({ consumer_ack_timeout_ms:3,consumer_ack_delay_ms:5,deadline_ms:100 });
});

it('preserves bounded consumer redelivery and its acknowledgement prerequisite', () => {
  const saved=saveWorkloadProfile('redelivery-save',{ id:'Redelivery',path:['api','queue','worker'],async_handoff:'queue',consumer_ack_delay_ms:5,consumer_ack_timeout_ms:3,consumer_redelivery:{ max_redeliveries:2,backoff_ms:2 },arrival_interval_ms:100,duration_ms:1 });
  expect(applyProfile(defaultRunSettings(),saved[0]!).workloads![0]?.consumer_redelivery).toEqual({ max_redeliveries:2,backoff_ms:2 });
  expect(() => saveWorkloadProfile('redelivery-save',{ id:'Invalid',path:['api','queue','worker'],async_handoff:'queue',consumer_ack_delay_ms:5,consumer_redelivery:{ max_redeliveries:2,backoff_ms:2 },arrival_interval_ms:100,duration_ms:1 })).toThrow();
});

it('round trips hot-key demand and rejects missing or incompatible key spaces', () => {
  const workload={ id:'Skewed',partition_key_space:64,partition_hot_key_permille:800,path:['api','db'],arrival_interval_ms:5,duration_ms:100 };
  saveWorkloadProfile('g',workload);
  expect(applyProfile(defaultRunSettings(),readProfiles('g')[0]!).workloads?.[0]?.partition_hot_key_permille).toBe(800);
  for (const share of [-1,1001,0.5]) expect(() => saveWorkloadProfile('g',{ ...workload,partition_hot_key_permille:share })).toThrow();
  for (const size of [undefined,1]) expect(() => saveWorkloadProfile('g',{ ...workload,partition_key_space:size })).toThrow();
  expect(() => saveWorkloadProfile('g',{ ...workload,partition_key:'fixed' })).toThrow();
});

it('preserves logical content-cache rules and rejects invalid capacities or mixed probability', () => {
  const workload={ id:'Content cache',path:['cdn','api','db'],arrival_interval_ms:5,duration_ms:100,cache_rules:[{ node_id:'cdn',capacity_entries:2,hit_permille:0 }] };
  saveWorkloadProfile('g',workload);
  expect(applyProfile(defaultRunSettings(),readProfiles('g')[0]!).workloads?.[0]?.cache_rules?.[0]?.capacity_entries).toBe(2);
  for (const capacity of [0,10001,1.5]) expect(() => saveWorkloadProfile('g',{ ...workload,cache_rules:[{ ...workload.cache_rules[0]!,capacity_entries:capacity }] })).toThrow();
  expect(() => saveWorkloadProfile('g',{ ...workload,cache_rules:[{ ...workload.cache_rules[0]!,hit_permille:500 }] })).toThrow();
});

it('round trips cache TTL and refuses expiration outside content mode', () => {
  const workload={ id:'Expiring cache',path:['cdn','api'],arrival_interval_ms:5,duration_ms:100,cache_rules:[{ node_id:'cdn',capacity_entries:2,hit_permille:0,ttl_ms:10 }] };
  saveWorkloadProfile('g',workload);
  expect(applyProfile(defaultRunSettings(),readProfiles('g')[0]!).workloads?.[0]?.cache_rules?.[0]?.ttl_ms).toBe(10);
  for (const ttl of [0,-1,86400001,1.5]) expect(() => saveWorkloadProfile('g',{ ...workload,cache_rules:[{ ...workload.cache_rules[0]!,ttl_ms:ttl }] })).toThrow();
  expect(() => saveWorkloadProfile('g',{ ...workload,cache_rules:[{ ...workload.cache_rules[0]!,capacity_entries:undefined }] })).toThrow();
});

it('round trips logical write-through and refuses it outside content mode', () => {
  const workload={ id:'Write through',operation:'write' as const,path:['cdn','api'],partition_key:'A',arrival_interval_ms:5,duration_ms:100,cache_rules:[{ node_id:'cdn',capacity_entries:2,hit_permille:0,write_policy:'write_through' as const }] };
  saveWorkloadProfile('g',workload);
  expect(applyProfile(defaultRunSettings(),readProfiles('g')[0]!).workloads?.[0]?.cache_rules?.[0]?.write_policy).toBe('write_through');
  expect(() => saveWorkloadProfile('g',{ ...workload,cache_rules:[{ ...workload.cache_rules[0]!,capacity_entries:undefined }] })).toThrow();
});

it('round trips receipt visibility independently from the post-processing budget', () => {
  const workload={ id:'Leased',path:['api','queue','worker'],async_handoff:'queue',consumer_ack_delay_ms:0,consumer_visibility_ms:6,consumer_redelivery:{ max_redeliveries:1,backoff_ms:1 },arrival_interval_ms:100,duration_ms:1 };
  saveWorkloadProfile('leases',workload);
  const loaded=applyProfile(defaultRunSettings(),readProfiles('leases')[0]!).workloads![0]!;
  expect(loaded).toMatchObject({ consumer_visibility_ms:6,consumer_ack_delay_ms:0,consumer_redelivery:{ max_redeliveries:1,backoff_ms:1 } });
  expect(loaded.consumer_ack_timeout_ms).toBeUndefined();
  for (const lease of [0,-1,0.5,86400001]) expect(() => saveWorkloadProfile('leases',{ ...workload,consumer_visibility_ms:lease })).toThrow();
  expect(() => saveWorkloadProfile('leases',{ ...workload,consumer_ack_timeout_ms:3 })).toThrow();
  expect(() => saveWorkloadProfile('leases',{ ...workload,consumer_ack_delay_ms:undefined })).toThrow();
  expect(() => saveWorkloadProfile('leases',{ ...workload,consumer_redelivery:undefined })).toThrow();
  expect(readProfiles('leases')).toHaveLength(1);
});

it('round trips write-back cache acceptance and refuses an unacknowledged write policy', () => {
  const workload={ id:'Write back',operation:'write' as const,path:['api','cache','origin'],async_handoff:'cache',arrival_interval_ms:100,duration_ms:1,cache_rules:[{ node_id:'cache',capacity_entries:2,hit_permille:0,write_policy:'write_back' as const }] };
  saveWorkloadProfile('write-back',workload);
  expect(applyProfile(defaultRunSettings(),readProfiles('write-back')[0]!).workloads![0]).toMatchObject({ async_handoff:'cache',cache_rules:workload.cache_rules });
  expect(() => saveWorkloadProfile('bad',{ ...workload,async_handoff:undefined })).toThrow();
  expect(() => saveWorkloadProfile('bad',{ ...workload,cache_rules:[{ ...workload.cache_rules[0]!,capacity_entries:undefined }] })).toThrow();
  expect(() => saveWorkloadProfile('read',{ ...workload,id:'Read',operation:'read',async_handoff:undefined })).not.toThrow();
});
