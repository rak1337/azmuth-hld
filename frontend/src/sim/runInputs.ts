/**
 * Run inputs, with their provenance.
 *
 * The engine's numbers are properties of a run, not of a document (ADR-0011), and the response echoes
 * them for exactly that reason. This module builds the run inputs the surface sends, and beside every
 * one of them records where its value came from: the document, a documented default the engine itself
 * declares, or an explicit assumption this surface is making. The panel renders that provenance, so a
 * reader can never mistake an assumed service time for a measured one.
 *
 * The seeded service times are run inputs this surface declares, and the API echoes them back;
 * a kind left unseeded is absent from the request and the engine applies its own default.
 * the demand figures are the values the UI-002 example is simulated with in the API's end-to-end test,
 * so the first run a user sees is the one the engine's own evidence describes.
 */

import type { Graph, NodeKind } from "@azmuth-hld/contracts";

import type { CapacityRunInputs } from "./capacityTypes";
import { flowPath as declaredPath } from "./flowWiring";
import { derivedIngress } from "./frame";
import type { RunInputs, SimulateRequest } from "./types";

/** Where one run input's value came from. */
export type InputSource =
  | { readonly kind: "document"; readonly detail: string }
  | { readonly kind: "default"; readonly detail: string }
  | { readonly kind: "assumption"; readonly detail: string };

/** One run input, its value and its provenance. */
export interface SourcedInput<T> {
  readonly value: T;
  readonly source: InputSource;
}

/**
 * Service times, in whole milliseconds, that this surface offers as editable seeds.
 *
 * These are **run inputs, not properties of the graph**: the document carries no service time, and the
 * response echoes the values that actually produced the numbers, so this table only ever seeds a form.
 *
 * It is deliberately `Partial`. A kind it does not list is simply absent from the request, and the
 * engine then applies its own documented default from `DEFAULT_SERVICE_MS` in
 * `backend/simulation/src/model.rs`. Listing all 34 kinds here would mean inventing 27 numbers, and a
 * plausible-looking number that nobody measured is exactly what this project must not ship.
 *
 * Two values are known to differ from the engine's documented defaults: `database` is 30 here against
 * the engine's 10, and `worker` is 50 in both. The sent value wins because it is sent explicitly, and
 * the API echoes it back, so a result is never explained by a default that did not run.
 */
export const DEFAULT_SERVICE_MS: Readonly<Partial<Record<NodeKind, number>>> = {
  service: 20,
  worker: 50,
  database: 30,
  cache: 2,
  queue: 5,
  load_balancer: 1,
  external: 0,
};

/**
 * Kinds this surface offers a service-time seed for.
 *
 * Derived from the table above rather than listed again: a second hand-written array of kinds is how
 * the palette came to offer seven of thirty-four. Growing the table grows this list; the drift gate in
 * `graph/kinds.drift.test.ts` holds both to the contract and to the run panel's own rendering.
 */
export const SERVICE_KINDS = Object.keys(DEFAULT_SERVICE_MS) as readonly NodeKind[];

/** The run controls the panel edits. Every field is a number the engine's `RunInputs` carries. */
export interface RunSettings {
  readonly id: string;
  readonly workloads?: readonly import("@azmuth-hld/contracts").Workload[];
  readonly pathSource?: string;
  readonly pathTarget?: string;
  readonly seed: number;
  readonly durationMs: number;
  readonly arrivalIntervalMs: number;
  readonly serviceMs: Readonly<Partial<Record<NodeKind, number>>>;
  readonly jitterMs: number;
  readonly queueCapacity: number | null;
  readonly ingress: readonly string[];
  readonly bucketMs: number;
  readonly maxHops: number;
  readonly maxEvents: number;
  readonly maxSimTimeMs: number;
  readonly maxTraceEvents: number;
  /** Even ticks when absent; random spaces arrivals by exponential gaps with the same mean. */
  readonly arrivalProcess?: "even" | "random";
  /** A share of services that run several times longer than declared. */
  readonly slowTail?: { readonly permille: number; readonly factor: number };
  /** Target-tracking instance policies, at most one per component. */
  readonly autoscaling?: readonly import("@azmuth-hld/contracts").AutoscalePolicy[];
}

/** The assumption defaults: stated, editable, and the same values the engine's example run uses. */
export const DEFAULT_RUN_ID = "workbench-run";
export const DEFAULT_SEED = 20_260_920;
export const DEFAULT_DURATION_MS = 1_000;
export const DEFAULT_ARRIVAL_INTERVAL_MS = 20;
export const DEFAULT_JITTER_MS = 0;
export const DEFAULT_BUCKET_MS = 100;
export const DEFAULT_MAX_HOPS = 64;
export const DEFAULT_MAX_EVENTS = 5_000_000;
export const DEFAULT_MAX_SIM_TIME_MS = 86_400_000;
export const DEFAULT_MAX_TRACE_EVENTS = 200_000;

/** The settings the surface starts from. */
export function defaultRunSettings(): RunSettings {
  return {
    id: DEFAULT_RUN_ID,
    seed: DEFAULT_SEED,
    durationMs: DEFAULT_DURATION_MS,
    arrivalIntervalMs: DEFAULT_ARRIVAL_INTERVAL_MS,
    serviceMs: { ...DEFAULT_SERVICE_MS },
    jitterMs: DEFAULT_JITTER_MS,
    // The engine's own default is an unbounded queue; the field is here so a bounded one is one edit.
    queueCapacity: null,
    ingress: [],
    bucketMs: DEFAULT_BUCKET_MS,
    maxHops: DEFAULT_MAX_HOPS,
    maxEvents: DEFAULT_MAX_EVENTS,
    maxSimTimeMs: DEFAULT_MAX_SIM_TIME_MS,
    maxTraceEvents: DEFAULT_MAX_TRACE_EVENTS,
  };
}

/** A server count read from a node's declared configuration, when it declares one. */
export function declaredServers(graph: Graph, nodeId: string): number | null {
  const node = graph.nodes.find((candidate) => candidate.id === nodeId);
  if (node === undefined) {
    return null;
  }
  const configuration = node.configuration as Record<string, unknown>;
  for (const key of ["replicas", "concurrency"]) {
    const value = configuration[key];
    if (typeof value === "number" && Number.isFinite(value) && value >= 1) {
      return Math.floor(value);
    }
  }
  return null;
}

/**
 * The provenance of each run input for one document.
 *
 * One rule decides every entry: a value the document itself declares is the document's, a value the
 * engine documents as a default is the engine's, and everything the surface chose is an assumption.
 * `service_ms` is the important case — the document carries no service time at all, so every service
 * time is an assumption of the run, and the panel says so.
 */
export function inputProvenance(graph: Graph, settings: RunSettings): Readonly<Record<string, SourcedInput<unknown>>> {
  const ingress = derivedIngress(workloadGraph(graph, settings));
  const mixedIngress = settings.workloads?.length ? [...new Set(settings.workloads.map(workload => workload.path[0] ?? ""))] : null;
  const explicit = mixedIngress !== null || settings.ingress.length > 0 || Boolean(settings.pathTarget);
  return {
    id: { value: settings.id, source: { kind: "assumption", detail: "a label this run is traced by" } },
    seed: {
      value: settings.seed,
      source: { kind: "assumption", detail: "the engine's only randomness; it makes a run replayable" },
    },
    duration_ms: {
      value: settings.durationMs,
      source: { kind: "assumption", detail: "the simulated window this surface chose to observe" },
    },
    arrival_interval_ms: {
      value: settings.arrivalIntervalMs,
      source: { kind: "assumption", detail: "demand is a property of the run, not of the document" },
    },
    jitter_ms: {
      value: settings.jitterMs,
      source: { kind: "assumption", detail: "no jitter is declared anywhere in the document" },
    },
    service_ms: {
      value: settings.serviceMs,
      source: {
        kind: "assumption",
        detail: "the document carries no service time; every value here is this run's assumption",
      },
    },
    queue_capacity: {
      value: settings.queueCapacity,
      // No version of the contract declares a queue capacity, so this cannot come from a document: it is
      // the engine's default of an unbounded queue unless the run bounds it.
      source: settings.queueCapacity === null
        ? { kind: "default", detail: "the engine's default is an unbounded queue; the document declares none" }
        : { kind: "assumption", detail: "this run bounds every component waiting line; busy workers and retained broker messages are separate" },
    },
    ingress: {
      value: mixedIngress ?? (settings.pathTarget ? [settings.pathSource] : explicit ? settings.ingress : ingress),
      source: explicit
        ? { kind: "assumption", detail: mixedIngress ? "entry components declared by the selected workloads" : "this run names its ingress instead of deriving it" }
        : { kind: "document", detail: "derived from components without incoming flow or infrastructure wires" },
    },
    ingress_derived: {
      value: !explicit,
      source: { kind: "document", detail: "an empty ingress list asks the engine to derive it" },
    },
    bucket_ms: {
      value: settings.bucketMs,
      source: { kind: "assumption", detail: "the width of one reported bucket of simulated time" },
    },
    max_hops: {
      value: settings.maxHops,
      source: { kind: "assumption", detail: "how far a request may travel before its journey is truncated" },
    },
    max_events: {
      value: settings.maxEvents,
      source: { kind: "assumption", detail: "an engine budget, not a modelled quantity" },
    },
    max_sim_time_ms: {
      value: settings.maxSimTimeMs,
      source: { kind: "assumption", detail: "an engine budget, not a modelled quantity" },
    },
    max_trace_events: {
      value: settings.maxTraceEvents,
      source: { kind: "assumption", detail: "the retained trace cap; past it the trace is a suffix" },
    },
    arrival_process: {
      value: settings.arrivalProcess ?? "even",
      source: settings.arrivalProcess === "random"
        ? { kind: "assumption", detail: "arrivals bunch and spread at random around the same mean rate" }
        : { kind: "default", detail: "the engine's default spaces arrivals exactly evenly" },
    },
    slow_tail: {
      value: settings.slowTail ?? null,
      source: settings.slowTail === undefined
        ? { kind: "default", detail: "every service takes exactly its declared time plus jitter" }
        : { kind: "assumption", detail: "a share of services run several times slower, standing for pauses and slow paths" },
    },
    autoscaling: {
      value: settings.autoscaling ?? [],
      source: settings.autoscaling?.length
        ? { kind: "assumption", detail: "instance counts follow measured utilisation within the limits you set" }
        : { kind: "document", detail: "instance counts are the ones the document declares" },
    },
  };
}

/** Builds the wire run inputs from the settings, with every field explicit. */
export function toRunInputs(settings: RunSettings): RunInputs {
  return {
    ...(settings.workloads?.length ? { workloads: settings.workloads } : {}),
    id: settings.id,
    seed: settings.seed,
    duration_ms: settings.durationMs,
    arrival_interval_ms: settings.arrivalIntervalMs,
    // Built from what is seeded rather than from a hand-written kind list: a kind this surface
    // does not seed is simply absent, and the engine applies its own documented default.
    service_ms: Object.entries(settings.serviceMs)
      .filter((entry): entry is [NodeKind, number] => typeof entry[1] === "number")
      .map(([kind, ms]) => [kind, ms] as const),
    jitter_ms: settings.jitterMs,
    queue_capacity: settings.queueCapacity,
    ingress: settings.pathTarget ? [settings.pathSource ?? ""] : [...settings.ingress],
    bucket_ms: settings.bucketMs,
    max_hops: settings.maxHops,
    max_events: settings.maxEvents,
    max_sim_time_ms: settings.maxSimTimeMs,
    max_trace_events: settings.maxTraceEvents,
    ...(settings.arrivalProcess === "random" ? { arrival_process: "random" as const } : {}),
    ...(settings.slowTail === undefined ? {} : { slow_tail: settings.slowTail }),
    ...(settings.autoscaling?.length ? { autoscaling: settings.autoscaling } : {}),
  };
}

/**
 * Builds the wire run inputs a **sweep** takes: the same inputs without an arrival interval.
 *
 * The capacity route refuses a body that declares one, because each swept point supplies its own from
 * the load it converts. Sending an interval would be sending a value the engine would have to ignore,
 * and a value the engine ignores is a value the surface has no business claiming.
 */
export function toCapacityRunInputs(settings: RunSettings): CapacityRunInputs {
  // The interval is dropped by construction rather than spread away and ignored: the remaining fields
  // are exactly the route's `CapacityRunInputs`, which is pinned by the mirror's contract test.
  const run = toRunInputs(settings);
  return {
    id: run.id,
    seed: run.seed,
    duration_ms: run.duration_ms,
    service_ms: run.service_ms,
    jitter_ms: run.jitter_ms,
    queue_capacity: run.queue_capacity,
    ingress: run.ingress,
    bucket_ms: run.bucket_ms,
    max_hops: run.max_hops,
    max_events: run.max_events,
    max_sim_time_ms: run.max_sim_time_ms,
    max_trace_events: run.max_trace_events,
  };
}

/**
 * What a sweep leaves out of these settings, or `null` when it leaves out nothing. The capacity route takes
 * no arrival process, slow tail or autoscaling, so its figures describe a steadier system than the run.
 */
export function sweepLeavesOut(settings: RunSettings): string | null {
  const left = [
    ...(settings.arrivalProcess === "random" ? ["random arrivals"] : []),
    ...(settings.slowTail === undefined ? [] : ["slow tail"]),
    ...(settings.autoscaling?.length ? ["autoscaling"] : []),
  ];
  if (left.length === 0) return null;
  const named = left.length === 3 ? `${left[0]!}, ${left[1]!} and ${left[2]!}` : left.join(" and ");
  return `The load sweep leaves out this run's ${named}, so its figures can differ from the run.`;
}

/** An isolated study uses existing wiring only and never changes the saved drawing. */
export function workloadGraph(graph: Graph, settings: RunSettings): Graph {
  if (settings.workloads?.length || !settings.pathTarget) return graph;
  const path = declaredPath(graph.nodes, graph.edges, settings.pathSource ?? "", settings.pathTarget);
  const ids = new Set(path?.nodeIds ?? []);
  // An invalid/deleted path becomes an empty model and is refused by the engine, never a full-system fallback.
  return { ...graph, nodes: graph.nodes.filter(node => ids.has(node.id)), edges: [...(path?.edges ?? [])] };
}

/** Builds one request body from a document and the run settings. */
export function buildRunRequest(graph: Graph, settings: RunSettings): SimulateRequest {
  return { graph: workloadGraph(graph, settings), run: toRunInputs(settings) };
}

/** Reports whether two settings would produce the same request body. */
export function settingsEqual(left: RunSettings, right: RunSettings): boolean {
  return (
    JSON.stringify(left.workloads ?? []) === JSON.stringify(right.workloads ?? []) &&
    left.id === right.id &&
    left.pathSource === right.pathSource &&
    left.pathTarget === right.pathTarget &&
    left.seed === right.seed &&
    left.durationMs === right.durationMs &&
    left.arrivalIntervalMs === right.arrivalIntervalMs &&
    left.jitterMs === right.jitterMs &&
    left.queueCapacity === right.queueCapacity &&
    left.bucketMs === right.bucketMs &&
    left.maxHops === right.maxHops &&
    left.maxEvents === right.maxEvents &&
    left.maxSimTimeMs === right.maxSimTimeMs &&
    left.maxTraceEvents === right.maxTraceEvents &&
    (left.arrivalProcess ?? "even") === (right.arrivalProcess ?? "even") &&
    JSON.stringify(left.slowTail ?? null) === JSON.stringify(right.slowTail ?? null) &&
    JSON.stringify(left.autoscaling ?? []) === JSON.stringify(right.autoscaling ?? []) &&
    left.ingress.length === right.ingress.length &&
    left.ingress.every((id, index) => id === right.ingress[index]) &&
    JSON.stringify(Object.entries(left.serviceMs).sort()) ===
    JSON.stringify(Object.entries(right.serviceMs).sort())
  );
}

/** Parses a whole number from a text field, or `null` when the field does not hold one. */
export function parseWholeNumber(raw: string, minimum: number): number | null {
  if (!/^\d+$/.test(raw.trim())) {
    return null;
  }
  const value = Number.parseInt(raw.trim(), 10);
  return Number.isSafeInteger(value) && value >= minimum ? value : null;
}

/** Formats whole milliseconds for display, at the precision the response carries. */
export function formatMs(value: number): string {
  return `${String(value)} ms`;
}

/** Formats a per-mille utilisation for display, or states that the station has no capacity. */
export function formatPermille(value: number | null): string {
  return value === null ? "not applicable" : `${String(value)} ‰`;
}
