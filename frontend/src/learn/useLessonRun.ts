/**
 * One engine run per scenario, cached for the session, so stepping back and forth never waits twice.
 *
 * The cache holds the promise, keyed by the exact request body, so a prefetched next step and the step
 * the learner lands on share one run. A failure is kept as an answer too: the same request would fail
 * the same way, because the engine is deterministic.
 */

import type { Graph } from "@azmuth-hld/contracts";
import { useEffect, useMemo, useState } from "react";

import { simulate } from "../sim/client";
import { readRun, type Reading } from "./reading";
import { buildScenario, type BuiltScenario } from "./scenario";
import type { Scenario } from "./types";

export type LessonRun =
  | { readonly kind: "ran"; readonly built: BuiltScenario; readonly reading: Reading }
  | { readonly kind: "failed"; readonly message: string; readonly graph: Graph | null };

/** Room for every cheatsheet run with space to spare, so opening a chapter after its sheet never waits. */
export const MAX_CACHED = 128;
const cache = new Map<string, Promise<LessonRun>>();
/** Runs that have answered, so a screen opening on one shows it at once instead of a frame of waiting. */
const settled = new Map<string, LessonRun>();

function remember(key: string, run: Promise<LessonRun>): Promise<LessonRun> {
  cache.set(key, run);
  void run.then((answer) => {
    if (cache.get(key) === run) settled.set(key, answer);
  });
  while (cache.size > MAX_CACHED) {
    const oldest = cache.keys().next().value;
    if (oldest === undefined) break;
    cache.delete(oldest);
    settled.delete(oldest);
  }
  return run;
}

/** Runs a scenario, or returns the run already in hand. */
export function runScenario(scenario: Scenario): Promise<LessonRun> {
  let built: BuiltScenario;
  try {
    built = buildScenario(scenario);
  } catch (error) {
    return Promise.resolve({ kind: "failed", message: error instanceof Error ? error.message : String(error), graph: null });
  }
  const known = cache.get(built.key);
  if (known !== undefined) return known;
  const run = simulate(built.request).then<LessonRun>((attempt) => {
    if (attempt.outcome === "completed") return { kind: "ran", built, reading: readRun(attempt.report, built.graph) };
    // An unreachable engine might answer next time; do not keep that answer.
    if (attempt.outcome === "unreachable") {
      cache.delete(built.key);
      settled.delete(built.key);
    }
    return { kind: "failed", message: attempt.outcome === "unreachable" ? attempt.message : attempt.refusal.message, graph: built.graph };
  });
  return remember(built.key, run);
}

export function forgetLessonRuns(): void {
  cache.clear();
  settled.clear();
}

/** The run for a scenario if it has already answered, without waiting. */
function settledRun(scenario: Scenario): LessonRun | null {
  try {
    return settled.get(buildScenario(scenario).key) ?? null;
  } catch {
    return null;
  }
}

/**
 * Warms runs one after another rather than all at once, so a chapter with many choices never asks the
 * engine for more runs than it can take together. A newer warm-up replaces an older one between runs.
 */
let warming = 0;
async function warm(scenarios: readonly Scenario[]): Promise<void> {
  const mine = ++warming;
  for (const next of scenarios) {
    if (mine !== warming) return;
    await runScenario(next);
  }
}

/** The run for a scenario. The previous answer stays on screen while the next one lands. */
export function useLessonRun(scenario: Scenario | null, prefetch: readonly Scenario[] = []): { readonly run: LessonRun | null; readonly pending: boolean } {
  const [answer, setAnswer] = useState<{ readonly scenario: Scenario; readonly run: LessonRun } | null>(null);
  const ready = useMemo(() => (scenario === null ? null : settledRun(scenario)), [scenario]);
  useEffect(() => {
    if (scenario === null) return;
    let live = true;
    void runScenario(scenario).then((run) => {
      if (live) setAnswer({ scenario, run });
      // Warm the steps around this one once this one is in.
      if (prefetch.length > 0) void warm(prefetch);
    });
    return () => {
      live = false;
    };
    // `prefetch` is advisory: a new array each render must not rerun the effect.
  }, [scenario]);
  if (scenario === null) return { run: null, pending: false };
  if (answer?.scenario === scenario) return { run: answer.run, pending: false };
  if (ready !== null) return { run: ready, pending: false };
  return { run: answer?.run ?? null, pending: true };
}
