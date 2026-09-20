import { readFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { compile } from "json-schema-to-typescript";

const here = dirname(fileURLToPath(import.meta.url));
const schemaDir = join(here, "..", "schema");
const sourceDir = join(here, "..", "src");

/**
 * Every artifact in the generated contract chain.
 *
 * Rust is the source of truth for all of them; each schema is emitted from `crates/domain` and each
 * TypeScript file is generated from its schema, so nothing here is written by hand.
 */
const artifacts = [
  { name: "Graph", schema: "system-graph-0.1.0.schema.json", output: "system-graph.ts" },
  {
    name: "ValidationReport",
    schema: "validation-report-0.1.0.schema.json",
    output: "validation-report.ts",
  },
];

const banner = `/**
 * GENERATED FILE - DO NOT EDIT BY HAND.
 *
 * Source of truth: crates/domain (Rust). Regenerate with:
 *   cargo run -p azmuth-hld-domain --example export_schema
 *   pnpm --filter @azmuth-hld/contracts gen
 */`;

/** Compiled TypeScript for every artifact, with the path each file must be written to. */
export async function generateAll() {
  const compiled = [];
  for (const artifact of artifacts) {
    const schema = JSON.parse(await readFile(join(schemaDir, artifact.schema), "utf8"));
    compiled.push({
      outputPath: join(sourceDir, artifact.output),
      contents: await compile(schema, artifact.name, {
        bannerComment: banner,
        additionalProperties: false,
        declareExternallyReferenced: true,
        unreachableDefinitions: true,
      }),
    });
  }
  return compiled;
}

/** The graph artifact, used by the drift-gate test to check a deliberately tampered copy. */
export function graphArtifactPath() {
  return join(sourceDir, "system-graph.ts");
}
