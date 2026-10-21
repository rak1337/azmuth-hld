import { describe, expect, it } from 'vitest';
import before from '../fixtures/wire-trial-before.json';
import after from '../fixtures/wire-trial-after.json';
import fixture from '../fixtures/link-bandwidth.json';
import { doubledWireSettings, wireComparison } from './wireComparison';
import { defaultRunSettings } from '../runInputs';
import type { SimulationReport } from '../types';
const previous = fixture.result as unknown as SimulationReport;
describe('actual wire comparisons', () => {
  it('changes shared bandwidth without changing payloads, traffic or seed', () => {
    const settings = { ...defaultRunSettings(),workloads:previous.model.run.workloads };
    const next = doubledWireSettings(settings,previous.links![0]!)!;
    expect(next.seed).toBe(settings.seed);
    for (const workload of next.workloads!) {
      expect(workload.link_delays![0]?.bandwidth_bytes_per_sec).toBe(200000);
      expect(workload.link_delays![0]?.payload_bytes).toBe(1000);
    }
    expect(settings.workloads![0]?.link_delays![0]?.bandwidth_bytes_per_sec).toBe(100000);
  });
  it('refuses comparison when another assumption or observation boundary changes', () => {
    const current = structuredClone(previous);
    current.model.run.workloads!.forEach(workload => { workload.link_delays![0]!.bandwidth_bytes_per_sec = 200000; });
    current.links![0]!.bandwidth_bytes_per_sec = 200000;
    expect(wireComparison(current,previous,'cdn','api')).toContain('Actual comparison');
    const altered = { ...current,model:{ ...current.model,run:{ ...current.model.run,seed:17 } } };
    expect(wireComparison(altered,previous,'cdn','api')).toBeNull();
    expect(wireComparison({ ...current,covered_ms:4 },previous,'cdn','api')).toBeNull();
    expect(wireComparison({ ...current,model:{ ...current.model,model_version:'different' } },previous,'cdn','api')).toBeNull();
    expect(wireComparison({ ...current,model:{ ...current.model,assumptions:[...current.model.assumptions,'changed topology semantics'] } },previous,'cdn','api')).toBeNull();
  });
});

it('compares two actual native runs after a bandwidth trial', () => {
  const baseline = before.result as unknown as SimulationReport;
  const changed = after.result as unknown as SimulationReport;
  const comparison = wireComparison(changed,baseline,'cdn','api');
  expect(comparison).toContain('wire waiting 4 → 1');
  expect(comparison).toContain('processed deliveries 1 → 3');
  expect(comparison).toContain('completed journeys 1 → 2');
  expect(comparison).toContain('only this wire');
  expect(wireComparison({ ...changed,network:{ ...changed.network,truncated_journeys:1 } },baseline,'cdn','api')).toBeNull();
  expect(wireComparison({ ...changed,stop:'event_budget_exhausted' },baseline,'cdn','api')).toBeNull();
});

it('changes inherited reply bandwidth through the real read connection and states both directional effects', async () => {
  const {default:a}=await import('../fixtures/reply-bandwidth-before.json');
  const {default:b}=await import('../fixtures/reply-bandwidth-after.json');
  const before=a.result as unknown as SimulationReport,after=b.result as unknown as SimulationReport;
  const reply=before.links!.find(link => link.reply)!;
  expect(reply.waiting).toBe(1);
  const next=doubledWireSettings({...defaultRunSettings(),workloads:before.model.run.workloads},reply)!;
  expect(next.workloads).toEqual(after.model.run.workloads);
  expect(next.workloads![0]!.link_delays).toEqual([expect.objectContaining({from:'api',to:'primary',bandwidth_bytes_per_sec:2000,payload_bytes:5})]);
  const evidence=wireComparison(after,before,'primary','api');
  expect(evidence).toContain('wire waiting 1 → 0');
  expect(evidence).toContain('processed deliveries 0 → 1');
  expect(evidence).toContain('reply channel inherits that bandwidth');
  expect(wireComparison(after,before,'api','primary')).toContain('Directions serialize independently');
});
