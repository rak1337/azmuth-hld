/**
 * A lesson scenario turned into the engine request the workbench would send for the same system.
 *
 * The graph comes from the console notation, so a lesson's system is one readable line, and the run
 * settings start from the workbench's own defaults, so a step opened in the Lab runs exactly as it did here.
 */

import type { Graph, Workload } from "@azmuth-hld/contracts";

import { parseNotation } from "../graph/notation";
import { buildRunRequest, defaultRunSettings, type RunSettings } from "../sim/runInputs";
import type { SimulateRequest } from "../sim/types";
import type { Scenario } from "./types";

/** Enough trace for every request of a one-second run through a dozen parts at the course's top rate. */
const LESSON_TRACE_EVENTS = 60_000;
export const LESSON_DURATION_MS = 1_000;
/**
 * Service times the course assumes on top of the workbench seeds. A database query is an indexed read
 * here, so a single application server is the first thing to run out; lessons that need a slow query
 * say so in their own scenario.
 */
export const COURSE_SERVICE_MS = { database: 5 } as const;

export interface BuiltScenario {
  readonly graph: Graph;
  readonly settings: RunSettings;
  readonly request: SimulateRequest;
  /** A stable key for caching the run. */
  readonly key: string;
}

export class ScenarioError extends Error {}

export function scenarioGraph(scenario: Scenario): Graph {
  const { graph, problems } = parseNotation(scenario.notation);
  if (problems.length > 0) {
    throw new ScenarioError(`The lesson system does not parse: ${problems.map((problem) => problem.message).join("; ")}`);
  }
  return graph;
}

export function intervalFor(rate: number): number {
  const interval = 1000 / rate;
  if (!Number.isInteger(interval) || interval < 1) {
    throw new ScenarioError(`${String(rate)} requests a second does not divide a second into whole milliseconds.`);
  }
  return interval;
}

export function scenarioSettings(scenario: Scenario): RunSettings {
  const base = defaultRunSettings();
  const interval = intervalFor(scenario.rate);
  const durationMs = scenario.durationMs ?? LESSON_DURATION_MS;
  const workloads: Workload[] | undefined = scenario.path
    ? [{ ...scenario.workload, id: "lesson", path: [...scenario.path], arrival_interval_ms: interval, duration_ms: durationMs } as Workload]
    : undefined;
  return {
    ...base,
    id: "lesson",
    durationMs,
    arrivalIntervalMs: interval,
    serviceMs: { ...base.serviceMs, ...COURSE_SERVICE_MS, ...scenario.serviceMs },
    queueCapacity: scenario.queueCapacity ?? null,
    maxTraceEvents: LESSON_TRACE_EVENTS,
    ...(workloads ? { workloads } : {}),
  };
}

export function buildScenario(scenario: Scenario): BuiltScenario {
  const graph = scenarioGraph(scenario);
  const settings = scenarioSettings(scenario);
  const request = buildRunRequest(graph, settings);
  return { graph, settings, request, key: JSON.stringify(request) };
}
