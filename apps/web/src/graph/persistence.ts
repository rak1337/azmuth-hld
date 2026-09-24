/**
 * Local persistence for the System Graph editor (UI-001 spike).
 *
 * A document is checked against the committed JSON Schema before it is written and again after it is
 * read, and the declared document-size limit is enforced at the real parse boundary. A failure never
 * loads a partial document and never replaces stored content.
 *
 * **This check is structural only.** The schema cannot express six referential rules — duplicate
 * identifiers, dangling edge endpoints, missing parents, containment cycles, containment nesting depth
 * and the relationship matrix — so a document that passes here can still be rejected by Rust. Every
 * successful result therefore carries `semantic_rules_verified: false` and the explicit list of rules
 * that were not checked, and no caller may present the outcome as full validity.
 *
 * Closing that gap means invoking the authoritative Rust validator across a transport boundary that no
 * authorized task currently owns, so it is returned to review rather than improvised here. See
 * `docs/10-project/reviews/2026-09-20-deepseek-review-response.md`, finding R07b.
 *
 * `schemars` annotates integer fields with non-standard formats (`uint16`, `uint32`). They carry no
 * runtime meaning — the JSON type already constrains the value — so they are registered as no-ops.
 */

import Ajv2020 from "ajv/dist/2020.js";

import type { Graph } from "@azmuth-hld/contracts";
import limits from "@azmuth-hld/contracts/schema/contract-limits.json";
// The contract schema file is named for its version; GRAPH-003 raised it to 0.2.0. This path change is
// forced by the regenerated artifact and is the only edit this task makes to persistence.
import schema from "@azmuth-hld/contracts/schema/system-graph-0.3.0.schema.json";

/** `localStorage` key for the saved document. */
export const STORAGE_KEY = "azmuth-hld.system-graph.0.1.0";

/**
 * Contract rules the committed schema cannot express and this module therefore does not check.
 *
 * Mirrors the "what only Rust enforces" section of `docs/01-architecture/SYSTEM_GRAPH.md`. It is shown
 * to the user verbatim so no import can be mistaken for a semantic guarantee.
 */
export const UNCHECKED_SEMANTIC_RULES = [
  "duplicate identifiers",
  "dangling edge endpoints",
  "missing parents",
  "containment cycles",
  "containment nesting depth",
  "relationship matrix",
] as const;

/** A document that passed the structural check, with the limits of that check stated. */
export interface ValidatedDocument {
  readonly graph: Graph;
  /** Always `false` at v0. Nothing here proves semantic validity. */
  readonly semantic_rules_verified: false;
  /** Rules that were not checked. Non-empty by construction. */
  readonly unchecked_rules: readonly string[];
}

/** Result of a persistence operation. A failure always carries a readable message. */
export type PersistResult<T> =
  | { readonly ok: true; readonly value: T }
  | { readonly ok: false; readonly message: string };

const ajv = new Ajv2020({ allErrors: true, strict: false });
for (const format of ["uint8", "uint16", "uint32", "uint64", "int8", "int16", "int32", "int64"]) {
  ajv.addFormat(format, true);
}

const validateGraph = ajv.compile<Graph>(schema);

/** UTF-8 byte length, which is the unit the contract limit is declared in. */
export function byteLength(text: string): number {
  return new TextEncoder().encode(text).length;
}

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : "unknown error";
}

/**
 * Validates an unknown value against the committed System Graph JSON Schema.
 *
 * A rejected document yields no value at all: callers must treat failure as "load nothing". A document
 * that passes is reported as structurally valid only.
 */
export function validateGraphDocument(value: unknown): PersistResult<ValidatedDocument> {
  if (!validateGraph(value)) {
    const detail = ajv.errorsText(validateGraph.errors, { separator: "; " });
    return {
      ok: false,
      message: `Document does not match the System Graph ${schema.title ?? "Graph"} JSON Schema: ${detail}`,
    };
  }
  return {
    ok: true,
    value: {
      graph: value as Graph,
      semantic_rules_verified: false,
      unchecked_rules: UNCHECKED_SEMANTIC_RULES,
    },
  };
}

/**
 * Validates and writes a document.
 *
 * An invalid document is never stored, and the declared size limit is applied to the exact bytes that
 * would be written, so a document that could not be read back is never stored in the first place.
 */
export function saveGraph(graph: Graph): PersistResult<ValidatedDocument> {
  const validated = validateGraphDocument(graph);
  if (!validated.ok) {
    return validated;
  }

  const encoded = JSON.stringify(graph);
  const bytes = byteLength(encoded);
  if (bytes > limits.max_document_bytes) {
    return {
      ok: false,
      message: `Document is ${bytes} bytes, above the contract limit of ${limits.max_document_bytes} bytes, and was not saved.`,
    };
  }

  try {
    window.localStorage.setItem(STORAGE_KEY, encoded);
  } catch (error) {
    return { ok: false, message: `Could not write to local storage: ${messageOf(error)}` };
  }
  return validated;
}

/** Reads and validates the stored document. Never throws; every failure is a readable message. */
export function loadStoredGraph(): PersistResult<ValidatedDocument> {
  let stored: string | null;
  try {
    stored = window.localStorage.getItem(STORAGE_KEY);
  } catch (error) {
    return { ok: false, message: `Could not read local storage: ${messageOf(error)}` };
  }

  if (stored === null) {
    return { ok: false, message: "No saved graph in local storage." };
  }

  const bytes = byteLength(stored);
  if (bytes > limits.max_document_bytes) {
    return {
      ok: false,
      message: `Saved graph is ${bytes} bytes, above the contract limit of ${limits.max_document_bytes} bytes, and was not loaded.`,
    };
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(stored) as unknown;
  } catch {
    return { ok: false, message: "Saved graph is not valid JSON and was not loaded." };
  }

  return validateGraphDocument(parsed);
}
