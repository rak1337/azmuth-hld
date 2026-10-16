import type { ReactNode } from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, expect, it, vi } from 'vitest';
import type { Node } from '@azmuth-hld/contracts';
import { FlowReplay } from './FlowReplay';
import { buildFrameIndex } from './frame';
import recorded from './fixtures/ui-002-example-simulate.json';
import type { SimulationReport, TraceEvent } from './types';
vi.mock('@xyflow/react', () => ({ ViewportPortal:({ children }:{ children:ReactNode }) => <>{children}</> }));
vi.mock('./SimulationProvider', () => ({ useSimulation:() => simulation }));
const source=recorded.result as unknown as SimulationReport;
const base=source.trace[0]!;
const cache=source.model.stations.findIndex(station => station.id==='cache');
const worker=source.model.stations.findIndex(station => station.id==='worker');
function event(request:number,kind:TraceEvent['kind'],station:number,parent:number|null,extra:Partial<TraceEvent>={}):TraceEvent {
  return { ...base,request,kind,station,station_id:source.model.stations[station]!.id,parent_request:parent,time_ms:0,queue_depth:0,busy_servers:kind==='service_start' ? 1 : 0,...extra };
}
const trace=[
  event(1,'arrival',cache,null),event(1,'service_start',cache,null),event(1,'service_end',cache,null,{ cache_outcome:'miss' }),event(1,'route',cache,null,{ route_to:'worker',arrival_due_ms:0,circuit_probe:true }),
  event(2,'arrival',worker,1),event(2,'service_start',worker,1),event(2,'service_end',worker,1),event(2,'route',worker,1,{ route_to:'cache',arrival_due_ms:0 }),
  event(3,'arrival',cache,2),event(3,'service_start',cache,2),event(3,'service_end',cache,2,{ cache_outcome:'hit' }),event(3,'journey_end',cache,2,{ end_to_end_latency_ms:0 }),
].map((event,sequence) => ({ ...event,sequence }));
const index=buildFrameIndex({ ...source,trace,truncation:{ ...source.truncation,truncated:false,kept:trace.length,dropped:0 } });
const simulation={ lens:'flow',frameIndex:index,selectedRequest:1,selectRequest:vi.fn(),runCount:1,pause:vi.fn(),play:vi.fn(),seek:vi.fn(),state:{ stale:false,playing:false },reducedMotion:false,bottleneck:null };
const props={ layout:{ cache:{ x:0,y:0 },worker:{ x:300,y:0 } },hopRoutes:new Map(),nodes:[{ id:'cache',label:'Cache',kind:'cache' },{ id:'worker',label:'Worker',kind:'worker' }] as Node[] };
beforeEach(() => vi.clearAllMocks());
it('keeps cache outcomes on their exact visit when the same component is revisited at the same time', () => {
  render(<FlowReplay {...props} />);
  const next=screen.getByRole('button',{ name:'Next' });
  fireEvent.click(next);
  expect(screen.getByTestId('flow-replay')).toHaveTextContent('Cache miss');
  expect(screen.getByTestId('flow-replay')).toHaveTextContent('Circuit recovery probe');
  for (let step=0; step<4; step+=1) fireEvent.click(next);
  expect(screen.getByTestId('flow-replay')).toHaveTextContent('Cache hit');
  expect(screen.getByTestId('flow-replay')).not.toHaveTextContent('Cache miss');
  expect(screen.getByTestId('flow-replay')).not.toHaveTextContent('Circuit recovery probe');
});
it('does not invent a direct wire when the drawn route is unavailable', () => {
  const view=render(<FlowReplay {...props} />);
  fireEvent.click(screen.getByRole('button',{ name:'Next' }));
  expect(view.container.querySelector('polyline')).toBeNull();
  view.rerender(<FlowReplay {...props} hopRoutes={new Map([['cache->worker',[{ x:0,y:0 }]]])} />);
  expect(view.container.querySelector('polyline')).toBeNull();
});
it('uses the actual polyline when geometry is available', () => {
  const hopRoutes=new Map([['cache->worker',[{ x:10,y:20 },{ x:20,y:20 },{ x:20,y:100 }]]]);
  const view=render(<FlowReplay {...props} hopRoutes={hopRoutes} />);
  fireEvent.click(screen.getByRole('button',{ name:'Next' }));
  expect(view.container.querySelector('polyline')).toHaveAttribute('points','10,20 20,20 20,100');
});
