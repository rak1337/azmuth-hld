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
  /** Only reported from {@link MIN_SAMPLES_P999} completed requests on; below that it is just the maximum. */
  readonly p999: number | null;
  /** Completed requests the percentiles are read from. */
  readonly samples: number;
  /** Turned-away requests per thousand arrivals, unrounded, or null when nothing arrived. */
  readonly errorPermille: number | null;
  /** Why the run stopped before its declared end, in words, or null when it ran its whole window. */
  readonly stoppedEarly: string | null;
}

const EARLY_STOPS: Partial<Record<NonNullable<SimulationReport["stop"]>, string>> = {
  event_budget_exhausted: "the event budget ran out",
  time_budget_exhausted: "the simulated-time budget ran out",
  cancelled: "it was cancelled",
  bounded: "it reached the engine's work limit",
};

/** Why a run covers less than its declared window, or null when it covers all of it. */
export function earlyStop(report: SimulationReport): string | null {
  const durationMs = report.model.run.duration_ms;
  if (report.stop !== null && report.stop !== "drained" && report.stop !== "duration_reached" && !(report.stop === "time_budget_exhausted" && report.covered_ms >= durationMs)) {
    return `stopped at ${(report.covered_ms / 1000).toFixed(1)} s of ${(durationMs / 1000).toFixed(1)} s because ${EARLY_STOPS[report.stop] ?? report.stop}`;
  }
  return null;
}

/**
 * A nearest-rank p99 from fewer than 100 samples is the slowest request, and a p99.9 from fewer than
 * 1 000 is too, so neither is judged or shown below these counts.
 */
export const MIN_SAMPLES_P99 = 100;
export const MIN_SAMPLES_P999 = 1_000;

function percentile(latency: LatencyStats, key: "median_ms" | "p95_ms" | "p99_ms" | "p999_ms"): number | null {
  if (latency.status !== "available") return null;
  return latency[key] ?? null;
}

export function summarize(report: SimulationReport): RunSummary {
  const { network } = report;
  const durationMs = report.model.run.duration_ms;
  const latency = network.end_to_end_latency;
  const samples = latency.status === "available" ? latency.count : 0;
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
    p999: samples >= MIN_SAMPLES_P999 ? percentile(latency, "p999_ms") : null,
    samples,
    errorPermille: network.ingress_arrivals > 0 ? (network.rejected * 1000) / network.ingress_arrivals : null,
    stoppedEarly: earlyStop(report),
  };
}

export function formatRate(perSecond: number): string {
  return perSecond >= 100 ? `${Math.round(perSecond).toLocaleString()}/s` : `${perSecond.toFixed(1)}/s`;
}

export function formatLatency(ms: number | null): string {
  return ms === null ? "—" : `${ms.toLocaleString()} ms`;
}

/**
 * A percentile with the sample it was read from. Requests still queued when the run ended never finished,
 * so they are not in the sample, and a backlog makes the tail look better than it was; the count says so.
 */
export function formatPercentile(ms: number | null, summary: Pick<RunSummary, "samples" | "unfinished">): string {
  if (ms === null) return formatLatency(ms);
  const queued = summary.unfinished > 0 ? `; excludes ${summary.unfinished.toLocaleString()} still queued at the end` : "";
  return `${formatLatency(ms)} (n = ${summary.samples.toLocaleString()}${queued})`;
}

/** A share per thousand as a percentage; a small nonzero share keeps two significant digits, never "0.0%". */
export function formatShare(permille: number | null): string {
  if (permille === null) return "—";
  const percent = permille / 10;
  if (percent === 0) return "0%";
  if (percent < 0.1) return `${percent.toPrecision(2)}%`;
  return `${percent.toFixed(1)}%`;
}

/** A target share as typed, without rounding it away: 0.01 stays 0.01%. */
export function formatTargetShare(permille: number): string {
  return `${String(Number((permille / 10).toFixed(4)))}%`;
}
