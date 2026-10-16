import { expect, it } from 'vitest';
import type { Graph, Workload } from '@azmuth-hld/contracts';
import { routeVia, returnToEntry } from './workloadRoute';
const graph = { nodes:['api','cache','worker','db'].map(id => ({ id,label:id })),edges:[['api','db'],['api','cache'],['cache','worker'],['worker','db'],['worker','api']].map(([source,target]) => ({ source,target })) } as Graph;
const workload: Workload = { id:'Read',path:['api','db'],arrival_interval_ms:20,duration_ms:100 };
it('selects a longer wired branch without changing traffic or the destination', () => {
  const result = routeVia(graph,workload,0,'cache')!;
  expect(result.path).toEqual(['api','cache','worker','db']);
  expect(result.arrival_interval_ms).toBe(20);
  expect(workload.path).toEqual(['api','db']);
});
it('refuses disconnected hops and cycles through the chosen prefix', () => {
  expect(routeVia(graph,workload,0,'worker')).toBeNull();
  expect(routeVia(graph,{ ...workload,path:['api','cache','worker','db'] },2,'api')).toBeNull();
});
it('removes obsolete wire assumptions while preserving remaining dependencies', () => {
  const result = routeVia(graph,{ ...workload,link_delays:[{ from:'api',to:'db',latency_ms:50 }],outages:[{ node_id:'db',start_ms:20,end_ms:40 }] },0,'cache')!;
  expect(result.link_delays).toEqual([]);
  expect(result.outages).toHaveLength(1);
});

it('extends an actual wired response to the caller and allows editing its final return hop', () => {
  const request = { ...workload,path:['api','cache','worker'],cache_rules:[{ node_id:'cache',hit_permille:700,hit_return_to:'worker' }] };
  const response = returnToEntry(graph,request)!;
  expect(response.path).toEqual(['api','cache','worker','api']);
  expect(response.cache_rules?.[0]?.hit_return_to).toBeUndefined();
  expect(routeVia(graph,response,1,'worker')?.path).toEqual(response.path);
  expect(routeVia(graph,response,2,'api')?.path).toEqual(response.path);
  expect(returnToEntry(graph,workload)).toBeNull();
});

it('keeps a deliberately longer suffix when the current branch is selected again', () => {
  const route = { ...workload,path:['api','cache','worker','db'] };
  expect(routeVia(graph,route,0,'cache')).toBe(route);
});
it('removes reservations for a caller revisited as the final response destination', () => {
  const response=returnToEntry(graph,{ ...workload,path:['api','cache','worker'],synchronous_callers:['api'] })!;
  expect(response.path).toEqual(['api','cache','worker','api']);
  expect(response.synchronous_callers).toEqual([]);
});
