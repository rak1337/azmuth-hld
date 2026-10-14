import type { Graph } from '@azmuth-hld/contracts';
import { simulate, type SimulationAttempt } from './client';
import { toRunInputs, type RunSettings } from './runInputs';
export const MIXED_DEMAND_FACTORS = [0.5, 1, 2, 4] as const;
/** Whole-ms ceiling never exceeds requested demand. All non-demand assumptions stay fixed. */
export function mixedDemand(settings: RunSettings, factor: number): RunSettings {
  if (!Number.isFinite(factor) || factor <= 0 || !settings.workloads?.length) throw new Error('A positive demand factor and selected workloads are required.');
  return { ...settings, workloads:settings.workloads.map(workload => ({ ...workload,
    arrival_interval_ms:Math.max(1,Math.ceil(workload.arrival_interval_ms / factor)),
    traffic_windows:workload.traffic_windows?.map(window => ({ ...window,arrival_interval_ms:Math.max(1,Math.ceil(window.arrival_interval_ms / factor)) })),
  })) };
}
export interface MixedSweepPoint { factor:number; attempt:SimulationAttempt }
export async function runMixedSweep(graph: Graph, settings: RunSettings, signal: AbortSignal, execute: typeof simulate = simulate): Promise<MixedSweepPoint[]> {
  const results: MixedSweepPoint[] = [];
  for (const factor of MIXED_DEMAND_FACTORS) {
    if (signal.aborted) break;
    const attempt = await execute({ graph,run:toRunInputs(mixedDemand(settings,factor)) },signal);
    if (signal.aborted) break;
    results.push({ factor,attempt });
    if (attempt.outcome !== 'completed') break;
  }
  return results;
}
