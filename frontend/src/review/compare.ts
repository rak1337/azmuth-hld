/**
 * A pinned baseline against the current run, row by row.
 *
 * A comparison is only fair on the same seed and the same offered load; the rows still render when they
 * differ, but {@link compareWarnings} says so first, so a better number is never mistaken for a better
 * design when it was a quieter run.
 */

import type { RunSummary } from "./summary";
import { formatLatency, formatRate, formatShare } from "./summary";

export interface CompareRow {
  readonly label: string;
  readonly baseline: string;
  readonly current: string;
  /** Positive means the current run is better on this row; null when not comparable. */
  readonly better: boolean | null;
}

function lower(baseline: number | null, current: number | null): boolean | null {
  if (baseline === null || current === null || baseline === current) return null;
  return current < baseline;
}

export function compareRows(
  baseline: RunSummary,
  current: RunSummary,
  cost?: { readonly baseline: number; readonly current: number },
): readonly CompareRow[] {
  const rows: CompareRow[] = [
    {
      label: "Throughput",
      baseline: formatRate(baseline.throughputPerS),
      current: formatRate(current.throughputPerS),
      better: baseline.throughputPerS === current.throughputPerS ? null : current.throughputPerS > baseline.throughputPerS,
    },
    { label: "p50", baseline: formatLatency(baseline.p50), current: formatLatency(current.p50), better: lower(baseline.p50, current.p50) },
    { label: "p95", baseline: formatLatency(baseline.p95), current: formatLatency(current.p95), better: lower(baseline.p95, current.p95) },
    { label: "p99", baseline: formatLatency(baseline.p99), current: formatLatency(current.p99), better: lower(baseline.p99, current.p99) },
    { label: "p99.9", baseline: formatLatency(baseline.p999), current: formatLatency(current.p999), better: lower(baseline.p999, current.p999) },
    // Every percentile above is read from this many finished requests; queued ones are not in it.
    { label: "Latency sample (n)", baseline: baseline.samples.toLocaleString(), current: current.samples.toLocaleString(), better: null },
    {
      label: "Turned away",
      baseline: `${baseline.rejected.toLocaleString()} (${formatShare(baseline.errorPermille)})`,
      current: `${current.rejected.toLocaleString()} (${formatShare(current.errorPermille)})`,
      better: lower(baseline.rejected, current.rejected),
    },
    {
      label: "Unfinished at end",
      baseline: baseline.unfinished.toLocaleString(),
      current: current.unfinished.toLocaleString(),
      better: lower(baseline.unfinished, current.unfinished),
    },
  ];
  if (cost) {
    rows.push({
      label: "Est. monthly cost",
      baseline: `$${Math.round(cost.baseline).toLocaleString()}`,
      current: `$${Math.round(cost.current).toLocaleString()}`,
      better: lower(Math.round(cost.baseline), Math.round(cost.current)),
    });
  }
  return rows;
}

export function compareWarnings(baseline: RunSummary, current: RunSummary): readonly string[] {
  const warnings: string[] = [];
  if (baseline.seed !== current.seed) {
    warnings.push(`The seeds differ (${String(baseline.seed)} vs ${String(current.seed)}), so random effects are not paired.`);
  }
  if (baseline.durationMs !== current.durationMs) {
    warnings.push("The run durations differ, so counts are not directly comparable; use the rates and percentiles.");
  }
  const offered = (summary: RunSummary) => (summary.durationMs > 0 ? (summary.arrivals * 1000) / summary.durationMs : 0);
  const a = offered(baseline);
  const b = offered(current);
  if (a > 0 && Math.abs(a - b) / a > 0.05) {
    warnings.push(`Offered load differs (${formatRate(a)} vs ${formatRate(b)}): this compares two traffic levels, not two designs.`);
  }
  return warnings;
}
