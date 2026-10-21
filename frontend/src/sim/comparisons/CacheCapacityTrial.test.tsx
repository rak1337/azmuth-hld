import { cleanup,fireEvent,render,screen } from '@testing-library/react';
import { afterEach,expect,it,vi } from 'vitest';
import beforeFixture from '../fixtures/cache-capacity-before.json';
import afterFixture from '../fixtures/cache-capacity-after.json';
import { CacheCapacityTrial } from './CacheCapacityTrial';
import type { SimulationReport } from '../types';
import { defaultRunSettings } from '../runInputs';
const before=beforeFixture.result as unknown as SimulationReport;
const after=afterFixture.result as unknown as SimulationReport;
const settings={ ...defaultRunSettings(),workloads:before.model.run.workloads };
afterEach(cleanup);
it('offers a capacity-only change from actual eviction evidence and disables stale actions', () => {
  const update=vi.fn();
  const view=render(<CacheCapacityTrial report={before} stationId="cdn" settings={settings} onSettings={update} />);
  fireEvent.click(screen.getByRole('button',{ name:'Try twice the cache keys' }));
  expect(update.mock.calls[0]![0].workloads.every((item:{ cache_rules:{ capacity_entries:number }[] }) => item.cache_rules[0]!.capacity_entries===2)).toBe(true);
  view.rerender(<CacheCapacityTrial report={before} stationId="cdn" settings={settings} onSettings={update} stale />);
  expect(screen.getByRole('button').hasAttribute('disabled')).toBe(true);
});
it('shows native cache changes and every workload outcome without promising capacity', () => {
  render(<CacheCapacityTrial report={after} previous={before} stationId="cdn" settings={settings} />);
  expect(screen.getByText(/misses 21 → 2, LRU evictions 20 → 0/)).toBeTruthy();
  expect(screen.getByText(/read-A: completed 20 → 20/)).toBeTruthy();
  expect(screen.getByText(/read-B: completed 20 → 20/)).toBeTruthy();
  expect(screen.queryByRole('button')).toBeNull();
});
it('adds no cache trial menu to components without content-cache evidence', () => {
  const view=render(<CacheCapacityTrial report={before} stationId="api" settings={settings} />);
  expect(view.container.innerHTML).toBe('');
});
