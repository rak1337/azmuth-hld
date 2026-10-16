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

export interface MixedWorkloadComparison {
  id:string;
  baseline:{ rejected:number; active:number; p95Ms:number | null };
  current:{ rejected:number; active:number; p95Ms:number | null };
}
/** Compare rates, not raw counts: offered demand differs between sweep points. */
export function compareMixedWorkloads(baseline:SimulationAttempt | undefined, current:SimulationAttempt): MixedWorkloadComparison[] {
  if (baseline?.outcome !== 'completed' || current.outcome !== 'completed') return [];
  const before=baseline.report, after=current.report;
  const complete=(report:typeof before) => report.stop === 'duration_reached' || report.stop === 'drained';
  if (!complete(before) || !complete(after) || before.covered_ms !== after.covered_ms) return [];
  const beforeWorkloads=before.workloads ?? [], afterWorkloads=after.workloads ?? [];
  if (beforeWorkloads.length !== afterWorkloads.length || new Set(beforeWorkloads.map(workload => workload.id)).size !== beforeWorkloads.length || new Set(afterWorkloads.map(workload => workload.id)).size !== afterWorkloads.length) return [];
  const metrics=(workload:typeof beforeWorkloads[number]) => ({
    rejected:workload.rejected/workload.ingress_arrivals,
    active:workload.in_system/workload.ingress_arrivals,
    p95Ms:workload.end_to_end_latency.status === 'available' ? workload.end_to_end_latency.p95_ms : null,
  });
  const comparisons:MixedWorkloadComparison[]=[];
  for (const workload of afterWorkloads) {
    const previous=beforeWorkloads.find(candidate => candidate.id === workload.id);
    if (!previous || workload.ingress_arrivals === 0 || previous.ingress_arrivals === 0) return [];
    comparisons.push({ id:workload.id,baseline:metrics(previous),current:metrics(workload) });
  }
  return comparisons;
}
