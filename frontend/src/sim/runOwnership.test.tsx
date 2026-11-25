import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { SimulationProvider, useSimulation, useSimulationFrame, RERUN_DEBOUNCE_MS } from './SimulationProvider';
import { simulate, type SimulationAttempt } from './client';
import { capacity, type CapacityAttempt } from './capacityClient';
import { exampleGraph } from '../graph/example';
import { defaultRunSettings } from './runInputs';
import recorded from './fixtures/ui-002-example-simulate.json';
import capacityRecorded from './fixtures/ui-004-example-capacity.json';
import type { SimulationResponse } from './types';
import type { CapacityResponse } from './capacityTypes';
vi.mock('./client', async original => ({ ...await original<typeof import('./client')>(), simulate:vi.fn() }));
vi.mock('./capacityClient', async original => ({ ...await original<typeof import('./capacityClient')>(), capacity:vi.fn() }));
type Pending<T>={ signal:AbortSignal | undefined; resolve:(answer:T) => void };
let runs:Pending<SimulationAttempt>[]=[];
let sweeps:Pending<CapacityAttempt>[]=[];
function Probe() {
  const simulation=useSimulation();
  const { frame }=useSimulationFrame();
  return <><output data-testid="state">{JSON.stringify({ report:simulation.report?.model.graph_id ?? null,frame:frame?.stations.length ?? null,previous:simulation.previousReport?.model.graph_id ?? null,count:simulation.runCount,playable:simulation.playable,selected:simulation.selectedRequest,capacity:simulation.capacity?.run.id ?? null })}</output>
    <button onClick={() => simulation.updateSettings({ arrivalIntervalMs:7 })}>Change demand</button>
    <button onClick={() => simulation.updateSettings({ arrivalIntervalMs:simulation.settings.arrivalIntervalMs })}>Same demand</button>
    <button onClick={() => simulation.updateSettings({ arrivalIntervalMs:defaultRunSettings().arrivalIntervalMs })}>Restore demand</button>
    <button onClick={() => simulation.setLens('pressure')}>Pressure</button>
    <button onClick={simulation.runSweep}>Sweep</button>
    <button onClick={() => simulation.selectRequest(0)}>Follow first</button>
    <button onClick={simulation.runNow}>Run now</button></>;
}
function state() { return JSON.parse(screen.getByTestId('state').textContent!); }
const first={ ...exampleGraph(),graph_id:'first',revision:'same-revision' };
const second={ ...exampleGraph(),graph_id:'second',revision:'same-revision' };
function response(id:string):SimulationAttempt {
  const source=structuredClone(recorded) as unknown as SimulationResponse;
  const report={ ...source.result!,model:{ ...source.result!.model,graph_id:id } };
  const response={ ...source,result:report };
  return { outcome:'completed',response,report };
}
function sweepResponse(id:string):CapacityAttempt {
  const source=structuredClone(capacityRecorded) as unknown as CapacityResponse;
  const report={ ...source.result!,run:{ ...source.result!.run,id } };
  return { outcome:'completed',response:{ ...source,result:report },report };
}
async function advance(ms=0) { await act(async () => { vi.advanceTimersByTime(ms); }); }
beforeEach(() => {
  vi.useFakeTimers();runs=[];sweeps=[];
  vi.mocked(simulate).mockImplementation((_request,signal) => new Promise(resolve => runs.push({ signal,resolve })));
  vi.mocked(capacity).mockImplementation((_request,signal) => new Promise(resolve => sweeps.push({ signal,resolve })));
});
afterEach(() => vi.useRealTimers());
it('rejects an old completion during the edit debounce even if cancellation is ignored', async () => {
  const view=render(<SimulationProvider document={first}><Probe /></SimulationProvider>);
  await advance();expect(runs).toHaveLength(1);
  view.rerender(<SimulationProvider document={second}><Probe /></SimulationProvider>);
  expect(runs[0]!.signal?.aborted).toBe(true);
  await act(async () => runs[0]!.resolve(response('first')));
  expect(state()).toMatchObject({ report:null,frame:null,count:0,playable:false });
  await advance(RERUN_DEBOUNCE_MS);expect(runs).toHaveLength(2);
  await act(async () => runs[1]!.resolve(response('second')));
  expect(state()).toMatchObject({ report:'second',previous:null,count:1,playable:true });
});
it('hides stale gauges immediately on demand edits and retains only a comparable baseline', async () => {
  render(<SimulationProvider document={first}><Probe /></SimulationProvider>);await advance();
  await act(async () => runs[0]!.resolve(response('first')));
  fireEvent.click(screen.getByText('Change demand'));
  expect(state()).toMatchObject({ report:null,frame:null,playable:false });
  await advance(RERUN_DEBOUNCE_MS);
  await act(async () => runs[1]!.resolve(response('first')));
  expect(state()).toMatchObject({ report:'first',previous:'first',count:2 });
});
it('does not cancel a valid pending run for semantically identical settings', async () => {
  render(<SimulationProvider document={first}><Probe /></SimulationProvider>);await advance();
  fireEvent.click(screen.getByText('Same demand'));
  expect(runs[0]!.signal?.aborted).toBe(false);
  await act(async () => runs[0]!.resolve(response('first')));
  expect(state().report).toBe('first');expect(runs).toHaveLength(1);
});
it('prevents an older capacity response from replacing a newer sweep', async () => {
  render(<SimulationProvider document={first}><Probe /></SimulationProvider>);await advance();
  await act(async () => runs[0]!.resolve(response('first')));
  fireEvent.click(screen.getByText('Sweep'));fireEvent.click(screen.getByText('Sweep'));
  expect(sweeps[0]!.signal?.aborted).toBe(true);
  await act(async () => sweeps[1]!.resolve(sweepResponse('newer')));
  await act(async () => sweeps[0]!.resolve(sweepResponse('older')));
  expect(state().capacity).toBe('newer');
});
it('invalidates capacity on a different graph with the same revision and clears an empty canvas', async () => {
  const view=render(<SimulationProvider document={first}><Probe /></SimulationProvider>);await advance();
  await act(async () => runs[0]!.resolve(response('first')));
  fireEvent.click(screen.getByText('Sweep'));
  view.rerender(<SimulationProvider document={second}><Probe /></SimulationProvider>);
  await act(async () => sweeps[0]!.resolve(sweepResponse('first')));
  expect(state().capacity).toBeNull();
  view.rerender(<SimulationProvider document={{ ...second,nodes:[],edges:[] }}><Probe /></SimulationProvider>);
  await advance(RERUN_DEBOUNCE_MS);
  expect(runs).toHaveLength(1);
  expect(state()).toMatchObject({ report:null,frame:null,previous:null,playable:false });
});
it('manual run replaces the pending debounce instead of causing a duplicate run', async () => {
  render(<SimulationProvider document={first}><Probe /></SimulationProvider>);await advance();
  await act(async () => runs[0]!.resolve(response('first')));
  fireEvent.click(screen.getByText('Change demand'));fireEvent.click(screen.getByText('Run now'));
  expect(runs).toHaveLength(2);
  await advance(RERUN_DEBOUNCE_MS);
  expect(runs).toHaveLength(2);
});

it('does not transfer a followed numeric request ID or baseline to another system', async () => {
  const view=render(<SimulationProvider document={first}><Probe /></SimulationProvider>);await advance();
  await act(async () => runs[0]!.resolve(response('first')));
  fireEvent.click(screen.getByText('Follow first'));expect(state().selected).toBe(0);
  view.rerender(<SimulationProvider document={second}><Probe /></SimulationProvider>);
  await advance(RERUN_DEBOUNCE_MS);
  await act(async () => runs[1]!.resolve(response('second')));
  expect(state()).toMatchObject({ report:'second',selected:null,previous:null });
});

it('reruns restored inputs instead of getting stuck on their cancelled request', async () => {
  render(<SimulationProvider document={first}><Probe /></SimulationProvider>);await advance();
  fireEvent.click(screen.getByText('Change demand'));
  fireEvent.click(screen.getByText('Restore demand'));
  expect(runs[0]!.signal?.aborted).toBe(true);
  await advance(RERUN_DEBOUNCE_MS);expect(runs).toHaveLength(2);
  await act(async () => runs[1]!.resolve(response('restored')));
  await act(async () => runs[0]!.resolve(response('cancelled')));
  expect(state()).toMatchObject({ report:'restored',count:1,playable:true });
});
