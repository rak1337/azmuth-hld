/**
 * User sessions: people arrive, make a request, pause, and some of them go on to the next one. A session is
 * a short list of steps, each a route through the design; a share of the sessions at one step goes on to the
 * next after a pause. Each step becomes one workload at the rate of the sessions that reach it.
 *
 * Warm sessions are already under way when the run starts, so every step sends its share from the first
 * millisecond: the steady state of a busy site. Cold sessions all begin with the run, as on a launch or
 * after an outage, so a later step only starts once the pauses before it have passed and the load builds.
 */
import type { Workload } from "@azmuth-hld/contracts";

import { intervalFor, STUDY_DURATION_MS, type MixRoute } from "./studies";

export interface SessionStep {
  /** The route's end component, as `mixRoutes` names it. */
  readonly routeId: string;
  /** Percent of the sessions at the step before that go on to this one; the first step is reached by all. */
  readonly continuePercent: number;
  /** Pause before this step, in milliseconds; the first step's is ignored. */
  readonly thinkMs: number;
}

export interface SessionPlan {
  readonly sessionsPerSecond: number;
  readonly steps: readonly SessionStep[];
  /** Sessions all start with the run rather than already being under way. */
  readonly cold: boolean;
}

/** More steps than this make the list hard to read; the engine allows up to 64 workloads. */
export const MAX_SESSION_STEPS = 6;

export interface SessionStepLoad {
  readonly step: number;
  readonly routeId: string;
  /** Share of all sessions that reach the step, 0–1. */
  readonly reach: number;
  /** When the step's first session reaches it in a cold start, in milliseconds after the run starts. */
  readonly startsAtMs: number;
  /** The workload the step sends, or null when no session reaches it inside the run. */
  readonly workload: Workload | null;
}

export interface SessionLoad {
  readonly steps: readonly SessionStepLoad[];
  readonly workloads: readonly Workload[];
  /** Requests an average session makes. */
  readonly requestsPerSession: number;
  /** Average session length: the pauses before each step, weighted by how many sessions reach it. */
  readonly sessionMs: number;
  /** Sessions in progress at once in the steady state (Little's law: rate × length). */
  readonly concurrent: number;
  readonly notes: readonly string[];
}

/** A plan of the first two routes, half the sessions going on after a five-second pause. */
export function defaultSessionPlan(routes: readonly MixRoute[]): SessionPlan {
  return {
    sessionsPerSecond: 20,
    cold: false,
    steps: routes.slice(0, 2).map((route, index) => ({ routeId: route.id, continuePercent: index === 0 ? 100 : 50, thinkMs: index === 0 ? 0 : 5_000 })),
  };
}

export function sessionLoad(routes: readonly MixRoute[], plan: SessionPlan, durationMs = STUDY_DURATION_MS): SessionLoad {
  const byId = new Map(routes.map((route) => [route.id, route]));
  const notes: string[] = [];
  const steps: SessionStepLoad[] = [];
  let reach = 1;
  let startsAtMs = 0;
  let sessionMs = 0;
  plan.steps.forEach((step, index) => {
    if (index > 0) {
      reach *= Math.min(100, Math.max(0, step.continuePercent)) / 100;
      startsAtMs += Math.max(0, step.thinkMs);
      sessionMs += reach * Math.max(0, step.thinkMs);
    }
    const route = byId.get(step.routeId);
    const rate = plan.sessionsPerSecond * reach;
    const reached = route !== undefined && rate > 0 && (!plan.cold || startsAtMs < durationMs);
    const offset = plan.cold ? startsAtMs : 0;
    const interval = intervalFor(rate);
    const workload: Workload | null = reached ? {
      id: `session-${String(index + 1)}-${route.id}`,
      path: [...route.path],
      // Before its first session arrives a cold step is quiet; the engine still starts that quiet stretch
      // with one request, which the notes say.
      arrival_interval_ms: offset > 0 ? offset : interval,
      duration_ms: durationMs,
      ...(offset > 0 ? { traffic_windows: [{ start_ms: offset, end_ms: durationMs, arrival_interval_ms: interval }] } : {}),
    } : null;
    steps.push({ step: index + 1, routeId: step.routeId, reach, startsAtMs, workload });
  });

  const late = steps.filter((step) => step.workload === null && step.reach > 0 && plan.cold && step.startsAtMs >= durationMs);
  if (late.length > 0) notes.push(`${late.length === 1 ? "Step" : "Steps"} ${late.map((step) => String(step.step)).join(", ")} ${late.length === 1 ? "starts" : "start"} after the ${String(durationMs / 1000)} s run ends, so ${late.length === 1 ? "it sends" : "they send"} nothing.`);
  const quietStarts = steps.filter((step) => step.workload?.traffic_windows?.length).length;
  if (quietStarts > 0) notes.push(`The engine starts every stretch of traffic with one request, so ${quietStarts === 1 ? "the later step also sends" : `each of the ${String(quietStarts)} later steps also sends`} one request at 0 s.`);
  const requestsPerSession = steps.reduce((sum, step) => sum + step.reach, 0);
  return {
    steps,
    workloads: steps.flatMap((step) => (step.workload ? [step.workload] : [])),
    requestsPerSession,
    sessionMs,
    concurrent: (plan.sessionsPerSecond * sessionMs) / 1000,
    notes,
  };
}
