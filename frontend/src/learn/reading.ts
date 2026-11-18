/**
 * What one lesson run says, read only from the engine's report and trace.
 *
 * Each request is followed visit by visit through the trace (`parent_request` links a visit to the one
 * that routed it). Every millisecond of a finished request is one of three things the engine reported:
 * time on the wire between parts, time waiting in a part's queue, or time being worked on. Nothing here
 * is estimated; a request the trace does not show finishing is never counted as finished.
 */

import type { Graph } from "@azmuth-hld/contracts";

import { diagnose, type Diagnosis } from "../atlas/diagnosis";
import type { SimulationReport, TraceEvent } from "../sim/types";

export type Phase = "network" | "waiting" | "working";

export const PHASES: readonly { readonly id: Phase; readonly label: string; readonly hint: string }[] = [
  { id: "network", label: "Network", hint: "on the wire between parts" },
  { id: "waiting", label: "Waiting", hint: "queued behind other requests" },
  { id: "working", label: "Working", hint: "being served by a part" },
];

/** One request's time at one part, and on the wire that brought it there. */
export interface Hop {
  readonly stationId: string;
  readonly name: string;
  readonly arrivalMs: number;
  readonly network: number;
  readonly waiting: number;
  readonly working: number;
  readonly cache: "hit" | "miss" | "bypass" | null;
}

export interface Journey {
  readonly root: number;
  readonly startMs: number;
  /** When the trace shows it finishing; `null` when it did not. */
  readonly endMs: number | null;
  readonly outcome: "finished" | "turned_away" | "unfinished";
  readonly hops: readonly Hop[];
}

export type PhaseTotals = Readonly<Record<Phase, number>>;

export interface Reading {
  readonly report: SimulationReport;
  readonly diagnosis: Diagnosis;
  readonly names: ReadonlyMap<string, string>;
  readonly arrivals: number;
  readonly finished: number;
  readonly rejected: number;
  readonly p50Ms: number | null;
  readonly p95Ms: number | null;
  /** Mean milliseconds per finished request in each phase. */
  readonly phases: PhaseTotals | null;
  /** The finished request at the median end-to-end time, hop by hop. */
  readonly typical: Journey | null;
  readonly journeys: readonly Journey[];
  /** True when the engine kept only part of the trace, so journeys are a sample. */
  readonly partial: boolean;
  /** When work is handed to a queue: how soon the sender was answered, apart from the background work. */
  readonly handoff: Handoff | null;
}

export interface Handoff {
  readonly accepted: number;
  readonly completed: number;
  readonly inSystem: number;
  /** 95th-percentile time from arrival to the queue accepting the work. */
  readonly ackP95Ms: number | null;
}

interface Visit {
  readonly request: number;
  readonly stationId: string;
  parent: number | null;
  arrivalMs: number | null;
  startMs: number | null;
  endMs: number | null;
  routeMs: number | null;
  rejectedMs: number | null;
  journeyEndMs: number | null;
  cache: Hop["cache"];
  children: number[];
}

function visitsOf(trace: readonly TraceEvent[]): Map<number, Visit> {
  const visits = new Map<number, Visit>();
  for (const event of trace) {
    let visit = visits.get(event.request);
    if (visit === undefined) {
      visit = {
        request: event.request,
        stationId: event.station_id,
        parent: event.parent_request ?? null,
        arrivalMs: null,
        startMs: null,
        endMs: null,
        routeMs: null,
        rejectedMs: null,
        journeyEndMs: null,
        cache: null,
        children: [],
      };
      visits.set(event.request, visit);
    }
    if (visit.parent === null && event.parent_request != null) visit.parent = event.parent_request;
    if (event.cache_outcome != null) visit.cache = event.cache_outcome;
    switch (event.kind) {
      case "arrival":
        visit.arrivalMs ??= event.time_ms;
        break;
      case "service_start":
        visit.startMs ??= event.time_ms;
        break;
      case "service_end":
        visit.endMs = event.time_ms;
        break;
      case "route":
        visit.routeMs ??= event.time_ms;
        break;
      case "rejection":
        visit.rejectedMs ??= event.time_ms;
        break;
      case "journey_end":
        visit.journeyEndMs = event.time_ms;
        break;
      default:
        break;
    }
  }
  for (const visit of visits.values()) {
    if (visit.parent !== null) visits.get(visit.parent)?.children.push(visit.request);
  }
  return visits;
}

function walk(root: Visit, visits: ReadonlyMap<number, Visit>, names: ReadonlyMap<string, string>): Journey | null {
  if (root.arrivalMs === null) return null;
  const hops: Hop[] = [];
  let previous: Visit | null = null;
  let current: Visit | undefined = root;
  const seen = new Set<number>();
  let outcome: Journey["outcome"] = "unfinished";
  let endMs: number | null = null;
  while (current !== undefined && !seen.has(current.request)) {
    seen.add(current.request);
    const arrival = current.arrivalMs ?? previous?.routeMs ?? previous?.endMs ?? root.arrivalMs;
    const leftPrevious = previous?.routeMs ?? previous?.endMs ?? arrival;
    const started = current.startMs;
    const ended = current.endMs;
    hops.push({
      stationId: current.stationId,
      name: names.get(current.stationId) ?? current.stationId,
      arrivalMs: arrival,
      network: previous === null ? 0 : Math.max(0, arrival - leftPrevious),
      waiting: started === null ? 0 : Math.max(0, started - arrival),
      working: started === null || ended === null ? 0 : Math.max(0, ended - started),
      cache: current.cache,
    });
    if (current.rejectedMs !== null) {
      outcome = "turned_away";
      endMs = current.rejectedMs;
      break;
    }
    if (current.journeyEndMs !== null) {
      outcome = "finished";
      endMs = current.journeyEndMs;
      break;
    }
    previous = current;
    // A visit that fans out is followed along its earliest child: the path the journey's end waits on.
    const next: Visit | undefined = current.children
      .map((id) => visits.get(id))
      .filter((child): child is Visit => child !== undefined)
      .sort((a, b) => (a.arrivalMs ?? Infinity) - (b.arrivalMs ?? Infinity) || a.request - b.request)[0];
    current = next;
  }
  return { root: root.request, startMs: root.arrivalMs, endMs, outcome, hops };
}

export function journeysOf(report: SimulationReport, names: ReadonlyMap<string, string>): Journey[] {
  const visits = visitsOf(report.trace);
  const journeys: Journey[] = [];
  for (const visit of visits.values()) {
    if (visit.parent !== null || visit.arrivalMs === null) continue;
    const journey = walk(visit, visits, names);
    if (journey !== null) journeys.push(journey);
  }
  return journeys.sort((a, b) => a.startMs - b.startMs || a.root - b.root);
}

export function durationOf(journey: Journey): number | null {
  return journey.endMs === null ? null : journey.endMs - journey.startMs;
}

export function phaseOf(journey: Journey): PhaseTotals {
  return journey.hops.reduce<Record<Phase, number>>(
    (sum, hop) => ({ network: sum.network + hop.network, waiting: sum.waiting + hop.waiting, working: sum.working + hop.working }),
    { network: 0, waiting: 0, working: 0 },
  );
}

export function graphNames(graph: Graph): Map<string, string> {
  return new Map(graph.nodes.map((node) => [node.id, node.label]));
}

export function readRun(report: SimulationReport, graph: Graph): Reading {
  const names = graphNames(graph);
  const diagnosis = diagnose(report, names);
  const journeys = journeysOf(report, names);
  const finished = journeys.filter((journey) => journey.outcome === "finished");
  const byTime = [...finished].sort((a, b) => (durationOf(a) ?? 0) - (durationOf(b) ?? 0) || a.root - b.root);
  const typical = byTime[Math.floor((byTime.length - 1) / 2)] ?? null;
  let phases: PhaseTotals | null = null;
  if (finished.length > 0) {
    const sum = finished.map(phaseOf).reduce((a, b) => ({ network: a.network + b.network, waiting: a.waiting + b.waiting, working: a.working + b.working }));
    phases = { network: sum.network / finished.length, waiting: sum.waiting / finished.length, working: sum.working / finished.length };
  }
  const latency = report.network.end_to_end_latency;
  const async = report.workloads?.find((workload) => workload.async_handoff != null)?.async_handoff ?? null;
  const ack = async?.producer_ack_latency;
  const handoff: Handoff | null =
    async === null
      ? null
      : { accepted: async.accepted, completed: async.completed, inSystem: async.in_system, ackP95Ms: ack?.status === "available" ? ack.p95_ms : null };
  return {
    report,
    diagnosis,
    names,
    arrivals: report.network.ingress_arrivals,
    finished: report.network.completed,
    rejected: report.network.rejected,
    p50Ms: latency.status === "available" ? latency.median_ms : null,
    p95Ms: latency.status === "available" ? latency.p95_ms : null,
    phases,
    typical,
    journeys,
    partial: report.truncation.truncated,
    handoff,
  };
}
