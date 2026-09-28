/**
 * Client for the authoritative validation boundary.
 *
 * A structural check in the browser is an approximation: the committed JSON Schema cannot express the
 * six referential rules, so it accepts documents Rust rejects. This module asks the real validator and
 * returns a **three-state** verdict, because the three cases must not be collapsed:
 *
 * - `valid` — the authoritative rules accepted the document;
 * - `invalid` — the authoritative rules rejected it, with the reasons;
 * - `unreachable` — the answer is unknown. This is not a rejection and **never** a validity claim.
 *
 * The report type is generated from Rust (`@azmuth-hld/contracts`), so the client cannot drift from the
 * shape the boundary returns.
 */

import Ajv2020 from "ajv/dist/2020.js";

import type { Graph, GraphError, ValidationReport } from "@azmuth-hld/contracts";
import reportSchema from "@azmuth-hld/contracts/schema/validation-report-0.1.0.schema.json";

/** Path of the validation route, reached through the dev-server proxy as `/api/...`. */
export const VALIDATE_ENDPOINT = "/api/graphs/validate";

/** This client consumes the pinned report contract imported above. */
const REPORT_VERSION = "0.1.0";
const validateReport = new Ajv2020({ strict: false }).compile<ValidationReport>(reportSchema);

/** Outcome of asking the authoritative validator. */
export type RemoteVerdict =
  | { readonly kind: "valid"; readonly report: ValidationReport }
  | { readonly kind: "invalid"; readonly report: ValidationReport }
  | { readonly kind: "unreachable"; readonly message: string };

/** Renders one error as `CODE (path)` for display. Names a rule and a location, never a value. */
export function describeError(error: GraphError): string {
  return `${error.code} (${error.path})`;
}

/** Summarises a report's errors for a status line, bounded so a large document cannot flood the UI. */
export function summariseErrors(report: ValidationReport, limit = 3): string {
  const shown = report.errors.slice(0, limit).map(describeError).join(", ");
  const remaining = report.errors.length - Math.min(report.errors.length, limit);
  return remaining > 0 ? `${shown}, and ${String(remaining)} more` : shown;
}

/** Sends one document to the authoritative validator and never throws. */
export async function validateWithDomain(
  graph: Graph,
  signal?: AbortSignal,
): Promise<RemoteVerdict> {
  try {
    const response = await fetch(VALIDATE_ENDPOINT, {
      method: "POST",
      headers: { "content-type": "application/json", accept: "application/json" },
      body: JSON.stringify(graph),
      ...(signal ? { signal } : {}),
    });

    if (!response.ok) {
      // 413 and 415 are framing failures with no report attached; anything else is a server fault.
      return {
        kind: "unreachable",
        message: `the validator answered HTTP ${String(response.status)}`,
      };
    }

    const payload: unknown = await response.json();
    if (!validateReport(payload)) {
      return { kind: "unreachable", message: "the validator returned an invalid report" };
    }
    const report = payload;
    const hasErrors = report.errors.length > 0;
    const consistent =
      report.report_version === REPORT_VERSION &&
      (report.outcome === "unparseable"
        ? report.contract_version_seen == null && hasErrors
        : report.contract_version_seen === graph.schema_version && (report.outcome === "valid" ? !hasErrors : hasErrors));
    if (!consistent) {
      return { kind: "unreachable", message: "the validator returned an inconsistent report" };
    }
    return report.outcome === "valid"
      ? { kind: "valid", report }
      : { kind: "invalid", report };
  } catch (error) {
    return {
      kind: "unreachable",
      message: error instanceof Error ? error.message : "the request failed",
    };
  }
}
