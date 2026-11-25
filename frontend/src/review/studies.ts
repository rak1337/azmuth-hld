/**
 * Review studies: short extra engine runs that answer one question each.
 *
 * - {@link solveCapacity}: the fewest instances of one component that meet a p99 target at a load.
 * - {@link failureDrills}: the same traffic through a healthy, failed, slow and protected dependency.
 * - {@link trafficShapes}: steady, burst and daily-curve traffic through the main flow.
 * - {@link endpointMix}: the run's traffic split across several routes at once, read per route.
 * - {@link sensitivity}: how far p99 and turned-away requests move when the stated assumptions move.
 *
 * Every study is a real simulate call with the reader's settings and one change, run for a fixed
 * {@link STUDY_DURATION_MS} with a small trace, so the answers are the engine's and stay quick. Nothing
 * is written back to the document; a study that should become the run is applied through settings.
 */

import type { Graph, NodeKind, Workload } from "@azmuth-hld/contracts";

import { declaredPath } from "../graph/declaredPath";
import { simulate } from "../sim/client";
import { flowEdges } from "../sim/flowWiring";
import { buildRunRequest, type RunSettings } from "../sim/runInputs";
import type { SimulationReport } from "../sim/types";
import { summarize, type RunSummary } from "./summary";

export const STUDY_DURATION_MS = 10_000;
const STUDY_TRACE_EVENTS = 1_000;
const STUDY_BUCKET_MS = 1_000;

export type StudyRun =
  | { readonly ok: true; readonly report: SimulationReport; readonly summary: RunSummary }
  | { readonly ok: false; readonly message: string };

/** One study run: the reader's settings, the study's change, a fixed short duration. */
export async function runStudy(graph: Graph, settings: RunSettings, signal?: AbortSignal): Promise<StudyRun> {
  const studied: RunSettings = {
    ...settings,
    durationMs: settings.workloads?.length ? settings.durationMs : STUDY_DURATION_MS,
    bucketMs: STUDY_BUCKET_MS,
    maxTraceEvents: STUDY_TRACE_EVENTS,
  };
  const attempt = await simulate(buildRunRequest(graph, studied), signal);
  if (attempt.outcome === "completed") return { ok: true, report: attempt.report, summary: summarize(attempt.report) };
  if (attempt.outcome === "unreachable") return { ok: false, message: attempt.message };
  return { ok: false, message: attempt.refusal.message };
}

/* ------------------------------------------------------------------------------------------------ */
/* Capacity solver                                                                                   */
/* ------------------------------------------------------------------------------------------------ */

/** The kinds whose instance count the engine reads from the document, and the field it reads. */
export const SCALABLE_KINDS: Readonly<Partial<Record<NodeKind, "replicas" | "concurrency">>> = {
  service: "replicas",
  worker: "concurrency",
};

export const SOLVER_MAX_INSTANCES = 64;

export function scalableNodes(graph: Graph): readonly { readonly id: string; readonly label: string; readonly kind: NodeKind }[] {
  return graph.nodes.filter((node) => SCALABLE_KINDS[node.kind] !== undefined).map((node) => ({ id: node.id, label: node.label, kind: node.kind }));
}

/** A copy of the graph with one component's instance count set. */
export function withInstances(graph: Graph, nodeId: string, count: number): Graph {
  return {
    ...graph,
    nodes: graph.nodes.map((node) => {
      const field = SCALABLE_KINDS[node.kind];
      if (node.id !== nodeId || field === undefined) return node;
      return { ...node, configuration: { ...node.configuration, [field]: count } };
    }),
  };
}

export interface SolverTrial {
  readonly instances: number;
  readonly p99: number | null;
  readonly rejected: number;
  readonly pass: boolean;
}

export type SolverResult =
  | { readonly status: "solved"; readonly instances: number; readonly summary: RunSummary; readonly trials: readonly SolverTrial[]; readonly load: SolverLoad }
  | { readonly status: "unreachable"; readonly trials: readonly SolverTrial[]; readonly load: SolverLoad }
  | { readonly status: "failed"; readonly message: string; readonly trials: readonly SolverTrial[] };

/** The load the solver's trials actually ran, which the engine's whole-millisecond spacing can move. */
export interface SolverLoad {
  readonly intervalMs: number;
  readonly requestedPerSecond: number;
  readonly ratePerSecond: number;
  /** The run's own workloads were set aside so the trials carry the typed load. */
  readonly setAsideWorkloads: number;
}

export function intervalFor(requestsPerSecond: number): number {
  return Math.max(1, Math.round(1000 / requestsPerSecond));
}

/** The arrival rate an interval really gives, per second. */
export function rateFor(intervalMs: number): number {
  return 1000 / intervalMs;
}

/** A rate the engine's whole-millisecond spacing cannot hit within 2% of what was asked. */
export function rateIsRounded(requested: number, actual: number): boolean {
  return Math.abs(actual - requested) > requested * 0.02;
}

/**
 * The fewest instances of `nodeId` for which the run turns nothing away and its p99 meets `p99Ms`.
 *
 * Doubles from one until a count passes, then bisects between the last failure and that pass. This
 * assumes more instances never make the run worse, which holds for the engine's queues; the trials are
 * returned so the reader can see every count that was actually run.
 */
export async function solveCapacity(
  graph: Graph,
  settings: RunSettings,
  nodeId: string,
  requestsPerSecond: number,
  p99Ms: number,
  signal?: AbortSignal,
): Promise<SolverResult> {
  const intervalMs = intervalFor(requestsPerSecond);
  const load: SolverLoad = { intervalMs, requestedPerSecond: requestsPerSecond, ratePerSecond: rateFor(intervalMs), setAsideWorkloads: settings.workloads?.length ?? 0 };
  // The run's own workloads would override the typed load (the engine ignores the run's interval once
  // any are set), so every trial is the steady load at the typed rate.
  const trial: RunSettings = { ...settings, workloads: undefined, arrivalIntervalMs: intervalMs };
  const trials: SolverTrial[] = [];
  const passed = new Map<number, RunSummary>();
  const attempt = async (instances: number): Promise<boolean | string> => {
    const run = await runStudy(withInstances(graph, nodeId, instances), trial, signal);
    if (!run.ok) return run.message;
    const pass = run.summary.rejected === 0 && run.summary.p99 !== null && run.summary.p99 <= p99Ms;
    trials.push({ instances, p99: run.summary.p99, rejected: run.summary.rejected, pass });
    if (pass) passed.set(instances, run.summary);
    return pass;
  };

  let low = 0;
  let high = 1;
  for (;;) {
    const outcome = await attempt(high);
    if (typeof outcome === "string") return { status: "failed", message: outcome, trials };
    if (outcome) break;
    low = high;
    if (high >= SOLVER_MAX_INSTANCES) return { status: "unreachable", trials, load };
    high = Math.min(high * 2, SOLVER_MAX_INSTANCES);
  }
  while (high - low > 1) {
    const middle = Math.floor((low + high) / 2);
    const outcome = await attempt(middle);
    if (typeof outcome === "string") return { status: "failed", message: outcome, trials };
    if (outcome) high = middle;
    else low = middle;
  }
  return { status: "solved", instances: high, summary: passed.get(high)!, trials, load };
}

/* ------------------------------------------------------------------------------------------------ */
/* The main flow                                                                                     */
/* ------------------------------------------------------------------------------------------------ */

/**
 * The longest simple request path from an entry point, following traffic direction.
 *
 * Entry points are the run's declared ingress, or nodes nothing sends traffic to. The search is bounded
 * so a dense graph cannot stall the panel; ties keep the first path found in document order.
 */
export function mainFlow(graph: Graph, ingress: readonly string[] = []): readonly string[] | null {
  const edges = flowEdges(graph.edges);
  const next = new Map<string, string[]>();
  const incoming = new Set<string>();
  for (const edge of edges) {
    if (edge.source === edge.target) continue;
    next.set(edge.source, [...(next.get(edge.source) ?? []), edge.target]);
    incoming.add(edge.target);
  }
  const known = new Set(graph.nodes.map((node) => node.id));
  const starts = ingress.length
    ? ingress.filter((id) => known.has(id))
    : graph.nodes.filter((node) => !incoming.has(node.id) && next.has(node.id)).map((node) => node.id);
  let best: string[] = [];
  let budget = 20_000;
  const walk = (path: string[]) => {
    if (budget-- <= 0) return;
    if (path.length > best.length) best = [...path];
    for (const target of next.get(path[path.length - 1]!) ?? []) {
      if (path.includes(target)) continue;
      path.push(target);
      walk(path);
      path.pop();
    }
  };
  for (const start of starts) walk([start]);
  return best.length >= 2 ? best : null;
}

function flowWorkload(path: readonly string[], settings: RunSettings, change: Partial<Workload> = {}): Workload {
  return {
    id: "review",
    path: [...path],
    arrival_interval_ms: settings.arrivalIntervalMs,
    duration_ms: STUDY_DURATION_MS,
    ...change,
  };
}

export function withWorkload(settings: RunSettings, workload: Workload): RunSettings {
  return { ...settings, workloads: [workload], pathSource: undefined, pathTarget: undefined, durationMs: STUDY_DURATION_MS };
}

/* ------------------------------------------------------------------------------------------------ */
/* Failure drills                                                                                    */
/* ------------------------------------------------------------------------------------------------ */

export type DrillId = "healthy" | "outage" | "slow" | "retry-storm" | "breaker" | "deadline" | "failover";

export interface DrillResult {
  readonly id: DrillId;
  readonly title: string;
  readonly change: string;
  /** The workload the drill ran, so the reader can make it the run and watch it. */
  readonly workload: Workload;
  readonly run: StudyRun;
  readonly retries: number;
  readonly failovers: number;
  readonly circuitBlocked: number;
  readonly deadlineExpired: number;
  /** Calls the caller stopped waiting for because a timed wire's timeout passed. */
  readonly timedOut: number;
}

/** The timeout, retries and backoff declared on the wire from the caller to the dependency. */
export interface DrillWire {
  readonly timeoutMs: number;
  readonly retries: number;
  readonly backoffMs: number;
}

export interface DrillPlan {
  readonly path: readonly string[];
  readonly dependency: string;
  readonly caller: string;
  readonly backup: string | null;
  /** The caller-to-dependency wire's declared timeout, or null when the wire has none. */
  readonly wire: DrillWire | null;
}

export function planDrills(graph: Graph, settings: RunSettings): DrillPlan | null {
  const path = mainFlow(graph, settings.ingress);
  if (path === null) return null;
  const dependency = path[path.length - 1]!;
  const caller = path[path.length - 2]!;
  const kind = graph.nodes.find((node) => node.id === dependency)?.kind;
  const fromCaller = flowEdges(graph.edges).filter((edge) => edge.source === caller);
  const backups = new Set(fromCaller.map((edge) => edge.target));
  const backup = graph.nodes.find((node) => node.id !== dependency && node.kind === kind && backups.has(node.id))?.id ?? null;
  const behavior = fromCaller.find((edge) => edge.target === dependency)?.behavior;
  const wire = behavior?.timeout_ms
    ? { timeoutMs: behavior.timeout_ms, retries: behavior.retries ?? 0, backoffMs: behavior.backoff_ms ?? 0 }
    : null;
  return { path, dependency, caller, backup, wire };
}

function evidence(run: StudyRun): Omit<DrillResult, "id" | "title" | "change" | "run" | "workload"> {
  if (!run.ok) return { retries: 0, failovers: 0, circuitBlocked: 0, deadlineExpired: 0, timedOut: 0 };
  const workload = run.report.workloads?.[0];
  const deadlineExpired = run.report.stations.reduce((sum, station) => sum + (station.rejection_counts?.deadline ?? 0), 0);
  return {
    retries: (workload?.retries_scheduled ?? 0) + (workload?.call_retries ?? 0),
    failovers: workload?.failovers ?? 0,
    circuitBlocked: (run.report.circuits ?? []).reduce((sum, circuit) => sum + circuit.blocked_calls, 0),
    deadlineExpired,
    timedOut: workload?.call_timeouts ?? 0,
  };
}

/**
 * Runs each drill in turn on the main flow. The dependency is the flow's last component.
 *
 * Every drill runs the document as drawn, so a timeout declared on a wire is executed in all of
 * them. When the caller-to-dependency wire declares one, the retry storm is the slow dependency
 * against that wire's own timeout and retries, which is how a storm starts in practice: callers
 * give up, re-send, and the abandoned calls keep the slow dependency busy.
 */
export async function failureDrills(graph: Graph, settings: RunSettings, plan: DrillPlan, signal?: AbortSignal): Promise<readonly DrillResult[]> {
  const third = Math.round(STUDY_DURATION_MS / 3);
  const outage = { outages: [{ node_id: plan.dependency, start_ms: third, end_ms: third * 2 }] };
  const slow = { link_delays: [{ from: plan.caller, to: plan.dependency, latency_ms: 200 }] };
  const retry = { retry: { max_retries: 3, backoff_ms: 10 } };
  const results: DrillResult[] = [];
  const run = async (id: DrillId, title: string, change: string, workload: Partial<Workload>) => {
    const drill = flowWorkload(plan.path, settings, workload);
    const outcome = await runStudy(graph, withWorkload(settings, drill), signal);
    results.push({ id, title, change, workload: drill, run: outcome, ...evidence(outcome) });
    return outcome;
  };

  const healthy = await run("healthy", "Healthy", "No faults: the baseline every drill is read against.", {});
  await run("outage", "Dependency outage", `${plan.dependency} is down for the middle third of the run.`, outage);
  await run("slow", "Slow dependency", `Every call from ${plan.caller} to ${plan.dependency} takes 200 ms longer.`, slow);
  const wire = plan.wire;
  if (wire !== null && wire.retries > 0) {
    await run(
      "retry-storm",
      "Retry storm",
      `The slow dependency, with ${plan.caller} giving up after its wire's ${String(wire.timeoutMs)} ms timeout and re-sending up to ${String(wire.retries)} times ${String(wire.backoffMs)} ms apart while the abandoned calls keep running.`,
      slow,
    );
  } else {
    await run("retry-storm", "Retry storm", "The outage, with each failed call retried up to 3 times 10 ms apart.", { ...outage, ...retry });
  }
  await run("breaker", "Circuit breaker", "The outage with each failed call retried up to 3 times, and a breaker that opens after 5 failures for 200 ms.", {
    ...outage,
    ...retry,
    circuit_breakers: [{ node_id: plan.dependency, failure_threshold: 5, cooldown_ms: 200 }],
  });
  const budget = (healthy.ok ? (healthy.summary.p99 ?? 100) : 100) + 100;
  const timedWire = wire === null ? "" : ` ${plan.caller} also gives up on each call after its wire's ${String(wire.timeoutMs)} ms timeout.`;
  await run("deadline", "Deadline", `The slow dependency, with every request cancelled after ${String(budget)} ms.${timedWire}`, { ...slow, deadline_ms: budget });
  if (plan.backup !== null) {
    await run("failover", "Failover", `The outage, with ${plan.caller} switching to ${plan.backup} while ${plan.dependency} is down.`, {
      ...outage,
      failover: [{ primary: plan.dependency, backup: plan.backup }],
    });
  }
  return results;
}

/* ------------------------------------------------------------------------------------------------ */
/* Traffic shapes                                                                                    */
/* ------------------------------------------------------------------------------------------------ */

export type ShapeId = "steady" | "burst" | "daily";

export const SHAPES: readonly { readonly id: ShapeId; readonly title: string; readonly change: string }[] = [
  { id: "steady", title: "Steady", change: "The run's arrival rate for the whole window." },
  { id: "burst", title: "Burst", change: "Three times the rate for the middle fifth of the window." },
  { id: "daily", title: "Daily curve", change: "Half, normal, double, normal, half: a day compressed into the window." },
];

/** A workload's stretches of steady arrivals, split the way the engine splits them: windows, and its base rate between. */
function segments(workload: Workload): { start: number; end: number; interval: number }[] {
  const out: { start: number; end: number; interval: number }[] = [];
  let cursor = 0;
  for (const window of workload.traffic_windows ?? []) {
    if (window.start_ms > cursor) out.push({ start: cursor, end: window.start_ms, interval: workload.arrival_interval_ms });
    // A quiet window (interval zero) sends nothing, as in the engine.
    if (window.arrival_interval_ms > 0) out.push({ start: window.start_ms, end: window.end_ms, interval: window.arrival_interval_ms });
    cursor = window.end_ms;
  }
  if (cursor < workload.duration_ms) out.push({ start: cursor, end: workload.duration_ms, interval: workload.arrival_interval_ms });
  return out;
}

/** The arrivals a workload makes, counted as the engine schedules them: each stretch starts its own clock, and a quiet window sends none. */
export function scheduledArrivals(workload: Workload): number {
  return segments(workload).reduce((sum, segment) => sum + Math.ceil((segment.end - segment.start) / Math.max(1, segment.interval)), 0);
}

/**
 * Arrivals per second across a workload's duration, in `slices` equal slices: the arrivals the engine
 * schedules inside each slice, so a preview shows the load the run will offer, not a guess at it.
 */
export function offeredRates(workload: Workload, slices: number): number[] {
  const width = workload.duration_ms / slices;
  const counts = Array.from({ length: slices }, () => 0);
  // Arrivals fall at start + k·interval; count the k that land in each slice without walking them.
  const before = (segment: { start: number; end: number; interval: number }, at: number) =>
    Math.ceil((Math.min(Math.max(at, segment.start), segment.end) - segment.start) / Math.max(1, segment.interval));
  for (const segment of segments(workload)) {
    for (let slice = 0; slice < slices; slice++) counts[slice]! += before(segment, (slice + 1) * width) - before(segment, slice * width);
  }
  return counts.map((count) => (count * 1000) / width);
}

export function shapeWindows(shape: ShapeId, intervalMs: number, durationMs: number): Workload["traffic_windows"] {
  const at = (share: number) => Math.round(durationMs * share);
  const scaled = (rate: number) => Math.max(1, Math.round(intervalMs / rate));
  if (shape === "burst") return [{ start_ms: at(0.4), end_ms: at(0.6), arrival_interval_ms: scaled(3) }];
  if (shape === "daily") {
    const rates = [0.5, 1, 2, 1, 0.5];
    return rates.map((rate, index) => ({ start_ms: at(index / rates.length), end_ms: at((index + 1) / rates.length), arrival_interval_ms: scaled(rate) }));
  }
  return [];
}

/** The workload a shape study runs, so the panel can make it the reader's run. */
export function shapeWorkload(path: readonly string[], settings: RunSettings, shape: ShapeId): Workload {
  const windows = shapeWindows(shape, settings.arrivalIntervalMs, STUDY_DURATION_MS) ?? [];
  return flowWorkload(path, settings, windows.length ? { traffic_windows: windows } : {});
}

export interface ShapeResult {
  readonly id: ShapeId;
  readonly run: StudyRun;
  /** Deepest queue any component reached in any bucket. */
  readonly peakQueue: number;
}

export async function trafficShapes(graph: Graph, settings: RunSettings, path: readonly string[], signal?: AbortSignal): Promise<readonly ShapeResult[]> {
  const results: ShapeResult[] = [];
  for (const shape of SHAPES) {
    const run = await runStudy(graph, withWorkload(settings, shapeWorkload(path, settings, shape.id)), signal);
    const peakQueue = run.ok ? Math.max(0, ...run.report.series.flatMap((series) => series.buckets.map((bucket) => bucket.max_queue_depth))) : 0;
    results.push({ id: shape.id, run, peakQueue });
  }
  return results;
}

/* ------------------------------------------------------------------------------------------------ */
/* Endpoint mix                                                                                      */
/* ------------------------------------------------------------------------------------------------ */

/** A route a mix can send traffic down: from the entry to one place a request ends. */
export interface MixRoute {
  /** The end component's id, which also names the route's workload. */
  readonly id: string;
  readonly path: readonly string[];
}

/** More routes than this would make the share list hard to read; the engine allows up to 64 workloads. */
export const MAX_MIX_ROUTES = 8;

/**
 * The routes from the main flow's entry to every component a request can end at (one with nothing
 * downstream), shortest hop chain each, in document order. Fewer than two means there is no mix to make.
 */
export function mixRoutes(graph: Graph, ingress: readonly string[] = []): readonly MixRoute[] {
  const entry = mainFlow(graph, ingress)?.[0];
  if (entry === undefined) return [];
  const edges = flowEdges(graph.edges);
  const sends = new Set(edges.filter((edge) => edge.source !== edge.target).map((edge) => edge.source));
  const routes: MixRoute[] = [];
  for (const node of graph.nodes) {
    if (node.id === entry || sends.has(node.id)) continue;
    const path = declaredPath(graph.nodes, edges, entry, node.id);
    if (path === null) continue;
    routes.push({ id: node.id, path: path.nodeIds });
    if (routes.length === MAX_MIX_ROUTES) break;
  }
  return routes;
}

/** Whole-percent shares that add up to 100, split as evenly as whole numbers allow. */
export function evenShares(routes: readonly MixRoute[]): Readonly<Record<string, number>> {
  const base = Math.floor(100 / Math.max(1, routes.length));
  let left = 100 - base * routes.length;
  return Object.fromEntries(routes.map((route) => [route.id, base + (left-- > 0 ? 1 : 0)]));
}

/**
 * The shares a run's workloads already make, when they are a mix of these routes (as "Use for the run"
 * leaves them), so reopening the tab shows the mix in use. Null when the run is not such a mix.
 */
export function sharesFromWorkloads(routes: readonly MixRoute[], workloads: readonly Workload[] | undefined): Readonly<Record<string, number>> | null {
  if (workloads === undefined || workloads.length === 0) return null;
  const byId = new Map(routes.map((route) => [route.id, route]));
  const matches = workloads.every((workload) => {
    const route = byId.get(workload.id);
    return route !== undefined && route.path.join("\u0000") === workload.path.join("\u0000") && !workload.traffic_windows?.length;
  });
  if (!matches) return null;
  const rates = workloads.map((workload) => 1000 / workload.arrival_interval_ms);
  const total = rates.reduce((sum, rate) => sum + rate, 0);
  const shares: Record<string, number> = Object.fromEntries(routes.map((route) => [route.id, 0]));
  workloads.forEach((workload, index) => (shares[workload.id] = Math.round((100 * rates[index]!) / total)));
  // Rounding can leave the sum a point off 100; the largest share takes the difference.
  const largest = workloads.reduce((best, workload) => (shares[workload.id]! > shares[best.id]! ? workload : best)).id;
  shares[largest] = shares[largest]! + 100 - Object.values(shares).reduce((sum, share) => sum + share, 0);
  return shares;
}

/**
 * One workload per route with a share, splitting the run's arrival rate by those shares. A route's rate
 * is rounded to a whole-millisecond interval, so a very small share runs slightly fast or slow.
 */
export function mixWorkloads(routes: readonly MixRoute[], shares: Readonly<Record<string, number>>, settings: RunSettings): readonly Workload[] {
  const total = 1000 / settings.arrivalIntervalMs;
  return routes
    .filter((route) => (shares[route.id] ?? 0) > 0)
    .map((route) => ({
      id: route.id,
      path: [...route.path],
      arrival_interval_ms: intervalFor((total * (shares[route.id] ?? 0)) / 100),
      duration_ms: STUDY_DURATION_MS,
    }));
}

/** Settings that run these workloads together, as a study does and as the reader's run will. */
export function withWorkloads(settings: RunSettings, workloads: readonly Workload[]): RunSettings {
  return { ...settings, workloads: [...workloads], pathSource: undefined, pathTarget: undefined, durationMs: STUDY_DURATION_MS };
}

export interface MixRouteResult {
  readonly id: string;
  readonly arrivals: number;
  readonly completed: number;
  readonly rejected: number;
  readonly p99Ms: number | null;
}

export interface MixResult {
  readonly run: StudyRun;
  /** Per route, as the engine reported each workload. */
  readonly routes: readonly MixRouteResult[];
}

/** Runs every route at once, so the routes share the components they have in common. */
export async function endpointMix(graph: Graph, settings: RunSettings, workloads: readonly Workload[], signal?: AbortSignal): Promise<MixResult> {
  const run = await runStudy(graph, withWorkloads(settings, workloads), signal);
  if (!run.ok) return { run, routes: [] };
  const routes = (run.report.workloads ?? []).map((metrics) => ({
    id: metrics.id,
    arrivals: metrics.ingress_arrivals,
    completed: metrics.completed,
    rejected: metrics.rejected,
    p99Ms: metrics.end_to_end_latency.status === "available" ? (metrics.end_to_end_latency.p99_ms ?? null) : null,
  }));
  return { run, routes };
}

/* ------------------------------------------------------------------------------------------------ */
/* Sensitivity                                                                                       */
/* ------------------------------------------------------------------------------------------------ */

export interface SensitivityRow {
  readonly label: string;
  readonly run: StudyRun;
}

function scaleService(settings: RunSettings, factor: number): RunSettings {
  const serviceMs = Object.fromEntries(
    Object.entries(settings.serviceMs).map(([kind, ms]) => [kind, typeof ms === "number" ? Math.max(0, Math.round(ms * factor)) : ms]),
  );
  return { ...settings, serviceMs };
}

function scaleRate(settings: RunSettings, factor: number): RunSettings {
  const interval = (ms: number) => Math.max(1, Math.round(ms / factor));
  return {
    ...settings,
    arrivalIntervalMs: interval(settings.arrivalIntervalMs),
    ...(settings.workloads?.length ? {
      workloads: settings.workloads.map((workload) => ({
        ...workload,
        arrival_interval_ms: interval(workload.arrival_interval_ms),
        // A shaped or replayed workload sends most of its load inside its windows, so they move too.
        ...(workload.traffic_windows?.length ? { traffic_windows: workload.traffic_windows.map((window) => ({ ...window, arrival_interval_ms: window.arrival_interval_ms === 0 ? 0 : interval(window.arrival_interval_ms) })) } : {}),
      })),
    } : {}),
  };
}

/**
 * How far a row's traffic really moved from the run as stated, read from the arrivals each run had.
 * Whole-millisecond spacing makes a nominal ±50% something else at short intervals (1 ms cannot halve).
 */
export function trafficFactor(stated: StudyRun, row: StudyRun): number | null {
  if (!stated.ok || !row.ok || stated.summary.arrivals === 0) return null;
  return row.summary.arrivals / stated.summary.arrivals;
}

/** The run as stated, then with each load-bearing assumption moved by half in each direction. */
export async function sensitivity(graph: Graph, settings: RunSettings, signal?: AbortSignal): Promise<readonly SensitivityRow[]> {
  const variants: readonly [string, RunSettings][] = [
    ["As stated", settings],
    ["Service times ×0.5", scaleService(settings, 0.5)],
    ["Service times ×1.5", scaleService(settings, 1.5)],
    ["Traffic −50%", scaleRate(settings, 0.5)],
    ["Traffic +50%", scaleRate(settings, 1.5)],
  ];
  const rows: SensitivityRow[] = [];
  for (const [label, variant] of variants) rows.push({ label, run: await runStudy(graph, variant, signal) });
  return rows;
}
