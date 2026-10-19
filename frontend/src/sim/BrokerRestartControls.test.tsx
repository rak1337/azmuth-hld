import { expect,it,vi } from 'vitest';
import { render,screen,fireEvent,cleanup } from '@testing-library/react';
import type { Graph,Workload } from '@azmuth-hld/contracts';
import { BrokerRestartControls } from './BrokerRestartControls';
const graph={ nodes:[{ id:'queue',kind:'queue',label:'Queue' }] } as Graph;
const workload:Workload={ id:'jobs',path:['api','queue','worker'],arrival_interval_ms:100,duration_ms:100 };
it('adds distinct durable restart windows and lets users remove them', () => {
  const onChange=vi.fn();
  const { rerender }=render(<BrokerRestartControls graph={graph} workload={workload} onChange={onChange} />);
  fireEvent.click(screen.getByText('Add durable broker restart'));
  expect(onChange.mock.calls[0]![0]).toEqual([{ node_id:'queue',start_ms:25,end_ms:50 }]);
  const windows=onChange.mock.calls[0]![0];
  rerender(<BrokerRestartControls graph={graph} workload={{ ...workload,broker_restarts:windows }} onChange={onChange} />);
  fireEvent.change(screen.getByLabelText('Recovery for restart 1 in jobs'),{ target:{ value:'150' } });
  expect(onChange.mock.calls.at(-1)![0][0].end_ms).toBe(150);
  fireEvent.click(screen.getByLabelText('Remove restart 1 from jobs'));
  expect(onChange.mock.calls.at(-1)![0]).toEqual([]);
  cleanup();
});
