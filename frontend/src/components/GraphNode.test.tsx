import type { ComponentProps } from 'react';
import { render, screen } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { GraphNode } from './GraphNode';
import { buildFrame, buildFrameIndex } from '../sim/frame';
import fixture from '../sim/fixtures/dependency-outage.json';
import callerFixture from '../sim/fixtures/synchronous-caller.json';
import type { SimulationReport } from '../sim/types';
vi.mock('@xyflow/react',async original => ({ ...await original<typeof import('@xyflow/react')>(),Handle:()=>null,useStore:(selector:(state:unknown)=>unknown) => selector({ transform:[0,0,1],connection:{ fromNode:null,fromHandle:null },connectionClickStartHandle:null }) }));
vi.mock('../sim/SimulationProvider',()=>({ useSimulation:() => ({ state:{ bottleneckStationId:null } }),useSimulationFrame:() => ({ frame,ghostFrame:null }) }));
const index=buildFrameIndex(fixture.result as unknown as SimulationReport);
let frame=buildFrame(index,15);
const props={ id:'api',data:{ label:'API',kind:'service',badge:'1 replica' },selected:false,isConnectable:false } as ComponentProps<typeof GraphNode>;
it('shows admission outages inside the card while preserving actual worker occupancy', () => {
  frame=buildFrame(index,15);
  const view=render(<GraphNode {...props} />);
  expect(screen.getByText(/^Outage/)).toHaveAttribute('data-outage','true');
  const station=frame.stations.find(station => station.id==='api')!;
  expect(screen.getByText(`${station.busyServers}/${station.servers} busy`)).toBeInTheDocument();
  expect(view.container.querySelectorAll('[title*="active service may finish"]')).toHaveLength(2);
  frame=buildFrame(index,45);view.rerender(<GraphNode {...props} />);
  expect(screen.queryByText(/^Outage/)).toBeNull();
  expect(view.container.querySelector('[data-outage]')).toBeNull();
});

it('uses the existing summary to distinguish retained workers from processing', () => {
  const callerIndex=buildFrameIndex(callerFixture.result as unknown as SimulationReport);
  frame=buildFrame(callerIndex,1);
  const view=render(<GraphNode {...props} />);
  expect(screen.getByText('Dependency wait')).toBeInTheDocument();
  expect(screen.getByText('1/1 busy')).toBeInTheDocument();
  expect(view.container.querySelectorAll('[title*="not local processing"]')).toHaveLength(2);
  frame=buildFrame(callerIndex,5);view.rerender(<GraphNode {...props} />);
  expect(screen.getByText('1 queued · 1 held')).toBeInTheDocument();
  frame=buildFrame(callerIndex,22);view.rerender(<GraphNode {...props} />);
  expect(screen.queryByText('Dependency wait')).toBeNull();
  expect(screen.queryByText(/queued.*held/)).toBeNull();
});
