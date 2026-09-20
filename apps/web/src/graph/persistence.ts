/**
 * Local persistence for the System Graph editor (UI-001 spike).
 *
 * A document is validated against the committed JSON Schema before it is written and again after it
 * is read, so a corrupt or hand-edited stored value is rejected with a readable message instead of
 * half-loading. This is a local convenience check only: Rust owns domain validation, and at v0 there
 * is no HTTP route that imports a browser document into the API.
 *
 * `schemars` annotates integer fields with non-standard formats (`uint16`, `uint32`). They carry no
 * runtime meaning — the JSON type already constrains the value — so they are registered as no-ops.
 */

import Ajv2020 from "ajv/dist/2020.js";

import type { Graph } from "@visulog/contracts";
import schema from "@visulog/contracts/schema/system-graph-0.1.0.schema.json";

/** `localStorage` key for the saved document. */
export const STORAGE_KEY = "visulog.system-graph.0.1.0";

/** Result of a persistence operation. A failure always carries a readable message. */
export type PersistResult<T> =
  | { readonly ok: true; readonly value: T }
  | { readonly ok: false; readonly message: string };

const ajv = new Ajv2020({ allErrors: true, strict: false });
for (const format of ["uint8", "uint16", "uint32", "uint64", "int8", "int16", "int32", "int64"]) {
  ajv.addFormat(format, true);
}

const validateGraph = ajv.compile<Graph>(schema);

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : "unknown error";
}

/**
 * Validates an unknown value against the committed System Graph JSON Schema.
 *
 * A rejected document yields no partial value: callers must treat failure as "load nothing".
 */
export function validateGraphDocument(value: unknown): PersistResult<Graph> {
  if (validateGraph(value)) {
    return { ok: true, value };
  }
  const detail = ajv.errorsText(validateGraph.errors, { separator: "; " });
  return {
    ok: false,
    message: `Document does not match the System Graph ${schema.title ?? "Graph"} JSON Schema: ${detail}`,
  };
}

/** Validates and writes a document. An invalid document is never stored. */
export function saveGraph(graph: Graph): PersistResult<Graph> {
  const validated = validateGraphDocument(graph);
  if (!validated.ok) {
    return validated;
  }
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(graph));
  } catch (error) {
    return { ok: false, message: `Could not write to local storage: ${messageOf(error)}` };
  }
  return validated;
}

/** Reads and validates the stored document. Never throws; every failure is a readable message. */
export function loadStoredGraph(): PersistResult<Graph> {
  let stored: string | null;
  try {
    stored = window.localStorage.getItem(STORAGE_KEY);
  } catch (error) {
    return { ok: false, message: `Could not read local storage: ${messageOf(error)}` };
  }

  if (stored === null) {
    return { ok: false, message: "No saved graph in local storage." };
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(stored) as unknown;
  } catch {
    return { ok: false, message: "Saved graph is not valid JSON and was not loaded." };
  }

  return validateGraphDocument(parsed);
}
