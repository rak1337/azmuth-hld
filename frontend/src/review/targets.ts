/**
 * Service-level targets for one design, checked against a run.
 *
 * Targets belong to the reader's review, not to the graph document, so they live in browser storage per
 * graph id. Storage can be missing or throw (private windows, blocked site data); every access is guarded
 * and the defaults apply when it fails.
 */

import { formatShare, formatTargetShare, MIN_SAMPLES_P99, type RunSummary } from "./summary";

export interface Targets {
  /** End-to-end p99 must be at or under this, in milliseconds. */
  readonly p99Ms: number | null;
  /** Turned-away share must be at or under this, per thousand arrivals. */
  readonly maxErrorPermille: number | null;
  /** Completed requests per second must be at least this. */
  readonly minThroughputPerS: number | null;
}

export const DEFAULT_TARGETS: Targets = { p99Ms: 250, maxErrorPermille: 10, minThroughputPerS: null };

export interface TargetCheck {
  readonly id: keyof Targets | "backlog" | "complete";
  readonly label: string;
  readonly target: string;
  readonly actual: string;
  /** null when the run reports nothing to judge (no completed requests, say). */
  readonly pass: boolean | null;
}

export function checkTargets(summary: RunSummary, targets: Targets): readonly TargetCheck[] {
  const checks: TargetCheck[] = [];
  if (targets.p99Ms !== null) {
    const few = summary.p99 !== null && summary.samples < MIN_SAMPLES_P99;
    checks.push({
      id: "p99Ms",
      label: "p99 latency",
      target: `≤ ${targets.p99Ms.toLocaleString()} ms`,
      actual: summary.p99 === null
        ? "no completed requests"
        : few
          ? `${summary.p99.toLocaleString()} ms from only ${summary.samples.toLocaleString()} requests (needs ${String(MIN_SAMPLES_P99)})`
          : `${summary.p99.toLocaleString()} ms (n = ${summary.samples.toLocaleString()})`,
      pass: summary.p99 === null || few ? null : summary.p99 <= targets.p99Ms,
    });
  }
  if (targets.maxErrorPermille !== null) {
    checks.push({
      id: "maxErrorPermille",
      label: "Turned away",
      target: `≤ ${formatTargetShare(targets.maxErrorPermille)}`,
      actual: summary.errorPermille === null ? "no arrivals" : `${formatShare(summary.errorPermille)} (${summary.rejected.toLocaleString()} of ${summary.arrivals.toLocaleString()})`,
      pass: summary.errorPermille === null ? null : summary.errorPermille <= targets.maxErrorPermille,
    });
  }
  if (targets.minThroughputPerS !== null) {
    checks.push({
      id: "minThroughputPerS",
      label: "Throughput",
      target: `≥ ${targets.minThroughputPerS.toLocaleString()}/s`,
      actual: `${summary.throughputPerS.toFixed(1)}/s`,
      pass: summary.throughputPerS >= targets.minThroughputPerS,
    });
  }
  if (checks.length > 0) checks.push(backlogCheck(summary));
  // A run cut short says nothing about the stretch it never simulated, so no target can be met by it.
  if (checks.length > 0 && summary.stoppedEarly !== null) {
    checks.push({ id: "complete", label: "Ran to the end", target: `the whole ${(summary.durationMs / 1000).toFixed(1)} s`, actual: summary.stoppedEarly, pass: null });
  }
  return checks;
}

/**
 * Requests still in the system when the run ends. A design that keeps up holds about its throughput
 * times its latency in flight (Little's law); this allows that at p99. More means a queue that was still
 * growing, whose requests the percentiles and the turned-away share never counted.
 */
export function backlogLimit(summary: RunSummary): number {
  const latency = summary.p99 ?? 0;
  return Math.max(1, Math.ceil((summary.throughputPerS * latency) / 1000));
}

function backlogCheck(summary: RunSummary): TargetCheck {
  const limit = backlogLimit(summary);
  return {
    id: "backlog",
    label: "Keeps up",
    target: `≤ ${limit.toLocaleString()} unfinished at the end`,
    actual: `${summary.unfinished.toLocaleString()} unfinished`,
    pass: summary.unfinished <= limit,
  };
}

/**
 * False when any target failed; true only when every one was judged and passed; null when one or more
 * could not be judged and none failed. A run with too few samples does not meet a target it never tested.
 */
export function allPass(checks: readonly TargetCheck[]): boolean | null {
  if (checks.some((check) => check.pass === false)) return false;
  if (checks.length === 0 || checks.some((check) => check.pass === null)) return null;
  return true;
}

const KEY = "azmuth.review.targets.";

function readNumber(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) && value >= 0 ? value : null;
}

export function loadTargets(graphId: string): Targets {
  try {
    const raw = globalThis.localStorage?.getItem(KEY + graphId);
    if (!raw) return DEFAULT_TARGETS;
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    return {
      p99Ms: readNumber(parsed.p99Ms),
      maxErrorPermille: readNumber(parsed.maxErrorPermille),
      minThroughputPerS: readNumber(parsed.minThroughputPerS),
    };
  } catch {
    return DEFAULT_TARGETS;
  }
}

export function saveTargets(graphId: string, targets: Targets): void {
  try {
    globalThis.localStorage?.setItem(KEY + graphId, JSON.stringify(targets));
  } catch {
    // Storage is a convenience; the targets still apply for this session.
  }
}
