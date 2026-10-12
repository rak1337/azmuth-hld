/**
 * GENERATED FILE - DO NOT EDIT BY HAND.
 *
 * Source of truth: backend/domain (Rust). Regenerate with:
 *   cargo run -p azmuth-hld-domain --example export_schema
 *   pnpm --filter @azmuth-hld/contracts gen
 */

/**
 * Closed set of validation failure codes.
 *
 * The set is deliberately closed: adding a code is a contract change, because browsers may switch on
 * it. Codes are stable identifiers; messages are not.
 *
 * This interface was referenced by `ValidationReport`'s JSON-Schema
 * via the `definition` "ErrorCode".
 */
export type ErrorCode =
  | "INVALID_ID"
  | "INVALID_SCHEMA_VERSION"
  | "UNKNOWN_MAJOR_VERSION"
  | "DUPLICATE_ID"
  | "DANGLING_EDGE"
  | "MISSING_PARENT"
  | "CONTAINMENT_CYCLE"
  | "NESTING_TOO_DEEP"
  | "TOO_MANY_NODES"
  | "TOO_MANY_EDGES"
  | "INVALID_RELATIONSHIP_MATRIX"
  | "CONFIG_KIND_MISMATCH"
  | "INVALID_UNIT_OR_RANGE"
  | "INVALID_LABEL"
  | "INVALID_REFERENCE"
  | "MALFORMED_DOCUMENT";
/**
 * What the boundary decided about a submitted document.
 *
 * This interface was referenced by `ValidationReport`'s JSON-Schema
 * via the `definition` "ValidationOutcome".
 */
export type ValidationOutcome = "valid" | "invalid" | "unparseable";

/**
 * The result of validating one document.
 */
export interface ValidationReport {
  /**
   * `schema_version` read from the submitted document, or `None` when it could not be read.
   */
  contract_version_seen?: string | null;
  /**
   * Every failure in deterministic order. Empty exactly when the outcome is `Valid`.
   *
   * Messages name a rule, a document path and, where safe, an identifier. They never carry field
   * values, imported text or secrets.
   */
  errors: GraphError[];
  /**
   * What the boundary decided.
   */
  outcome: "valid" | "invalid" | "unparseable";
  /**
   * Version of this report contract.
   */
  report_version: string;
}
/**
 * A single actionable validation failure.
 *
 * Messages never contain source content, credentials or imported text; they name the rule and the
 * document location only.
 *
 * This interface was referenced by `ValidationReport`'s JSON-Schema
 * via the `definition` "GraphError".
 */
export interface GraphError {
  /**
   * Stable failure code.
   */
  code:
    | "INVALID_ID"
    | "INVALID_SCHEMA_VERSION"
    | "UNKNOWN_MAJOR_VERSION"
    | "DUPLICATE_ID"
    | "DANGLING_EDGE"
    | "MISSING_PARENT"
    | "CONTAINMENT_CYCLE"
    | "NESTING_TOO_DEEP"
    | "TOO_MANY_NODES"
    | "TOO_MANY_EDGES"
    | "INVALID_RELATIONSHIP_MATRIX"
    | "CONFIG_KIND_MISMATCH"
    | "INVALID_UNIT_OR_RANGE"
    | "INVALID_LABEL"
    | "INVALID_REFERENCE"
    | "MALFORMED_DOCUMENT";
  /**
   * Human-readable explanation of the rule that failed.
   */
  message: string;
  /**
   * Offending identifier when it is safe to echo.
   */
  offending_id?: string | null;
  /**
   * Document location, for example `/nodes/3/parent_id`.
   */
  path: string;
}
