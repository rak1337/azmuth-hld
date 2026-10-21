import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, expect, it, vi } from 'vitest';
import type { Graph } from '@azmuth-hld/contracts';
import { MixedCapacityPanel } from './MixedCapacityPanel';
import { defaultRunSettings } from '../runInputs';
import fixture from '../fixtures/wire-trial-before.json';
import type { SimulationReport, SimulationResponse } from '../types';
const mock = vi.hoisted(() => ({ run:vi.fn() }));
vi.mock('../mixedSweep',async importOriginal => ({ ...await importOriginal<typeof import('../mixedSweep')>(),runMixedSweep:mock.run }));
const graph = { graph_id:'g',nodes:[{ id:'cdn',label:'CDN' },{ id:'api',label:'API' }] } as Graph;
const settings = defaultRunSettings();
const points = [{ factor:1,attempt:{ outcome:'completed',report:fixture.result as unknown as SimulationReport,response:fixture as unknown as SimulationResponse } }];
beforeEach(() => { cleanup(); mock.run.mockReset(); });
it('shows bounded coverage and separate workload and wire evidence, then invalidates changed inputs', async () => {
  mock.run.mockResolvedValue(points);
  const view = render(<MixedCapacityPanel graph={graph} settings={settings} />);
  fireEvent.click(screen.getByText('Run mixed-load sweep'));
  await screen.findByRole('table',{ name:'Mixed-load sweep results' });
  expect(screen.getByText(/Incomplete.*30 ms/)).toBeTruthy();
  expect(screen.getByRole('list',{ name:'Workload outcomes at 1×' }).textContent).toContain('wire-read');
  expect(screen.getByRole('list',{ name:'Wire queues at 1×' }).textContent).toContain('4 waiting for bandwidth');
  view.rerender(<MixedCapacityPanel graph={graph} settings={{ ...settings,seed:17 }} />);
  expect(screen.queryByRole('table')).toBeNull();
  expect(screen.getByText(/Inputs changed/)).toBeTruthy();
});
it('aborts cancellation and discards late answers', async () => {
  let resolve!: (value:typeof points) => void;
  mock.run.mockImplementation(() => new Promise(done => { resolve=done; }));
  render(<MixedCapacityPanel graph={graph} settings={settings} />);
  fireEvent.click(screen.getByText('Run mixed-load sweep'));
  const signal = mock.run.mock.calls[0]![2] as AbortSignal;
  fireEvent.click(screen.getByText('Cancel sweep'));
  expect(signal.aborted).toBe(true);
  resolve(points);
  await waitFor(() => expect(screen.getByText('Run mixed-load sweep')).toBeTruthy());
  expect(screen.queryByRole('table')).toBeNull();
});
it('shows per-workload comparison inside existing evidence and warns about survivor latency', async () => {
  const report={ ...(structuredClone(fixture.result) as unknown as SimulationReport),stop:'duration_reached' as const };
  const increased=structuredClone(report);
  increased.workloads![0]!.rejected+=1;
  mock.run.mockResolvedValue([
    { ...points[0],factor:1,attempt:{ ...points[0]!.attempt,report } },
    { ...points[0],factor:2,attempt:{ ...points[0]!.attempt,report:increased } },
  ]);
  render(<MixedCapacityPanel graph={graph} settings={settings} />);
  fireEvent.click(screen.getByText('Run mixed-load sweep'));
  const comparison=await screen.findByRole('list',{ name:'Changes versus 1× at 2×' });
  expect(comparison.textContent).toContain('wire-read');
  expect(comparison.textContent).toContain('active at cutoff');
  expect(screen.getByText(/Latency excludes unfinished and rejected journeys/)).toBeTruthy();
});
it('shows the measured throughput limitation inside existing workload evidence', async () => {
  const report={ ...(structuredClone(fixture.result) as unknown as SimulationReport),stop:'duration_reached' as const,covered_ms:1000 };
  Object.assign(report.workloads![0]!,{ ingress_arrivals:10,completed:8,rejected:1,in_system:1 });
  const increased=structuredClone(report);
  Object.assign(increased.workloads![0]!,{ ingress_arrivals:20,completed:8,rejected:4,in_system:8 });
  mock.run.mockResolvedValue([
    { ...points[0],factor:1,attempt:{ ...points[0]!.attempt,report } },
    { ...points[0],factor:2,attempt:{ ...points[0]!.attempt,report:increased } },
  ]);
  render(<MixedCapacityPanel graph={graph} settings={settings} />);
  fireEvent.click(screen.getByText('Run mixed-load sweep'));
  const comparison=await screen.findByRole('list',{ name:'Changes versus 1× at 2×' });
  expect(comparison.textContent).toContain('completed throughput 8.0 → 8.0 journeys/s');
  expect(comparison.textContent).toContain('More entered traffic produced no completion-throughput gain');
  expect(comparison.textContent).toContain('before choosing a change');
});
