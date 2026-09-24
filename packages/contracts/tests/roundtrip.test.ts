import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

import Ajv2020 from "ajv/dist/2020.js";
import { describe, expect, it } from "vitest";

import type { Graph } from "../src/system-graph";

const contractsDir = fileURLToPath(new URL("..", import.meta.url));
const schema = JSON.parse(
  readFileSync(join(contractsDir, "schema", "system-graph-0.3.0.schema.json"), "utf8"),
);
const validDir = join(contractsDir, "fixtures", "valid");

const ajv = new Ajv2020({ allErrors: true, strict: false });
// schemars annotates integers with non-standard formats (uint16, uint32). They carry no runtime
// meaning here because the JSON type already constrains the value, so register them as no-ops.
for (const format of ["uint8", "uint16", "uint32", "uint64", "int8", "int16", "int32", "int64"]) {
  ajv.addFormat(format, true);
}
const validateGraph = ajv.compile(schema);

function validFixtures(): string[] {
  return readdirSync(validDir)
    .filter((name) => name.endsWith(".json"))
    .sort();
}

/**
 * Proves the browser side consumes the same committed bytes the Rust contract also consumes.
 *
 * The Rust tests prove `fixture -> Rust -> JSON -> Rust` keeps semantic equality; this test proves the
 * committed JSON Schema and the generated TypeScript types accept those exact files and that a JSON
 * parse/serialize through a typed value is lossless.
 *
 * The two suites share fixture bytes but do **not** exchange emitted bytes across processes, and this is
 * not a cross-language round-trip of a runtime payload. Establishing that needs the transport boundary
 * proposed for R07b in `docs/10-project/reviews/2026-09-20-codex-rereview-request.md`.
 */
describe("generated System Graph contract types", () => {
  it("finds committed valid fixtures", () => {
    expect(validFixtures().length).toBeGreaterThan(0);
  });

  for (const name of validFixtures()) {
    it(`accepts and losslessly round-trips ${name}`, () => {
      const text = readFileSync(join(validDir, name), "utf8");
      const parsed = JSON.parse(text) as Graph;

      expect(validateGraph(parsed), JSON.stringify(validateGraph.errors)).toBe(true);

      const reserialized = JSON.parse(JSON.stringify(parsed)) as Graph;
      expect(reserialized).toEqual(parsed);
    });
  }

  it("keeps payload_bytes exact above 2^53 - 1", () => {
    const parsed = JSON.parse(
      readFileSync(join(validDir, "large-payload.json"), "utf8"),
    ) as Graph;

    expect(parsed.edges[0]?.behavior?.payload_bytes).toBe("9007199254740993");
  });
});
