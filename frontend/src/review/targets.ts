/**
 * Service-level targets for one design, checked against a run.
 *
 * Targets belong to the reader's review, not to the graph document, so they live in browser storage per
 * graph id. Storage can be missing or throw (private windows, blocked site data); every access is guarded
 * and the defaults apply when it fails.
 */

import type { RunSummary } from "./summary";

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
  readonly id: keyof Targets;
  readonly label: string;
  readonly target: string;
  readonly actual: string;
  /** null when the run reports nothing to judge (no completed requests, say). */
  readonly pass: boolean | null;
}

export function checkTargets(summary: RunSummary, targets: Targets): readonly TargetCheck[] {
  const checks: TargetCheck[] = [];
  if (targets.p99Ms !== null) {
    checks.push({
      id: "p99Ms",
      label: "p99 latency",
      target: `≤ ${targets.p99Ms.toLocaleString()} ms`,
      actual: summary.p99 === null ? "no completed requests" : `${summary.p99.toLocaleString()} ms`,
      pass: summary.p99 === null ? null : summary.p99 <= targets.p99Ms,
    });
  }
  if (targets.maxErrorPermille !== null) {
    checks.push({
      id: "maxErrorPermille",
      label: "Turned away",
      target: `≤ ${(targets.maxErrorPermille / 10).toFixed(1)}%`,
      actual: summary.errorPermille === null ? "no arrivals" : `${(summary.errorPermille / 10).toFixed(1)}%`,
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
  return checks;
}

/** Whether every judged target passed; null when none could be judged. */
export function allPass(checks: readonly TargetCheck[]): boolean | null {
  const judged = checks.filter((check) => check.pass !== null);
  if (judged.length === 0) return null;
  return judged.every((check) => check.pass === true);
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
