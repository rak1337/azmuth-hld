/**
 * The handful of numbers a design review argues about, read from one engine report.
 *
 * Every figure is the engine's own: throughput is completed requests over the run's declared duration,
 * the percentiles are the end-to-end latency the engine reports, and the error share is turned-away
 * requests over ingress arrivals. Nothing here is estimated.
 */

import type { LatencyStats, SimulationReport } from "../sim/types";

export interface RunSummary {
  readonly seed: number;
  readonly durationMs: number;
  readonly arrivals: number;
  readonly completed: number;
  readonly rejected: number;
  readonly unfinished: number;
  readonly throughputPerS: number;
  readonly p50: number | null;
  readonly p95: number | null;
  readonly p99: number | null;
  readonly p999: number | null;
  /** Turned-away requests per thousand arrivals, or null when nothing arrived. */
  readonly errorPermille: number | null;
}

function percentile(latency: LatencyStats, key: "median_ms" | "p95_ms" | "p99_ms" | "p999_ms"): number | null {
  if (latency.status !== "available") return null;
  return latency[key] ?? null;
}

export function summarize(report: SimulationReport): RunSummary {
  const { network } = report;
  const durationMs = report.model.run.duration_ms;
  const latency = network.end_to_end_latency;
  return {
    seed: report.model.run.seed,
    durationMs,
    arrivals: network.ingress_arrivals,
    completed: network.completed,
    rejected: network.rejected,
    unfinished: network.in_system,
    throughputPerS: durationMs > 0 ? (network.completed * 1000) / durationMs : 0,
    p50: percentile(latency, "median_ms"),
    p95: percentile(latency, "p95_ms"),
    p99: percentile(latency, "p99_ms"),
    p999: percentile(latency, "p999_ms"),
    errorPermille: network.ingress_arrivals > 0 ? Math.round((network.rejected * 1000) / network.ingress_arrivals) : null,
  };
}

export function formatRate(perSecond: number): string {
  return perSecond >= 100 ? `${Math.round(perSecond).toLocaleString()}/s` : `${perSecond.toFixed(1)}/s`;
}

export function formatLatency(ms: number | null): string {
  return ms === null ? "—" : `${ms.toLocaleString()} ms`;
}

export function formatShare(permille: number | null): string {
  return permille === null ? "—" : `${(permille / 10).toFixed(1)}%`;
}
