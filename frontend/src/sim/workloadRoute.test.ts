import { expect, it } from 'vitest';
import type { Graph, Workload } from '@azmuth-hld/contracts';
import { routeVia } from './workloadRoute';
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
