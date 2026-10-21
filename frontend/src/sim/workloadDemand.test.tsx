import { beforeEach, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, cleanup } from '@testing-library/react';
import type { Graph } from '@azmuth-hld/contracts';
import { defaultRunSettings } from './runInputs';
import { saveWorkloadProfile } from './workloadProfileStorage';
import { WorkloadProfiles } from './settings/SavedWorkloads';
const state = vi.hoisted(() => ({ settings: {} as ReturnType<typeof defaultRunSettings>,setSettings:vi.fn() }));
vi.mock('./SimulationProvider',() => ({ useSimulation:() => state }));
const graph = { graph_id:'demand',nodes:[{ id:'api',label:'API' },{ id:'db',label:'Database' }],edges:[{ source:'api',target:'db' }] } as Graph;
beforeEach(() => { cleanup(); localStorage.clear(); state.setSettings.mockClear(); state.settings={ ...defaultRunSettings(),durationMs:1000,workloads:[{ id:'Read',path:['api','db'],arrival_interval_ms:20,duration_ms:1000,traffic_windows:[{ start_ms:100,end_ms:300,arrival_interval_ms:5 }] },{ id:'Write',path:['api','db'],arrival_interval_ms:100,duration_ms:1000 }] }; for (const workload of state.settings.workloads!) saveWorkloadProfile(graph.graph_id,workload); });
it('changes one path demand while preserving peer traffic and shared assumptions', () => {
  render(<WorkloadProfiles graph={graph} />);
  fireEvent.change(screen.getByLabelText('Arrival interval for Read'),{ target:{ value:'10' } });
  const next = state.setSettings.mock.calls.at(-1)![0];
  expect(next.workloads[0].arrival_interval_ms).toBe(10);
  expect(next.workloads[1]).toEqual(state.settings.workloads![1]);
  expect(next.workloads[0].traffic_windows).toEqual(state.settings.workloads![0]!.traffic_windows);
  expect(next.seed).toBe(state.settings.seed);
});
it('preserves burst validity and extends observation for longer generation', () => {
  render(<WorkloadProfiles graph={graph} />);
  fireEvent.change(screen.getByLabelText('Traffic duration for Read'),{ target:{ value:'200' } });
  expect(state.setSettings).not.toHaveBeenCalled();
  fireEvent.change(screen.getByLabelText('Traffic duration for Read'),{ target:{ value:'2000' } });
  expect(state.setSettings.mock.calls.at(-1)![0].durationMs).toBe(2000);
});
it('configures caller reservation per path without changing peer workloads', () => {
  const typedGraph={ ...graph,nodes:graph.nodes.map(node => ({ ...node,kind:node.id==='api' ? 'service' : 'database' })) } as Graph;
  render(<WorkloadProfiles graph={typedGraph} />);
  fireEvent.click(screen.getByLabelText('Hold API worker for Read'));
  const next=state.setSettings.mock.calls.at(-1)![0];
  expect(next.workloads[0].synchronous_callers).toEqual(['api']);
  expect(next.workloads[1]).toEqual(state.settings.workloads![1]);
});
it('selects acknowledgement copies from active replica declarations and clears the policy for reads', () => {
  state.settings={ ...state.settings,workloads:state.settings.workloads!.map(workload => workload.id==='Write' ? { ...workload,operation:'write',write_ack_copies:2,replication:[{ primary:'db',replica:'one',lag_ms:5 },{ primary:'db',replica:'two',lag_ms:10 }] } : workload) };
  const typedGraph={ ...graph,nodes:[...graph.nodes,{ id:'one',label:'One' },{ id:'two',label:'Two' }] } as Graph;
  render(<WorkloadProfiles graph={typedGraph} />);
  fireEvent.change(screen.getByLabelText('Write acknowledgement for Write'),{ target:{ value:'3' } });
  expect(state.setSettings.mock.calls.at(-1)![0].workloads[1].write_ack_copies).toBe(3);
  expect(state.setSettings.mock.calls.at(-1)![0].workloads[0]).toEqual(state.settings.workloads![0]);
  fireEvent.change(screen.getByLabelText('Operation for Write'),{ target:{ value:'read' } });
  expect(state.setSettings.mock.calls.at(-1)![0].workloads[1].write_ack_copies).toBeUndefined();
});

it('enables admission backpressure for one workload without changing peer demand', () => {
  const typedGraph={ ...graph,nodes:graph.nodes.map(node => ({ ...node,kind:node.id==='api' ? 'service' : 'database',configuration:{} })) } as Graph;
  render(<WorkloadProfiles graph={typedGraph} />);
  fireEvent.click(screen.getByLabelText('Wait for db admission for Read'));
  const next=state.setSettings.mock.calls.at(-1)![0];
  expect(next.workloads[0].backpressure).toEqual(['db']);
  expect(next.workloads[1]).toEqual(state.settings.workloads![1]);
  expect(next.workloads[0].arrival_interval_ms).toBe(20);
});

it('enables logical consumer acknowledgement only on the selected async queue path', () => {
  state.settings={ ...state.settings,workloads:state.settings.workloads!.map(workload => workload.id==='Read' ? { ...workload,path:['api','queue','worker'],async_handoff:'queue' } : workload) };
  const typedGraph={ ...graph,nodes:[...graph.nodes.map(node => ({ ...node,kind:node.id==='api' ? 'service' : 'database',configuration:{} })),{ id:'queue',label:'Queue',kind:'queue',configuration:{} },{ id:'worker',label:'Worker',kind:'worker',configuration:{} }],edges:[...graph.edges,{ source:'api',target:'queue',relationship:'publishes_to' },{ source:'worker',target:'queue',relationship:'consumes_from' }] } as Graph;
  render(<WorkloadProfiles graph={typedGraph} />);
  fireEvent.click(screen.getByLabelText('Consumer acknowledgement for Read'));
  const next=state.setSettings.mock.calls.at(-1)![0];
  expect(next.workloads[0].consumer_ack_delay_ms).toBe(100);
  expect(next.workloads[1]).toEqual(state.settings.workloads![1]);
  state.settings=next;
  state.settings={ ...state.settings,workloads:state.settings.workloads!.map(workload => workload.id==='Read' ? { ...workload,consumer_ack_timeout_ms:20 } : workload) };
  cleanup();render(<WorkloadProfiles graph={typedGraph} />);
  fireEvent.click(screen.getByLabelText('Consumer redelivery for Read'));
  const redelivery=state.setSettings.mock.calls.at(-1)![0];
  expect(redelivery.workloads[0].consumer_redelivery).toEqual({ max_redeliveries:2,backoff_ms:50 });
  state.settings=redelivery;
  cleanup();render(<WorkloadProfiles graph={typedGraph} />);
  fireEvent.change(screen.getByLabelText('Consumer acknowledgement timeout for Read'),{ target:{ value:'0' } });
  const cleared=state.setSettings.mock.calls.at(-1)![0];
  expect(cleared.workloads[0].consumer_ack_timeout_ms).toBeUndefined();
  expect(cleared.workloads[0].consumer_redelivery).toBeUndefined();
  expect(cleared.workloads[0].consumer_ack_delay_ms).toBe(100);

});

it('sets hot-key traffic independently and clears it when the key space is disabled', () => {
  const typedGraph={ ...graph,nodes:graph.nodes.map(node => ({ ...node,kind:node.id==='db' ? 'database' : 'service',configuration:node.id==='db' ? { shards:4 } : {} })) } as Graph;
  state.settings.workloads![0]!.partition_key_space=64;
  render(<WorkloadProfiles graph={typedGraph} />);
  fireEvent.change(screen.getByLabelText('Hot-key traffic for Read'),{ target:{ value:'80' } });
  const next=state.setSettings.mock.calls.at(-1)![0];
  expect(next.workloads[0].partition_hot_key_permille).toBe(800);
  expect(next.workloads[1]).toEqual(state.settings.workloads![1]);
  state.settings=next;
  cleanup();render(<WorkloadProfiles graph={typedGraph} />);
  fireEvent.change(screen.getByLabelText('Key space for Read'),{ target:{ value:'1' } });
  expect(state.setSettings.mock.calls.at(-1)![0].workloads[0].partition_hot_key_permille).toBeUndefined();
  fireEvent.change(screen.getByLabelText('Hot-key traffic for Read'),{ target:{ value:'' } });
  expect(state.setSettings.mock.calls.at(-1)![0].workloads[0].partition_hot_key_permille).toBeUndefined();
});

it('restores a saved hot-key share when joining an existing workload mix', () => {
  const drawing={ ...graph,nodes:graph.nodes.map(node => ({ ...node,kind:node.id==='db' ? 'database' : 'service',configuration:{} })),edges:[{ id:'read-db',source:'api',target:'db',relationship:'reads_from' }] } as Graph;
  saveWorkloadProfile(graph.graph_id,{ id:'Skewed',partition_key_space:64,partition_hot_key_permille:800,path:['api','db'],arrival_interval_ms:5,duration_ms:1000 });
  render(<WorkloadProfiles graph={drawing} />);
  fireEvent.click(screen.getByLabelText('Include Skewed in traffic mix'));
  const next=state.setSettings.mock.calls.at(-1)![0];
  expect(next.workloads.find((item:{ id:string }) => item.id==='Skewed').partition_hot_key_permille).toBe(800);
  expect(next.workloads.find((item:{ id:string }) => item.id==='Read')).toEqual(state.settings.workloads![0]);
});

it('switches participating patterns to shared contents and edits their physical capacity', () => {
  const drawing={ graph_id:graph.graph_id,nodes:[{ id:'cdn',label:'CDN',kind:'cdn',configuration:{} },{ id:'api',label:'API',kind:'service',configuration:{} },{ id:'db',label:'Database',kind:'database',configuration:{} }],edges:[{ id:'origin',source:'cdn',target:'api',relationship:'calls' },{ id:'read',source:'api',target:'db',relationship:'reads_from' }] } as Graph;
  state.settings={ ...defaultRunSettings(),workloads:['Read','Write'].map(id => ({ id,path:['cdn','api','db'],arrival_interval_ms:5,duration_ms:100,cache_rules:[{ node_id:'cdn',hit_permille:500 }] })) };
  for (const workload of state.settings.workloads!) saveWorkloadProfile(graph.graph_id,workload);
  render(<WorkloadProfiles graph={drawing} />);
  fireEvent.change(screen.getByLabelText('Cache model for CDN in Read'),{ target:{ value:'contents' } });
  state.settings=state.setSettings.mock.calls.at(-1)![0];
  expect(state.settings.workloads!.every(item => item.cache_rules![0]!.capacity_entries===100 && item.cache_rules![0]!.hit_permille===0)).toBe(true);
  cleanup();render(<WorkloadProfiles graph={drawing} />);
  expect(screen.queryByLabelText('Cache hit rate for CDN in Read')).toBeNull();
  fireEvent.change(screen.getByLabelText('Cache capacity for CDN in Read'),{ target:{ value:'2' } });
  expect(state.setSettings.mock.calls.at(-1)![0].workloads.every((item:{ cache_rules:{ capacity_entries:number }[] }) => item.cache_rules[0]!.capacity_entries===2)).toBe(true);
  state.settings=state.setSettings.mock.calls.at(-1)![0];
  cleanup();render(<WorkloadProfiles graph={drawing} />);
  fireEvent.change(screen.getByLabelText('Cache write policy for CDN in Read'),{ target:{ value:'write_through' } });
  expect(state.setSettings.mock.calls.at(-1)![0].workloads.every((item:{ cache_rules:{ write_policy:string }[] }) => item.cache_rules[0]!.write_policy==='write_through')).toBe(true);
});

it('exposes request keys for a content cache without a database and clears them when contents are disabled', () => {
  const drawing={ graph_id:graph.graph_id,nodes:[{ id:'cdn',label:'CDN',kind:'cdn',configuration:{} },{ id:'api',label:'API',kind:'service',configuration:{} }],edges:[{ id:'origin',source:'cdn',target:'api',relationship:'calls' }] } as Graph;
  state.settings={ ...defaultRunSettings(),workloads:[{ id:'Read',path:['cdn','api'],partition_key:'page-A',arrival_interval_ms:5,duration_ms:100,cache_rules:[{ node_id:'cdn',capacity_entries:2,hit_permille:0,ttl_ms:10 }] }] };
  saveWorkloadProfile(graph.graph_id,state.settings.workloads![0]!);
  render(<WorkloadProfiles graph={drawing} />);
  expect(screen.getByLabelText('Partition key for Read')).toBeTruthy();
  expect(screen.queryByLabelText('Enable shard study for Read')).toBeNull();
  fireEvent.change(screen.getByLabelText('Cache TTL for CDN in Read'),{ target:{ value:'0' } });
  expect(state.setSettings.mock.calls.at(-1)![0].workloads[0].cache_rules[0].ttl_ms).toBeUndefined();
  fireEvent.change(screen.getByLabelText('Cache model for CDN in Read'),{ target:{ value:'probability' } });
  expect(state.setSettings.mock.calls.at(-1)![0].workloads[0].partition_key).toBeUndefined();
  expect(state.setSettings.mock.calls.at(-1)![0].workloads[0].cache_rules[0].ttl_ms).toBeUndefined();
});

it('switches from post-processing timeout to receipt visibility and clears dependent policies', () => {
  state.settings={ ...state.settings,workloads:state.settings.workloads!.map((workload,index) => index===0 ? { ...workload,path:['api','queue','worker'],async_handoff:'queue',consumer_ack_delay_ms:0,consumer_ack_timeout_ms:20 } : workload) };
  const typedGraph={ ...graph,nodes:[{ id:'api',label:'API',kind:'service',configuration:{} },{ id:'queue',label:'Queue',kind:'queue',configuration:{} },{ id:'worker',label:'Worker',kind:'worker',configuration:{} }],edges:[{ source:'api',target:'queue',relationship:'publishes_to' },{ source:'worker',target:'queue',relationship:'consumes_from' }] } as Graph;
  const { rerender }=render(<WorkloadProfiles graph={typedGraph} />);
  fireEvent.change(screen.getByLabelText('Consumer visibility for Read'),{ target:{ value:'6' } });
  state.settings=state.setSettings.mock.calls.at(-1)![0];
  expect(state.settings.workloads![0]).toMatchObject({ consumer_visibility_ms:6,consumer_ack_delay_ms:0,consumer_redelivery:{ max_redeliveries:2,backoff_ms:50 } });
  expect(state.settings.workloads![0]!.consumer_ack_timeout_ms).toBeUndefined();
  rerender(<WorkloadProfiles graph={typedGraph} />);
  expect(screen.queryByLabelText('Consumer acknowledgement timeout for Read')).toBeNull();
  expect((screen.getByLabelText('Consumer redelivery for Read') as HTMLInputElement).disabled).toBe(true);
  fireEvent.change(screen.getByLabelText('Consumer visibility for Read'),{ target:{ value:'0' } });
  expect(state.setSettings.mock.calls.at(-1)![0].workloads[0].consumer_redelivery).toBeUndefined();
  fireEvent.click(screen.getByLabelText('Consumer acknowledgement for Read'));
  expect(state.setSettings.mock.calls.at(-1)![0].workloads[0].consumer_visibility_ms).toBeUndefined();
  expect(state.setSettings.mock.calls.at(-1)![0].workloads[1]).toEqual(state.settings.workloads![1]);
});

it('sets write-back acceptance through cache controls and keeps producer completion consistent', () => {
  const typedGraph={ ...graph,nodes:[{ id:'api',label:'API',kind:'worker',configuration:{} },{ id:'cache',label:'Cache',kind:'cache',configuration:{} },{ id:'origin',label:'Origin',kind:'service',configuration:{} }],edges:[{ source:'api',target:'cache',relationship:'reads_from' },{ source:'cache',target:'origin',relationship:'calls' }] } as Graph;
  state.settings={ ...state.settings,workloads:state.settings.workloads!.map(workload => ({ ...workload,operation:workload.id==='Write' ? 'write' : 'read',path:['api','cache','origin'],cache_rules:[{ node_id:'cache',capacity_entries:2,hit_permille:0 }] })) };
  for (const workload of state.settings.workloads!) saveWorkloadProfile(graph.graph_id,workload);
  const { rerender }=render(<WorkloadProfiles graph={typedGraph} />);
  fireEvent.change(screen.getByLabelText('Cache write policy for Cache in Read'),{ target:{ value:'write_back' } });
  state.settings=state.setSettings.mock.calls.at(-1)![0];
  expect(state.settings.workloads![1]!.async_handoff).toBe('cache');
  expect(state.settings.workloads![0]!.async_handoff).toBeUndefined();
  rerender(<WorkloadProfiles graph={typedGraph} />);
  const producer=screen.getByLabelText('Producer completion for Write') as HTMLSelectElement;
  expect(producer.disabled).toBe(true);
  expect(producer.value).toBe('cache');
  fireEvent.click(screen.getByLabelText('Save traffic pattern for Write'));
  expect((screen.getByRole('button',{ name:'Write' }) as HTMLButtonElement).disabled).toBe(false);
  fireEvent.click(screen.getByRole('button',{ name:'Write' }));
  expect(state.setSettings.mock.calls.at(-1)![0].workloads[0].async_handoff).toBe('cache');
  fireEvent.change(screen.getByLabelText('Cache write policy for Cache in Read'),{ target:{ value:'write_through' } });
  expect(state.setSettings.mock.calls.at(-1)![0].workloads[1].async_handoff).toBeUndefined();
});

it('shares a broker crash calendar and saves it without changing synchronous producer completion', async () => {
  const { readProfiles }=await import('./workloadProfileStorage');
  const typedGraph={ ...graph,nodes:[{ id:'api',label:'API',kind:'service',configuration:{} },{ id:'queue',label:'Queue',kind:'queue',configuration:{} },{ id:'worker',label:'Worker',kind:'worker',configuration:{} }],edges:[{ source:'api',target:'queue',relationship:'publishes_to' },{ source:'worker',target:'queue',relationship:'consumes_from' }] } as Graph;
  state.settings={ ...state.settings,workloads:state.settings.workloads!.map(workload => ({ ...workload,path:['api','queue','worker'] })) };
  for (const workload of state.settings.workloads!) saveWorkloadProfile(graph.graph_id,workload);
  const { rerender }=render(<WorkloadProfiles graph={typedGraph} />);
  fireEvent.click(screen.getAllByText('Add broker restart')[0]!);
  state.settings=state.setSettings.mock.calls.at(-1)![0];
  expect(state.settings.workloads!.every(workload => workload.broker_restarts?.[0]?.start_ms===250)).toBe(true);
  rerender(<WorkloadProfiles graph={typedGraph} />);
  fireEvent.change(screen.getByLabelText('Recovery for restart 1 in Read'),{ target:{ value:'1500' } });
  state.settings=state.setSettings.mock.calls.at(-1)![0];
  expect(state.settings.durationMs).toBe(1500);
  expect(state.settings.workloads!.every(workload => workload.duration_ms===1000 && workload.async_handoff==null && workload.broker_restarts?.[0]?.end_ms===1500)).toBe(true);
  rerender(<WorkloadProfiles graph={typedGraph} />);
  fireEvent.click(screen.getByLabelText('Save traffic pattern for Read'));
  expect(readProfiles(graph.graph_id).find(profile => profile.name==='Read')!.brokerRestarts).toEqual([{ node_id:'queue',start_ms:250,end_ms:1500 }]);
  fireEvent.click(screen.getByLabelText('Remove restart 1 from Read'));
  expect(state.setSettings.mock.calls.at(-1)![0].workloads.every((workload:import('@azmuth-hld/contracts').Workload) => workload.broker_restarts?.length===0)).toBe(true);
});
it('mixes saved parallel reads with their branch wires and adopts active wire timing', () => {
  const topology={ ...graph,nodes:[{id:'api',label:'API',kind:'service'},{id:'db',label:'Database',kind:'database'},{id:'replica',label:'Replica',kind:'database'}],edges:[{source:'api',target:'db',relationship:'reads_from'},{source:'api',target:'replica',relationship:'reads_from'},{source:'db',target:'replica',relationship:'replicates_to'}] } as Graph;
  const policy={targets:['db','replica'],required_replies:2,response_payload_bytes:128};
  saveWorkloadProfile(graph.graph_id,{id:'Quorum',path:['api','db'],operation:'read',arrival_interval_ms:20,duration_ms:100,physical_read_quorum:policy,replication:[{primary:'db',replica:'replica',lag_ms:5}],link_delays:[{from:'api',to:'replica',latency_ms:3,payload_bytes:64}]});
  state.settings={...state.settings,workloads:[{id:'Existing',path:['api','replica'],arrival_interval_ms:100,duration_ms:100,link_delays:[{from:'api',to:'replica',latency_ms:9,payload_bytes:256}]}]};
  const view=render(<WorkloadProfiles graph={topology} />);
  fireEvent.click(screen.getByLabelText('Include Quorum in traffic mix'));
  const mixed=state.setSettings.mock.calls.at(-1)![0].workloads;
  expect(mixed.find((item:{id:string}) => item.id==='Quorum')).toMatchObject({physical_read_quorum:policy,link_delays:[{from:'api',to:'replica',latency_ms:9,payload_bytes:64}]});
  expect(mixed[0]).toEqual(state.settings.workloads![0]);
  view.rerender(<WorkloadProfiles graph={{...topology,edges:topology.edges.filter(edge => edge.target!=='replica' || edge.relationship==='replicates_to')}} />);
  expect((screen.getByLabelText('Include Quorum in traffic mix') as HTMLInputElement).disabled).toBe(true);
});


it('mixes a saved wired round trip even when its source and destination are the same', () => {
  localStorage.clear();
  state.settings={ ...defaultRunSettings(),workloads:undefined };
  const roundTrip={ id:'Round trip',path:['api','cache','api'],arrival_interval_ms:100,duration_ms:1000,synchronous_callers:['api'] };
  saveWorkloadProfile(graph.graph_id,roundTrip);
  const wired={ ...graph,nodes:[{ id:'api',label:'API',kind:'service',configuration:{} },{ id:'cache',label:'Cache',kind:'cache',configuration:{} }],edges:[{ id:'lookup',source:'api',target:'cache',relationship:'reads_from' },{ id:'reply',source:'cache',target:'api',relationship:'calls' }] } as Graph;
  render(<WorkloadProfiles graph={wired} />);
  const toggle=screen.getByLabelText('Include Round trip in traffic mix');
  expect(toggle).toBeEnabled();
  fireEvent.click(toggle);
  const next=state.setSettings.mock.calls.at(-1)![0];
  expect(next.workloads[0].path).toEqual(roundTrip.path);
  expect(next.workloads[0].synchronous_callers).toEqual(['api']);
});
