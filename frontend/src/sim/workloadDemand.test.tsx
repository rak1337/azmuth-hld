import { beforeEach, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, cleanup } from '@testing-library/react';
import type { Graph } from '@azmuth-hld/contracts';
import { defaultRunSettings } from './runInputs';
import { saveWorkloadProfile } from './workloadProfileStorage';
import { WorkloadProfiles } from './SavedWorkloads';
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
