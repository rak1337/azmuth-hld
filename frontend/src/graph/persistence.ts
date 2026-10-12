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
 * This local schema check remains structural. The application asks the Rust API to validate graphs
 * when applying them; if the API is unreachable, it exposes an explicit unverified-load choice.
 *
 * `schemars` annotates integer fields with non-standard formats (`uint16`, `uint32`). They carry no
 * runtime meaning — the JSON type already constrains the value — so they are registered as no-ops.
 */

import validateGraph from "./generated/graph.js";
import { graphSchemaTitle } from "./generated/metadata";
import { graphSchemaErrorsText } from "./schema-errors";

import type { Graph } from "@azmuth-hld/contracts";
import limits from "@azmuth-hld/contracts/schema/contract-limits.json";


/** `localStorage` key for the saved document. */
export const STORAGE_KEY = "azmuth-hld.system-graph.0.1.0";

/**
 * Contract rules the committed schema cannot express and this module therefore does not check.
 *
 * Mirrors the "what only Rust enforces" section of `README.md#architecture`. It is shown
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
  readonly name?: string;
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
    const detail = graphSchemaErrorsText(validateGraph.errors);
    return {
      ok: false,
      message: `Document does not match the System Graph ${graphSchemaTitle} JSON Schema: ${detail}`,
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
export function saveGraph(graph: Graph, name?: string): PersistResult<ValidatedDocument> {
  if (name !== undefined && (!name.trim() || name.length > 120)) {
    return { ok: false, message: "System name must be between 1 and 120 characters." };
  }
  const validated = validateGraphDocument(graph);
  if (!validated.ok) {
    return validated;
  }

  const encoded = JSON.stringify(name === undefined ? graph : { format: "azmuth-workspace", name: name.trim(), graph });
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

  if (typeof parsed === "object" && parsed !== null && "format" in parsed && parsed.format === "azmuth-workspace" && "graph" in parsed && "name" in parsed) {
    if (typeof parsed.name !== "string" || !parsed.name.trim() || parsed.name.length > 120) return { ok: false, message: "Saved system name is invalid." };
    const validated = validateGraphDocument(parsed.graph);
    return validated.ok ? { ok: true, value: { ...validated.value, name: parsed.name.trim() } } : validated;
  }
  return validateGraphDocument(parsed);
}
