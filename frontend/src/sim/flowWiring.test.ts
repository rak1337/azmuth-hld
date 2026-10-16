import { expect, it } from 'vitest';
import type { Edge, Graph, Workload } from '@azmuth-hld/contracts';
import { flowEndpoints, flowPath, hasFlowHop, flowPolyline } from './flowWiring';
import { derivedIngress } from './frame';
import { routeVia, returnToEntry } from './workloadRoute';
const nodes=['producer','queue','worker'].map(id => ({ id,label:id }));
const publish={ id:'publish',source:'producer',target:'queue',relationship:'publishes_to' } as Edge;
const consume={ id:'consume',source:'worker',target:'queue',relationship:'consumes_from' } as Edge;
const graph={ nodes,edges:[publish,consume] } as Graph;
it('derives queue-to-worker delivery and never makes an idle consumer a demand source', () => {
  expect(flowEndpoints(consume)).toEqual({ from:'queue',to:'worker' });
  expect(derivedIngress(graph)).toEqual(['producer']);
  expect(hasFlowHop(graph,'queue','worker')).toBe(true);
  expect(hasFlowHop(graph,'worker','queue')).toBe(false);
  expect(flowPath(graph.nodes,graph.edges,'producer','worker')).toEqual({ nodeIds:['producer','queue','worker'],edges:[publish,consume] });
  expect(consume.source).toBe('worker');
});
it('allows consumer route editing but does not invent a reverse response', () => {
  const workload={ id:'jobs',path:['producer','queue','worker'],arrival_interval_ms:10,duration_ms:30 } as Workload;
  expect(routeVia(graph,workload,1,'worker')).toBe(workload);
  expect(returnToEntry(graph,workload)).toBeNull();
});

it('replays delivery along the same polyline backwards without changing the drawn wire', () => {
  const points=[{ x:200,y:10 },{ x:240,y:10 },{ x:240,y:100 },{ x:20,y:100 }];
  expect(flowPolyline(consume,points)).toEqual([points[3],points[2],points[1],points[0]]);
  expect(flowPolyline(publish,points)).toBe(points);
  expect(points[0]).toEqual({ x:200,y:10 });
});

it('excludes replication and placement from request paths while preserving passive infrastructure', () => {
  const replication={ id:'sync',source:'primary',target:'replica',relationship:'replicates_to' } as Edge;
  const placement={ id:'host',source:'primary',target:'host',relationship:'shards_to' } as Edge;
  const read={ id:'read',source:'api',target:'primary',relationship:'reads_from' } as Edge;
  const graph={ nodes:['api','primary','replica','host'].map(id => ({ id })),edges:[read,replication,placement] } as Graph;
  expect(derivedIngress(graph)).toEqual(['api']);
  expect(hasFlowHop(graph,'primary','replica')).toBe(false);
  expect(hasFlowHop(graph,'primary','host')).toBe(false);
  expect(flowPath(graph.nodes,graph.edges,'api','replica')).toBeNull();
  expect(flowPath(graph.nodes,graph.edges,'api','host')).toBeNull();
  expect(flowPath(graph.nodes,graph.edges,'api','primary')?.nodeIds).toEqual(['api','primary']);
  expect(graph.edges).toEqual([read,replication,placement]);
});
