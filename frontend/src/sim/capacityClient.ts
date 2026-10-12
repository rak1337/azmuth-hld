import { engineFetch } from "../engine/transport";
/**
 * Client for the capacity boundary.
 *
 * The same shape as `client.ts`, for the same reason: the engine answers HTTP 200 even when it refuses,
 * so a refusal is read from the body's `outcome` discriminator and never inferred from a status code,
 * and a transport failure is a third thing that means the sweep did not happen.
 *
 * Nothing here derives a figure. The client carries a graph, run inputs, a sweep and budgets to the
 * engine and carries back exactly what the engine reported.
 */

import {
  CAPACITY_ENDPOINT,
  type CapacityReport,
  type CapacityRequest,
  type CapacityResponse,
} from "./capacityTypes";
import type { Refusal } from "./types";

/** Why a sweep could not reach the engine, or could not be read back from it. */
export interface UnreachableCapacity {
  readonly outcome: "unreachable";
  readonly message: string;
}

/** A sweep the engine answered with a report. */
export interface CompletedCapacity {
  readonly outcome: "completed";
  readonly response: CapacityResponse;
  readonly report: CapacityReport;
}

/** A sweep the engine answered without a report. */
export interface RefusedCapacity {
  readonly outcome: "refused" | "unparseable";
  readonly response: CapacityResponse;
  readonly refusal: Refusal;
}

/** Everything one capacity call can produce. */
export type CapacityAttempt = CompletedCapacity | RefusedCapacity | UnreachableCapacity;

/** Reports whether a body is the single capacity response shape, without trusting its outcome. */
function readResponse(value: unknown): CapacityResponse | null {
  if (typeof value !== "object" || value === null) {
    return null;
  }
  const candidate = value as Partial<CapacityResponse>;
  if (typeof candidate.outcome !== "string" || typeof candidate.report_version !== "string") {
    return null;
  }
  if (candidate.outcome !== "completed" && candidate.outcome !== "refused" && candidate.outcome !== "unparseable") {
    return null;
  }
  return candidate as CapacityResponse;
}

/** Sends one sweep to the engine. Never throws. */
export async function capacity(request: CapacityRequest, signal?: AbortSignal): Promise<CapacityAttempt> {
  let response: Response;
  try {
    response = await engineFetch(CAPACITY_ENDPOINT, {
      method: "POST",
      headers: { "content-type": "application/json", accept: "application/json" },
      body: JSON.stringify(request),
      ...(signal ? { signal } : {}),
    });
  } catch (error) {
    if (error instanceof DOMException && error.name === "AbortError") {
      return { outcome: "unreachable", message: "the sweep was replaced before the engine answered" };
    }
    return {
      outcome: "unreachable",
      message: error instanceof Error ? error.message : "the request failed",
    };
  }

  if (!response.ok) {
    return {
      outcome: "unreachable",
      message: `the capacity service answered HTTP ${String(response.status)}`,
    };
  }

  let body: unknown;
  try {
    body = await response.json();
  } catch {
    return { outcome: "unreachable", message: "the capacity service answered with a body that is not JSON" };
  }

  const parsed = readResponse(body);
  if (parsed === null) {
    return { outcome: "unreachable", message: "the capacity service answered with an unknown response shape" };
  }

  if (parsed.outcome === "completed") {
    if (parsed.result === undefined) {
      return {
        outcome: "unreachable",
        message: "the service reported a completed sweep but sent no report",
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
