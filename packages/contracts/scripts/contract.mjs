import { readFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { compile } from "json-schema-to-typescript";

const here = dirname(fileURLToPath(import.meta.url));

/** Committed JSON Schema generated from the Rust contract. */
export const schemaPath = join(here, "..", "schema", "system-graph-0.1.0.schema.json");
/** Committed generated TypeScript types. */
export const outputPath = join(here, "..", "src", "system-graph.ts");

const banner = `/**
 * GENERATED FILE - DO NOT EDIT BY HAND.
 *
 * Source of truth: crates/domain (Rust). Regenerate with:
 *   cargo run -p visulog-domain --example export_schema
 *   pnpm --filter @visulog/contracts gen
 */`;

/**
 * Compiles the committed schema into TypeScript types. Both the generator and the drift check call
 * this so the comparison cannot drift on options.
 */
export async function generate() {
  const schema = JSON.parse(await readFile(schemaPath, "utf8"));
  return compile(schema, "SystemGraph", {
    bannerComment: banner,
    additionalProperties: false,
    declareExternallyReferenced: true,
    unreachableDefinitions: true,
  });
}
