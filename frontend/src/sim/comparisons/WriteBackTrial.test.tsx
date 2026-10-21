import { expect,it,vi } from 'vitest';
import { render,screen,fireEvent,cleanup } from '@testing-library/react';
import beforeFixture from '../fixtures/write-back-trial-before.json';
import afterFixture from '../fixtures/content-cache-write-back.json';
import type { SimulationReport } from '../types';
import { defaultRunSettings } from '../runInputs';
import { WriteBackTrial } from './WriteBackTrial';
it('offers a controlled policy change and disables stale trials', () => {
  const report=beforeFixture.result as unknown as SimulationReport;
  const onSettings=vi.fn();
  const settings={ ...defaultRunSettings(),workloads:report.model.run.workloads };
  const { rerender }=render(<WriteBackTrial report={report} stationId="cache" settings={settings} onSettings={onSettings} />);
  fireEvent.click(screen.getByText('Try write-back'));
  expect(onSettings.mock.calls[0]![0].workloads[0].async_handoff).toBe('cache');
  expect(onSettings.mock.calls[0]![0].workloads[1].async_handoff).toBeUndefined();
  rerender(<WriteBackTrial report={report} stationId="cache" settings={settings} onSettings={onSettings} stale />);
  expect((screen.getByText('Try write-back') as HTMLButtonElement).disabled).toBe(true);
  cleanup();
});
it('shows separate timing populations and origin outcomes for the native comparison', () => {
  render(<WriteBackTrial report={afterFixture.result as unknown as SimulationReport} previous={beforeFixture.result as unknown as SimulationReport} stationId="cache" />);
  expect(screen.getByText(/successful write-journey p95 11 ms/)).toBeTruthy();
  expect(screen.getByText(/Origin write jobs after cache acceptance/)).toBeTruthy();
  expect(screen.getByText(/not a speedup estimate/)).toBeTruthy();
  cleanup();
});
