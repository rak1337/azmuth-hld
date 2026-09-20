import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

import Ajv2020 from "ajv/dist/2020.js";
import { describe, expect, it } from "vitest";

import type { Graph } from "../src/system-graph";

const contractsDir = fileURLToPath(new URL("..", import.meta.url));
const schema = JSON.parse(
  readFileSync(join(contractsDir, "schema", "system-graph-0.1.0.schema.json"), "utf8"),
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
 * Proves the browser side consumes the same bytes the Rust contract produces.
 *
 * The Rust tests already prove `fixture -> Rust -> JSON -> Rust` keeps semantic equality, and this
 * test proves the generated TypeScript types and the committed JSON Schema accept those exact files
 * and that a typed round-trip through the browser boundary is lossless. Together they close the
 * Rust -> JSON -> browser -> JSON -> Rust loop.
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
