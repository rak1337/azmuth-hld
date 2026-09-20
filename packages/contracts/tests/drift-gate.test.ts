import { spawnSync } from "node:child_process";
import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

import { afterAll, describe, expect, it } from "vitest";

/**
 * Proves the generated-TypeScript drift gate actually fails when it should.
 *
 * The Rust tests compare Rust with the committed JSON Schema. Only this gate compares the JSON Schema
 * with the committed TypeScript, so a silently stale or hand-edited declaration would otherwise pass
 * every other check.
 */
const contractsDir = fileURLToPath(new URL("..", import.meta.url));
const script = join(contractsDir, "scripts", "check.mjs");
const committed = join(contractsDir, "src", "system-graph.ts");
const scratch = join(contractsDir, ".drift-check");

function runCheck(file: string) {
  return spawnSync(process.execPath, [script, "--file", file], { encoding: "utf8" });
}

afterAll(() => {
  rmSync(scratch, { recursive: true, force: true });
});

describe("contract drift gate", () => {
  it("passes for the committed generated types", () => {
    const result = runCheck(committed);
    expect(result.status, result.stderr).toBe(0);
  });

  it("fails when a generated declaration is deliberately changed", () => {
    mkdirSync(scratch, { recursive: true });
    const tampered = join(scratch, `system-graph-${process.pid}.ts`);
    writeFileSync(tampered, `${readFileSync(committed, "utf8")}\n// deliberate tamper\n`);

    const result = runCheck(tampered);
    expect(result.status).toBe(1);
    expect(result.stderr).toContain("stale");
  });
});
