import { act, fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, expect, it, vi } from 'vitest';
import { CapacityPanel, DEFAULT_CAPACITY_SETTINGS } from './capacity/CapacityPanel';
import { capacity, type CapacityAttempt } from './capacityClient';
import { exampleGraph } from '../graph/example';
import { defaultRunSettings, toCapacityRunInputs } from './runInputs';
import recorded from './fixtures/ui-004-example-capacity.json';
import type { CapacityResponse } from './capacityTypes';
vi.mock('./capacityClient', async original => ({ ...await original<typeof import('./capacityClient')>(), capacity:vi.fn() }));
let pending:{ signal:AbortSignal | undefined; resolve:(value:CapacityAttempt)=>void }[]=[];
const graph=exampleGraph();
const run=toCapacityRunInputs(defaultRunSettings());
function panel(inputs=run) { return <CapacityPanel document={graph} runInputs={inputs} settings={DEFAULT_CAPACITY_SETTINGS} onSettings={() => undefined} />; }
function completed():CapacityAttempt {
  const response=recorded as unknown as CapacityResponse;
  return { outcome:'completed',response,report:response.result! };
}
beforeEach(() => {
  pending=[];
  vi.mocked(capacity).mockImplementation((_request,signal) => new Promise(resolve => pending.push({ signal,resolve })));
});
it('invalidates a sweep when run assumptions change without editing the graph', async () => {
  const view=render(panel());fireEvent.click(screen.getByTestId('capacity-run'));
  await act(async () => pending[0]!.resolve(completed()));
  expect(screen.getByTestId('capacity-result')).toBeInTheDocument();
  view.rerender(panel({ ...run,duration_ms:run.duration_ms+100 }));
  expect(screen.queryByTestId('capacity-result')).toBeNull();
  expect(screen.getByTestId('capacity-stale')).toHaveTextContent('Inputs changed');
});
it('allows a new sweep after editing pending inputs and ignores the cancelled answer', async () => {
  const view=render(panel());fireEvent.click(screen.getByTestId('capacity-run'));
  view.rerender(panel({ ...run,seed:run.seed+1 }));
  expect(pending[0]!.signal?.aborted).toBe(true);
  expect(screen.getByTestId('capacity-run')).toBeEnabled();
  fireEvent.click(screen.getByTestId('capacity-run'));
  await act(async () => pending[1]!.resolve(completed()));
  await act(async () => pending[0]!.resolve({ outcome:'unreachable',message:'old request failed' }));
  expect(screen.getByTestId('capacity-result')).toBeInTheDocument();
  expect(screen.queryByTestId('capacity-unreachable')).toBeNull();
});

it('re-enables a cancelled sweep after its input values are restored', async () => {
  const view=render(panel());fireEvent.click(screen.getByTestId('capacity-run'));
  view.rerender(panel({ ...run,seed:run.seed+1 }));
  view.rerender(panel());
  expect(pending[0]!.signal?.aborted).toBe(true);
  expect(screen.getByTestId('capacity-run')).toBeEnabled();
  fireEvent.click(screen.getByTestId('capacity-run'));
  await act(async () => pending[1]!.resolve(completed()));
  expect(screen.getByTestId('capacity-result')).toBeInTheDocument();
});
it('stops saying sweeping or completed once the inputs changed', async () => {
  const badge=() => screen.getByTestId('capacity-panel').querySelector('header')!.textContent;
  const view=render(panel());fireEvent.click(screen.getByTestId('capacity-run'));
  expect(badge()).toContain('sweeping');
  view.rerender(panel({ ...run,seed:run.seed+1 }));
  expect(badge()).toContain('not run');
  fireEvent.click(screen.getByTestId('capacity-run'));
  await act(async () => pending[1]!.resolve(completed()));
  expect(badge()).toContain('completed');
  view.rerender(panel({ ...run,seed:run.seed+2 }));
  expect(badge()).toContain('out of date');
});
