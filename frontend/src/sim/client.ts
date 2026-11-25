import validateStationMetrics from "../graph/generated/stationMetrics";
import validateCircuitMetrics from "../graph/generated/circuitMetrics";
import validateReplicationMetrics from "../graph/generated/replicationMetrics";
import validateShardMetrics from "../graph/generated/shardMetrics";
import validateLinkMetrics from "../graph/generated/linkMetrics";
import validateWorkloadMetrics from "../graph/generated/workloadMetrics";
import validateTraceEvent from "../graph/generated/traceEvent";
import { engineFetch } from "../engine/transport";
/**
 * Client for the simulation boundary.
 *
 * One request, one answered response, and every way it can fail kept apart. The engine answers HTTP 200
 * even when it refuses a run, so a refusal is read from the body's `outcome` discriminator and never
 * inferred from a status code. A transport failure is a fourth outcome that means the run did not
 * happen, which is emphatically not a refusal by the engine and not a successful run either.
 *
 * Nothing here derives a figure. The client's whole job is to carry a document and a set of run inputs
 * to the engine and to carry back exactly what the engine reported.
 */

import {
  SIMULATE_ENDPOINT,
  type Refusal,
  type RefusalCode,
  type SimulationAnswer,
  type SimulationResponse,
  type SimulateRequest,
} from "./types";

/** Why a run could not reach the engine, or could not be read back from it. */
export interface UnreachableSimulation {
  readonly outcome: "unreachable";
  /** What went wrong, in the words of the failure. */
  readonly message: string;
}

/** The three things one simulate call can produce. */
export type SimulationAttempt = SimulationAnswer | UnreachableSimulation;

/** Reports whether a response body is the single response shape, without trusting its outcome. */
function readResponse(value: unknown): SimulationResponse | null {
  if (typeof value !== "object" || value === null) {
    return null;
  }
  const candidate = value as Partial<SimulationResponse>;
  if (typeof candidate.outcome !== "string" || typeof candidate.report_version !== "string") {
    return null;
  }
  if (candidate.outcome !== "completed" && candidate.outcome !== "refused" && candidate.outcome !== "unparseable") {
    return null;
  }
  if (candidate.outcome === "completed" && (!Array.isArray(candidate.result?.stations) || !candidate.result.stations.every(item => validateStationMetrics(item)))) return null;
  if (candidate.outcome === "completed" && candidate.result?.circuits !== undefined && (!Array.isArray(candidate.result.circuits) || !candidate.result.circuits.every(item => validateCircuitMetrics(item)))) return null;
  if (candidate.outcome === "completed" && candidate.result?.replication !== undefined && (!Array.isArray(candidate.result.replication) || !candidate.result.replication.every(item => validateReplicationMetrics(item)))) return null;
  if (candidate.outcome === "completed" && candidate.result?.shards !== undefined && (!Array.isArray(candidate.result.shards) || !candidate.result.shards.every(item => validateShardMetrics(item)))) return null;
  if (candidate.outcome === "completed" && candidate.result?.links !== undefined && (!Array.isArray(candidate.result.links) || !candidate.result.links.every(item => validateLinkMetrics(item)))) return null;
  if (candidate.outcome === "completed" && candidate.result?.workloads !== undefined && (!Array.isArray(candidate.result.workloads) || !candidate.result.workloads.every(item => validateWorkloadMetrics(item)))) return null;
  if (candidate.outcome === "completed" && (!candidate.result || !Array.isArray(candidate.result.trace) || !candidate.result.trace.every(event => validateTraceEvent(event)))) return null;
  return candidate as SimulationResponse;
}

/** Human-readable names for the replay-relevant run-input bounds the engine declares. */
export const RUN_INPUT_FIELD_LABELS: Readonly<Record<string, string>> = {
  duration_ms: "Duration",
  arrival_interval_ms: "Arrival interval",
  seed: "Seed",
  jitter_ms: "Jitter",
  queue_capacity: "Queue capacity",
  bucket_ms: "Bucket width",
  max_hops: "Maximum hops",
  max_events: "Event budget",
  max_sim_time_ms: "Simulated-time budget",
  max_trace_events: "Retained trace events",
  service_ms: "Service time",
  ingress: "Ingress",
  slow_tail: "Slow tail",
  autoscaling: "Autoscaling",
  arrival_process: "Arrival pattern",
};

/** Short human name for a refusal code, used as the heading above the engine's own message. */
export const REFUSAL_TITLES: Readonly<Record<RefusalCode, string>> = {
  validator_rejected: "The validator rejected the document",
  no_nodes: "The graph has no components",
  no_ingress: "No ingress could be derived",
  unknown_ingress: "A named ingress is not a component",
  ingress_without_route: "An ingress has no route",
  too_many_stations: "Too many stations to model",
  too_many_routes: "A station has too many routes",
  unresolvable_route: "A route does not resolve",
  zero_servers: "A component declares no servers",
  too_many_servers: "A component declares too many servers",
  too_much_ingress: "Too many ingress components",
  run_input_out_of_bounds: "A run input is out of bounds",
  duration_over_limit: "The duration exceeds the transport limit",
  arrivals_over_limit: "The schedule exceeds the arrival limit",
  trace_events_over_limit: "The retained-trace request exceeds the limit",
  buckets_over_limit: "The bucket count exceeds the limit",
  engine_refused: "The engine refused the model",
  unparseable: "The request could not be read",
  sweep_empty: "The load sweep is empty",
  sweep_over_limit: "The sweep has too many points",
  sweep_arrivals_over_limit: "The sweep schedules too many arrivals",
  zero_rate: "A load rate is zero",
  zero_step: "The sweep step is zero",
  rate_out_of_bounds: "A load rate is out of bounds",
  sweep_not_increasing: "The sweep does not increase in load",
  threshold_out_of_bounds: "The utilisation threshold is out of bounds",
  tolerance_out_of_bounds: "The projection tolerance is out of bounds",
  no_budget_declared: "No latency or rejection budget is declared",
};

/** One line naming the cap that bound a request, when one did. */
export function describeCap(cap: { readonly cap: string; readonly limit: number; readonly observed: number }): string {
  return `${cap.cap} allows ${String(cap.limit)}; this request produced ${String(cap.observed)}`;
}

/** Sends one graph and one set of run inputs to the engine. Never throws. */
export async function simulate(
  request: SimulateRequest,
  signal?: AbortSignal,
): Promise<SimulationAttempt> {
  let response: Response;
  try {
    response = await engineFetch(SIMULATE_ENDPOINT, {
      method: "POST",
      headers: { "content-type": "application/json", accept: "application/json" },
      body: JSON.stringify(request),
      ...(signal ? { signal } : {}),
    });
  } catch (error) {
    // An aborted request is the caller's own supersede, reported as such so the surface can say the run
    // was replaced rather than pretending the engine answered.
    if (error instanceof DOMException && error.name === "AbortError") {
      return { outcome: "unreachable", message: "the run was cancelled before the engine answered" };
    }
    return {
      outcome: "unreachable",
      message: error instanceof Error ? error.message : "the request failed",
    };
  }

  if (response.status === 413) {
    return {
      outcome: "unreachable",
      message: `the request body exceeds the declared body limit (HTTP ${String(response.status)})`,
    };
  }
  if (response.status === 415) {
    return {
      outcome: "unreachable",
      message: `the simulate route refused the request content type (HTTP ${String(response.status)})`,
    };
  }
  if (!response.ok) {
    return {
      outcome: "unreachable",
      message: `the simulation service answered HTTP ${String(response.status)}`,
    };
  }

  let body: unknown;
  try {
    body = await response.json();
  } catch {
    return { outcome: "unreachable", message: "the simulation service answered with a body that is not JSON" };
  }

  const parsed = readResponse(body);
  if (parsed === null) {
    return { outcome: "unreachable", message: "the simulation service answered with an unknown response shape" };
  }

  if (parsed.outcome === "completed") {
    if (parsed.result === undefined) {
      // A completed outcome without a report is a contract violation, not an empty run.
      return {
        outcome: "unreachable",
        message: "the service reported a completed run but sent no report",
      };
    }
    return { outcome: "completed", response: parsed, report: parsed.result };
  }

  const refusal: Refusal = parsed.refusal ?? {
    code: "unparseable",
    message: "the service refused the request without stating a reason",
  };
  return { outcome: parsed.outcome, response: parsed, refusal };
}
