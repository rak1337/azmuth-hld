import { cleanup,fireEvent,render,screen } from '@testing-library/react';
import { beforeEach,expect,it,vi } from 'vitest';
import type { Graph } from '@azmuth-hld/contracts';
import { MixedScalingTrial } from './MixedScalingTrial';
import { defaultRunSettings } from '../runInputs';
import type { SimulationReport,SimulationResponse } from '../types';
import before from '../fixtures/mixed-scaling-before.json';
import after from '../fixtures/mixed-scaling-after.json';
import redelivery from '../fixtures/consumer-redelivery.json';
const mock=vi.hoisted(() => ({ run:vi.fn() }));
vi.mock('../mixedScaling',async original => ({ ...await original<typeof import('../mixedScaling')>(),runMixedScaling:mock.run }));
const graph={ graph_id:'g',nodes:[{ id:'api',kind:'service',label:'API',configuration:{ replicas:1 } }] } as Graph;
const settings={ ...defaultRunSettings(),workloads:(before.result as unknown as SimulationReport).model.run.workloads };
beforeEach(() => { cleanup();mock.run.mockReset(); });
it('shows controlled results and discards them when inputs change', async () => {
  mock.run.mockResolvedValue([before,after].map(fixture => ({ outcome:'completed',report:fixture.result as unknown as SimulationReport,response:fixture as unknown as SimulationResponse })));
  const view=render(<MixedScalingTrial graph={graph} settings={settings} />);
  fireEvent.click(screen.getByText('Compare current and doubled workers'));
  await screen.findByText('Observed improvement with no measured workload regression.');
  expect(screen.getAllByText('No terminal failures in either run.')).toHaveLength(2);
  view.rerender(<MixedScalingTrial graph={graph} settings={{ ...settings,seed:settings.seed+1 }} />);
  expect(screen.queryByText('Observed improvement with no measured workload regression.')).toBeNull();
  expect(screen.getByText('Inputs changed. Run the scaling trial again.')).toBeTruthy();
});
it('aborts an in-flight trial when inputs change', () => {
  mock.run.mockReturnValue(new Promise(() => {}));
  const view=render(<MixedScalingTrial graph={graph} settings={settings} />);
  fireEvent.click(screen.getByText('Compare current and doubled workers'));
  const signal=mock.run.mock.calls[0]![3] as AbortSignal;
  expect(signal.aborted).toBe(false);
  view.rerender(<MixedScalingTrial graph={graph} settings={{ ...settings,seed:settings.seed+1 }} />);
  expect(signal.aborted).toBe(true);
});

it('shows repeated-processing effort alongside the scaling trade-off', async () => {
  const first=structuredClone(redelivery.result) as unknown as SimulationReport;
  const copy=structuredClone(first);
  copy.workloads![0]!.async_handoff!.consumer_ack!.redeliveries=2;
  const second={ ...copy,model:{ ...copy.model,stations:copy.model.stations.map(station => station.id==='worker' ? { ...station,servers:station.servers*2 } : station) } };
  mock.run.mockResolvedValue([first,second].map(report => ({ outcome:'completed',report,response:redelivery as unknown as SimulationResponse })));
  const drawing={ graph_id:'consumer-trial',nodes:[{ id:'worker',kind:'worker',label:'Worker',configuration:{ concurrency:1 } }] } as Graph;
  render(<MixedScalingTrial graph={drawing} settings={{ ...defaultRunSettings(),workloads:first.model.run.workloads }} />);
  fireEvent.click(screen.getByText('Compare current and doubled workers'));
  await screen.findByText('Some workload outcomes worsened. Scaling is not a clear improvement.');
  expect(screen.getByText(/Additional deliveries 1 → 2; per accepted job 1.00 → 2.00/)).toBeTruthy();
});
