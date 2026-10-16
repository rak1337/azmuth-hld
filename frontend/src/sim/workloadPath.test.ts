import { describe, expect, it } from 'vitest';
import type { Graph } from '@azmuth-hld/contracts';
import { buildRunRequest, defaultRunSettings, settingsEqual, workloadGraph, toCapacityRunInputs } from './runInputs';
const graph = { schema_version: '0.1.0', graph_id: 'g', revision: 'r', provenance: {}, nodes: ['api','cache','db','worker'].map(id => ({id,kind:'service',label:id,configuration:{}})), edges: [{id:'a',source:'api',target:'cache',relationship:'calls'},{id:'b',source:'cache',target:'db',relationship:'calls'},{id:'c',source:'api',target:'worker',relationship:'calls'}] } as Graph;
describe('isolated workload paths', () => {
  it('restricts simulation to existing directed wiring without editing the document', () => {
    const settings = { ...defaultRunSettings(), pathSource: 'api', pathTarget: 'db' };
    const request = buildRunRequest(graph,settings);
    expect(request.graph.nodes.map(node=>node.id)).toEqual(['api','cache','db']);
    expect(request.graph.edges.map(edge=>edge.id)).toEqual(['a','b']);
    expect(request.run.ingress).toEqual(['api']);
    expect(toCapacityRunInputs(settings).ingress).toEqual(['api']);
    expect(graph.nodes).toHaveLength(4);
    expect(graph.edges).toHaveLength(3);
  });
  it('does not silently simulate the full graph when a chosen path disappears', () => {
    expect(workloadGraph(graph,{...defaultRunSettings(),pathSource:'worker',pathTarget:'db'}).nodes).toEqual([]);
  });
  it('keeps whole-system requests unchanged and reruns when the chosen path changes', () => {
    const settings=defaultRunSettings();
    expect(workloadGraph(graph,settings)).toBe(graph);
    expect(settingsEqual(settings,{...settings,pathSource:'api',pathTarget:'db'})).toBe(false);
  });
});

it('sends concurrent paths through the full shared graph and invalidates changed mixes', () => {
  const settings = { ...defaultRunSettings(), workloads: [{ id: 'read', path: ['api','cache'], arrival_interval_ms: 10, duration_ms: 1000 }, { id: 'write', path: ['api','cache','db'], arrival_interval_ms: 20, duration_ms: 1000 }] };
  const request = buildRunRequest(graph, settings);
  expect(request.graph).toBe(graph);
  expect(request.run.workloads).toEqual(settings.workloads);
  expect(settingsEqual(settings, { ...settings, workloads: settings.workloads.slice(1) })).toBe(false);
});

it('follows queue delivery to the consumer while preserving the saved subscription arrow', () => {
  const queueGraph = { ...graph, nodes: [{ id:'producer',kind:'service' },{ id:'queue',kind:'queue' },{ id:'worker',kind:'worker' }], edges: [{ id:'publish',source:'producer',target:'queue',relationship:'publishes_to' },{ id:'consume',source:'worker',target:'queue',relationship:'consumes_from' }] } as Graph;
  const request = buildRunRequest(queueGraph, { ...defaultRunSettings(),pathSource:'producer',pathTarget:'worker' });
  expect(request.graph.nodes.map(node => node.id)).toEqual(['producer','queue','worker']);
  expect(request.graph.edges).toEqual(queueGraph.edges);
  expect(workloadGraph(queueGraph,{ ...defaultRunSettings(),pathSource:'worker',pathTarget:'queue' }).nodes).toEqual([]);
});
